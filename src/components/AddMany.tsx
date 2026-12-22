"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { BookUser, CheckCircle2, ClipboardPaste, FileUp, Search } from "lucide-react";
import { parsePastedList, parseVcf, uniquePhones, type ParsedContact } from "@/lib/contacts";
import { ReviewList, rowFromContact, type EventLists, type ReviewRow, type Source } from "./ReviewList";
import { Button, Card, cn, inputCls } from "./ui";

type ContactPicker = { select: (props: string[], opts: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]> };

const MAX_ROWS = 500;
const SHOWN = 200;

export function AddMany({ lists }: { lists: EventLists }) {
  const [canPick, setCanPick] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"file" | "paste" | null>(null);
  const [text, setText] = useState("");
  const [book, setBook] = useState<ParsedContact[] | null>(null);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [source, setSource] = useState<Source>("PASTE");
  const [msg, setMsg] = useState<string | null>(null);
  const [added, setAdded] = useState<number | null>(null);
  const reviewRef = useRef<HTMLDivElement>(null);

  // Only Chrome-type browsers on Android can open the phone's contact list, and only on https.
  useEffect(() => setCanPick("contacts" in navigator && "ContactsManager" in window), []);

  const review = (people: ParsedContact[], from: Source) => {
    setAdded(null);
    if (!people.length) {
      setMsg("No names or numbers found. Check the list and try again.");
      return;
    }
    const room = MAX_ROWS - rows.length;
    setMsg(people.length > room ? `Showing the first ${room}. Add these, then do the rest.` : null);
    setSource(from);
    setRows((r) => [...r, ...people.slice(0, room).map((p) => rowFromContact(lists, p))]);
    setMode(null);
    setBook(null);
    setTimeout(() => reviewRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
  };

  const pick = async () => {
    setMsg(null);
    try {
      const chosen = await (navigator as unknown as { contacts: ContactPicker }).contacts.select(["name", "tel"], { multiple: true });
      if (chosen.length) {
        review(
          chosen.map((c) => ({ name: (c.name?.[0] ?? "").trim(), phones: uniquePhones(c.tel ?? []), headcount: null, gents: null, ladies: null, kids: null })),
          "CONTACTS",
        );
      }
    } catch {
      setMsg("Your contacts could not be opened. Try a contacts file instead.");
    }
  };

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setMsg(null);
    if (file.size > 30 * 1024 * 1024) return setMsg("That file is larger than 30 MB. Export fewer contacts, or export them without photos.");
    const people = parseVcf(await file.text()).sort((a, b) => a.name.localeCompare(b.name));
    if (!people.length) return setMsg("No contacts found in that file. It should be a contacts file ending in .vcf.");
    setBook(people);
  };

  const option = "flex min-h-16 w-full items-center gap-3 rounded-2xl border bg-white p-4 text-left shadow-sm transition-colors hover:border-brand-600";

  return (
    <div className="space-y-4">
      {added !== null && (
        <Card role="status" className="flex flex-wrap items-center gap-3">
          <CheckCircle2 className="size-6 text-emerald-600" />
          <span className="flex-1 font-medium">{added} added to the guest list.{rows.length > 0 && ` ${rows.length} left below.`}</span>
          <Link href={`/f/${lists.functionId}`} className="inline-flex min-h-11 items-center font-semibold text-brand-700">View guests</Link>
        </Card>
      )}

      {!book && (
        <div className="grid gap-2 sm:grid-cols-3">
          {canPick && (
            <button type="button" className={cn(option, "border-brand-600")} onClick={() => void pick()}>
              <BookUser className="size-6 shrink-0 text-brand-700" />
              <span><span className="block font-semibold">Phone contacts</span><span className="text-sm text-stone-600">Tick people in your contacts</span></span>
            </button>
          )}
          <button type="button" aria-expanded={mode === "file"} className={cn(option, mode === "file" ? "border-brand-600" : "border-stone-200")} onClick={() => setMode(mode === "file" ? null : "file")}>
            <FileUp className="size-6 shrink-0 text-brand-700" />
            <span><span className="block font-semibold">Contacts file</span><span className="text-sm text-stone-600">Exported from any phone</span></span>
          </button>
          <button type="button" aria-expanded={mode === "paste"} className={cn(option, mode === "paste" ? "border-brand-600" : "border-stone-200")} onClick={() => setMode(mode === "paste" ? null : "paste")}>
            <ClipboardPaste className="size-6 shrink-0 text-brand-700" />
            <span><span className="block font-semibold">Paste a list</span><span className="text-sm text-stone-600">From WhatsApp or notes</span></span>
          </button>
        </div>
      )}
      {canPick === false && !book && !rows.length && (
        <p className="text-sm text-stone-600">This browser can&apos;t open your contacts directly. That works in Chrome on Android. Use a contacts file or paste a list here.</p>
      )}
      {msg && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{msg}</p>}

      {mode === "file" && !book && (
        <Card className="space-y-3">
          <h2 className="font-semibold">Choose your contacts file</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-stone-600">
            <li><b>Android:</b> in the Contacts app, look for Export and save the .vcf file.</li>
            <li><b>iPhone:</b> share or export the contact from the Contacts app and save it to Files. To export many at once, use iCloud.com on a computer.</li>
            <li><b>WhatsApp:</b> contacts someone sent you can be saved to the phone first.</li>
          </ul>
          <input type="file" accept=".vcf,text/vcard,text/x-vcard" aria-label="Contacts file" onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ""; }}
            className="w-full text-sm file:mr-3 file:min-h-11 file:rounded-xl file:border-0 file:bg-stone-200 file:px-4 file:font-semibold" />
          <p className="text-xs text-stone-500">The file stays on this device. Only the people you tick are sent to EventsPro.</p>
        </Card>
      )}

      {mode === "paste" && (
        <Card className="space-y-3">
          <label className="block">
            <span className="font-semibold">Paste names and numbers</span>
            <span className="mb-2 block text-sm text-stone-600">One household on each line. A number at the end is how many people.</span>
            <textarea className={inputCls} rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Rasheed & family 90000 00001 - 5\nNajeeb +971 50 000 0002\nAyisha Beevi 90000 00003, 2 ladies 1 kid"} />
          </label>
          <Button disabled={!text.trim()} onClick={() => { const people = parsePastedList(text); review(people, "PASTE"); if (people.length) setText(""); }}>Review list</Button>
        </Card>
      )}

      {book && <PickFromBook people={book} max={MAX_ROWS - rows.length} onCancel={() => setBook(null)} onDone={(p) => review(p, "CONTACTS_FILE")} />}

      <div ref={reviewRef} className="scroll-mt-24">
        {!book && <ReviewList lists={lists} rows={rows} setRows={setRows} source={source} onSaved={(n) => { setAdded(n); window.scrollTo({ top: 0, behavior: "smooth" }); }} />}
      </div>
    </div>
  );
}

/** A contacts file can hold thousands of people, so choose who to invite before reviewing. */
function PickFromBook({ people, max, onCancel, onDone }: { people: ParsedContact[]; max: number; onCancel: () => void; onDone: (p: ParsedContact[]) => void }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const matches = useMemo(() => {
    const term = q.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    return people
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => !term || p.name.toLowerCase().includes(term) || (digits.length >= 3 && p.phones.some((n) => n.replace(/\D/g, "").includes(digits))));
  }, [people, q]);
  const shown = matches.slice(0, SHOWN);
  const toggle = (i: number) => setPicked((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const allShown = shown.length > 0 && shown.every(({ i }) => picked.has(i));

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold">Who do you want to invite?</h2>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-stone-400" />
        <input className={cn(inputCls, "pl-10")} aria-label="Search contacts" placeholder={`Search ${people.length} contacts`} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <label className="flex min-h-10 items-center gap-3 px-3 text-sm font-medium">
        <input type="checkbox" className="size-5" checked={allShown} onChange={() => setPicked((s) => { const n = new Set(s); for (const { i } of shown) if (allShown) n.delete(i); else n.add(i); return n; })} />
        Tick all {shown.length} shown
      </label>
      <ul className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white">
        {shown.map(({ p, i }) => (
          <li key={i}>
            <label className="flex min-h-14 items-center gap-3 px-3 py-2">
              <input type="checkbox" className="size-5 shrink-0" checked={picked.has(i)} onChange={() => toggle(i)} />
              <span className="min-w-0"><span className="block truncate font-medium">{p.name || "No name"}</span><span className="block truncate text-sm text-stone-500">{p.phones.join(", ") || "No number"}</span></span>
            </label>
          </li>
        ))}
        {!shown.length && <li className="p-6 text-center text-sm text-stone-500">No one matches.</li>}
      </ul>
      {matches.length > SHOWN && <p className="text-sm text-stone-500">Showing {SHOWN} of {matches.length}. Search to find the others.</p>}
      <div className="sticky bottom-16 z-10 flex gap-2 bg-stone-50/90 py-2 backdrop-blur md:bottom-0">
        <Button className="flex-1" disabled={!picked.size || picked.size > max} onClick={() => onDone(people.filter((_, i) => picked.has(i)))}>
          {picked.size > max ? `Choose up to ${max} at a time` : `Continue with ${picked.size}`}
        </Button>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
