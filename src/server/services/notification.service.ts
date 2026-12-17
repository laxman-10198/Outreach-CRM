import type { NotificationType } from "@/lib/constants";
import { Notification, User } from "../models";
import { publish } from "./realtime.service";

type Input = { type: NotificationType; title: string; body?: string; link?: string; key?: string };

/**
 * In-app notifications (the bell). With a `key`, a user has at most one unread notification for it:
 * a busy chat updates its notification instead of piling up new ones. Never throws.
 */
export async function notify(userIds: (string | null | undefined)[], n: Input) {
  const ids = [...new Set(userIds.filter(Boolean).map(String))];
  if (!ids.length) return;
  try {
    const users = await User.find({ _id: { $in: ids }, active: true }).select("_id company").lean();
    for (const u of users) {
      const doc = { user: u._id, company: u.company ?? null, ...n };
      if (n.key) {
        await Notification.updateOne(
          { user: u._id, key: n.key, readAt: null },
          { $set: { title: n.title, body: n.body, link: n.link, type: n.type, company: u.company ?? null }, $setOnInsert: { user: u._id, key: n.key }, $currentDate: { updatedAt: true } },
          { upsert: true },
        );
      } else {
        await Notification.create(doc);
      }
      await publish({ company: u.company ? String(u.company) : null, users: [String(u._id)], kind: "notification" });
    }
  } catch (e) {
    console.error("[notify] failed", (e as Error).message);
  }
}
