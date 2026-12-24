"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { FIRST_COUNTRIES, OTHER_COUNTRIES, countryOf, joinPhone, phoneWarning, splitPhone, type Country } from "@/lib/countries";
import { cn, inputCls } from "./ui";

/** India, the UAE and the GCC first, then every other country by name. */
export function CountryOptions({ current }: { current: string }) {
  const option = (c: Country) => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>;
  return (
    <>
      {!countryOf(current) && <option value={current}>{current}</option>}
      {FIRST_COUNTRIES.map(option)}
      <optgroup label="Other countries">{OTHER_COUNTRIES.map(option)}</optgroup>
    </>
  );
}

interface Props {
  /** "+971 50 123 4567", or "" for no number. Numbers saved without a code use the default country. */
  value: string;
  onChange: (value: string) => void;
  defaultCountryCode?: string;
  id?: string;
  /** Read out for the number box when there is no visible label. */
  label?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  autoComplete?: string;
  className?: string;
}

/** Pick the country, then type only the number. */
export function PhoneInput({ value, onChange, defaultCountryCode = "+91", id, label, placeholder = "Number", required, disabled, autoComplete = "off", className }: Props) {
  const split = splitPhone(value, defaultCountryCode);
  const [picked, setPicked] = useState(split.code);
  const [left, setLeft] = useState(false);
  // An empty box has no code of its own, so the picker remembers it.
  const code = split.national ? split.code : picked;
  const warning = left ? phoneWarning(value, defaultCountryCode) : null;
  const what = label ?? "phone number";

  return (
    <div className={className}>
      <div className="flex gap-2">
        <span className="relative shrink-0">
          <span aria-hidden className={cn("flex h-full min-h-11 items-center gap-1 rounded-xl border border-stone-300 px-3 text-base tabular-nums", disabled ? "bg-stone-100 text-stone-500" : "bg-white")}>
            <span className="text-xs text-stone-500">{countryOf(code)?.short}</span>{code}<ChevronDown className="size-4 text-stone-500" />
          </span>
          <select
            aria-label={`Country, ${what}`}
            className="absolute inset-0 w-full cursor-pointer rounded-xl text-base opacity-0 disabled:cursor-default [&:focus-visible]:opacity-20"
            value={code}
            disabled={disabled}
            onChange={(e) => { setPicked(e.target.value); if (split.national) onChange(joinPhone(e.target.value, split.national)); }}
          >
            <CountryOptions current={code} />
          </select>
        </span>
        <input
          id={id}
          aria-label={id ? undefined : what}
          type="tel"
          inputMode="tel"
          className={cn(inputCls, "min-w-0 flex-1")}
          placeholder={placeholder}
          maxLength={24}
          value={split.national}
          required={required}
          disabled={disabled}
          autoComplete={autoComplete}
          onFocus={() => setLeft(false)}
          onBlur={() => setLeft(true)}
          onChange={(e) => {
            const next = joinPhone(code, e.target.value);
            setPicked(next ? splitPhone(next, code).code : code);
            onChange(next);
          }}
        />
      </div>
      {warning && <p className="mt-1 text-xs text-amber-800">{warning}</p>}
    </div>
  );
}

/** The same with a visible label and a hint. */
export function PhoneField({ label, hint, className, ...props }: Omit<Props, "id"> & { label: string; hint?: ReactNode }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-stone-700">
        {label}{props.required && <span className="text-red-600"> *</span>}
      </label>
      <PhoneInput id={id} label={label} {...props} />
      {hint && <span className="mt-1 block text-xs text-stone-500">{hint}</span>}
    </div>
  );
}
