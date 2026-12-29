"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle } from "lucide-react";
import { helperFinishAction, helperStartAction } from "@/app/actions";
import type { HelperTry } from "@/lib/services/helper-invites";
import { api } from "./api";
import { Button, cn } from "./ui";

interface Props {
  token: string;
  phoneEnding: string;
  /** A try this browser started before the page was closed or reloaded. */
  started: { state: HelperTry; url: string } | null;
}

/** Three steps a person without email can follow: open WhatsApp, press send, come back. */
export function HelperSignIn({ token, phoneEnding, started }: Props) {
  const [state, setState] = useState<HelperTry | null>(started?.state ?? null);
  const [url, setUrl] = useState(started?.url ?? "");
  const [tapped, setTapped] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);

  // The message is prepared before the tap. Phones open the WhatsApp app only from a real link that is tapped.
  const prepare = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setError("");
    const r = await helperStartAction(token).catch(() => ({ url: undefined, error: "Could not reach EventsPro. Check your internet and try again." }));
    busy.current = false;
    if (r.url) {
      setUrl(r.url);
      setState("WAITING");
    } else setError(r.error ?? "Please try again.");
  }, [token]);

  useEffect(() => {
    if (state === null) void prepare();
    if (state !== "VERIFIED" || busy.current) return;
    busy.current = true;
    void helperFinishAction(token).catch(() => ({ error: "Could not reach EventsPro. Check your internet and try again." })).then((r) => {
      busy.current = false;
      if (r?.error) {
        setState("EXPIRED");
        setUrl("");
        setError(r.error);
      }
    });
  }, [state, prepare, token]);

  const waiting = state === "WAITING" || state === "WRONG_NUMBER";
  useEffect(() => {
    if (!waiting) return;
    let stop = false;
    const check = async () => {
      if (document.hidden) return;
      const r = await api<{ state: HelperTry }>(`/api/helper-sign-in/${encodeURIComponent(token)}`).catch(() => null);
      if (stop || !r) return;
      // Too old, or the button in WhatsApp already signed them in. The server knows which.
      if (r.state === "EXPIRED") window.location.reload();
      else setState(r.state);
    };
    const timer = setInterval(check, 2500);
    document.addEventListener("visibilitychange", check); // at once when they come back from WhatsApp
    return () => {
      stop = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [waiting, token]);

  if (state === "VERIFIED") return <p role="status" className="rounded-xl bg-emerald-50 p-4 text-center font-semibold text-emerald-900">Thank you! Opening the guest list…</p>;

  if (error) {
    return (
      <div className="space-y-4">
        <p role="alert" className="rounded-xl bg-amber-50 p-3 text-amber-900">{error}</p>
        <Button className="min-h-14 w-full text-lg" onClick={() => { setTapped(false); void prepare(); }}>Try again</Button>
      </div>
    );
  }

  const button = (label: string, main: boolean) => (
    <a
      href={url || undefined}
      target="_blank"
      rel="noreferrer"
      aria-disabled={!url}
      onClick={() => url && setTapped(true)}
      className={cn("flex min-h-14 items-center justify-center gap-2 rounded-xl px-4 text-lg font-semibold", !url ? "bg-stone-300 text-white" : main ? "bg-brand-700 text-white hover:bg-brand-800" : "border border-stone-300 bg-white")}
    >
      <MessageCircle className="size-6" aria-hidden /> {url ? label : "Please wait…"}
    </a>
  );

  if (tapped || state === "WRONG_NUMBER") {
    return (
      <div className="space-y-4">
        <div role="status" className="space-y-2 rounded-xl bg-brand-50 p-4 text-brand-900">
          <p className="text-lg font-semibold">Press Send in WhatsApp.</p>
          <p>You get an answer with a button that opens the guest list. You can also come back to this page.</p>
          <p>Do not change the message.</p>
        </div>
        {state === "WRONG_NUMBER" && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-900">
            The message came from another number. Send it from the WhatsApp number ending in <strong>{phoneEnding}</strong>, or ask the person who invited you to add your other number.
          </p>
        )}
        {button("Open WhatsApp again", false)}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-stone-700">
        <li>Tap the green button. WhatsApp opens with a message.</li>
        <li>Press Send.</li>
        <li>Tap <strong>Open guest list</strong> in the answer you get, or come back to this page.</li>
      </ol>
      {button("Continue with WhatsApp", true)}
      <p className="text-sm text-stone-500">Use the WhatsApp number ending in {phoneEnding}. You do not need an email or a password.</p>
    </div>
  );
}
