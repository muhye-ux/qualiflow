import { supplierImportTemplate } from "@qualiflow/domain";
import { requireActor } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  await requireActor();
  return new Response(supplierImportTemplate(), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="qualiflow-supplier-import-template.csv"',
    },
  });
}
