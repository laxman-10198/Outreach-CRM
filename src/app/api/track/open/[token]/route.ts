import type { NextRequest } from "next/server";
import { connectDB } from "@/server/lib/db";
import { verifyToken } from "@/server/lib/crypto";
import { handleEmailOpen } from "@/server/services/events.service";

const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

/** Email open pixel. Opens are approximate — many clients block or pre-fetch images. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const id = verifyToken(token, "open");
  if (id && /^[a-f\d]{24}$/i.test(id)) {
    try {
      await connectDB();
      await handleEmailOpen(id);
    } catch (e) {
      console.error("[track:open]", e);
    }
  }
  return new Response(new Uint8Array(PIXEL), {
    headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, no-cache, must-revalidate, private" },
  });
}
