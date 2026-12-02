import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/server/lib/jwt";

export async function POST() {
  (await cookies()).delete(SESSION_COOKIE);
  return Response.json({ ok: true });
}
