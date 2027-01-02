import { WhatsappAccount } from "../models";
import { decrypt } from "../lib/crypto";
import { env } from "../lib/env";
import { HttpError, ProviderError } from "../lib/errors";
import { toWaId, type MediaKind } from "../lib/whatsapp-rules";

/** Official WhatsApp Cloud API (graph.facebook.com). No WhatsApp Web automation. */

const graph = (path: string) => `https://graph.facebook.com/${env().WHATSAPP_GRAPH_VERSION}/${path}`;

// Meta error codes worth retrying later (throttling / temporary).
const RETRYABLE_CODES = new Set([4, 80007, 130429, 131000, 131016, 131056, 133004]);

/** Plain-language fixes for Meta errors people hit while setting up. */
const HINTS: Record<number, string> = {
  131058: "The hello_world template only works from Meta's test number. Create your own template in WhatsApp Manager, wait for approval, then click Sync templates and use it.",
  131030: "This number isn't in the test number's allowed list. Add it in Meta → WhatsApp → API Setup, or send from your real business number.",
};

type GraphError = { error?: { message?: string; code?: number; error_subcode?: number; error_data?: { details?: string } } };

async function graphFetch<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(graph(path), {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as T & GraphError;
  if (!res.ok || json.error) {
    const e = json.error;
    const hint = e?.code ? HINTS[e.code] : undefined;
    const detail = hint ? ` — ${hint}` : e?.error_data?.details ? ` — ${e.error_data.details}` : "";
    throw new ProviderError(
      `WhatsApp: ${e?.message ?? res.statusText}${detail}`,
      res.status >= 500 || RETRYABLE_CODES.has(e?.code ?? 0),
      e?.code ?? res.status,
    );
  }
  return json;
}

async function loadAccount(accountId: string) {
  const a = await WhatsappAccount.findById(accountId).select("+accessToken").lean();
  if (!a) throw new ProviderError("WhatsApp account not found", false);
  if (!a.active) throw new ProviderError("WhatsApp account is disabled", false);
  return { ...a, token: decrypt(a.accessToken) };
}

export async function sendWhatsappTemplate(
  accountId: string,
  to: string,
  tpl: { name: string; language: string; bodyParams: string[] },
) {
  const a = await loadAccount(accountId);
  const components = tpl.bodyParams.length
    ? [{ type: "body", parameters: tpl.bodyParams.map((text) => ({ type: "text", text: text || "-" })) }]
    : [];
  const res = await graphFetch<{ messages?: { id: string }[] }>(a.token, `${a.phoneNumberId}/messages`, {
    method: "POST",
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: toWaId(to),
      type: "template",
      template: { name: tpl.name, language: { code: tpl.language }, components },
    }),
  });
  const id = res.messages?.[0]?.id;
  if (!id) throw new ProviderError("WhatsApp: no message id returned", true);
  return { providerMessageId: id };
}

/** Free-form text — only allowed inside the 24h customer-service window. `replyTo` quotes an earlier message (wamid). */
export async function sendWhatsappText(accountId: string, to: string, body: string, replyTo?: string) {
  const a = await loadAccount(accountId);
  const res = await graphFetch<{ messages?: { id: string }[] }>(a.token, `${a.phoneNumberId}/messages`, {
    method: "POST",
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: toWaId(to),
      ...(replyTo ? { context: { message_id: replyTo } } : {}),
      type: "text",
      text: { body, preview_url: true },
    }),
  });
  const id = res.messages?.[0]?.id;
  if (!id) throw new ProviderError("WhatsApp: no message id returned", true);
  return { providerMessageId: id };
}

/** Uploads a file to Meta (kept there ~30 days) and returns its media id. */
export async function uploadWhatsappMedia(accountId: string, file: Blob, filename: string) {
  const a = await loadAccount(accountId);
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", file.type);
  form.set("file", file, filename);
  const res = await fetch(graph(`${a.phoneNumberId}/media`), { method: "POST", headers: { Authorization: `Bearer ${a.token}` }, body: form, cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as { id?: string } & GraphError;
  if (!res.ok || json.error || !json.id) {
    throw new ProviderError(`WhatsApp media upload: ${json.error?.message ?? res.statusText}`, res.status >= 500, json.error?.code ?? res.status);
  }
  return json.id;
}

/** Sends an uploaded file. Like text, only allowed inside the 24h window. */
export async function sendWhatsappMedia(
  accountId: string,
  to: string,
  m: { kind: MediaKind; mediaId: string; caption?: string; filename?: string; replyTo?: string },
) {
  const a = await loadAccount(accountId);
  const media: Record<string, string> = { id: m.mediaId };
  if (m.caption && m.kind !== "audio") media.caption = m.caption;
  if (m.kind === "document" && m.filename) media.filename = m.filename;
  const res = await graphFetch<{ messages?: { id: string }[] }>(a.token, `${a.phoneNumberId}/messages`, {
    method: "POST",
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: toWaId(to),
      ...(m.replyTo ? { context: { message_id: m.replyTo } } : {}),
      type: m.kind,
      [m.kind]: media,
    }),
  });
  const id = res.messages?.[0]?.id;
  if (!id) throw new ProviderError("WhatsApp: no message id returned", true);
  return { providerMessageId: id };
}

/**
 * Downloads a media file (inbound attachments, or our own uploads) via the number's token.
 * Two steps per Meta: look up the short-lived URL, then fetch it with the same bearer token.
 */
export async function downloadWhatsappMedia(accountId: string, mediaId: string) {
  const a = await loadAccount(accountId);
  const info = await graphFetch<{ url?: string; mime_type?: string; file_size?: number }>(a.token, encodeURIComponent(mediaId));
  if (!info.url) throw new ProviderError("WhatsApp: media URL not available (it may have expired)", false);
  const res = await fetch(info.url, { headers: { Authorization: `Bearer ${a.token}` }, cache: "no-store" });
  if (!res.ok || !res.body) throw new ProviderError(`WhatsApp media download failed (${res.status})`, res.status >= 500);
  return { body: res.body, mimeType: info.mime_type ?? res.headers.get("content-type") ?? "application/octet-stream", size: info.file_size };
}

/** Blue ticks for the customer: marks their message as read. Best effort. */
export async function markWhatsappRead(accountId: string, providerMessageId: string) {
  try {
    const a = await loadAccount(accountId);
    await graphFetch(a.token, `${a.phoneNumberId}/messages`, {
      method: "POST",
      body: JSON.stringify({ messaging_product: "whatsapp", status: "read", message_id: providerMessageId }),
    });
  } catch (e) {
    console.warn("[whatsapp] mark read failed", (e as Error).message);
  }
}

/** The approved template's body with its {{n}} placeholders filled, for showing the sent message in the chat. */
export function renderTemplateBody(components: unknown, params: string[]): string | undefined {
  const body = (Array.isArray(components) ? components : []).find((c: { type?: string }) => c?.type === "BODY") as { text?: string } | undefined;
  return body?.text?.replace(/\{\{(\d+)\}\}/g, (_, n) => params[Number(n) - 1] ?? `{{${n}}}`);
}

export type MetaTemplate = { id: string; name: string; status: string; language: string; category: string; components: unknown[] };

export async function fetchMetaTemplates(accountId: string): Promise<MetaTemplate[]> {
  const a = await loadAccount(accountId);
  const out: MetaTemplate[] = [];
  let path = `${a.wabaId}/message_templates?fields=id,name,status,language,category,components&limit=100`;
  for (let i = 0; i < 20 && path; i++) {
    const page = await graphFetch<{ data: MetaTemplate[]; paging?: { next?: string } }>(a.token, path);
    out.push(...page.data);
    path = page.paging?.next ? page.paging.next.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+\//, "") : "";
  }
  return out;
}

/** Validates credentials when an account is added. */
export async function verifyWhatsappNumber(phoneNumberId: string, token: string) {
  try {
    return await graphFetch<{ display_phone_number?: string; verified_name?: string; quality_rating?: string }>(
      token,
      `${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`,
    );
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
}
