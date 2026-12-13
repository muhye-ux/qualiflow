import { NextResponse } from "next/server";
import { checkDatabase } from "@/lib/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const database = await checkDatabase();
  const ok = database === "ok";
  return NextResponse.json({ status: ok ? "ok" : "degraded", database }, { status: ok ? 200 : 503 });
}
