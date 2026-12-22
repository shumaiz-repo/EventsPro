"use client";

import { QUESTIONS, customKey, type CustomQuestion, type Preferences } from "@/lib/preferences";
import { Chip, Field, inputCls } from "./ui";

/** The same questions for the guest (their wording) and for the organiser (short labels). */
export function QuestionFields({ keys, custom, value, onChange, forGuest = false }: {
  keys: readonly string[];
  custom: CustomQuestion[];
  value: Preferences;
  onChange: (v: Preferences) => void;
  forGuest?: boolean;
}) {
  const set = (k: string, v: Preferences[string]) => onChange({ ...value, [k]: v });
  const str = (k: string) => (typeof value[k] === "string" ? (value[k] as string) : "");
  return (
    <div className="space-y-4">
      {QUESTIONS.filter((q) => keys.includes(q.key)).map((q) => {
        const label = forGuest ? q.ask : q.label;
        if (q.type === "text") {
          return <Field key={q.key} label={label}><input className={inputCls} maxLength={300} value={str(q.key)} onChange={(e) => set(q.key, e.target.value)} /></Field>;
        }
        if (q.type === "counts") {
          const counts = (typeof value[q.key] === "object" ? value[q.key] : {}) as Record<string, number>;
          return (
            <fieldset key={q.key}>
              <legend className="mb-1 text-sm font-medium text-stone-700">{label}</legend>
              <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {q.options!.map((o) => (
                  <label key={o} className="flex items-center justify-between gap-2 text-sm">
                    <span className="min-w-0">{o}</span>
                    <input
                      className={`${inputCls} w-20! shrink-0 text-center`} type="number" inputMode="numeric" min={0} max={50} value={counts[o] || ""}
                      onChange={(e) => set(q.key, { ...counts, [o]: Number(e.target.value) || 0 })}
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          );
        }
        const v = str(q.key);
        return (
          <fieldset key={q.key}>
            <legend className="mb-1 text-sm font-medium text-stone-700">{label}</legend>
            <div className="flex gap-2">
              {(["yes", "no"] as const).map((a) => (
                <Chip key={a} selected={v === a} aria-label={`${q.label}: ${a}`} onClick={() => set(q.key, v === a ? "" : a)}>{a === "yes" ? "Yes" : "No"}</Chip>
              ))}
            </div>
            {v === "yes" && !!q.details?.length && (
              <div className="mt-2 grid gap-3 rounded-xl bg-stone-50 p-3 sm:grid-cols-2">
                {q.details.map((d) => (
                  <Field key={d.key} label={d.label} className={d.type === "text" ? "sm:col-span-2" : ""}>
                    <input className={inputCls} type={d.type} maxLength={d.type === "text" ? 300 : undefined} value={str(d.key)} onChange={(e) => set(d.key, e.target.value)} />
                  </Field>
                ))}
              </div>
            )}
          </fieldset>
        );
      })}
      {custom.map((c) => (
        <Field key={c.id} label={c.label}><input className={inputCls} maxLength={300} value={str(customKey(c.id))} onChange={(e) => set(customKey(c.id), e.target.value)} /></Field>
      ))}
    </div>
  );
}

/** Chips to choose which questions are asked. */
export function QuestionPicker({ value, onChange, disabled }: { value: string[]; onChange: (keys: string[]) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {QUESTIONS.map((q) => (
        <Chip key={q.key} selected={value.includes(q.key)} disabled={disabled} onClick={() => onChange(value.includes(q.key) ? value.filter((k) => k !== q.key) : [...value, q.key])}>{q.label}</Chip>
      ))}
    </div>
  );
}
