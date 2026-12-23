"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { AI_PROVIDERS, AI_PROVIDER_KEYS } from "@/lib/ai-options";
import type { AssistantSettingsDto } from "@/lib/services/ai-keys";
import { api, useAction } from "../api";
import { SaveError, useToast } from "../Feedback";
import { Badge, Button, Card, Chip, Field, inputCls } from "../ui";

export function AssistantSettings({ functionId, data, inPlan }: { functionId: string; data: AssistantSettingsDto; inPlan: boolean }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [key, setKey] = useState("");
  const keyUrl = `/api/assistant/key?functionId=${functionId}`;
  const service = AI_PROVIDERS[data.provider];
  const saved = data.keys.find((k) => k.provider === data.provider);
  const usesSiteKey = !saved && data.siteKeyAllowed && data.siteKeys.includes(data.provider);
  const ready = !!saved || usesSiteKey;

  const save = (patch: object, msg: string) =>
    void run(async () => {
      await api(`/api/functions/${functionId}`, { method: "PATCH", body: patch });
      toast(msg);
      router.refresh();
    });

  return (
    <div className="space-y-4">
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-xl">
            <h2 className="flex items-center gap-2 font-semibold">AI assistant {!data.enabled ? <Badge>Off</Badge> : ready ? <Badge tone="green">On</Badge> : <Badge tone="amber">Needs a key</Badge>}</h2>
            <p className="mt-1 text-sm text-stone-600">
              Your team can add guests by typing a message, pasting a list or sending a screenshot. It asks about what is missing, and nothing is saved until someone checks it.
            </p>
          </div>
          <Button
            variant={data.enabled ? "secondary" : "primary"} disabled={pending || (!data.enabled && (!inPlan || !ready))}
            onClick={() => save({ aiEnabled: !data.enabled }, data.enabled ? "Assistant turned off" : "Assistant turned on")}
          >
            {data.enabled ? "Turn off" : "Turn on"}
          </Button>
        </div>
        {!inPlan ? <p className="mt-3 text-sm text-amber-800">The assistant is not part of this event&apos;s plan.</p> : !ready && !data.enabled && <p className="mt-3 text-sm text-amber-800">Add a key below first.</p>}
        <p className="mt-3 text-sm text-stone-600">Names and numbers sent to the assistant go to {service.company}. Guests already on the list are not sent.</p>
      </Card>

      {inPlan && (
        <Card className="space-y-4">
          <div>
            <h2 className="font-semibold">AI service and key</h2>
            <p className="mt-1 text-sm text-stone-600">Use your own account with one of these companies. They charge you directly for what the assistant uses.</p>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="AI service">
            {AI_PROVIDER_KEYS.map((k) => (
              <Chip key={k} selected={data.provider === k} onClick={() => { if (!pending && data.provider !== k) { setKey(""); save({ aiProvider: k }, `${AI_PROVIDERS[k].label} chosen`); } }}>
                {AI_PROVIDERS[k].label}{data.keys.some((s) => s.provider === k) && " ✓"}
              </Chip>
            ))}
          </div>
          {saved && <p className="text-sm text-stone-700">A {service.label} key ending in <strong>{saved.ending}</strong> is saved. Added by {saved.addedBy}.</p>}
          {usesSiteKey && <p className="text-sm text-stone-700">This event uses the site&apos;s {service.label} key. Add your own key to use that instead.</p>}
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await api(keyUrl, { method: "PUT", body: { provider: data.provider, key } });
                setKey("");
                toast(data.enabled ? "The key works and is saved" : "The key works and is saved. Now turn the assistant on");
                router.refresh();
              });
            }}
          >
            <Field label={saved ? `New ${service.label} API key` : `${service.label} API key`} required hint="Checked with the company, stored encrypted and never shown again.">
              <input type="password" className={inputCls} required value={key} onChange={(e) => setKey(e.target.value)} autoComplete="new-password" spellCheck={false} />
            </Field>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={pending || !key.trim()}>{pending ? "Checking…" : "Check and save"}</Button>
              {saved && (
                <Button type="button" variant="ghost" disabled={pending} onClick={() => confirm(`Remove the saved ${service.label} key?`) && void run(async () => { await api(keyUrl, { method: "DELETE", body: { provider: data.provider } }); toast("Key removed"); router.refresh(); })}>
                  Remove key
                </Button>
              )}
              <a href={service.keyUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-brand-700 underline">Get a {service.label} key <ExternalLink className="size-4" aria-hidden /></a>
            </div>
          </form>
          <p className="text-sm text-stone-600">
            {data.provider === "GEMINI"
              ? "Google offers a free Gemini key. With a free key, Google may use what you send to improve its products. With a paid key it does not."
              : `A ${service.label} subscription does not include API use. You add credit for it separately.`}
          </p>
          <p className="text-sm text-stone-600">
            Used on your own key this month: about ${data.spent.toFixed(2)}. The assistant stops at ${data.limit.toFixed(2)} a month for this event. You can also set a limit in your {service.company} account.
          </p>
        </Card>
      )}

      {data.isSiteOwner && (
        <Card className="space-y-3">
          <h2 className="font-semibold">Site key <span className="text-sm font-normal text-stone-500">(only you see this)</span></h2>
          <p className="text-sm text-stone-600">
            {data.siteKeys.length ? `The site has a key for ${data.siteKeys.map((k) => AI_PROVIDERS[k].label).join(", ")}. If you allow it, this event can use it and you pay the cost.` : "The site has no AI keys of its own. This event needs its own key."}
          </p>
          {(data.siteKeys.length > 0 || data.siteKeyAllowed) && (
            <Button variant="secondary" disabled={pending} onClick={() => save({ aiSiteKey: !data.siteKeyAllowed }, data.siteKeyAllowed ? "This event no longer uses the site key" : "This event can use the site key")}>
              {data.siteKeyAllowed ? "Stop using the site key" : "Allow the site key"}
            </Button>
          )}
        </Card>
      )}
      {toastNode}
    </div>
  );
}
