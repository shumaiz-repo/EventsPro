import { devLoginEnabled } from "@/auth";
import { signInWithDev, signInWithGoogle } from "@/app/actions";
import { emailCodeReady } from "@/lib/services/email-code";
import { EmailCodeForm } from "./EmailCodeForm";
import { Button, inputCls } from "./ui";

export function SignInPanel({ redirectTo = "/" }: { redirectTo?: string }) {
  return (
    <div className="space-y-4">
      <form action={signInWithGoogle}>
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <Button className="w-full" type="submit">
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
            <path fill="#fff" d="M21.35 11.1H12v2.9h5.35c-.25 1.5-1.7 4.4-5.35 4.4-3.2 0-5.85-2.65-5.85-5.9s2.65-5.9 5.85-5.9c1.85 0 3.05.8 3.75 1.45l2.55-2.45C16.6 4.1 14.5 3.2 12 3.2 7.1 3.2 3.2 7.1 3.2 12s3.9 8.8 8.8 8.8c5.1 0 8.45-3.6 8.45-8.6 0-.6-.05-1.05-.1-1.1z" />
          </svg>
          Continue with Google
        </Button>
      </form>
      {emailCodeReady() && (
        <>
          <div className="flex items-center gap-3 text-sm text-stone-500 before:h-px before:flex-1 before:bg-stone-200 after:h-px after:flex-1 after:bg-stone-200">or</div>
          <EmailCodeForm redirectTo={redirectTo} />
        </>
      )}
      {devLoginEnabled && (
        <form action={signInWithDev} className="space-y-2 rounded-xl border border-dashed border-amber-400 bg-amber-50 p-3">
          <p className="text-xs font-semibold text-amber-900">Dev login (local testing only)</p>
          <input type="hidden" name="redirectTo" value={redirectTo} />
          <input name="email" type="email" required placeholder="someone@example.com" className={inputCls} />
          <input name="name" placeholder="Display name (optional)" className={inputCls} />
          <Button variant="secondary" className="w-full" type="submit">
            Sign in without Google
          </Button>
        </form>
      )}
    </div>
  );
}
