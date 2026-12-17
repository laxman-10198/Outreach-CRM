export type TemplateVars = Record<string, string | undefined>;

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Replaces {{variable}} placeholders. Values are HTML-escaped when rendering HTML. */
export function render(template: string | undefined | null, vars: TemplateVars, opts: { html?: boolean } = {}) {
  if (!template) return "";
  return template.replace(/\{\{\s*([a-zA-Z_]+)\s*\}\}/g, (_, key: string) => {
    const v = vars[key.toLowerCase()] ?? "";
    return opts.html && key.toLowerCase() !== "unsubscribe_url" ? escapeHtml(v) : v;
  });
}

export function htmlToText(html: string) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h\d|li|tr)>/gi, "\n")
    .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, "$2 ($1)")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function leadVars(input: {
  lead: { name?: string; category?: string | null; city?: string | null; country?: string | null; website?: string | null; phone?: string | null };
  contactName?: string | null;
  sender?: { name?: string | null; email?: string | null };
  /** The employee who owns the lead ({{employee_name}}). */
  employeeName?: string | null;
  unsubscribeUrl?: string;
}): TemplateVars {
  const { lead } = input;
  return {
    // Short aliases: {{name}}, {{company}}, {{employee_name}}
    name: input.contactName || lead.name || "there",
    company: lead.name ?? "",
    employee_name: input.employeeName ?? input.sender?.name ?? "",
    business_name: lead.name ?? "",
    category: lead.category ?? "",
    city: lead.city ?? "",
    country: lead.country ?? "",
    website: lead.website ?? "",
    phone: lead.phone ?? "",
    contact_name: input.contactName || lead.name || "there",
    sender_name: input.sender?.name ?? "",
    sender_email: input.sender?.email ?? "",
    unsubscribe_url: input.unsubscribeUrl ?? "",
  };
}

/** Pulls the BODY text out of Meta template components, for previews. */
export function whatsappBodyText(components: unknown): string | undefined {
  if (!Array.isArray(components)) return undefined;
  const body = components.find((c) => (c as { type?: string }).type === "BODY") as { text?: string } | undefined;
  return body?.text;
}

export function countWhatsappParams(components: unknown): number {
  const text = whatsappBodyText(components) ?? "";
  const nums = new Set([...text.matchAll(/\{\{(\d+)\}\}/g)].map((m) => m[1]));
  return nums.size;
}
