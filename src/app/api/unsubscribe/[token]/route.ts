import type { NextRequest } from "next/server";
import { connectDB } from "@/server/lib/db";
import { verifyToken } from "@/server/lib/crypto";
import { env } from "@/server/lib/env";
import { handleUnsubscribe } from "@/server/services/events.service";

async function unsubscribe(token: string) {
  const id = verifyToken(token, "unsub");
  if (!id || !/^[a-f\d]{24}$/i.test(id)) return false;
  await connectDB();
  return handleUnsubscribe(id);
}

/** Link in the email footer. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const ok = await unsubscribe((await ctx.params).token);
  return Response.redirect(`${env().APP_URL}/unsubscribed${ok ? "" : "?error=1"}`, 303);
}

/** RFC 8058 one-click unsubscribe (List-Unsubscribe-Post), used by Gmail/Yahoo. */
export async function POST(_req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const ok = await unsubscribe((await ctx.params).token);
  return new Response(null, { status: ok ? 200 : 400 });
}
