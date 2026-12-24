"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { api, useAction } from "./api";
import { SaveError } from "./Feedback";
import { emptyProfile, profilePayload, ProfileFields, type ProfileKind } from "./ProfileFields";
import { PhoneField } from "./PhoneInput";
import { Button, Card, Field, inputCls, cn } from "./ui";

interface TypeOption {
  key: string;
  label: string;
  profile: ProfileKind;
  subFunctions: string[];
}

const STEPS = ["Type", "Basics", "Details"];

export function CreateFunctionWizard({ types, defaultHostName }: { types: TypeOption[]; defaultHostName: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [type, setType] = useState(types[0].key);
  const [basics, setBasics] = useState({ name: "", eventDate: "", venueName: "", venueCity: "", hostName: defaultHostName, hostPhone: "", notes: "" });
  const [touched, setTouched] = useState(false);
  const [profile, setProfile] = useState(emptyProfile());
  const { pending, error, setError, run, retry } = useAction();
  const selected = types.find((t) => t.key === type)!;

  const missing = {
    name: basics.name.trim().length < 2 ? "Enter a function name" : null,
    eventDate: !basics.eventDate ? "Pick the main date" : null,
    venueName: !basics.venueName.trim() ? "Enter the main venue" : null,
    venueCity: !basics.venueCity.trim() ? "Enter the town or city" : null,
    hostName: !basics.hostName.trim() ? "Enter the host name" : null,
  };
  const basicsOk = Object.values(missing).every((v) => !v);
  const setB = (k: keyof typeof basics) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setBasics({ ...basics, [k]: e.target.value });

  const submit = (withProfile: boolean) =>
    run(async () => {
      const { relatives, ...p } = profilePayload(profile);
      const res = await api<{ id: string }>("/api/functions", {
        body: {
          ...basics,
          type,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          hostPhone: basics.hostPhone || null,
          notes: basics.notes || null,
          ...(withProfile ? { profile: p, relatives } : {}),
        },
      });
      router.push(`/f/${res.id}`);
    });

  return (
    <div>
      <button onClick={() => (step === 0 ? router.push("/") : setStep(step - 1))} className="mb-3 inline-flex min-h-11 items-center gap-1 text-sm text-stone-600">
        <ArrowLeft className="size-4" /> Back
      </button>
      <h1 className="mb-1 text-2xl font-bold">Create a function</h1>
      <ol className="mb-5 flex gap-2 text-sm">
        {STEPS.map((s, i) => (
          <li key={s} className={cn("rounded-full px-3 py-1", i === step ? "bg-brand-700 text-white" : i < step ? "bg-brand-100 text-brand-800" : "bg-stone-200 text-stone-600")}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />

      {step === 0 && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {types.map((t) => (
              <button key={t.key} type="button" onClick={() => setType(t.key)} className={cn("rounded-2xl border-2 bg-white p-4 text-left", t.key === type ? "border-brand-700" : "border-stone-200")}>
                <div className="flex items-center justify-between font-semibold">
                  {t.label}
                  {t.key === type && <Check className="size-5 text-brand-700" />}
                </div>
                <div className="mt-1 text-xs text-stone-500">{t.subFunctions.join(" · ")}</div>
              </button>
            ))}
          </div>
          <Button className="w-full" onClick={() => setStep(1)}>
            Continue
          </Button>
        </div>
      )}

      {step === 1 && (
        <Card className="space-y-4">
          <Field label="Function name" required error={touched ? missing.name : null}>
            <input className={inputCls} placeholder={type === "WEDDING" ? "Our Family Wedding" : "Family get-together"} value={basics.name} onChange={setB("name")} />
          </Field>
          <Field label="Main event date" required error={touched ? missing.eventDate : null}>
            <input type="date" className={inputCls} value={basics.eventDate} onChange={setB("eventDate")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Main venue" required error={touched ? missing.venueName : null}>
              <input className={inputCls} placeholder="Auditorium or house name" value={basics.venueName} onChange={setB("venueName")} />
            </Field>
            <Field label="Town or city" required error={touched ? missing.venueCity : null}>
              <input className={inputCls} placeholder="Kozhikode" value={basics.venueCity} onChange={setB("venueCity")} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Host or contact name" required error={touched ? missing.hostName : null}>
              <input className={inputCls} value={basics.hostName} onChange={setB("hostName")} />
            </Field>
            <PhoneField label="Contact phone" value={basics.hostPhone} onChange={(hostPhone) => setBasics({ ...basics, hostPhone })} />
          </div>
          <Field label="Notes">
            <textarea className={inputCls} rows={2} value={basics.notes} onChange={setB("notes")} />
          </Field>
          <Button
            className="w-full"
            onClick={() => {
              setTouched(true);
              if (basicsOk) setStep(2);
            }}
          >
            Continue
          </Button>
        </Card>
      )}

      {step === 2 && (
        <Card className="space-y-4">
          <div>
            <h2 className="font-semibold">{selected.profile === "WEDDING" ? "Wedding card details" : "Card details"} (optional)</h2>
            <p className="text-sm text-stone-600">
              Saved now for the invitation card later. You can skip this and fill it in Settings at any time. Dates and venues for each sub-function are set in Settings → Sub-functions.
            </p>
          </div>
          <ProfileFields kind={selected.profile} value={profile} onChange={setProfile} />
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button className="flex-1" disabled={pending} onClick={() => submit(true)}>
              {pending ? "Creating…" : "Create function"}
            </Button>
            <Button variant="secondary" className="flex-1" disabled={pending} onClick={() => submit(false)}>
              Skip details and create
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
