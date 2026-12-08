/**
 * Background worker — run as its own process: `npm run worker`.
 * Processes campaign ticks, direct/scheduled messages, enrichment and maintenance.
 */
import { Worker, type Job } from "bullmq";
import { connectDB } from "@/server/lib/db";
import { env } from "@/server/lib/env";
import { bullConnection } from "@/server/lib/redis";
import { CampaignMessage } from "@/server/models";
import {
  QUEUE,
  maintenanceQueue,
  type CampaignTickData,
  type MaintenanceJobData,
  type MessageJobData,
} from "@/server/queue/queues";
import { runCampaignTick } from "@/server/services/campaign.service";
import { gmailThreadHasReply } from "@/server/services/email.service";
import { chargeUsage, createMonthlyInvoices, sendBillReminders } from "@/server/services/billing.service";
import { enrichBusinessEmail } from "@/server/services/enrich.service";
import { handleEmailEvent } from "@/server/services/events.service";
import { MAX_ATTEMPTS, processMessage } from "@/server/services/sender.service";
import { releaseQuota, reserveQuota } from "@/server/services/quota.service";
import { EmailAccount, WhatsappAccount } from "@/server/models";

async function main() {
  env(); // fail fast on bad config
  await connectDB();
  console.log("[worker] connected to MongoDB");

  const campaigns = new Worker<CampaignTickData>(
    QUEUE.campaigns,
    async (job) => {
      const r = await runCampaignTick(job.data.campaignId, job.id!);
      return { result: r };
    },
    // Different campaigns run in parallel; each campaign is serialised by its nextJobId guard.
    { connection: bullConnection(), concurrency: 5 },
  );

  const messages = new Worker<MessageJobData>(
    QUEUE.messages,
    async (job: Job<MessageJobData>) => {
      const msg = await CampaignMessage.findById(job.data.messageId).select("channel emailAccount whatsappAccount status").lean();
      if (!msg || !["PENDING", "PROCESSING"].includes(msg.status)) return { result: "noop" };
      const kind = msg.channel === "EMAIL" ? "email" : "wa";
      const accountId = String(msg.emailAccount ?? msg.whatsappAccount);
      const account =
        kind === "email"
          ? await EmailAccount.findById(accountId).select("dailyLimit").lean()
          : await WhatsappAccount.findById(accountId).select("dailyLimit").lean();
      if (account && (await reserveQuota(kind, accountId, account.dailyLimit, 1)) === 0) {
        throw new Error("Daily sending limit reached for this account — will retry later");
      }
      const outcome = await processMessage(job.data.messageId);
      if (outcome === "skipped" || outcome === "noop") await releaseQuota(kind, accountId, 1);
      if (outcome === "retry") throw new Error("Transient provider error — retrying");
      return { result: outcome };
    },
    { connection: bullConnection(), concurrency: 3, limiter: { max: 10, duration: 1000 } },
  );
  messages.on("failed", async (job, err) => {
    if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) return;
    // Out of BullMQ retries — make sure the message isn't left PENDING forever.
    await CampaignMessage.updateOne(
      { _id: job.data.messageId, status: { $in: ["PENDING", "PROCESSING"] } },
      { $set: { status: "FAILED", failedAt: new Date(), error: err.message } },
    );
  });

  const maintenance = new Worker<MaintenanceJobData>(
    QUEUE.maintenance,
    async (job) => {
      const d = job.data;
      if (d.kind === "enrich") {
        const email = await enrichBusinessEmail(d.businessId);
        if (email) await chargeUsage({ company: d.company, user: d.userId, kind: "email_found", meta: { businessId: d.businessId, email } });
        return { email };
      }
      if (d.kind === "monthly-invoices") return createMonthlyInvoices();
      if (d.kind === "bill-reminders") return sendBillReminders();
      if (d.kind === "recover-stuck") {
        // A worker crash mid-send leaves messages PROCESSING; give them back to the queue.
        const cutoff = new Date(Date.now() - 10 * 60_000);
        const r = await CampaignMessage.updateMany(
          { status: "PROCESSING", processingAt: { $lt: cutoff }, attempts: { $lt: MAX_ATTEMPTS } },
          { $set: { status: "PENDING" }, $unset: { processingAt: 1 } },
        );
        const f = await CampaignMessage.updateMany(
          { status: "PROCESSING", processingAt: { $lt: cutoff } },
          { $set: { status: "FAILED", failedAt: new Date(), error: "Send did not complete" }, $unset: { processingAt: 1 } },
        );
        return { recovered: r.modifiedCount, failed: f.modifiedCount };
      }
      if (d.kind === "sync-gmail-replies") {
        if (!env().GMAIL_REPLY_TRACKING) return { skipped: true };
        const since = new Date(Date.now() - 14 * 86400_000);
        const pending = await CampaignMessage.find({ channel: "EMAIL", threadId: { $ne: null }, repliedAt: null, sentAt: { $gte: since } })
          .select("_id threadId emailAccount providerMessageId")
          .limit(300)
          .lean();
        let replies = 0;
        for (const m of pending) {
          if (await gmailThreadHasReply(String(m.emailAccount), m.threadId!).catch(() => false)) {
            await handleEmailEvent({ providerMessageId: m.providerMessageId!, event: "replied" });
            replies++;
          }
        }
        return { checked: pending.length, replies };
      }
    },
    { connection: bullConnection(), concurrency: 4 },
  );

  await maintenanceQueue().upsertJobScheduler("recover-stuck", { every: 5 * 60_000 }, { name: "recover-stuck", data: { kind: "recover-stuck" } });
  // Bill last month's usage at 06:00 IST on the 1st (safe to re-run: one invoice per company per month).
  await maintenanceQueue().upsertJobScheduler("monthly-invoices", { pattern: "0 6 1 * *", tz: "Asia/Kolkata" }, { name: "monthly-invoices", data: { kind: "monthly-invoices" } });
  // Payment reminders: 2 days before the due date, and when a bill becomes overdue (10:00 IST daily).
  await maintenanceQueue().upsertJobScheduler("bill-reminders", { pattern: "0 10 * * *", tz: "Asia/Kolkata" }, { name: "bill-reminders", data: { kind: "bill-reminders" } });
  await maintenanceQueue().upsertJobScheduler("sync-gmail-replies", { every: 10 * 60_000 }, { name: "sync-gmail-replies", data: { kind: "sync-gmail-replies" } });

  for (const w of [campaigns, messages, maintenance]) {
    w.on("failed", (job, err) => console.error(`[worker:${w.name}] job ${job?.id} failed:`, err.message));
    w.on("error", (err) => console.error(`[worker:${w.name}]`, err.message));
  }
  console.log("[worker] ready — queues:", Object.values(QUEUE).join(", "));

  const shutdown = async () => {
    console.log("[worker] shutting down…");
    await Promise.allSettled([campaigns.close(), messages.close(), maintenance.close()]);
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((e) => {
  console.error("[worker] fatal", e);
  process.exit(1);
});
