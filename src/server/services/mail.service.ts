import nodemailer from "nodemailer";
import { HttpError, ProviderError } from "../lib/errors";
import { invoiceEmail, otpEmail } from "../lib/system-email-templates";
import { PlatformSettings } from "../models";
import { resolveCredential } from "./credential.service";

const BRAND = "Laximo Lead CRM";

/**
 * The platform's own mailbox (Keys & Credentials → System email (SMTP), e.g. GoDaddy / Titan). When set up it is
 * used for system emails ahead of MSG91, with the built-in designs.
 */
async function systemSmtp() {
  const c = (await resolveCredential("system_smtp"))?.values;
  if (!c) return null;
  const port = Number(c.port) || 465;
  return {
    transport: { host: c.host, port, secure: port === 465, requireTLS: port !== 465, auth: { user: c.username, pass: c.password }, connectionTimeout: 15_000 },
    from: { name: c.fromName || BRAND, address: c.fromEmail || c.username },
  };
}

export type SystemEmailProvider = "smtp" | "msg91";

/**
 * Which service sends the next system email. The Super Admin's choice wins when that service is set up;
 * if it isn't, the other one is used so codes and invoices still go out. null = neither is set up.
 */
export async function systemEmailProvider(): Promise<{ provider: SystemEmailProvider | null; chosen: SystemEmailProvider | null }> {
  const [settings, smtp, msg91] = await Promise.all([
    PlatformSettings.findOne({ key: "default" }).select("systemEmailProvider").lean(),
    resolveCredential("system_smtp"),
    resolveCredential("msg91_email"),
  ]);
  const chosen = (settings?.systemEmailProvider as SystemEmailProvider | null | undefined) ?? null;
  const ready = { smtp: Boolean(smtp), msg91: Boolean(msg91) };
  const order: SystemEmailProvider[] = chosen === "msg91" ? ["msg91", "smtp"] : ["smtp", "msg91"];
  return { provider: order.find((p) => ready[p]) ?? null, chosen };
}

async function viaSmtp() {
  return (await systemEmailProvider()).provider === "smtp";
}

async function sendViaSystemSmtp(m: { to: { email: string; name?: string }; subject: string; html: string; attachments?: { fileName: string; content: Buffer; contentType?: string }[] }) {
  const smtp = await systemSmtp();
  if (!smtp) return false;
  const t = nodemailer.createTransport(smtp.transport);
  try {
    await t.sendMail({
      from: smtp.from,
      to: m.to.name ? { name: m.to.name, address: m.to.email } : m.to.email,
      subject: m.subject,
      html: m.html,
      attachments: m.attachments?.map((a) => ({ filename: a.fileName, content: a.content, contentType: a.contentType ?? "application/pdf" })),
    });
    return true;
  } catch (e) {
    console.error("[mail] system SMTP failed", (e as Error).message);
    throw new ProviderError("We couldn't send the email right now. Please try again in a minute.", true, 502);
  } finally {
    t.close();
  }
}

/**
 * System emails (password-reset codes, invoices): through the System email SMTP mailbox when set up, otherwise MSG91 Email, set up by the Super Admin under
 * Keys & Credentials → MSG91 Email. Template variables: otp, expiry (minutes), purpose, company_name
 * (as in Laximo Pathshala's OTP email) and name (the person's name).
 * Calls go out from this server, so its public IP must be allowed under MSG91 → Authkey → IP Security.
 */
const MSG91_EMAIL_URL = "https://control.msg91.com/api/v5/email/send";

/** Whether password-reset emails can be sent (MSG91 set up, or development, where codes are logged instead). */
export async function resetEmailReady() {
  return Boolean((await systemEmailProvider()).provider) || process.env.NODE_ENV !== "production";
}

export async function sendCodeEmail(to: { email: string; name?: string }, code: string, opts: { minutes: number; purpose: string }) {
  const smtp = (await viaSmtp()) ? await systemSmtp() : null;
  if (smtp) {
    const m = otpEmail({ name: to.name || "there", otp: code, expiry: String(opts.minutes), purpose: opts.purpose, brand: smtp.from.name });
    await sendViaSystemSmtp({ to, ...m });
    return;
  }
  const cfg = (await resolveCredential("msg91_email"))?.values;
  if (!cfg) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`[mail] MSG91 isn't set up — ${opts.purpose} code for ${to.email}: ${code}`);
      return;
    }
    throw new HttpError(503, "Password reset by email isn't set up yet. Ask your Company Admin (or the Super Admin) to reset your password.");
  }
  let res: Response;
  let data: Record<string, unknown> = {};
  try {
    res = await fetch(MSG91_EMAIL_URL, {
      method: "POST",
      headers: { authkey: cfg.authKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        recipients: [
          {
            to: [{ email: to.email, ...(to.name ? { name: to.name } : {}) }],
            variables: { otp: code, expiry: String(opts.minutes), purpose: opts.purpose, company_name: "Laximo Lead CRM", name: to.name || "there" },
          },
        ],
        from: { email: cfg.fromEmail, name: cfg.fromName || "Laximo Lead CRM" },
        domain: cfg.domain,
        template_id: cfg.otpTemplateId,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  } catch (e) {
    console.error("[mail] MSG91 request failed", (e as Error).message);
    throw new ProviderError("We couldn't send the email right now. Please try again in a minute.", true, 502);
  }
  // MSG91 reports many failures with HTTP 200 and an error flag (a blocked IP is code 418).
  if (!res.ok || data.type === "error" || data.status === "fail" || data.hasError === true) {
    console.error("[mail] MSG91 rejected the email", res.status, JSON.stringify(data).slice(0, 300));
    throw new ProviderError("We couldn't send the email right now. Please try again in a minute.", false, 502);
  }
}

/** Whether a template email can go out (MSG91 set up with this template field filled in). */
export async function templateEmailReady(templateField: "invoiceTemplateId") {
  if (await viaSmtp()) return true;
  const cfg = (await resolveCredential("msg91_email"))?.values;
  return Boolean(cfg?.[templateField]);
}

/**
 * Sends an MSG91 template email (e.g. an invoice with its PDF attached). Returns false when MSG91 or the
 * template isn't set up, so callers can carry on without email.
 */
export async function sendTemplateEmail(opts: {
  templateField: "invoiceTemplateId";
  to: { email: string; name?: string };
  variables: Record<string, string>;
  attachments?: { fileName: string; content: Buffer; contentType?: string }[];
}): Promise<boolean> {
  if (await viaSmtp()) {
    const m = invoiceEmail({ name: opts.to.name || "there", ...opts.variables });
    return sendViaSystemSmtp({ to: opts.to, ...m, attachments: opts.attachments });
  }
  const cfg = (await resolveCredential("msg91_email"))?.values;
  const templateId = cfg?.[opts.templateField];
  if (!cfg || !templateId) {
    console.info(`[mail] MSG91 ${opts.templateField} isn't set up (and no system SMTP) — not emailing ${opts.to.email}`);
    return false;
  }
  let res: Response;
  let data: Record<string, unknown> = {};
  try {
    res = await fetch(MSG91_EMAIL_URL, {
      method: "POST",
      headers: { authkey: cfg.authKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        recipients: [{ to: [{ email: opts.to.email, ...(opts.to.name ? { name: opts.to.name } : {}) }], variables: { name: opts.to.name || "there", ...opts.variables } }],
        from: { email: cfg.fromEmail, name: cfg.fromName || "Laximo Lead CRM" },
        domain: cfg.domain,
        template_id: templateId,
        ...(opts.attachments?.length
          ? { attachments: opts.attachments.map((a) => ({ fileName: a.fileName, file: `data:${a.contentType ?? "application/pdf"};base64,${a.content.toString("base64")}` })) }
          : {}),
      }),
      signal: AbortSignal.timeout(20_000),
    });
    data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  } catch (e) {
    console.error("[mail] MSG91 request failed", (e as Error).message);
    throw new ProviderError("We couldn't send the email right now.", true, 502);
  }
  if (!res.ok || data.type === "error" || data.status === "fail" || data.hasError === true) {
    console.error("[mail] MSG91 rejected the email", res.status, JSON.stringify(data).slice(0, 300));
    throw new ProviderError("MSG91 rejected the email. Check the template ID and sender settings.", false, 502);
  }
  return true;
}
