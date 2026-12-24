"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import { duplicateMessage } from "@/lib/duplicates";
import type { PreviewRow, RowStatus } from "@/lib/services/import";
import { api, useAction } from "./api";
import { SaveError } from "./Feedback";
import { Badge, Button, Card, Chip, cn } from "./ui";

interface Preview {
  rows: PreviewRow[];
  counts: { total: number; ready: number; duplicate: number; error: number };
  unknownCategories: string[];
}
interface Result {
  added: number;
  skipped: number;
  errors: number;
  errorCsv: string | null;
}

const STATUS_BADGE: Record<RowStatus, React.ReactNode> = {
  READY: <Badge tone="green">Ready</Badge>,
  DUPLICATE: <Badge tone="amber">Duplicate</Badge>,
  ERROR: <Badge tone="red">Error</Badge>,
};

export function ImportWizard({ functionId }: { functionId: string }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [createCats, setCreateCats] = useState(true);
  const [addAnyway, setAddAnyway] = useState<Set<number>>(new Set());
  const [show, setShow] = useState<RowStatus | "ALL">("ALL");
  const { pending, error, setError, run, retry } = useAction();

  const form = (options?: object) => {
    const f = new FormData();
    f.set("file", file!);
    if (options) f.set("options", JSON.stringify(options));
    return f;
  };

  const doPreview = () =>
    run(async () => {
      setPreview(await api<Preview>(`/api/guests/import/preview?functionId=${functionId}`, { form: form() }));
      setAddAnyway(new Set());
      setShow("ALL");
    });

  const doCommit = () =>
    run(async () => {
      setResult(
        await api<Result>(`/api/guests/import/commit?functionId=${functionId}`, {
          form: form({ createUnknownCategories: createCats, addAnywayRows: [...addAnyway] }),
        }),
      );
      router.refresh();
    });

  const rows = useMemo(() => (preview ? preview.rows.filter((r) => show === "ALL" || r.status === show) : []), [preview, show]);
  const toImport = (preview?.counts.ready ?? 0) + addAnyway.size;

  const downloadErrors = () => {
    if (!result?.errorCsv) return;
    const url = URL.createObjectURL(new Blob([result.errorCsv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "eventspro-import-problems.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (result) {
    return (
      <Card className="space-y-4 text-center">
        <CheckCircle2 className="mx-auto size-10 text-emerald-600" />
        <p className="text-lg font-semibold">
          {result.added} added, {result.skipped} skipped as duplicates, {result.errors} errors
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {result.errorCsv && (
            <Button variant="secondary" onClick={downloadErrors}>
              <Download className="size-4" /> Download rows not imported
            </Button>
          )}
          <Link href={`/f/${functionId}`} className="inline-flex min-h-11 items-center rounded-xl bg-brand-700 px-4 text-sm font-semibold text-white">
            View guests
          </Link>
          <Button variant="ghost" onClick={() => { setResult(null); setPreview(null); setFile(null); }}>
            Import another file
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      <Card className="space-y-4">
        <div>
          <h2 className="font-semibold">1. Get the template</h2>
          <p className="text-sm text-stone-600">One household per row. Only the name is required: leave Phone blank if you do not have it, and fill in WhatsApp only when it is a different number. The Excel template has dropdowns for Category and Location.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <a href={`/api/guests/template?functionId=${functionId}&format=xlsx`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold hover:bg-stone-100">
              <FileSpreadsheet className="size-4" /> Excel template
            </a>
            <a href={`/api/guests/template?functionId=${functionId}&format=csv`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold hover:bg-stone-100">
              <Download className="size-4" /> CSV template
            </a>
          </div>
        </div>
        <div>
          <h2 className="font-semibold">2. Upload your file</h2>
          <p className="text-sm text-stone-600">.xlsx or .csv, up to 2,000 rows and 4 MB.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null); }}
              className="text-sm file:mr-3 file:min-h-11 file:rounded-xl file:border-0 file:bg-stone-200 file:px-4 file:font-semibold"
            />
            <Button disabled={!file || pending} onClick={() => void doPreview()}>
              <Upload className="size-4" /> {pending && !preview ? "Checking…" : "Check file"}
            </Button>
          </div>
        </div>
      </Card>

      {preview && (
        <Card className="space-y-3">
          <h2 className="font-semibold">3. Review and import</h2>
          <div className="flex flex-wrap gap-2">
            {(["ALL", "READY", "DUPLICATE", "ERROR"] as const).map((s) => (
              <Chip key={s} selected={show === s} onClick={() => setShow(s)}>
                {s === "ALL" ? `All ${preview.counts.total}` : s === "READY" ? `Ready ${preview.counts.ready}` : s === "DUPLICATE" ? `Duplicates ${preview.counts.duplicate}` : `Errors ${preview.counts.error}`}
              </Chip>
            ))}
          </div>
          {preview.unknownCategories.length > 0 && (
            <label className="flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-sm">
              <input type="checkbox" className="mt-0.5 size-5" checked={createCats} onChange={(e) => setCreateCats(e.target.checked)} />
              <span>
                Create new categories: <b>{preview.unknownCategories.join(", ")}</b>. If unticked, those guests get no category.
              </span>
            </label>
          )}
          <div className="max-h-[60vh] overflow-auto rounded-xl border border-stone-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-stone-50 text-left text-stone-600">
                <tr>
                  <th className="p-2">Row</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">Name</th>
                  <th className="hidden p-2 sm:table-cell">Phone</th>
                  <th className="hidden p-2 md:table-cell">Invited to</th>
                  <th className="p-2 text-right">People</th>
                  <th className="p-2">Details</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.rowNumber} className={cn("border-t border-stone-100 align-top", r.status === "ERROR" && "bg-red-50/50")}>
                    <td className="p-2 text-stone-500">{r.rowNumber}</td>
                    <td className="p-2">{STATUS_BADGE[r.status]}</td>
                    <td className="p-2 font-medium">{r.name || "—"}</td>
                    <td className="hidden whitespace-nowrap p-2 sm:table-cell">{r.phone || (!r.whatsapp && "No number")}{r.whatsapp && <span className="block text-xs text-stone-500">WhatsApp {r.whatsapp}</span>}</td>
                    <td className="hidden p-2 md:table-cell">{r.invitedTo.join(", ")}</td>
                    <td className="p-2 text-right">{r.status === "ERROR" ? "" : r.headcount}</td>
                    <td className="p-2 text-xs">
                      {r.errors.map((e, i) => (
                        <div key={i} className="text-red-700">{e.column}: {e.message}</div>
                      ))}
                      {r.duplicateOf && <div>{duplicateMessage(r.duplicateOf, r.sameBy!)}</div>}
                      {r.addNumberTo && <a className="font-medium text-brand-700 underline" href={`/f/${functionId}/guests/${r.addNumberTo}`} target="_blank" rel="noreferrer">They have no number yet. Open them to add it</a>}
                      {r.duplicateOfRow && <div>{r.sameBy === "NAME" ? "Same name and category as row" : "Same number as row"} {r.duplicateOfRow}</div>}
                      {r.status === "DUPLICATE" && (
                        <label className="mt-1 flex items-center gap-1 font-medium">
                          <input type="checkbox" className="size-4" checked={addAnyway.has(r.rowNumber)}
                            onChange={(e) => setAddAnyway((s) => { const n = new Set(s); if (e.target.checked) n.add(r.rowNumber); else n.delete(r.rowNumber); return n; })} />
                          Add anyway
                        </label>
                      )}
                      {r.newCategory && r.status !== "ERROR" && <div className="text-sky-700">New category: {r.category}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button className="w-full" disabled={pending || toImport === 0} onClick={() => void doCommit()}>
            {pending ? "Importing…" : `Import ${toImport} guest${toImport === 1 ? "" : "s"}`}
          </Button>
          <p className="text-xs text-stone-500">Rows with errors are not imported. You can download them afterwards, fix them and upload again.</p>
        </Card>
      )}
    </div>
  );
}
