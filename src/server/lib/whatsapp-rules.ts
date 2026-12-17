import { WA_MEDIA_RULES, type WaMessageType } from "@/lib/constants";

/**
 * Pure WhatsApp rules (no DB, no network) so they can be unit-tested:
 * the 24-hour customer-service window, parsing inbound webhook messages, media checks and round-robin.
 */

export const WA_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Free-form messages are allowed only within 24h of the customer's last message; otherwise a template is required. */
export function windowState(lastInboundAt: Date | string | null | undefined, now = Date.now()) {
  const last = lastInboundAt ? new Date(lastInboundAt).getTime() : 0;
  const expiresAt = last ? last + WA_WINDOW_MS : 0;
  return { open: last > 0 && now < expiresAt, expiresAt: expiresAt ? new Date(expiresAt) : null };
}

/** A message as Meta delivers it in `entry[].changes[].value.messages[]` (fields we use). */
export type InboundWebhookMessage = {
  from: string;
  id: string;
  timestamp?: string;
  type: string;
  context?: { id?: string; from?: string };
  text?: { body?: string };
  button?: { text?: string; payload?: string };
  interactive?: { type?: string; button_reply?: { title?: string }; list_reply?: { title?: string; description?: string } };
  image?: { id: string; mime_type?: string; sha256?: string; caption?: string };
  video?: { id: string; mime_type?: string; sha256?: string; caption?: string };
  audio?: { id: string; mime_type?: string; sha256?: string; voice?: boolean };
  document?: { id: string; mime_type?: string; sha256?: string; caption?: string; filename?: string };
  sticker?: { id: string; mime_type?: string; sha256?: string; animated?: boolean };
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
  reaction?: { message_id?: string; emoji?: string };
  contacts?: { name?: { formatted_name?: string }; phones?: { phone?: string }[] }[];
  errors?: { code?: number; title?: string; message?: string }[];
};

export type ParsedInbound = {
  type: WaMessageType;
  text?: string;
  media?: { id: string; mimeType?: string; filename?: string; sha256?: string; caption?: string };
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
  reaction?: string;
  contextId?: string;
  /** One line for chat lists and notifications. */
  preview: string;
};

const MEDIA_TYPES = ["image", "video", "audio", "document", "sticker"] as const;
const MEDIA_LABEL: Record<(typeof MEDIA_TYPES)[number], string> = {
  image: "📷 Photo",
  video: "🎥 Video",
  audio: "🎤 Audio",
  document: "📄 Document",
  sticker: "Sticker",
};

export function parseInbound(m: InboundWebhookMessage): ParsedInbound {
  const contextId = m.context?.id;
  switch (m.type) {
    case "text":
      return { type: "text", text: m.text?.body ?? "", contextId, preview: m.text?.body ?? "" };
    case "button":
      return { type: "button", text: m.button?.text ?? m.button?.payload ?? "", contextId, preview: m.button?.text ?? "" };
    case "interactive": {
      const t = m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "";
      return { type: "interactive", text: t, contextId, preview: t };
    }
    case "location": {
      const l = m.location ?? {};
      const label = l.name ?? l.address ?? `${l.latitude ?? "?"}, ${l.longitude ?? "?"}`;
      return { type: "location", location: l, contextId, preview: `📍 ${label}` };
    }
    case "reaction":
      return { type: "reaction", reaction: m.reaction?.emoji ?? "", contextId: m.reaction?.message_id, preview: `Reacted ${m.reaction?.emoji ?? ""}`.trim() };
    case "contacts": {
      const names = (m.contacts ?? []).map((c) => [c.name?.formatted_name, c.phones?.[0]?.phone].filter(Boolean).join(" ")).join(", ");
      return { type: "contacts", text: names, contextId, preview: `👤 ${names || "Contact"}` };
    }
  }
  if ((MEDIA_TYPES as readonly string[]).includes(m.type)) {
    const kind = m.type as (typeof MEDIA_TYPES)[number];
    const src = m[kind] as { id: string; mime_type?: string; sha256?: string; caption?: string; filename?: string } | undefined;
    if (src?.id) {
      return {
        type: kind,
        media: { id: src.id, mimeType: src.mime_type, sha256: src.sha256, caption: src.caption, filename: src.filename },
        text: src.caption,
        contextId,
        preview: src.caption ? `${MEDIA_LABEL[kind]}: ${src.caption}` : kind === "document" && src.filename ? `📄 ${src.filename}` : MEDIA_LABEL[kind],
      };
    }
  }
  const reason = m.errors?.[0]?.title ?? m.errors?.[0]?.message;
  return { type: "unsupported", text: reason, contextId, preview: "Unsupported message" };
}

export type MediaKind = keyof typeof WA_MEDIA_RULES;

/** Which Cloud API media type a file goes out as, or an error to show. */
export function mediaKindFor(mime: string, size: number): { kind: MediaKind } | { error: string } {
  const type = mime.toLowerCase().split(";")[0].trim();
  for (const kind of Object.keys(WA_MEDIA_RULES) as MediaKind[]) {
    const rule = WA_MEDIA_RULES[kind];
    if (!rule.mimes.includes(type)) continue;
    if (size <= 0) return { error: "The file is empty" };
    if (size > rule.maxBytes) return { error: `${kind[0].toUpperCase()}${kind.slice(1)}s can be at most ${Math.round(rule.maxBytes / 1024 / 1024)} MB on WhatsApp` };
    return { kind };
  }
  return { error: "WhatsApp doesn't accept this file type. Send JPG/PNG images, MP4 video, AAC/MP3/OGG audio, or PDF/Office/TXT documents." };
}

/** Outbound status only moves forward (a late "delivered" never overwrites "read"). FAILED always applies. */
const RANK = { PENDING: 0, SENT: 1, DELIVERED: 2, READ: 3 } as const;
export function nextStatus(current: string, incoming: "sent" | "delivered" | "read" | "failed" | string): "SENT" | "DELIVERED" | "READ" | "FAILED" | null {
  if (incoming === "failed") return current === "FAILED" ? null : "FAILED";
  const next = incoming === "sent" ? "SENT" : incoming === "delivered" ? "DELIVERED" : incoming === "read" ? "READ" : null;
  if (!next) return null;
  const cur = RANK[current as keyof typeof RANK] ?? 0;
  return RANK[next] > cur ? next : null;
}

/**
 * Round-robin: deals `items` out to `userIds` in order, starting with the user after `lastUserId`
 * (so consecutive batches continue the rotation). Returns the pairs and the last user dealt to.
 */
export function roundRobin<T>(items: T[], userIds: string[], lastUserId?: string | null) {
  if (!userIds.length) throw new Error("No users to assign to");
  const start = lastUserId ? (userIds.indexOf(lastUserId) + 1) % userIds.length : 0;
  const pairs = items.map((item, i) => ({ item, userId: userIds[(start + i) % userIds.length] }));
  return { pairs, last: pairs.length ? pairs[pairs.length - 1].userId : (lastUserId ?? null) };
}

/** Cloud API wants international digits without "+". */
export const toWaId = (e164: string) => e164.replace(/[^\d]/g, "");
