import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RISK_LABEL, STATUS_LABEL, getSupplier } from "@qualiflow/domain";
import { Alert, Badge, Card, CardBody, CardHeader, SUPPLIER_STATUS_TONE } from "@qualiflow/ui";
import { getPool } from "@/lib/db";
import { countryName, formatDateTime, formatDay } from "@/lib/format";
import { requireActor } from "@/lib/session";
import { ArchiveButton, ContactsCard, StatusChanger } from "./SupplierClient";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const actor = await requireActor();
  const s = await getSupplier(getPool(), actor, (await params).id);
  return { title: s ? s.name : "Supplier" };
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_1fr] gap-3 py-1.5 text-sm">
      <dt className="text-gray-500">{label}</dt>
      <dd className="min-w-0 break-words">{children || <span className="text-gray-400">—</span>}</dd>
    </div>
  );
}

export default async function SupplierPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }>;
}) {
  const [{ id }, { saved }] = await Promise.all([params, searchParams]);
  const actor = await requireActor();
  const s = await getSupplier(getPool(), actor, id);
  if (!s) notFound();
  const canWrite = actor.permissions.has("supplier.write");
  const address = [s.address.line1, s.address.line2, [s.address.postalCode, s.address.city].filter(Boolean).join(" "), s.address.region]
    .filter(Boolean);
  const website = s.website ? (/^https?:\/\//i.test(s.website) ? s.website : `https://${s.website}`) : null;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/app/suppliers" className="text-sm text-gray-500 hover:text-gray-900">← Suppliers</Link>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight">{s.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-500">
              <span className="font-mono text-xs">{s.number}</span>
              <Badge tone={SUPPLIER_STATUS_TONE[s.approvalStatus]}>{STATUS_LABEL[s.approvalStatus]}</Badge>
              {s.archived && <Badge>Archived</Badge>}
            </div>
          </div>
          {canWrite && (
            <div className="flex flex-wrap gap-2">
              {!s.archived && <Link href={`/app/suppliers/${s.id}/edit`} className="inline-flex h-9 items-center rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium hover:bg-gray-50">Edit</Link>}
              <ArchiveButton supplierId={s.id} archived={s.archived} />
            </div>
          )}
        </div>
      </div>

      {saved === "created" && <Alert tone="green">Supplier {s.number} added.</Alert>}
      {saved === "updated" && <Alert tone="green">Changes saved.</Alert>}
      {(s.approvalStatus === "suspended" || s.approvalStatus === "disqualified") && (
        <Alert tone="amber">This supplier is {STATUS_LABEL[s.approvalStatus].toLowerCase()}. Check the status history before placing new orders.</Alert>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              <dl className="divide-y divide-gray-100">
                <Row label="Country">{countryName(s.country)}</Row>
                <Row label="Address">{address.length > 0 && address.map((l) => <div key={l}>{l}</div>)}</Row>
                <Row label="Category">{s.category}</Row>
                <Row label="Products / services">{s.productsServices && <span className="whitespace-pre-line">{s.productsServices}</span>}</Row>
                <Row label="Phone">{s.phone}</Row>
                <Row label="Email">{s.email && <a className="text-brand-600" href={`mailto:${s.email}`}>{s.email}</a>}</Row>
                <Row label="Website">{website && <a className="text-brand-600" href={website} target="_blank" rel="noopener noreferrer nofollow">{s.website}</a>}</Row>
              </dl>
            </CardBody>
          </Card>
          <ContactsCard supplierId={s.id} contacts={s.contacts} canWrite={canWrite && !s.archived} />
          <Card>
            <CardHeader title="Status history" />
            <ol className="divide-y divide-gray-100">
              {s.statusHistory.map((h, i) => (
                <li key={i} className="px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {h.fromStatus && <><Badge tone={SUPPLIER_STATUS_TONE[h.fromStatus]}>{STATUS_LABEL[h.fromStatus]}</Badge><span className="text-gray-400">→</span></>}
                    <Badge tone={SUPPLIER_STATUS_TONE[h.toStatus]}>{STATUS_LABEL[h.toStatus]}</Badge>
                  </div>
                  {h.reason && <p className="mt-1.5 whitespace-pre-line text-gray-700">{h.reason}</p>}
                  <p className="mt-1 text-xs text-gray-500">{h.changedBy ?? "Unknown user"} · {formatDateTime(h.changedAt)}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Qualification" />
            <CardBody>
              <dl>
                <Row label="Risk class">{s.riskClass && RISK_LABEL[s.riskClass]}</Row>
                <Row label="Qualified on">{s.initialQualificationDate && formatDay(s.initialQualificationDate)}</Row>
                <Row label="Last evaluation">{s.lastEvaluationDate && formatDay(s.lastEvaluationDate)}</Row>
                <Row label="Next evaluation">{s.nextEvaluationDate && formatDay(s.nextEvaluationDate)}</Row>
              </dl>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Performance score" />
            <CardBody>
              {s.currentScore === null ? (
                <p className="text-sm text-gray-500">Not yet available. The score is calculated from recorded incidents, SCARs and evaluations once those modules are in use.</p>
              ) : (
                <p className="text-2xl font-semibold">{s.currentScore.toFixed(0)}<span className="text-sm text-gray-500"> / 100</span></p>
              )}
            </CardBody>
          </Card>
          {canWrite && !s.archived && <StatusChanger supplierId={s.id} current={s.approvalStatus} />}
          <p className="px-1 text-xs text-gray-500">Added {formatDateTime(s.createdAt)} · Updated {formatDateTime(s.updatedAt)}</p>
        </div>
      </div>
    </div>
  );
}
