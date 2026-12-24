/** As stored on the number (the API validates it on save). */
type SavedAutoReply = { enabled: boolean; greeting?: string | null; options?: { key?: string | null; reply?: string | null }[] | null };

/** Pure auto-reply rules (no DB, no network) so they can be unit-tested. */

/**
 * The menu number a customer picked, or null. Accepts the number on its own the way people type it:
 * "1", " 1. ", "1)", "1️⃣", "१", "option 1". Anything longer is a real message, for a person to answer.
 */
export function menuChoice(text: string | null | undefined): string | null {
  const t = (text ?? "")
    .replace(/[\uFE0F\u20E3]/g, "") // the emoji parts of 1️⃣
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .trim();
  return /^(?:option\s*)?([1-9])\s*[.)]?$/i.exec(t)?.[1] ?? null;
}

/**
 * What to send back to a customer's message, or null to leave it to the team.
 * - Greeting: only for the first message this customer ever sent to this number.
 * - Menu answer: only while the last thing we sent was automatic, so a "2" in reply to an employee's question isn't hijacked.
 */
export function pickAutoReply(
  cfg: SavedAutoReply | null | undefined,
  m: { text?: string | null; isFirst: boolean; lastOutboundWasAuto: boolean },
): { kind: "greeting" | "option"; text: string } | null {
  if (!cfg?.enabled) return null;
  if (m.isFirst) return cfg.greeting?.trim() ? { kind: "greeting", text: cfg.greeting } : null;
  if (!m.lastOutboundWasAuto) return null;
  const choice = menuChoice(m.text);
  const reply = choice && cfg.options?.find((o) => o.key === choice)?.reply;
  return reply?.trim() ? { kind: "option", text: reply } : null;
}
