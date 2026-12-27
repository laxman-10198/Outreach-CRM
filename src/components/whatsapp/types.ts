import type { LeadStatus, WaMessageStatus, WaMessageType } from "@/lib/constants";

export type ConversationRow = {
  id: string;
  waId: string;
  profileName: string | null;
  name: string;
  lead: { id: string; name: string; status: LeadStatus } | null;
  assignee: { id: string; name: string } | null;
  account: { id: string; name: string; displayPhone: string | null } | null;
  status: "OPEN" | "ARCHIVED";
  unreadCount: number;
  lastMessageAt: string | null;
  lastMessagePreview: string;
  lastDirection: "IN" | "OUT" | null;
  windowOpen: boolean;
  windowExpiresAt: string | null;
  canReply: boolean;
};

/** `account`: the number being shown (admins switch numbers). `canReply`: false for the Super Admin (read only). */
export type ConversationList = { items: ConversationRow[]; total: number; unread: number; page: number; pageSize: number; account: string | null; canReply: boolean };

export type ChatMessage = {
  id: string;
  direction: "IN" | "OUT" | "NOTE";
  type: WaMessageType;
  text: string | null;
  media: { mimeType: string | null; filename: string | null; caption: string | null } | null;
  location: { latitude?: number; longitude?: number; name?: string; address?: string } | null;
  reaction: string | null;
  template: { name: string; language: string } | null;
  quote: { text: string; direction: string } | null;
  providerMessageId: string | null;
  status: WaMessageStatus;
  error: string | null;
  at: string;
  sentBy: string | null;
};

export type ConversationDetail = {
  conversation: ConversationRow;
  lead: { id: string; name: string; status: LeadStatus; email: string | null; phone: string | null; city: string | null } | null;
  consent: { optedOut: boolean; optInAt: string | null; optInSource: string | null };
  hasMore: boolean;
  messages: ChatMessage[];
};

export type Employee = { _id: string; name: string; role: string; active: boolean };
