import type { z } from "zod";
import type { mailDraftSchema } from "@/lib/schemas";
import { htmlToText } from "@/server/services/template.service";

/** The stored fields of a draft, from what the compose window sent. */
export function draftFields(b: z.infer<typeof mailDraftSchema>) {
  return {
    mode: b.mode,
    sourceKind: b.mode === "new" ? undefined : b.sourceKind,
    sourceId: b.mode === "new" ? undefined : b.sourceId,
    emailAccount: b.accountId,
    to: b.to.filter(Boolean),
    cc: b.cc.filter(Boolean),
    bcc: b.bcc.filter(Boolean),
    subject: b.subject,
    html: b.html,
    snippet: htmlToText(b.html.slice(0, 20_000)).replace(/\s+/g, " ").trim().slice(0, 200),
  };
}
