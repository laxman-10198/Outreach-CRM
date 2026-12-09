import { accountFilter } from "@/server/lib/accounts";
import { authed } from "@/server/lib/api";
import { EmailAccount } from "@/server/models";
import { maintenanceQueue } from "@/server/queue/queues";

/** "Check now": read new replies from the user's mailboxes straight away instead of waiting for the next round. */
export const POST = authed({ feature: "email", rateLimit: { limit: 6, windowSec: 60 } }, async ({ user }) => {
  const ids = (await EmailAccount.find({ ...(await accountFilter(user)), active: true, "inbox.enabled": { $ne: false } }).distinct("_id")).map(String);
  if (ids.length) await maintenanceQueue().add("sync-inbox", { kind: "sync-inbox", accountIds: ids });
  return { queued: ids.length };
});
