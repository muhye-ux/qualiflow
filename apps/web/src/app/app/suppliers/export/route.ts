import { DomainError, exportSuppliersCsv } from "@qualiflow/domain";
import { getPool } from "@/lib/db";
import { requireActor } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const actor = await requireActor();
  try {
    const includeArchived = new URL(req.url).searchParams.get("archived") === "1";
    const csv = await exportSuppliersCsv(getPool(), actor, { includeArchived });
    const date = new Date().toISOString().slice(0, 10);
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="suppliers-${date}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof DomainError && err.code === "forbidden") return new Response("Forbidden", { status: 403 });
    throw err;
  }
}
