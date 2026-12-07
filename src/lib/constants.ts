// Shared between client and server. No secrets or server imports here.

export const LEAD_STATUSES = [
  "NEW",
  "CONTACTED",
  "INTERESTED",
  "FOLLOW_UP",
  "CONVERTED",
  "NOT_INTERESTED",
  "DO_NOT_CONTACT",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_META: Record<LeadStatus, { label: string; className: string }> = {
  NEW: { label: "New", className: "bg-sky-50 text-sky-700 ring-sky-200" },
  CONTACTED: { label: "Contacted", className: "bg-indigo-50 text-indigo-700 ring-indigo-200" },
  INTERESTED: { label: "Interested", className: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  FOLLOW_UP: { label: "Follow-up", className: "bg-amber-50 text-amber-700 ring-amber-200" },
  CONVERTED: { label: "Converted", className: "bg-teal-50 text-teal-700 ring-teal-200" },
  NOT_INTERESTED: { label: "Not interested", className: "bg-slate-100 text-slate-600 ring-slate-200" },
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
  templates: { label: "Templates", description: "Create and edit message templates" },
  follow_ups: { label: "Follow-ups", description: "Schedule and complete follow-ups" },
  activity: { label: "Activity", description: "See the activity feed" },
  analytics: { label: "Analytics", description: "See charts and conversion reports" },
};
/** Pre-ticked when a Company Admin adds a new user. */
export const DEFAULT_FEATURES: Feature[] = ["lead_search", "leads", "follow_ups"];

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

export const CREDENTIAL_PROVIDERS = ["google_places", "google_oauth", "whatsapp_webhook", "email_webhook"] as const;
export type CredentialProvider = (typeof CREDENTIAL_PROVIDERS)[number];

export type CredentialField = { key: string; label: string; secret: boolean; placeholder?: string };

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
  }
> = {
  google_places: {
    label: "Google Places API",
    description: "Lead Search for every company: business search, location autocomplete and photos. Companies don't set this up — the platform provides it.",
    fields: [{ key: "apiKey", label: "API key", secret: true, placeholder: "AIza…" }],
    feature: "lead_search",
    level: "PLATFORM",
    helpUrl: "https://console.cloud.google.com/google/maps-apis/credentials",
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
  },
  whatsapp_webhook: {
    label: "WhatsApp webhook",
    description: "Verifies Meta's delivery, read and reply callbacks for your company's WhatsApp numbers.",
    fields: [
      { key: "appSecret", label: "Meta app secret", secret: true },
      { key: "verifyToken", label: "Verify token", secret: true, placeholder: "Any random string — paste the same in Meta" },
    ],
    level: "COMPANY",
    companyAdminOnly: true,
  },
  email_webhook: {
    label: "Email events webhook",
    description: "Signs delivered / bounced / complaint events from your company's email provider.",
    fields: [{ key: "secret", label: "Signing secret", secret: true }],
    level: "COMPANY",
    companyAdminOnly: true,
  },
};
