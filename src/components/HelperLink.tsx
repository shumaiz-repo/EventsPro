"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { helperFinishAction } from "@/app/actions";
import { Button } from "./ui";

/** For the button in the WhatsApp answer. Its key signs the helper in, in whichever browser the phone opens. */
export function HelperLink({ token, linkKey, askFirst }: { token: string; linkKey: string; askFirst: boolean }) {
  const [busy, setBusy] = useState(!askFirst);
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  const open = useCallback(async () => {
    if (started.current) return;
    started.current = true;
    setBusy(true);
    setFailed(false);
    const r = await helperFinishAction(token, linkKey).catch(() => ({ error: "offline" }));
    if (!r?.error) return; // on the way to the guest list
    started.current = false;
    setBusy(false);
    setFailed(true);
  }, [token, linkKey]);

  useEffect(() => {
    if (!askFirst) void open();
  }, [askFirst, open]);

  if (busy) return <p role="status" className="rounded-xl bg-emerald-50 p-4 text-center font-semibold text-emerald-900">Thank you! Opening the guest list…</p>;
  return (
    <div className="space-y-4">
      {failed && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-amber-900">Could not open the guest list. Check your internet and try again.</p>}
      {/* After a failure the page is loaded again, because the key may be used up by now. */}
      <Button className="min-h-14 w-full text-lg" onClick={() => (failed ? window.location.reload() : void open())}>{failed ? "Try again" : "Open guest list"}</Button>
    </div>
  );
}
