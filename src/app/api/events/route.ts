import { connection, type NextRequest } from "next/server";
import { getSessionUser } from "@/server/lib/auth";
import { connectDB } from "@/server/lib/db";
import { realtimeBus, shouldDeliver, type RealtimeEvent } from "@/server/services/realtime.service";

/**
 * Server-Sent Events: pushes "something changed" pings (new WhatsApp message, status tick, notification) to the
 * signed-in user. Events carry ids only; the browser re-fetches through the permission-checked APIs.
 */
export async function GET(req: NextRequest) {
  await connection();
  await connectDB();
  const user = await getSessionUser(req);
  if (!user) return new Response("Not authenticated", { status: 401 });
  const who = { id: user.id, role: user.role, company: user.company };
  const bus = realtimeBus();
  const enc = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(enc.encode(chunk));
        } catch {
          cleanup();
        }
      };
      const onEvent = (e: RealtimeEvent) => {
        if (shouldDeliver(e, who)) send(`data: ${JSON.stringify({ kind: e.kind, conversationId: e.conversationId ?? null })}\n\n`);
      };
      bus.on("event", onEvent);
      // Comment pings keep proxies from closing an idle connection.
      const ping = setInterval(() => send(`: ping\n\n`), 25_000);
      // Re-authenticate every few minutes: blocked users and expired sessions get cut off.
      const recheck = setInterval(async () => {
        if (!(await getSessionUser(req).catch(() => null))) cleanup();
      }, 5 * 60_000);
      cleanup = () => {
        bus.off("event", onEvent);
        clearInterval(ping);
        clearInterval(recheck);
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      req.signal.addEventListener("abort", () => cleanup());
      send(`retry: 5000\n\n`);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // nginx: don't buffer the stream.
      "X-Accel-Buffering": "no",
    },
  });
}
