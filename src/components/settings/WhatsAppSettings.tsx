"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Copy } from "lucide-react";
import type { TemplateStatus, WhatsAppSettingsDto } from "@/lib/services/whatsapp";
import { api, useAction } from "../api";
import { SaveError, useToast } from "../Feedback";
import { Badge, Button, Card, Field, inputCls } from "../ui";

const KIND = { INVITE: "Invitation", REMINDER: "Reminder", PASS: "Entry pass" } as const;
const STATUS: Record<string, { label: string; tone: "green" | "amber" | "red" | "stone" }> = {
  APPROVED: { label: "Approved", tone: "green" },
  PENDING: { label: "Waiting for WhatsApp", tone: "amber" },
  REJECTED: { label: "Rejected", tone: "red" },
  MISSING: { label: "Not sent for approval", tone: "stone" },
};

export function WhatsAppSettings({ functionId, data, inPlan }: { functionId: string; data: WhatsAppSettingsDto; inPlan: boolean }) {
  const router = useRouter();
  const c = data.connection;
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [v, setV] = useState({ phoneNumberId: c?.phoneNumberId ?? "", wabaId: c?.wabaId ?? "", token: "", appSecret: "" });
  const [templates, setTemplates] = useState<TemplateStatus[] | null>(null);
  const url = `/api/whatsapp?functionId=${functionId}`;
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const copy = (s: string) => void navigator.clipboard.writeText(s).then(() => toast("Copied"));
  const loadTemplates = (method: "GET" | "POST") =>
    run(async () => setTemplates((await api<{ templates: TemplateStatus[] }>(`/api/whatsapp/templates?functionId=${functionId}`, { method })).templates));

  return (
    <div className="space-y-4">
      <Card className="space-y-2">
        <h2 className="font-semibold">From your own WhatsApp <Badge tone="green">Ready</Badge></h2>
        <p className="text-sm text-stone-600">On the Invitations page, tap a guest and WhatsApp opens with the message ready. You press Send. It is free and needs no setup. Guests answer on their invitation page, and EventsPro cannot see your WhatsApp chats.</p>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">Connected sender {c ? <Badge tone="green">Connected</Badge> : !inPlan && <Badge tone="amber">Not in this plan</Badge>}</h2>
        <p className="text-sm text-stone-600">Sends to many guests at once, records their WhatsApp replies here and shows if a message was delivered. It uses the official WhatsApp Business Platform from Meta.</p>
        {c && <p className="font-medium">{c.verifiedName ?? "Sender"}{c.displayNumber && `, ${c.displayNumber}`}</p>}
        <details className="text-sm text-stone-700" open={inPlan && !c}>
          <summary className="min-h-10 cursor-pointer font-medium">What you need</summary>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>EventsPro online with an https address. {data.publicSite ? "This site has one." : "This site does not have one yet."}</li>
            <li>A Meta business account and an app with WhatsApp added, from <a className="font-medium text-brand-700 underline" href="https://developers.facebook.com" target="_blank" rel="noreferrer">developers.facebook.com</a>.</li>
            <li>A phone number for sending that can get a call or SMS. A number already used in the WhatsApp app cannot be used unless you delete that WhatsApp account first, so use a separate number.</li>
            <li>A payment method in your Meta account. Meta charges you directly for messages. Prices depend on the guest&apos;s country.</li>
            <li>An access token for a system user, with the permissions whatsapp_business_messaging and whatsapp_business_management.</li>
            <li>Meta&apos;s approval of the message texts. You can send them for approval from this page.</li>
            <li>Guests who agreed to get WhatsApp messages from you.</li>
          </ol>
          <p className="mt-2">A new account can start chats with 250 different people in 24 hours. Verifying your business with Meta raises this.</p>
        </details>
      </Card>

      {inPlan && (
        <form onSubmit={(e) => { e.preventDefault(); void run(async () => { await api(url, { method: "PUT", body: v }); setV({ ...v, token: "", appSecret: "" }); toast("Connected"); router.refresh(); }); }}>
          <Card className="space-y-4">
            <h2 className="font-semibold">{c ? "Change the connection" : "Connect"}</h2>
            <Field label="Phone number ID" required hint="In your Meta app under WhatsApp, API Setup. It is not the phone number."><input className={inputCls} inputMode="numeric" required value={v.phoneNumberId} onChange={set("phoneNumberId")} autoComplete="off" /></Field>
            <Field label="WhatsApp Business Account ID" required hint="On the same page."><input className={inputCls} inputMode="numeric" required value={v.wabaId} onChange={set("wabaId")} autoComplete="off" /></Field>
            <Field label="Access token" required={!c} hint={c ? "Saved. Leave empty to keep it." : "Stored encrypted and never shown again."}><input type="password" className={inputCls} required={!c} value={v.token} onChange={set("token")} autoComplete="new-password" /></Field>
            <Field label="App secret" required={!c} hint={c ? "Saved. Leave empty to keep it." : "In your Meta app under App settings, Basic. It proves that replies really come from WhatsApp."}><input type="password" className={inputCls} required={!c} value={v.appSecret} onChange={set("appSecret")} autoComplete="new-password" /></Field>
            <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={pending}>{pending ? "Checking…" : c ? "Check and save" : "Connect"}</Button>
              {c && <Button type="button" variant="ghost" disabled={pending} onClick={() => confirm("Disconnect this sender? The saved keys are deleted, and new WhatsApp replies are no longer recorded.") && void run(async () => { await api(url, { method: "DELETE" }); router.refresh(); })}>Disconnect</Button>}
            </div>
          </Card>
        </form>
      )}

      {c && (
        <>
          <Card className="space-y-3">
            <h2 className="font-semibold">Receive replies {c.webhookSeenAt ? <Badge tone="green">Working</Badge> : <Badge tone="amber">Nothing received yet</Badge>}</h2>
            <p className="text-sm text-stone-600">In your Meta app, open WhatsApp, Configuration. Enter these two values and subscribe to the field called messages.</p>
            {([["Callback URL", c.webhookUrl], ["Verify token", c.verifyToken]] as const).map(([label, value]) => (
              <div key={label}>
                <div className="text-sm font-medium text-stone-700">{label}</div>
                <div className="flex items-center gap-2"><code className="min-w-0 flex-1 break-all rounded-lg bg-stone-100 p-2 text-xs">{value}</code><Button variant="secondary" aria-label={`Copy ${label}`} onClick={() => copy(value)}><Copy className="size-4" /></Button></div>
              </div>
            ))}
          </Card>
          <Card className="space-y-3">
            <h2 className="font-semibold">Message texts</h2>
            <p className="text-sm text-stone-600">WhatsApp must approve these before you can send. They are in English.</p>
            {templates?.map((t) => (
              <div key={t.kind} className="border-t border-stone-100 pt-2 text-sm">
                <div className="flex items-center gap-2 font-medium">{KIND[t.kind]} <Badge tone={STATUS[t.status]?.tone ?? "amber"}>{STATUS[t.status]?.label ?? t.status}</Badge></div>
                <p className="mt-1 text-stone-600">{t.text}</p>
                {t.reason && <p className="mt-1 text-red-700">Reason: {t.reason}</p>}
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={pending} onClick={() => void loadTemplates("GET")}>Check status</Button>
              {templates?.some((t) => t.status === "MISSING") && <Button disabled={pending || !data.publicSite} onClick={() => void loadTemplates("POST")}>Send for approval</Button>}
            </div>
          </Card>
        </>
      )}
      {toastNode}
    </div>
  );
}
