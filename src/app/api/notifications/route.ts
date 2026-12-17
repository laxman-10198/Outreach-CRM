import { Types } from "mongoose";
import { z } from "zod";
import { authed, parseBody } from "@/server/lib/api";
import { Notification } from "@/server/models";

/** The bell: latest notifications and the unread count. */
export const GET = authed({}, async ({ user }) => {
  const me = new Types.ObjectId(user.id);
  const [items, unread] = await Promise.all([
    Notification.find({ user: me }).sort({ updatedAt: -1 }).limit(20).lean(),
    Notification.countDocuments({ user: me, readAt: null }),
  ]);
  return {
    unread,
    items: items.map((n) => ({ id: String(n._id), type: n.type, title: n.title, body: n.body ?? null, link: n.link ?? null, read: !!n.readAt, at: n.updatedAt })),
  };
});

const body = z.object({ ids: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(100).optional() });

/** Marks the given notifications (or all) as read. */
export const POST = authed({}, async ({ req, user }) => {
  const b = await parseBody(req, body);
  const filter: Record<string, unknown> = { user: new Types.ObjectId(user.id), readAt: null };
  if (b.ids?.length) filter._id = { $in: b.ids.map((id) => new Types.ObjectId(id)) };
  const r = await Notification.updateMany(filter, { $set: { readAt: new Date() } });
  return { read: r.modifiedCount };
});
