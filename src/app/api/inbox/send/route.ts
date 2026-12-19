import { inboxSendSchema } from "@/lib/schemas";
import { authed } from "@/server/lib/api";
import { audit } from "@/server/lib/audit";
import { badRequest } from "@/server/lib/errors";
import { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS, sendMail, type Upload } from "@/server/services/mailbox.service";

/**
 * Sends mail from the Inbox: new, reply, reply all or forward. JSON, or multipart with a "payload" JSON field
 * and the attachments as "files".
 */
export const POST = authed(
  { feature: "email", notForSuperAdmin: "Mail is sent by each company from its own mailboxes.", rateLimit: { limit: 30, windowSec: 60 } },
  async ({ req, user }) => {
    let raw: unknown;
    const uploads: Upload[] = [];
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await req.formData().catch(() => {
        throw badRequest("Couldn't read the attachments. They can be up to 8 MB in total.");
      });
      try {
        raw = JSON.parse(String(form.get("payload") ?? "{}"));
      } catch {
        throw badRequest("Invalid request");
      }
      const files = form.getAll("files").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f);
      if (files.length > MAX_ATTACHMENTS) throw badRequest(`Attach at most ${MAX_ATTACHMENTS} files`);
      if (files.reduce((n, f) => n + f.size, 0) > MAX_ATTACHMENT_BYTES) throw badRequest("Attachments can be up to 8 MB in total");
      for (const f of files) uploads.push({ name: f.name, type: f.type, size: f.size, data: Buffer.from(await f.arrayBuffer()) });
    } else {
      raw = await req.json().catch(() => ({}));
    }
    const parsed = inboxSendSchema.safeParse(raw);
    if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? "Invalid request", parsed.error.issues);

    const r = await sendMail(user, parsed.data, uploads);
    await audit(req, user.id, `inbox.send.${parsed.data.mode}`, "campaignMessage", r.id, {
      recipients: parsed.data.to.length + parsed.data.cc.length + parsed.data.bcc.length,
      attachments: uploads.length,
    });
    return { ok: true, ...r };
  },
);
