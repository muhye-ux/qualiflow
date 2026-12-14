"use client";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Alert, Button, Card, CardBody, CardHeader } from "@qualiflow/ui";
import { importAction, type ImportState } from "../actions";

const MAX_BYTES = 2 * 1024 * 1024;

export function ImportClient() {
  const [text, setText] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [state, setState] = useState<ImportState>({});
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = () => { setText(null); setFileName(""); setState({}); if (inputRef.current) inputRef.current.value = ""; };

  async function onFile(file: File | undefined) {
    setState({});
    if (!file) return;
    if (file.size > MAX_BYTES) { setState({ error: "The file is larger than 2 MB. Split it into smaller files." }); return; }
    const content = await file.text();
    setText(content); setFileName(file.name);
    start(async () => setState(await importAction(content, true)));
  }

  const r = state.result;
  const errors = state.errors ?? r?.errors ?? [];
  const imported = r && !r.dryRun;

  if (imported) {
    return (
      <Card>
        <CardBody className="space-y-3">
          <Alert tone="green">Imported {r.created.length} {r.created.length === 1 ? "supplier" : "suppliers"}{r.newCategories.length > 0 && ` and created ${r.newCategories.length} new ${r.newCategories.length === 1 ? "category" : "categories"}`}.</Alert>
          <div className="flex gap-2">
            <Link href="/app/suppliers" className="inline-flex h-9 items-center rounded-lg border border-brand-600 bg-brand-600 px-3 text-sm font-medium text-white">View suppliers</Link>
            <Button onClick={reset}>Import another file</Button>
          </div>
        </CardBody>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader title="Upload file" />
      <CardBody className="space-y-4">
        <label className="block">
          <span className="sr-only">CSV file</span>
          <input ref={inputRef} type="file" accept=".csv,text/csv" aria-label="CSV file" disabled={pending}
            onChange={(e) => onFile(e.target.files?.[0])}
            className="block w-full text-sm file:mr-3 file:h-9 file:rounded-lg file:border file:border-gray-200 file:bg-white file:px-3 file:text-sm file:font-medium hover:file:bg-gray-50" />
        </label>
        {pending && <p className="text-sm text-gray-500" role="status">Checking {fileName}…</p>}
        {state.error && <Alert>{state.error}</Alert>}

        {r && r.dryRun && !pending && (
          <div className="space-y-3">
            <p className="text-sm">
              <b>{fileName}</b>: {r.totalRows} {r.totalRows === 1 ? "row" : "rows"} checked —{" "}
              <span className="text-success-600">{r.valid} ready to import</span>
              {errors.length > 0 && <>, <span className="text-danger-600">{errors.length} with errors</span></>}.
            </p>
            {r.newCategories.length > 0 && (
              <p className="text-sm text-gray-600">New categories that will be created: {r.newCategories.join(", ")}.</p>
            )}
          </div>
        )}

        {errors.length > 0 && !pending && (
          <div>
            <p className="mb-2 text-sm text-gray-700">Fix these rows in your file and upload it again. Nothing is imported until every row is valid.</p>
            <div className="max-h-80 overflow-auto rounded-lg border border-gray-200">
              <table className="w-full text-sm">
                <thead><tr className="sticky top-0 bg-gray-50 text-left text-xs text-gray-500"><th className="px-3 py-2">Row</th><th className="px-3 py-2">Problem</th></tr></thead>
                <tbody>
                  {errors.map((e, i) => (
                    <tr key={i} className="border-t border-gray-100"><td className="px-3 py-2 tabular-nums">{e.row}</td><td className="px-3 py-2">{e.message}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {text && r?.dryRun && !pending && (
          <div className="flex gap-2">
            {errors.length === 0 && r.valid > 0 && (
              <Button variant="primary" onClick={() => start(async () => setState(await importAction(text, false)))}>
                Import {r.valid} {r.valid === 1 ? "supplier" : "suppliers"}
              </Button>
            )}
            <Button onClick={reset}>Choose another file</Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
