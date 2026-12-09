/**
 * Built-in designs for system emails sent through the platform's own mailbox (System email SMTP): the same
 * layouts as the MSG91 templates, so both look alike. Every value is HTML-escaped; links are only http(s).
 */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? esc(u) : "#");

function shell(opts: { title: string; preheader: string; header: string; body: string; footer: string }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${opts.title}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${opts.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;">
  <tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #e5e7eb;">
      <tr><td style="background:#0f4c5c;padding:22px 28px;color:#ffffff;">${opts.header}</td></tr>
      ${opts.body}
      <tr><td style="background:#f8fafc;border-top:1px solid #e5e7eb;padding:16px 28px;font-size:12px;line-height:18px;color:#94a3b8;text-align:center;">${opts.footer}</td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

export function otpEmail(v: { name: string; otp: string; expiry: string; purpose: string; brand: string }) {
  const brand = esc(v.brand);
  return {
    subject: `${v.otp} is your ${v.brand} code`,
    html: shell({
      title: "Your verification code",
      preheader: `Your code is ${esc(v.otp)}. It expires in ${esc(v.expiry)} minutes.`,
      header: `<div style="font-size:22px;font-weight:bold;line-height:28px;">${brand}</div><div style="font-size:12px;opacity:0.85;margin-top:2px;">Password reset</div>`,
      body: `
      <tr><td style="padding:30px 28px 6px 28px;font-size:15px;line-height:24px;">
        <p style="margin:0 0 14px 0;">Hi ${esc(v.name)},</p>
        <p style="margin:0;">Use this code to ${esc(v.purpose)}:</p>
      </td></tr>
      <tr><td align="center" style="padding:18px 28px 22px 28px;">
        <span style="display:inline-block;font-size:34px;font-weight:bold;letter-spacing:10px;color:#0f766e;background:#f0fdfa;border:1px dashed #5eead4;border-radius:10px;padding:14px 28px;font-family:'Courier New',Courier,monospace;">${esc(v.otp)}</span>
      </td></tr>
      <tr><td style="padding:0 28px 12px 28px;font-size:15px;line-height:24px;">
        <p style="margin:0;">This code expires in <b>${esc(v.expiry)} minutes</b> and can be used only once.</p>
      </td></tr>
      <tr><td style="padding:10px 28px 28px 28px;">
        <div style="background:#fff7ed;border-radius:8px;padding:12px 16px;font-size:13px;line-height:20px;color:#9a3412;">
          Didn't ask to reset your password? Ignore this email. Your password stays the same. Never share this code with anyone.
        </div>
      </td></tr>`,
      footer: `${brand} is a unit of Laximo Tech Solutions Private Limited`,
    }),
  };
}

/** Bill, reminder, overdue notice or receipt, with the variables billing sends (subject_line, message, button_text…). */
export function invoiceEmail(v: Record<string, string>) {
  const g = (k: string) => esc(v[k] ?? "");
  const row = (label: string, value: string, strong = false) =>
    `<tr><td style="padding:9px 14px;color:#6b7280;border-top:1px solid #f1f5f9;">${label}</td><td align="right" style="padding:9px 14px;text-align:right;border-top:1px solid #f1f5f9;${strong ? "font-weight:bold;color:#0f766e;" : ""}">${value}</td></tr>`;
  return {
    subject: v.subject_line || `Invoice ${v.invoice_number ?? ""}`,
    html: shell({
      title: `Invoice ${g("invoice_number")}`,
      preheader: g("subject_line"),
      header: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="color:#ffffff;"><div style="font-size:22px;font-weight:bold;line-height:28px;">${g("company_name")}</div><div style="font-size:12px;opacity:0.85;margin-top:2px;">TAX INVOICE</div></td>
          <td align="right" style="color:#ffffff;font-size:13px;line-height:20px;text-align:right;">Invoice <b>${g("invoice_number")}</b><br>Date ${g("date")}<br>Period ${g("period")}</td>
        </tr></table>`,
      body: `
      <tr><td style="padding:28px 28px 6px 28px;font-size:15px;line-height:24px;">
        <p style="margin:0 0 14px 0;">Hi ${g("name")},</p>
        <p style="margin:0;">${g("message")}</p>
      </td></tr>
      <tr><td style="padding:18px 28px 6px 28px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:8px;font-size:14px;line-height:20px;">
          <tr style="background:#f3f4f6;"><td style="padding:11px 14px;font-weight:bold;">Invoice</td><td align="right" style="padding:11px 14px;font-weight:bold;text-align:right;">${g("invoice_number")}</td></tr>
          ${row("Billing period", g("period"))}
          ${row("Due by", g("due_date"))}
          ${row("Status", g("status"), true)}
          <tr><td style="padding:14px;border-top:1px solid #e5e7eb;font-weight:bold;font-size:15px;">Total (incl. GST)</td><td align="right" style="padding:14px;border-top:1px solid #e5e7eb;text-align:right;font-weight:bold;font-size:20px;">${g("amount")}</td></tr>
        </table>
      </td></tr>
      <tr><td align="center" style="padding:26px 28px 8px 28px;">
        <a href="${safeUrl(v.link ?? "")}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:13px 32px;border-radius:6px;">${g("button_text") || "View invoice"}</a>
      </td></tr>
      <tr><td align="center" style="padding:4px 28px 24px 28px;font-size:12px;line-height:18px;color:#6b7280;">
        Secure payment by Razorpay: UPI, cards, net banking and wallets.<br>The invoice PDF is attached.
      </td></tr>`,
      footer: `This is a computer generated invoice. ${g("company_name")} is a unit of Laximo Tech Solutions Private Limited.<br>Questions? Reply to this email.`,
    }),
  };
}
