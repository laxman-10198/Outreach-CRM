import { z } from "zod";
import { authed, parseBody } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { PlatformSettings } from "@/server/models";
import { resolveCredential } from "@/server/services/credential.service";
import { systemEmailProvider } from "@/server/services/mail.service";

/** Super Admin: which service sends system emails (password-reset codes, invoices): own SMTP mailbox or MSG91. */
export const GET = authed({ role: "SUPER_ADMIN" }, async () => {
  const [{ provider, chosen }, smtp, msg91] = await Promise.all([systemEmailProvider(), resolveCredential("system_smtp"), resolveCredential("msg91_email")]);
  return { chosen, inUse: provider, ready: { smtp: Boolean(smtp), msg91: Boolean(msg91) } };
});

const body = z.object({ provider: z.enum(["smtp", "msg91"]) });

export const PUT = authed({ role: "SUPER_ADMIN" }, async ({ req, user }) => {
  const { provider } = await parseBody(req, body);
  await PlatformSettings.updateOne({ key: "default" }, { $set: { systemEmailProvider: provider }, $setOnInsert: { key: "default" } }, { upsert: true });
  await audit(req, user.id, "settings.system_email", "platformSettings", undefined, { provider });
  return { ok: true };
});
