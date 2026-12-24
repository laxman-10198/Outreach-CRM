import type { ActivityType, CampaignStatus, Channel, CredentialMode, CredentialProvider, Feature, LeadStatus, MessageStatus, Role } from "./constants";

export type Paginated<T> = { items: T[]; total: number; page: number; pageSize: number };

export type PlaceResult = {
  placeId: string;
  name: string;
  category?: string;
  primaryType?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  countryCode?: string;
  postalCode?: string;
  lat?: number;
  lng?: number;
  phone?: string;
  internationalPhone?: string;
  website?: string;
  email?: string;
  rating?: number;
  reviewCount?: number;
  priceLevel?: string;
  googleMapsUrl?: string;
  photoName?: string;
  businessStatus?: string;
  serviceOptions?: { dineIn?: boolean; takeout?: boolean; delivery?: boolean; curbsidePickup?: boolean };
  distanceKm?: number;
  score: number;
  /** Set when this business already exists in the CRM. */
  existingLeadId?: string | null;
};

/** Extra Google details for a place (loaded when its card is opened). */
export type PlaceDetails = {
  placeId: string;
  openNow?: boolean;
  hours: string[];
  photos: { name: string; author?: string }[];
  summary?: string;
  reviews: { author: string; rating?: number; text?: string; when?: string }[];
  types: string[];
  businessStatus?: string;
};

export type SearchResponse = {
  searchId: string;
  results: PlaceResult[];
  nextPageToken?: string;
  center: { lat: number; lng: number };
};

export type LocationSuggestion = { placeId: string; main: string; secondary?: string };

export type LeadRow = {
  _id: string;
  name: string;
  category?: string;
  city?: string;
  state?: string;
  country?: string;
  phone?: string;
  email?: string;
  website?: string;
  rating?: number;
  reviewCount?: number;
  photoName?: string;
  status: LeadStatus;
  score: number;
  tags?: string[];
  lastContactedAt?: string;
  createdAt: string;
  owner?: { _id: string; name: string; company?: { _id: string; name: string } | null } | null;
};

export type ActivityItem = {
  _id: string;
  type: ActivityType;
  title: string;
  description?: string;
  channel?: Channel;
  createdAt: string;
  user?: { _id: string; name: string } | null;
  lead?: { _id: string; name: string } | null;
};

export type CampaignStats = {
  total: number;
  sent: number;
  pending: number;
  delivered: number;
  read: number;
  opened: number;
  failed: number;
  skipped: number;
  cancelled: number;
  replies: number;
  converted: number;
};

export type CampaignRow = {
  _id: string;
  name: string;
  channel: Channel;
  status: CampaignStatus;
  sendingMode: "SEQUENTIAL" | "BATCH";
  intervalSeconds: number;
  batchSize: number;
  startAt?: string;
  startedAt?: string;
  completedAt?: string;
  nextRunAt?: string;
  throttledUntil?: string;
  lastError?: string;
  totalRecipients: number;
  createdAt: string;
  template?: { _id: string; name: string } | null;
  emailAccount?: { _id: string; email: string } | null;
  whatsappAccount?: { _id: string; name: string; displayPhone?: string } | null;
  stats: CampaignStats;
};

export type MessageRow = {
  _id: string;
  channel: Channel;
  kind: "CAMPAIGN" | "DIRECT";
  status: MessageStatus;
  to?: string;
  subject?: string;
  error?: string;
  attempts: number;
  sentAt?: string;
  deliveredAt?: string;
  readAt?: string;
  openedAt?: string;
  repliedAt?: string;
  scheduledAt?: string;
  createdAt: string;
  lead?: { _id: string; name: string } | null;
  campaign?: { _id: string; name: string } | null;
};

export type EmailAccountRow = {
  _id: string;
  type: "GMAIL" | "SMTP";
  email: string;
  displayName?: string;
  dailyLimit: number;
  active: boolean;
  status: "CONNECTED" | "ERROR";
  lastError?: string;
  sentToday?: number;
  /** Reading lead replies into the Inbox. */
  inbox?: { enabled?: boolean; scope?: "ALL" | "LEADS"; lastSyncAt?: string; error?: string };
  /** Added by a Super Admin (shared with users on "Super Admin's keys"). */
  shared?: boolean;
  mine?: boolean;
  canManage?: boolean;
  /** A sender the Company Admin added: they choose which employees may use it. */
  shareable?: boolean;
  company?: string | null;
  /** Only for those who manage it. */
  access?: "ALL" | "SELECTED";
  allowedUsers?: string[];
};

/** Automatic WhatsApp replies for one number: a greeting for first-time customers and an answer per menu number. */
export type WaAutoReply = { enabled: boolean; greeting?: string | null; options?: { key: string; reply: string }[] };

export type WhatsappAccountRow = {
  _id: string;
  /** Employees only see their own assigned number: always true for them. */
  assignedToMe?: boolean;
  /** Admins only: employees who send from this number. */
  employees?: { id: string; name: string }[];
  name: string;
  phoneNumberId: string;
  wabaId: string;
  displayPhone?: string;
  dailyLimit: number;
  active: boolean;
  status: "CONNECTED" | "ERROR";
  lastError?: string;
  sentToday?: number;
  /** Added by a Super Admin (shared with users on "Super Admin's keys"). */
  shared?: boolean;
  mine?: boolean;
  canManage?: boolean;
  /** A sender the Company Admin added: they choose which employees may use it. */
  shareable?: boolean;
  company?: string | null;
  autoReply?: WaAutoReply;
};

export type TemplateRow = {
  _id: string;
  /** A platform template from the Super Admin (read-only for companies). */
  platform?: boolean;
  /** An employee's own template (null = shared with the team). */
  owner?: { _id: string; name: string } | null;
  personal?: boolean;
  mine?: boolean;
  canEdit?: boolean;
  name: string;
  channel: Channel;
  category?: string;
  subject?: string;
  html?: string;
  text?: string;
  waName?: string;
  waLanguage?: string;
  waStatus?: string;
  waCategory?: string;
  bodyParams?: string[];
  waBodyText?: string;
  updatedAt: string;
};

export type Me = {
  id: string;
  name: string;
  email: string;
  role: Role;
  features: Feature[];
  credentialMode: CredentialMode;
  company: string | null;
  companyName: string | null;
  companyAdminId: string | null;
};

export type CompanyRow = {
  _id: string;
  name: string;
  active: boolean;
  blockedAt?: string;
  createdAt: string;
  admin: { _id: string; name: string; email: string; active: boolean } | null;
  users: number;
  activeUsers: number;
  stats: { leads: number; campaigns: number; messagesSent: number };
};

export type UserRow = {
  _id: string;
  name: string;
  email: string;
  role: Role;
  features: Feature[];
  credentialMode?: CredentialMode;
  company?: { _id: string; name: string; active: boolean } | null;
  active: boolean;
  blockedAt?: string;
  lastLoginAt?: string;
  createdAt: string;
  stats: { leads: number; leadsThisWeek: number; campaigns: number; messagesSent: number };
};

export type CredentialStatusRow = {
  provider: CredentialProvider;
  platform: { set: boolean; hints?: Record<string, string>; updatedAt?: string };
  /** The company's key (hints only for the Company Admin). */
  company: { set: boolean; hints?: Record<string, string>; updatedAt?: string };
  mine: { set: boolean; hints?: Record<string, string>; updatedAt?: string };
  /** A legacy value exists in the server's .env file. */
  env: boolean;
  /** Which key requests use right now, or null when the service can't be used. */
  active: "platform" | "env" | "company" | "user" | null;
};
