import { HttpError, ProviderError } from "../lib/errors";
import { resolveCredential } from "./credential.service";

/**
 * System emails (password-reset codes) through MSG91 Email, set up by the Super Admin under
 * Keys & Credentials → MSG91 Email. Template variables: otp, expiry (minutes), purpose, company_name
 * (as in Laximo Pathshala's OTP email) and name (the person's name).
 * Calls go out from this server, so its public IP must be allowed under MSG91 → Authkey → IP Security.
 */
const MSG91_EMAIL_URL = "https://control.msg91.com/api/v5/email/send";

/** Whether password-reset emails can be sent (MSG91 set up, or development, where codes are logged instead). */
export async function resetEmailReady() {
  return Boolean(await resolveCredential("msg91_email")) || process.env.NODE_ENV !== "production";
}

export async function sendCodeEmail(to: { email: string; name?: string }, code: string, opts: { minutes: number; purpose: string }) {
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
  const cfg = (await resolveCredential("msg91_email"))?.values;
  const templateId = cfg?.[opts.templateField];
  if (!cfg || !templateId) {
    console.info(`[mail] MSG91 ${opts.templateField} isn't set up — not emailing ${opts.to.email}`);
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
