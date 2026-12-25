"use client";

import { useActionState } from "react";
import { Mail } from "lucide-react";
import { emailCodeAction, type EmailCodeState } from "@/app/actions";
import { Button, Field, inputCls } from "./ui";

/** Sign in with a code sent by email: first the address, then the code. */
export function EmailCodeForm({ redirectTo }: { redirectTo: string }) {
  const [state, action, pending] = useActionState<EmailCodeState, FormData>(emailCodeAction, { step: "email", email: "" });
  const link = "min-h-11 font-medium text-brand-700 underline disabled:text-stone-400";

  // "key" gives each step a fresh form, so the field of the new step takes the focus.
  return state.step === "email" ? (
    <form key="email" action={action} className="space-y-3">
      <Field label="Your email" error={state.error}>
        <input name="email" type="email" required maxLength={254} autoComplete="email" defaultValue={state.email} placeholder="you@example.com" className={inputCls} />
      </Field>
      <Button variant="secondary" className="w-full" type="submit" name="intent" value="send" disabled={pending}>
        <Mail className="size-5" aria-hidden /> {pending ? "Sending…" : "Email me a code"}
      </Button>
    </form>
  ) : (
    <div className="space-y-1">
      <form key="code" action={action} className="space-y-3">
        <input type="hidden" name="email" value={state.email} />
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <p role="status" className="text-sm text-stone-600">
          {state.notice ?? "We sent a 6-digit code."} Look in the inbox of <strong className="break-all">{state.email}</strong>, and in spam too. It works for 10 minutes.
        </p>
        <Field label="Code" error={state.error}>
          <input name="code" required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="\s*(\d[\s\-]*){6}" title="The 6 digits from the email" maxLength={12} className={`${inputCls} text-center text-2xl font-semibold tracking-[0.3em]`} />
        </Field>
        <Button className="w-full" type="submit" name="intent" value="verify" disabled={pending}>
          {pending ? "Please wait…" : "Sign in"}
        </Button>
      </form>
      <form action={action} className="flex flex-wrap justify-between gap-x-4 text-sm">
        <input type="hidden" name="email" value={state.email} />
        <button type="submit" name="intent" value="send" disabled={pending} className={link}>Send a new code</button>
        <button type="submit" name="intent" value="change" disabled={pending} className={link}>Use another email</button>
      </form>
    </div>
  );
}
