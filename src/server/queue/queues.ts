import { Queue } from "bullmq";
import { bullConnection } from "../lib/redis";

export const QUEUE = {
  campaigns: "campaigns",
  messages: "messages",
  maintenance: "maintenance",
} as const;

export type CampaignTickData = { campaignId: string };
export type MessageJobData = { messageId: string };
export type MaintenanceJobData =
  | { kind: "enrich"; businessId: string; company?: string | null; userId?: string }
  | { kind: "sync-gmail-replies" }
  | { kind: "sync-inbox"; accountIds?: string[] }
  | { kind: "recover-stuck" }
  | { kind: "monthly-invoices" }
  | { kind: "bill-reminders" };

const g = globalThis as unknown as { __queues?: Record<string, Queue> };
g.__queues ??= {};

function queue<T>(name: string): Queue<T> {
  if (!g.__queues![name]) {
    g.__queues![name] = new Queue(name, {
      connection: bullConnection(),
      defaultJobOptions: { removeOnComplete: { age: 86400, count: 5000 }, removeOnFail: { age: 7 * 86400 } },
    });
  }
  return g.__queues![name] as Queue<T>;
}

export const campaignQueue = () => queue<CampaignTickData>(QUEUE.campaigns);
export const messageQueue = () => queue<MessageJobData>(QUEUE.messages);
export const maintenanceQueue = () => queue<MaintenanceJobData>(QUEUE.maintenance);

/**
 * Schedules the next step of a campaign. The returned job id must be saved on the
 * campaign as `nextJobId`; ticks with any other id are ignored. That makes
 * pause/resume race-free without having to hunt down delayed jobs.
 */
export async function enqueueCampaignTick(campaignId: string, delayMs = 0) {
  const jobId = `${campaignId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await campaignQueue().add("tick", { campaignId }, { jobId, delay: Math.max(0, delayMs) });
  return jobId;
}

export async function removeJob(q: Queue, jobId?: string | null) {
  if (!jobId) return;
  try {
    const job = await q.getJob(jobId);
    if (job && (await job.isDelayed() || await job.isWaiting())) await job.remove();
  } catch {
    // already running/finished — the nextJobId guard will drop it
  }
}

export async function enqueueMessage(messageId: string, delayMs = 0) {
  await messageQueue().add(
    "send",
    { messageId },
    { jobId: `msg-${messageId}`, delay: Math.max(0, delayMs), attempts: 4, backoff: { type: "exponential", delay: 60_000 } },
  );
}

/** `by` is who imported the leads: an email found is billed to their company. */
export async function enqueueEnrichment(businessIds: string[], by?: { company: string | null; userId: string }) {
  if (!businessIds.length) return;
  await maintenanceQueue().addBulk(
    businessIds.map((businessId) => ({
      name: "enrich",
      data: { kind: "enrich" as const, businessId, company: by?.company ?? null, userId: by?.userId },
      opts: { jobId: `enrich-${businessId}`, attempts: 1 },
    })),
  );
}
