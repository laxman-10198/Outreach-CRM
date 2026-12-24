import { z } from "zod";
import { CREDENTIAL_MODES, FEATURES, LEAD_STATUSES, ROLES, WA_INBOX_VIEWS } from "./constants";

// Shared by React Hook Form (client) and route handlers (server).

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
const optionalText = (max = 500) => z.string().trim().max(max).optional().or(z.literal("").transform(() => undefined));

export const loginSchema = z.object({
  email: z.email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

export const searchSchema = z.object({
  query: z.string().trim().max(200).optional(),
  category: z.string().max(60).optional(),
  location: z.object({ label: z.string().max(300), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  radiusKm: z.number().min(0.5).max(50),
  pageToken: z.string().max(2000).optional(),
  searchId: z.uuid().optional(),
});
export type SearchInput = z.infer<typeof searchSchema>;

export const importPlacesSchema = z.object({
  searchId: z.uuid(),
  placeIds: z.array(z.string().min(1).max(300)).min(1).max(500),
});

export const leadFilterSchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(LEAD_STATUSES).optional(),
  category: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  hasEmail: z.stringbool().optional(),
  hasPhone: z.stringbool().optional(),
});
export type LeadFilter = z.infer<typeof leadFilterSchema>;

export const leadListQuerySchema = leadFilterSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(["createdAt", "name", "score", "rating", "lastContactedAt"]).default("createdAt"),
  dir: z.enum(["asc", "desc"]).default("desc"),
});

export const leadCreateSchema = z.object({
  name: z.string().trim().min(1, "Business name is required").max(200),
  category: optionalText(100),
  address: optionalText(300),
  city: optionalText(100),
  state: optionalText(100),
  country: optionalText(100),
  phone: optionalText(40),
  email: z.email("Enter a valid email").optional().or(z.literal("").transform(() => undefined)),
  website: optionalText(300),
}).refine((v) => Boolean(v.phone || v.email || v.website), {
  message: "Add at least one way to reach them: phone, email or website",
  path: ["phone"],
});

export const leadUpdateSchema = z.object({
  status: z.enum(LEAD_STATUSES).optional(),
  notes: z.string().max(5000).optional(),
  tags: z.array(z.string().trim().max(40)).max(20).optional(),
  email: z.email().optional().or(z.literal("")),
  phone: z.string().max(40).optional(),
  website: z.string().max(300).optional(),
  /** Record WhatsApp consent for the primary contact. */
  whatsappConsent: z
    .object({
      status: z.enum(["OPTED_IN", "OPTED_OUT"]),
      source: z.enum(["WEBSITE_FORM", "IMPORT", "VERBAL", "OTHER"]).default("OTHER"),
    })
    .optional(),
});

export const bulkLeadSchema = z.object({
  ids: z.array(objectId).min(1).max(5000),
  action: z.enum(["status", "delete", "tag"]),
  status: z.enum(LEAD_STATUSES).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
});

/**
 * Assign leads to employees. One employee: all of them go to that person. Several with "round_robin":
 * dealt out in turn, continuing the company's rotation from the last batch.
 */
export const leadAssignSchema = z.object({
  ids: z.array(objectId).min(1).max(5000),
  userIds: z.array(objectId).min(1, "Pick at least one employee").max(100),
  mode: z.enum(["single", "round_robin"]).default("single"),
});

// ─── WhatsApp inbox ────────────────────────────────────────────────────────

/** Company Admin: put an employee on a number. `move` ends their current number first (otherwise that is refused). */
export const waNumberEmployeeSchema = z.object({ userId: objectId, move: z.boolean().optional() });

export const waConversationQuerySchema = z.object({
  view: z.enum(WA_INBOX_VIEWS).default("all"),
  q: z.string().trim().max(100).optional(),
  inMessages: z.stringbool().optional(),
  employee: objectId.optional(),
  account: objectId.optional(),
  leadStatus: z.enum(LEAD_STATUSES).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
});

export const waSendSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string().trim().min(1, "Type a message").max(4096), replyTo: z.string().max(200).optional() }),
  z.object({ type: z.literal("template"), templateId: objectId }),
  z.object({ type: z.literal("note"), text: z.string().trim().min(1, "Write a note").max(4000) }),
]);

export const waConversationPatchSchema = z.object({
  archived: z.boolean().optional(),
  read: z.literal(true).optional(),
  /** null = unassign (admins). Employees may only pass their own id to claim an unassigned chat. */
  assignedUser: objectId.nullable().optional(),
});

export const exportSchema = z.object({
  format: z.enum(["xlsx", "csv"]).default("xlsx"),
  scope: z.enum(["all", "selected", "filtered"]),
  ids: z.array(objectId).max(50000).optional(),
  filter: leadFilterSchema.partial().optional(),
});

export const searchExportSchema = z.object({
  searchId: z.uuid(),
  placeIds: z.array(z.string()).min(1).max(500),
  format: z.enum(["xlsx", "csv"]).default("xlsx"),
});

export const recipientsSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("leads"), leadIds: z.array(objectId).min(1).max(10000) }),
  z.object({ type: z.literal("filter"), filter: leadFilterSchema.partial() }),
]);

export const campaignCreateSchema = z
  .object({
    name: z.string().trim().min(2, "Name is required").max(120),
    channel: z.enum(["EMAIL", "WHATSAPP"]),
    accountId: objectId,
    templateId: objectId,
    sendingMode: z.enum(["SEQUENTIAL", "BATCH"]).default("SEQUENTIAL"),
    intervalSeconds: z.coerce.number().int().min(5, "Minimum interval is 5 seconds").max(86400),
    batchSize: z.coerce.number().int().min(1).max(50).default(1),
    startMode: z.enum(["now", "scheduled", "draft"]).default("now"),
    startAt: z.coerce.date().optional(),
    recipients: recipientsSchema,
  })
  .refine((v) => v.startMode !== "scheduled" || (v.startAt && v.startAt.getTime() > Date.now() - 60_000), {
    message: "Pick a start time in the future",
    path: ["startAt"],
  });
export type CampaignCreateInput = z.infer<typeof campaignCreateSchema>;

export const smtpAccountSchema = z.object({
  email: z.email("Enter a valid email"),
  displayName: optionalText(100),
  replyTo: z.email().optional().or(z.literal("").transform(() => undefined)),
  host: z.string().trim().min(1, "SMTP host is required").max(200),
  port: z.coerce.number().int().min(1).max(65535),
  secure: z.boolean().default(true),
  username: z.string().trim().min(1, "Username is required").max(200),
  password: z.string().min(1, "Password is required").max(500),
  dailyLimit: z.coerce.number().int().min(1).max(100000).default(500),
  /** Where lead replies are read from. Empty = worked out from the SMTP host (smtp.x → imap.x, port 993). */
  imapHost: z.string().trim().max(200).optional().or(z.literal("").transform(() => undefined)),
  imapPort: z.preprocess((v) => (v === "" || v == null || Number.isNaN(v) ? undefined : v), z.coerce.number().int().min(1).max(65535).optional()),
});

export const emailAccountUpdateSchema = z.object({
  displayName: z.string().max(100).optional(),
  replyTo: z.string().max(200).optional(),
  dailyLimit: z.coerce.number().int().min(1).max(100000).optional(),
  active: z.boolean().optional(),
  /** Read lead replies from this mailbox into the Inbox. */
  inboxEnabled: z.boolean().optional(),
  /** What the Inbox brings in from this mailbox: all mail, or only replies from leads. */
  inboxScope: z.enum(["ALL", "LEADS"]).optional(),
});

/** Which employees may use a company sender (email address or WhatsApp number). */
export const accountAccessSchema = z.object({
  access: z.enum(["ALL", "SELECTED"]),
  allowedUsers: z.array(objectId).max(1000).default([]),
});

export const whatsappAccountSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  phoneNumberId: z.string().trim().regex(/^\d+$/, "Phone number ID is numeric"),
  wabaId: z.string().trim().regex(/^\d+$/, "WhatsApp Business Account ID is numeric"),
  displayPhone: optionalText(40),
  accessToken: z.string().trim().min(20, "Paste the permanent system-user access token"),
  dailyLimit: z.coerce.number().int().min(1).max(100000).default(250),
});

/** Greeting for first-time customers, and an answer for each menu number (1-9) they can reply with. */
export const waAutoReplySchema = z
  .object({
    enabled: z.boolean(),
    greeting: z.string().trim().max(4096, "At most 4096 characters"),
    options: z
      .array(z.object({ key: z.string().regex(/^[1-9]$/), reply: z.string().trim().min(1, "Write the answer, or remove this option").max(4096, "At most 4096 characters") }))
      .max(9)
      .refine((o) => new Set(o.map((x) => x.key)).size === o.length, "Each number can be used once"),
  })
  .refine((v) => !v.enabled || v.greeting, { path: ["greeting"], message: "Write a greeting to turn this on" });

export const emailTemplateSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(120),
  category: optionalText(60),
  subject: z.string().trim().min(1, "Subject is required").max(300),
  html: z.string().min(1, "Body is required").max(200_000),
});

export const templateShareSchema = z.object({ shared: z.boolean() });

export const whatsappTemplateMappingSchema = z.object({
  bodyParams: z.array(z.string().max(200)).max(20),
});

export const sendEmailSchema = z
  .object({
    leadId: objectId,
    accountId: objectId,
    templateId: objectId.optional(),
    subject: z.string().max(300).optional(),
    html: z.string().max(200_000).optional(),
    scheduledAt: z.coerce.date().optional(),
  })
  .refine((v) => v.templateId || (v.subject && v.html), { message: "Choose a template or write a subject and message", path: ["html"] });

export const sendWhatsappSchema = z
  .object({
    leadId: objectId,
    accountId: objectId,
    templateId: objectId.optional(),
    text: z.string().max(4096).optional(),
    scheduledAt: z.coerce.date().optional(),
  })
  .refine((v) => v.templateId || v.text, { message: "Choose an approved template or write a message", path: ["text"] });

/**
 * A message to someone typed in by hand (phone number or email), not picked from the leads list.
 * The recipient becomes a lead (or matches an existing one) so opt-outs and the timeline still apply.
 */
export const manualMessageSchema = z
  .object({
    channel: z.enum(["EMAIL", "WHATSAPP"]),
    to: z.string().trim().min(3, "Enter a phone number or email address").max(200),
    name: optionalText(120),
    accountId: objectId,
    templateId: objectId.optional(),
    text: z.string().max(4096).optional(),
    subject: z.string().max(300).optional(),
    html: z.string().max(200_000).optional(),
    scheduledAt: z.coerce.date().optional(),
  })
  .refine((v) => v.templateId || (v.channel === "WHATSAPP" ? v.text?.trim() : v.subject?.trim() && v.html?.trim()), {
    message: "Choose a template or write your message",
    path: ["text"],
  });

export const followUpSchema = z.object({
  leadId: objectId,
  title: z.string().trim().min(1, "Title is required").max(200),
  notes: optionalText(2000),
  dueAt: z.coerce.date(),
});

/** Roles that can be given from the app. There is only ever one Super Admin, so it can't be assigned. */
export const ASSIGNABLE_ROLES = ["COMPANY_ADMIN", "USER"] as const satisfies readonly (typeof ROLES)[number][];

export const userCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: z.email("Enter a valid email"),
  password: z.string().min(10, "Use at least 10 characters").max(200),
  role: z.enum(ASSIGNABLE_ROLES),
  /** Super Admin only: the company to add the user to. A Company Admin always adds to their own company. */
  company: objectId.optional(),
  features: z.array(z.enum(FEATURES)).max(FEATURES.length),
  credentialMode: z.enum(CREDENTIAL_MODES),
});

const companyAdminSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: z.email("Enter a valid email"),
  password: z.string().min(10, "Use at least 10 characters").max(200),
});

export const companyCreateSchema = z.object({
  name: z.string().trim().min(2, "Company name is required").max(120),
  /** The company's one Company Admin, created with it. */
  admin: companyAdminSchema,
});
export type CompanyCreateInput = z.input<typeof companyCreateSchema>;

export const companyUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  /** false = block the whole company, true = unblock */
  active: z.boolean().optional(),
  /** Make this existing member the Company Admin (the previous admin becomes a User). */
  adminUserId: objectId.optional(),
});

export const userUpdateSchema = z.object({
  role: z.enum(ASSIGNABLE_ROLES).optional(),
  /** false = block, true = unblock */
  active: z.boolean().optional(),
  name: z.string().trim().min(1).max(100).optional(),
  features: z.array(z.enum(FEATURES)).max(FEATURES.length).optional(),
  credentialMode: z.enum(CREDENTIAL_MODES).optional(),
  /** An admin sets a new password for the user (signs them out everywhere). */
  password: z.string().min(10, "Use at least 10 characters").max(200).optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.email("Enter a valid email").max(200),
});

export const resetPasswordSchema = z.object({
  email: z.email("Enter a valid email").max(200),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from the email"),
  password: z.string().min(10, "Use at least 10 characters").max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newPassword: z.string().min(10, "Use at least 10 characters").max(200),
});

export const saveSearchSchema = z.object({ name: z.string().trim().min(1).max(100) });

// ─── Billing ─────────────────────────────────────────────────────────────────

const paise = z.coerce.number().int().min(0).max(1_000_000);
const shortText = (max: number) => z.string().trim().max(max).optional().default("");

/** Super Admin → Billing → Settings. Prices are in paise. */
export const billingSettingsSchema = z.object({
  prices: z.object({ lead_search: paise, lead_added: paise, email_found: paise, password_reset: paise }),
  gstPercent: z.coerce.number().min(0).max(28),
  gstDisplay: z.enum(["gst", "cgst_sgst", "igst"]),
  dueDay: z.coerce.number().int().min(1, "Pick a day from 1 to 28").max(28, "Pick a day from 1 to 28").default(7),
  payLinkDays: z.coerce.number().int().min(1).max(60).default(7),
  invoicePrefix: z.string().trim().min(1, "Enter a prefix").max(12).regex(/^[A-Za-z0-9-]+$/, "Letters, numbers and dashes only"),
  invoiceNote: shortText(500),
  seller: z.object({
    brand: z.string().trim().min(1, "Enter the brand name").max(80),
    legalName: z.string().trim().min(1, "Enter the legal name").max(120),
    address: shortText(300),
    state: shortText(60),
    gstin: z.string().trim().toUpperCase().max(15).regex(/^$|^[0-9A-Z]{15}$/, "A GSTIN has 15 letters and numbers").optional().default(""),
    pan: z.string().trim().toUpperCase().max(10).regex(/^$|^[A-Z]{5}[0-9]{4}[A-Z]$/, "Enter a valid PAN").optional().default(""),
    sac: shortText(10),
    email: z.union([z.literal(""), z.string().trim().email("Enter a valid email")]).optional().default(""),
    phone: shortText(20),
    website: shortText(120),
  }),
});

/** The company's "Billed to" details. */
export const companyBillingSchema = z.object({
  legalName: shortText(120),
  address: shortText(300),
  gstin: z.string().trim().toUpperCase().max(15).regex(/^$|^[0-9A-Z]{15}$/, "A GSTIN has 15 letters and numbers").optional().default(""),
  email: z.union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email")]).optional().default(""),
  phone: shortText(20),
});

export const createInvoiceSchema = z.object({
  company: z.string().regex(/^[a-f\d]{24}$/i, "Pick a company"),
});

export const invoiceActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mark_paid"), method: z.enum(["bank_transfer", "upi", "cash", "cheque", "other"]), reference: shortText(100), note: shortText(300) }),
  z.object({ action: z.literal("void"), note: shortText(300) }),
  z.object({ action: z.literal("resend"), to: z.union([z.literal(""), z.string().trim().email("Enter a valid email")]).optional().default("") }),
]);

export const verifyPaymentSchema = z.object({
  razorpay_order_id: z.string().min(1).max(100),
  razorpay_payment_id: z.string().min(1).max(100),
  razorpay_signature: z.string().min(1).max(200),
});

// ─── Inbox (lead replies) ──────────────────────────────────────────────────
export const inboxUpdateSchema = z
  .object({ read: z.boolean().optional(), starred: z.boolean().optional(), restore: z.literal(true).optional() })
  .refine((v) => v.read !== undefined || v.starred !== undefined || v.restore, "Nothing to change");

export const INBOX_FOLDERS = ["inbox", "starred", "drafts", "sent", "trash"] as const;

export const inboxBulkSchema = z.object({
  kind: z.enum(["in", "out", "draft"]).default("in"),
  ids: z.array(objectId).min(1).max(100),
  action: z.enum(["read", "unread", "star", "unstar", "trash", "restore", "delete_forever"]),
});

const addressList = z.array(z.string().trim().max(320)).max(50).default([]);

/** Inbox mail: a new email, a reply / reply-all / forward of a received (in) or sent (out) one. */
export const inboxSendSchema = z
  .object({
    mode: z.enum(["new", "reply", "reply_all", "forward"]),
    sourceKind: z.enum(["in", "out"]).optional(),
    sourceId: objectId.optional(),
    accountId: objectId.optional(),
    to: addressList,
    cc: addressList,
    bcc: addressList,
    subject: z.string().trim().max(500).default(""),
    html: z.string().max(500_000).default(""),
    /** The saved draft this was written in: removed once sent. */
    draftId: objectId.optional(),
  })
  .refine((v) => v.mode === "new" || (v.sourceKind && v.sourceId), { message: "Pick the message to reply to", path: ["sourceId"] })
  .refine((v) => v.mode === "reply" || v.mode === "reply_all" || v.accountId, { message: "Pick the account to send from", path: ["accountId"] });

/** A compose-window draft, saved as it is written. Addresses aren't checked until it is sent. */
export const mailDraftSchema = z.object({
  mode: z.enum(["new", "reply", "reply_all", "forward"]).default("new"),
  sourceKind: z.enum(["in", "out"]).optional(),
  sourceId: objectId.optional(),
  accountId: objectId.optional(),
  to: addressList,
  cc: addressList,
  bcc: addressList,
  subject: z.string().max(500).default(""),
  html: z.string().max(500_000).default(""),
});
