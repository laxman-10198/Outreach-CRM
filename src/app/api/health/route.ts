import { connection } from "next/server";
import { connectDB } from "@/server/lib/db";
import { redis } from "@/server/lib/redis";

export async function GET() {
  await connection();
  const checks: Record<string, boolean> = { mongo: false, redis: false };
  try {
    const m = await connectDB();
    checks.mongo = m.connection.readyState === 1;
  } catch {}
  try {
    checks.redis = (await redis().ping()) === "PONG";
  } catch {}
  const ok = Object.values(checks).every(Boolean);
  return Response.json({ ok, checks }, { status: ok ? 200 : 503 });
}
