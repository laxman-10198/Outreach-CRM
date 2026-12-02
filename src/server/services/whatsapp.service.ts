import { WhatsappAccount } from "../models";
import { decrypt } from "../lib/crypto";
import { env } from "../lib/env";
import { HttpError, ProviderError } from "../lib/errors";

/** Official WhatsApp Cloud API (graph.facebook.com). No WhatsApp Web automation. */

const graph = (path: string) => `https://graph.facebook.com/${env().WHATSAPP_GRAPH_VERSION}/${path}`;

// Meta error codes worth retrying later (throttling / temporary).
const RETRYABLE_CODES = new Set([4, 80007, 130429, 131000, 131016, 131056, 133004]);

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
    const detail = e?.error_data?.details ? ` — ${e.error_data.details}` : "";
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

/** Cloud API expects the number in international format without "+". */
const toWaId = (e164: string) => e164.replace(/[^\d]/g, "");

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

/** Free-form text — only allowed inside the 24h customer-service window. */
export async function sendWhatsappText(accountId: string, to: string, body: string) {
  const a = await loadAccount(accountId);
  const res = await graphFetch<{ messages?: { id: string }[] }>(a.token, `${a.phoneNumberId}/messages`, {
    method: "POST",
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: toWaId(to), type: "text", text: { body, preview_url: true } }),
  });
  const id = res.messages?.[0]?.id;
  if (!id) throw new ProviderError("WhatsApp: no message id returned", true);
  return { providerMessageId: id };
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
