"use client";

import { useEffect, useState } from "react";
import { Download, HardDriveUpload } from "lucide-react";
import { Button, Card, cn } from "../ui";

const RESULT: Record<string, { ok?: boolean; text: string }> = {
  saved: { ok: true, text: "Backup saved in your Google Drive." },
  cancelled: { text: "Nothing was saved, because you cancelled on Google's page." },
  expired: { text: "That took too long. Press the button again." },
  "not-allowed": { text: "Google did not get your permission. Press the button again and tick the box that lets EventsPro save files." },
  full: { text: "Your Google Drive is full. Free some space, or download the Excel file." },
  off: { text: "Google Drive backup is not switched on for this site yet. Download the Excel file for now, and tell the site owner." },
  failed: { text: "Google Drive could not save the backup. Try again, or download the Excel file." },
};

export function BackupSettings({ functionId, guests, driveReady, last, result }: {
  functionId: string;
  guests: number;
  driveReady: boolean;
  last: { at: string; by: string | null; url: string | null } | null;
  result?: string;
}) {
  const [busy, setBusy] = useState(false);
  // Coming back with the browser's Back button must not leave the button stuck.
  useEffect(() => {
    const reset = () => setBusy(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  const r = result ? RESULT[result] : undefined;
  return (
    <div className="space-y-4">
      {r && <p role="status" className={cn("rounded-xl p-3 text-sm", r.ok ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900")}>{r.text}</p>}
      <Card className="space-y-3">
        <h2 className="font-semibold">Download as Excel</h2>
        <p className="text-sm text-stone-600">
          One file with all {guests} guests, their replies and preferences, messages, special guest tasks, check-ins and your team. To put guests back, upload the same file on the Import page. That restores names, numbers, headcounts and notes, not replies or messages.
        </p>
        <a href={`/api/backup?functionId=${functionId}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800">
          <Download className="size-4" /> Download Excel
        </a>
      </Card>
      <Card className="space-y-3">
        <h2 className="font-semibold">Back up to Google Drive</h2>
        {driveReady ? (
          <>
            <p className="text-sm text-stone-600">
              Saves the same Excel file in your own Drive, in a folder called EventsPro backups. Each backup is a new file, so older ones stay. EventsPro cannot see your other files.
            </p>
            <p className="text-sm">
              {last ? <>Last backup: {last.at}{last.by && ` by ${last.by}`}.{last.url && <> <a className="font-medium text-brand-700 underline" href={last.url} target="_blank" rel="noreferrer">Open it</a></>}</> : "No Drive backup yet."}
            </p>
            <form method="post" action={`/api/drive/start?functionId=${functionId}`} onSubmit={() => setBusy(true)}>
              <Button type="submit" variant="secondary" disabled={busy}><HardDriveUpload className="size-4" /> {busy ? "Opening Google…" : "Back up to Google Drive"}</Button>
            </form>
          </>
        ) : (
          <p className="text-sm text-stone-600">This needs Google sign-in, which is not set up on this site. Use the Excel download.</p>
        )}
      </Card>
      <p className="text-sm text-stone-600">The file holds names and phone numbers. Share it only with people you trust.</p>
    </div>
  );
}
