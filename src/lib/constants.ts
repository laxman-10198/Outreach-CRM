// Shared between client and server. No secrets or server imports here.

export const LEAD_STATUSES = [
  "NEW",
  "CONTACTED",
  "INTERESTED",
  "FOLLOW_UP",
  "MEETING_SCHEDULED",
  "CONVERTED",
  "NOT_INTERESTED",
  "INVALID",
  "DO_NOT_CONTACT",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_META: Record<LeadStatus, { label: string; className: string }> = {
  NEW: { label: "New", className: "bg-sky-50 text-sky-700 ring-sky-200" },
  CONTACTED: { label: "Contacted", className: "bg-indigo-50 text-indigo-700 ring-indigo-200" },
  INTERESTED: { label: "Interested", className: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  FOLLOW_UP: { label: "Follow-up", className: "bg-amber-50 text-amber-700 ring-amber-200" },
  MEETING_SCHEDULED: { label: "Meeting scheduled", className: "bg-violet-50 text-violet-700 ring-violet-200" },
  CONVERTED: { label: "Converted", className: "bg-teal-50 text-teal-700 ring-teal-200" },
  NOT_INTERESTED: { label: "Not interested", className: "bg-slate-100 text-slate-600 ring-slate-200" },
  INVALID: { label: "Invalid", className: "bg-zinc-100 text-zinc-500 ring-zinc-200" },
  DO_NOT_CONTACT: { label: "Do not contact", className: "bg-rose-50 text-rose-700 ring-rose-200" },
};

/**
 * Super Admin (one for the whole platform) → Company Admin (one per company) → User (a company's employees).
 */
export const ROLES = ["SUPER_ADMIN", "COMPANY_ADMIN", "USER"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_RANK: Record<Role, number> = { USER: 1, COMPANY_ADMIN: 2, SUPER_ADMIN: 3 };
export const ROLE_LABEL: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  COMPANY_ADMIN: "Company Admin",
  USER: "User",
};

/**
 * Features a Company Admin can switch on per user. Super Admins and Company Admins always have all of them.
 * Dashboard and Settings are always available.
 */
export const FEATURES = [
  "lead_search",
  "leads",
  "campaigns",
  "email",
  "whatsapp",
  "templates",
  "follow_ups",
  "activity",
  "analytics",
] as const;
export type Feature = (typeof FEATURES)[number];
/** The Super Admin manages every company's leads but doesn't find or add leads themselves. */
export const SUPER_ADMIN_HIDDEN_FEATURES: readonly Feature[] = ["lead_search"];
export const FEATURE_META: Record<Feature, { label: string; description: string }> = {
  lead_search: { label: "Lead Search", description: "Search Google Places and add businesses as leads" },
  leads: { label: "Leads", description: "Manage leads: add, edit, import, export, delete" },
  campaigns: { label: "Campaigns", description: "Create and run bulk email / WhatsApp campaigns" },
  email: { label: "Email", description: "Send one-to-one emails and see email history" },
  whatsapp: { label: "WhatsApp", description: "Send one-to-one WhatsApp messages and see history" },
  templates: { label: "Templates", description: "Create their own email templates (only they and you see them; you can share them with the team)" },
  follow_ups: { label: "Follow-ups", description: "Schedule and complete follow-ups" },
  activity: { label: "Activity", description: "See the activity feed" },
  analytics: { label: "Analytics", description: "See charts and conversion reports" },
};
/** Pre-ticked when a Company Admin adds a new user. */
export const DEFAULT_FEATURES: Feature[] = ["lead_search", "leads", "follow_ups"];

/** Meta's sample template: it can only be sent from Meta's public test number, never from a real business number. */
export const WA_TEST_ONLY_TEMPLATES = ["hello_world"];

export const CHANNELS = ["EMAIL", "WHATSAPP"] as const;
export type Channel = (typeof CHANNELS)[number];

export const CAMPAIGN_STATUSES = ["DRAFT", "SCHEDULED", "RUNNING", "PAUSED", "COMPLETED", "STOPPED"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];
export const CAMPAIGN_STATUS_META: Record<CampaignStatus, string> = {
  DRAFT: "bg-slate-100 text-slate-700",
  SCHEDULED: "bg-sky-100 text-sky-700",
  RUNNING: "bg-emerald-100 text-emerald-700",
  PAUSED: "bg-amber-100 text-amber-700",
  COMPLETED: "bg-teal-100 text-teal-700",
  STOPPED: "bg-rose-100 text-rose-700",
};

export const MESSAGE_STATUSES = [
  "PENDING",
  "PROCESSING",
  "SENT",
  "DELIVERED",
  "READ",
  "FAILED",
  "SKIPPED",
  "CANCELLED",
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export const ACTIVITY_TYPES = [
  "LEAD_CREATED",
  "LEAD_MERGED",
  "LEAD_UPDATED",
  "LEAD_ASSIGNED",
  "STATUS_CHANGED",
  "NOTE_ADDED",
  "EMAIL_SCHEDULED",
  "EMAIL_SENT",
  "EMAIL_DELIVERED",
  "EMAIL_OPENED",
  "EMAIL_FAILED",
  "EMAIL_BOUNCED",
  "WHATSAPP_SCHEDULED",
  "WHATSAPP_SENT",
  "WHATSAPP_DELIVERED",
  "WHATSAPP_READ",
  "WHATSAPP_FAILED",
  "CUSTOMER_REPLIED",
  "OPTED_OUT",
  "FOLLOW_UP_CREATED",
  "FOLLOW_UP_COMPLETED",
  "CAMPAIGN_ADDED",
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const ACTIVITY_LABEL: Record<ActivityType, string> = {
  LEAD_CREATED: "Lead created",
  LEAD_MERGED: "Lead merged",
  LEAD_UPDATED: "Lead updated",
  LEAD_ASSIGNED: "Lead assigned",
  STATUS_CHANGED: "Status changed",
  NOTE_ADDED: "Note added",
  EMAIL_SCHEDULED: "Email scheduled",
  EMAIL_SENT: "Email sent",
  EMAIL_DELIVERED: "Email delivered",
  EMAIL_OPENED: "Email opened",
  EMAIL_FAILED: "Email failed",
  EMAIL_BOUNCED: "Email bounced",
  WHATSAPP_SCHEDULED: "WhatsApp scheduled",
  WHATSAPP_SENT: "WhatsApp sent",
  WHATSAPP_DELIVERED: "WhatsApp delivered",
  WHATSAPP_READ: "WhatsApp read",
  WHATSAPP_FAILED: "WhatsApp failed",
  CUSTOMER_REPLIED: "Customer replied",
  OPTED_OUT: "Opted out",
  FOLLOW_UP_CREATED: "Follow-up created",
  FOLLOW_UP_COMPLETED: "Follow-up completed",
  CAMPAIGN_ADDED: "Added to campaign",
};

/** Lead Search categories → Google Places (New) primary types. */
export const PLACE_CATEGORIES: { label: string; type: string }[] = [
  { label: "Restaurant", type: "restaurant" },
  { label: "Cafe", type: "cafe" },
  { label: "Bar", type: "bar" },
  { label: "Bakery", type: "bakery" },
  { label: "Hotel", type: "hotel" },
  { label: "Gym", type: "gym" },
  { label: "Beauty Salon", type: "beauty_salon" },
  { label: "Hair Salon", type: "hair_salon" },
  { label: "Spa", type: "spa" },
  { label: "Dentist", type: "dentist" },
  { label: "Doctor", type: "doctor" },
  { label: "Hospital", type: "hospital" },
  { label: "Pharmacy", type: "pharmacy" },
  { label: "Real Estate Agency", type: "real_estate_agency" },
  { label: "Lawyer", type: "lawyer" },
  { label: "Accounting", type: "accounting" },
  { label: "Car Dealer", type: "car_dealer" },
  { label: "Car Repair", type: "car_repair" },
  { label: "Clothing Store", type: "clothing_store" },
  { label: "Electronics Store", type: "electronics_store" },
  { label: "Furniture Store", type: "furniture_store" },
  { label: "Supermarket", type: "supermarket" },
  { label: "School", type: "school" },
  { label: "Travel Agency", type: "travel_agency" },
];

export const RADIUS_OPTIONS_KM = [1, 2, 5, 10, 15, 25, 50] as const;

export const TEMPLATE_VARIABLES = [
  { key: "name", label: "Name (contact, else business)" },
  { key: "company", label: "Company (business name)" },
  { key: "employee_name", label: "Employee name (lead owner)" },
  { key: "business_name", label: "Business name" },
  { key: "category", label: "Category" },
  { key: "city", label: "City" },
  { key: "country", label: "Country" },
  { key: "website", label: "Website" },
  { key: "phone", label: "Phone" },
  { key: "contact_name", label: "Contact name" },
  { key: "sender_name", label: "Sender name" },
  { key: "sender_email", label: "Sender email" },
  { key: "unsubscribe_url", label: "Unsubscribe link (email only)" },
] as const;

// ─── Keys & Credentials ────────────────────────────────────────────────────

/** Set per user by their Company Admin: work with the company's keys & senders, or bring their own. */
export const CREDENTIAL_MODES = ["SHARED", "OWN"] as const;
export type CredentialMode = (typeof CREDENTIAL_MODES)[number];
export const CREDENTIAL_MODE_META: Record<CredentialMode, { label: string; description: string }> = {
  SHARED: { label: "Company's keys", description: "Uses the keys and sender accounts the company set up. They can still add their own as a fallback." },
  OWN: { label: "Their own keys", description: "Must add their own keys and senders under Keys & Credentials before those services work." },
};

export const CREDENTIAL_SCOPES = ["PLATFORM", "COMPANY", "USER"] as const;
export type CredentialScope = (typeof CREDENTIAL_SCOPES)[number];

export const CREDENTIAL_PROVIDERS = ["google_places", "system_smtp", "msg91_email", "razorpay", "google_oauth", "whatsapp_webhook", "email_webhook"] as const;
export type CredentialProvider = (typeof CREDENTIAL_PROVIDERS)[number];

export type CredentialField = { key: string; label: string; secret: boolean; placeholder?: string; optional?: boolean; hint?: string };

/** Step-by-step "How to get these keys" shown under each key on Keys & Credentials. */
export type SetupGuide = { steps: string[]; link?: string; linkLabel?: string; note?: string };

export const CREDENTIAL_META: Record<
  CredentialProvider,
  {
    label: string;
    description: string;
    fields: CredentialField[];
    /** Feature that needs this key (users only see keys for features they have). */
    feature?: Feature;
    /**
     * PLATFORM: a system service the Super Admin sets once for everyone (e.g. Google Maps / Places).
     * COMPANY: each company sets its own (Gmail, WhatsApp, email) — there is no platform fallback.
     */
    level: "PLATFORM" | "COMPANY";
    /** COMPANY keys only the Company Admin sets (users can't add their own), e.g. webhook secrets. */
    companyAdminOnly?: boolean;
    helpUrl?: string;
    guide?: SetupGuide;
  }
> = {
  google_places: {
    label: "Google Places API",
    description: "Lead Search for every company: business search, location autocomplete and photos. Companies don't set this up — the platform provides it.",
    fields: [{ key: "apiKey", label: "API key", secret: true, placeholder: "AIza…" }],
    feature: "lead_search",
    level: "PLATFORM",
    helpUrl: "https://console.cloud.google.com/google/maps-apis/credentials",
    guide: {
      steps: [
        "Open Google Cloud Console and create a project (or pick an existing one) from the project menu at the top.",
        "Go to Billing and link a billing account to the project. Google needs this even inside the free monthly credit.",
        "Go to APIs & Services → Library. Search for “Places API (New)” and click Enable. Also enable “Geocoding API” so a dropped pin shows its place name.",
        "Go to APIs & Services → Credentials → Create credentials → API key. Copy the key (it starts with AIza).",
        "Click the new key to restrict it: under API restrictions choose “Restrict key” and tick Places API (New) and Geocoding API. Under Application restrictions choose “IP addresses” and add your server's public IP.",
        "Paste the key below and click Save platform key. Lead Search starts working for every company straight away.",
      ],
      link: "https://console.cloud.google.com/apis/library/places.googleapis.com",
      linkLabel: "Open Places API (New) in Google Cloud",
      note: "Use “Places API (New)”, not the older “Places API”, or searches fail with “API not enabled”.",
    },
  },
  system_smtp: {
    label: "System email (SMTP): password reset & invoices",
    description:
      "Sends password-reset codes and monthly invoices from your own mailbox (GoDaddy / Titan, Google Workspace, Zoho…). Used instead of MSG91 when set up. We test the connection before saving.",
    fields: [
      { key: "host", label: "SMTP host", secret: false, placeholder: "smtp.titan.email", hint: "Titan / GoDaddy Professional Email (Titan): smtp.titan.email. Older GoDaddy email: smtpout.secureserver.net." },
      { key: "port", label: "Port", secret: false, placeholder: "465", hint: "465 (SSL) is recommended. 587 also works (STARTTLS)." },
      { key: "username", label: "Username (full email address)", secret: false, placeholder: "no-reply@yourdomain.com" },
      { key: "password", label: "Mailbox password", secret: true },
      { key: "fromEmail", label: "From address", secret: false, optional: true, placeholder: "Same as the username", hint: "Leave empty to send from the username. Most providers only allow the mailbox's own address." },
      { key: "fromName", label: "From name", secret: false, optional: true, placeholder: "Laximo Lead Generation" },
    ],
    level: "PLATFORM",
    helpUrl: "https://support.titan.email/hc/en-us/articles/900000215446",
    guide: {
      steps: [
        "Create (or pick) a mailbox to send from, e.g. no-reply@yourdomain.com, in GoDaddy → My Products → Email & Office. Note its password (use Reset password there if you don't know it).",
        "Check which email you have: if your domain's MX records point to titan.email (mx1.titan.email), use host smtp.titan.email. If they point to secureserver.net, use smtpout.secureserver.net.",
        "Enter the host, port 465, the full email address as the username and the mailbox password below, and click Save platform key. We sign in to the mailbox to check the details before saving.",
        "Test it: sign out, click “Forgot password?” on the sign-in page and enter your email. The code should arrive within a minute (check spam the first time).",
      ],
      link: "https://support.titan.email/hc/en-us/articles/900000215446",
      linkLabel: "Titan SMTP settings",
      note: "Titan and GoDaddy limit how many emails a mailbox sends per day (a few hundred). That's plenty for password resets and monthly invoices; use your company sender accounts for campaigns.",
    },
  },
  msg91_email: {
    label: "MSG91 Email (password reset)",
    description: "Sends the password-reset code when someone clicks “Forgot password?” on the sign-in page. Works with the same MSG91 email template as Laximo Pathshala.",
    fields: [
      { key: "authKey", label: "Auth key", secret: true },
      { key: "domain", label: "Email domain", secret: false, placeholder: "mail.laximotechsolutions.com", hint: "The sending domain verified in MSG91 → Email → Domains." },
      { key: "fromEmail", label: "From address", secret: false, placeholder: "no-reply@mail.laximotechsolutions.com", hint: "Must be on the email domain above." },
      { key: "fromName", label: "From name", secret: false, placeholder: "Laximo Lead CRM", optional: true },
      { key: "otpTemplateId", label: "Email OTP template ID", secret: false, placeholder: "laximo_otp_mail", hint: "Template variables: otp, expiry, purpose, company_name, name." },
      {
        key: "invoiceTemplateId",
        label: "Invoice email template ID",
        secret: false,
        optional: true,
        placeholder: "laximo_crm_invoice",
        hint: "Bills, reminders, overdue notices and receipts, with the PDF attached. Variables: name, subject_line, message, button_text, link, link_expiry, invoice_number, amount, period, date, due_date, status, company_name.",
      },
    ],
    level: "PLATFORM",
    helpUrl: "https://control.msg91.com/app/email/templates",
    guide: {
      steps: [
        "Sign in to MSG91 (control.msg91.com). You can use the same account as Laximo Pathshala.",
        "Go to Email → Domains and add your sending domain (e.g. mail.laximotechsolutions.com). Add the DNS records MSG91 shows at your DNS provider and wait until the domain shows Verified.",
        "Go to Email → Templates → Create template. Put {{otp}} where the code goes; you can also use {{name}}, {{expiry}} (minutes), {{purpose}} and {{company_name}}. Save it and copy the template ID (its slug, e.g. laximo_otp_mail). The template Laximo Pathshala uses for OTP emails works as-is.",
        "Click your name (top right) → Authkey and copy an auth key, or create one. Under IP Security, allow this server's public IP or MSG91 will reject the request.",
        "Paste the auth key, domain, from address, an optional from name and the template ID below, and click Save platform key.",
        "Test it: sign out, click “Forgot password?” on the sign-in page and enter your email. The code should arrive within a minute.",
      ],
      link: "https://control.msg91.com/app/email/templates",
      linkLabel: "Open MSG91 email templates",
      note: "Until this is set up, “Forgot password?” tells people to ask their Company Admin (or the Super Admin) to reset their password.",
    },
  },
  razorpay: {
    label: "Razorpay (bill payments)",
    description: "Companies pay their monthly bill online through Razorpay. Payments are confirmed on the server with Razorpay's signature.",
    fields: [
      { key: "keyId", label: "Key ID", secret: false, placeholder: "rzp_live_…" },
      { key: "keySecret", label: "Key secret", secret: true },
      { key: "webhookSecret", label: "Webhook secret", secret: true, optional: true, hint: "Recommended: marks a bill paid even if the payer closes the window too early." },
    ],
    level: "PLATFORM",
    helpUrl: "https://dashboard.razorpay.com/app/website-app-settings/api-keys",
    guide: {
      steps: [
        "Sign in to the Razorpay Dashboard (dashboard.razorpay.com). Finish KYC so live payments are enabled; you can use Test mode meanwhile.",
        "Choose Live or Test mode at the top. Go to Account & Settings → API Keys → Generate key.",
        "Copy the Key ID (starts with rzp_live_ or rzp_test_) and the Key secret. The secret is shown only once.",
        "For the webhook: go to Account & Settings → Webhooks → Add new webhook. Webhook URL: this site's address + /api/webhooks/razorpay (e.g. https://lead.laximotechsolutions.com/api/webhooks/razorpay). Choose a secret, tick the event payment.captured, and save.",
        "Paste the Key ID, Key secret and webhook secret below and click Save platform key. Company Admins can now click Pay now on their bills.",
      ],
      link: "https://dashboard.razorpay.com/app/website-app-settings/api-keys",
      linkLabel: "Open Razorpay API keys",
      note: "Test keys (rzp_test_) let you try a payment with Razorpay's test cards without moving real money.",
    },
  },
  google_oauth: {
    label: "Google OAuth client (Gmail)",
    description: "Lets your company connect Gmail inboxes as email senders.",
    fields: [
      { key: "clientId", label: "Client ID", secret: false, placeholder: "1234…apps.googleusercontent.com" },
      { key: "clientSecret", label: "Client secret", secret: true, placeholder: "GOCSPX-…" },
    ],
    feature: "email",
    level: "COMPANY",
    helpUrl: "https://console.cloud.google.com/apis/credentials",
    guide: {
      steps: [
        "Open Google Cloud Console with your company's Google account and create a project for the CRM (or pick an existing one).",
        "Go to APIs & Services → Library, search for “Gmail API” and click Enable.",
        "Go to Google Auth Platform → Branding (OAuth consent screen). Enter an app name and support email. Under Audience pick “Internal” if all your senders are in your Google Workspace, otherwise “External”.",
        "Under Data access, add the scope …/auth/gmail.send (and …/auth/gmail.metadata if reply tracking is on). For “External” apps still in Testing, add each Gmail address you'll connect under Audience → Test users.",
        "Go to Clients → Create client → Application type “Web application”. Under Authorised redirect URIs, add the Google OAuth redirect URI from “URLs to register” at the bottom of this page.",
        "Click Create, copy the Client ID and Client secret, paste them below and save.",
        "Open the Email page and click Connect Gmail for each inbox you want to send from.",
      ],
      link: "https://console.cloud.google.com/auth/clients",
      linkLabel: "Open Google Auth Platform → Clients",
      note: "Only needed for Gmail inboxes. Sending from your own domain over SMTP doesn't need it.",
    },
  },
  whatsapp_webhook: {
    label: "WhatsApp webhook",
    description:
      "One webhook for the whole platform: Meta's delivery, read and reply callbacks for every company's WhatsApp numbers. All numbers must belong to this Meta app.",
    fields: [
      { key: "appSecret", label: "Meta app secret", secret: true, optional: true, hint: "Needed to receive messages and read receipts." },
      { key: "verifyToken", label: "Verify token", secret: true, placeholder: "Click Generate token, or type 32+ random characters" },
    ],
    level: "PLATFORM",
    guide: {
      steps: [
        "Open Meta for Developers → My Apps and pick the Business app that has WhatsApp added (every company's numbers must belong to it).",
        "Go to App settings → Basic. Next to App secret click Show, then copy it into “Meta app secret” below and save.",
        "Click Generate token. A new 32-character verify token is saved right away; copy it.",
        "In the app go to WhatsApp → Configuration → Webhook → Edit. Paste the Callback URL shown on this card, paste the verify token, then click Verify and save.",
        "Under Webhook fields, click Manage and subscribe to “messages”. Delivery, read receipts and replies now show up in the CRM.",
      ],
      link: "https://developers.facebook.com/apps/",
      linkLabel: "Open Meta for Developers",
      note: "Generating a new token stops the old one at once: paste the new token in Meta and click Verify and save again. Sending works without the webhook; you just won't see delivered, read or reply updates.",
    },
  },
  email_webhook: {
    label: "Email events webhook",
    description: "Signs delivered / bounced / complaint events from your company's email provider.",
    fields: [{ key: "secret", label: "Signing secret", secret: true }],
    level: "COMPANY",
    companyAdminOnly: true,
    guide: {
      steps: [
        "Create a long random signing secret (at least 32 characters, e.g. from a password manager), paste it below and save.",
        "In your email provider, turn on delivery events: Amazon SES (via SNS), SendGrid Event Webhook, Mailgun Webhooks or Postmark Webhooks.",
        "Send those events through a small relay (a serverless function works) that converts each one to JSON like {\"events\":[{\"providerMessageId\":\"…\",\"event\":\"delivered\"}]}. Event can be delivered, bounced, complained, opened or replied.",
        "The relay signs the exact request body with HMAC-SHA256 using this secret and sends it in the header X-Signature: sha256=<hex>.",
        "The relay POSTs to the Email events webhook URL from “URLs to register” at the bottom of this page.",
      ],
      note: "Optional and for advanced setups. Gmail and SMTP sending, open tracking and unsubscribes work without it.",
    },
  },
};

/** "How to add" guides for sender accounts (shown on Keys & Credentials under Sender accounts). */
export const SENDER_GUIDES: { id: string; title: string; guide: SetupGuide }[] = [
  {
    id: "smtp",
    title: "Email from your own domain (SMTP)",
    guide: {
      steps: [
        "Open the Email page and click “Custom domain (SMTP)”.",
        "Google Workspace: host smtp.gmail.com, port 465, SSL on. Username is the full email address; the password is an App Password (turn on 2-Step Verification, then create one at myaccount.google.com/apppasswords).",
        "Microsoft 365 / Outlook: host smtp.office365.com, port 587, SSL off (STARTTLS). Your admin must enable “Authenticated SMTP” for the mailbox in the Microsoft 365 admin centre.",
        "Zoho Mail: host smtp.zoho.com (smtp.zoho.in for Indian accounts), port 465, SSL on. Use an app-specific password if 2FA is on.",
        "Hostinger / GoDaddy / cPanel email: use the SMTP host and port shown in your hosting panel's email settings (often port 465 with SSL), with the mailbox address and its password.",
        "Set a daily limit at or below your provider's (Google Workspace ≈ 2,000/day) and save. The CRM sends a test login before saving, so a wrong password is caught straight away.",
      ],
      note: "For best delivery, make sure your domain has SPF, DKIM and DMARC records set up with your email provider.",
    },
  },
  {
    id: "gmail",
    title: "Gmail inbox",
    guide: {
      steps: [
        "Your Company Admin first adds the Google OAuth client (Gmail) above.",
        "Open the Email page and click Connect Gmail.",
        "Sign in with the Gmail or Google Workspace address you want to send from and allow “Send email on your behalf”.",
        "You're returned to the Email page with the inbox connected. Repeat for more inboxes.",
      ],
      note: "Personal Gmail sends about 500 emails a day; Google Workspace about 2,000.",
    },
  },
  {
    id: "whatsapp",
    title: "WhatsApp Business number",
    guide: {
      steps: [
        "In Meta Business Suite (business.facebook.com), make sure your business is verified and a WhatsApp Business Account exists. The number must not be in use on the WhatsApp phone app.",
        "In Meta for Developers, open your Business app → WhatsApp → API Setup. Add and verify your phone number, then copy its Phone number ID and the WhatsApp Business Account ID.",
        "In Business Settings → Users → System users, add a system user (Admin), click Assign assets and give it your app and WhatsApp account with full control.",
        "Click Generate new token, pick your app, set expiry to Never, and tick whatsapp_business_messaging and whatsapp_business_management. Copy the token.",
        "Open the WhatsApp page → Add number, paste the Phone number ID, WhatsApp Business Account ID and token, and save. The CRM checks the number with Meta before saving.",
        "Create message templates in WhatsApp Manager, wait for Meta's approval, then click “Sync templates” on the WhatsApp page.",
      ],
      note: "Business-initiated messages must use an approved template. Free-text replies are allowed within 24 hours of the customer's last message.",
    },
  },
];

/** What companies are billed for (postpaid, invoiced monthly). Prices are set by the Super Admin under Billing. */
export const BILLABLE_KINDS = ["lead_search", "lead_added", "email_found", "password_reset"] as const;
export type BillableKind = (typeof BILLABLE_KINDS)[number];
export const BILLABLE_META: Record<BillableKind, { label: string; unit: string; defaultPaise: number }> = {
  lead_search: { label: "Lead Search", unit: "search", defaultPaise: 200 },
  lead_added: { label: "Leads added", unit: "lead", defaultPaise: 10 },
  email_found: { label: "Emails found for leads", unit: "email", defaultPaise: 10 },
  password_reset: { label: "Password reset emails", unit: "email", defaultPaise: 100 },
};
export const INVOICE_STATUSES = ["UNPAID", "PAID", "VOID"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

// ─── WhatsApp inbox ────────────────────────────────────────────────────────

/** Inbox folders. "mine" = assigned to me; "unassigned" = nobody owns the chat yet. */
export const WA_INBOX_VIEWS = ["all", "unread", "archived"] as const;
export type WaInboxView = (typeof WA_INBOX_VIEWS)[number];

export const WA_MESSAGE_TYPES = [
  "text",
  "template",
  "image",
  "document",
  "audio",
  "video",
  "sticker",
  "location",
  "contacts",
  "interactive",
  "button",
  "reaction",
  "note",
  "unsupported",
] as const;
export type WaMessageType = (typeof WA_MESSAGE_TYPES)[number];

/** Outbound delivery states (inbound messages are always RECEIVED). */
export const WA_MESSAGE_STATUSES = ["PENDING", "SENT", "DELIVERED", "READ", "FAILED", "RECEIVED"] as const;
export type WaMessageStatus = (typeof WA_MESSAGE_STATUSES)[number];

/** Attachments sent from the inbox: Cloud API media limits (https://developers.facebook.com/docs/whatsapp/cloud-api/reference/media). */
export const WA_MEDIA_RULES: Record<"image" | "document" | "audio" | "video", { mimes: string[]; maxBytes: number }> = {
  image: { mimes: ["image/jpeg", "image/png"], maxBytes: 5 * 1024 * 1024 },
  video: { mimes: ["video/mp4", "video/3gpp"], maxBytes: 16 * 1024 * 1024 },
  audio: { mimes: ["audio/aac", "audio/mp4", "audio/mpeg", "audio/amr", "audio/ogg"], maxBytes: 16 * 1024 * 1024 },
  document: {
    mimes: [
      "application/pdf",
      "text/plain",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ],
    maxBytes: 16 * 1024 * 1024,
  },
};

export const NOTIFICATION_TYPES = ["LEAD_ASSIGNED", "CONVERSATION_ASSIGNED", "WHATSAPP_MESSAGE", "NUMBER_ASSIGNED"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
