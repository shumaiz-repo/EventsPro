"use client";

import { AlertTriangle, RotateCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { ApiFailure } from "./api";

/** Sticky banner for a failed save that is worth retrying, or an inline message otherwise. */
export function SaveError({ error, onRetry, onDismiss }: { error: ApiFailure | null; onRetry: () => void; onDismiss: () => void }) {
  if (!error) return null;
  if (error.retryable) {
    return (
      <div role="alert" className="no-print sticky top-2 z-40 mb-3 flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 shadow">
        <AlertTriangle className="size-5 shrink-0" />
        <span className="flex-1">Couldn&apos;t save. Check your connection — your entry is kept.</span>
        <button onClick={onRetry} className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-amber-600 px-3 font-semibold text-white">
          <RotateCw className="size-4" /> Retry
        </button>
        <button onClick={onDismiss} aria-label="Dismiss" className="p-2">
          <X className="size-4" />
        </button>
      </div>
    );
  }
  return (
    <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
      {error.message}
    </p>
  );
}

export function useToast() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2500);
    return () => clearTimeout(t);
  }, [msg]);
  const node = msg ? (
    <div role="status" className="fixed inset-x-0 bottom-24 z-50 mx-auto w-fit rounded-full bg-stone-900 px-4 py-2 text-sm text-white shadow-lg md:bottom-8">
      {msg}
    </div>
  ) : null;
  return { toast: setMsg, toastNode: node };
}
