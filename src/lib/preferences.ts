// Questions an organiser can fill in for a guest, or ask the guest on their invitation page.
// Adding one here needs no migration. Safe to import in the browser.

export interface Question {
  key: string;
  group: "Food" | "Comfort and access" | "Stay and travel";
  /** Short name for the organiser. */
  label: string;
  /** What the guest reads. */
  ask: string;
  type: "yesno" | "text" | "counts";
  /** For "counts": how many people per option. */
  options?: string[];
  /** Asked after a "yes". */
  details?: { key: string; label: string; type: "text" | "date" }[];
  /** A "yes" makes a task for the team. */
  arrange?: boolean;
}

export const QUESTIONS: Question[] = [
  {
    key: "diet", group: "Food", label: "Food choice", ask: "Food choices: how many people for each?", type: "counts",
    options: ["Vegetarian", "Vegan", "Halal", "Kosher", "Jain", "Gluten-free", "Non-vegetarian"],
  },
  { key: "allergies", group: "Food", label: "Allergies", ask: "Any food allergies we should know about?", type: "text" },
  { key: "kidsMeal", group: "Food", label: "Children's meal", ask: "Do you need children's meals?", type: "yesno", details: [{ key: "kidsMeal.count", label: "How many", type: "text" }] },
  { key: "wheelchair", group: "Comfort and access", label: "Wheelchair or step-free access", ask: "Does anyone need a wheelchair or step-free access?", type: "yesno", arrange: true, details: [{ key: "wheelchair.note", label: "What would help", type: "text" }] },
  { key: "seating", group: "Comfort and access", label: "Seating", ask: "Any seating request, such as near the front or with someone?", type: "text" },
  { key: "babyCare", group: "Comfort and access", label: "Baby chair or feeding room", ask: "Do you need a baby chair or a feeding room?", type: "yesno" },
  { key: "prayer", group: "Comfort and access", label: "Prayer space", ask: "Do you need a prayer space?", type: "yesno" },
  { key: "language", group: "Comfort and access", label: "Language", ask: "Which language do you prefer?", type: "text" },
  { key: "parking", group: "Comfort and access", label: "Parking", ask: "Do you need parking?", type: "yesno", details: [{ key: "parking.vehicle", label: "Vehicle number", type: "text" }] },
  {
    key: "hotel", group: "Stay and travel", label: "Hotel", ask: "Shall we book a hotel for you?", type: "yesno", arrange: true,
    details: [
      { key: "hotel.from", label: "Arriving on", type: "date" },
      { key: "hotel.to", label: "Leaving on", type: "date" },
      { key: "hotel.note", label: "Rooms, beds or other wishes", type: "text" },
    ],
  },
  {
    key: "airportPickup", group: "Stay and travel", label: "Pickup on arrival", ask: "Shall we pick you up from the airport or station?", type: "yesno", arrange: true,
    details: [
      { key: "airportPickup.date", label: "Arrival date", type: "date" },
      { key: "airportPickup.note", label: "Airport or station, flight or train number, and time", type: "text" },
    ],
  },
  {
    key: "venuePickup", group: "Stay and travel", label: "Pickup to the venue", ask: "Do you need a ride to the venue?", type: "yesno", arrange: true,
    details: [{ key: "venuePickup.note", label: "Where to pick you up", type: "text" }],
  },
  {
    key: "venueDrop", group: "Stay and travel", label: "Drop after the event", ask: "Do you need a ride back after the event?", type: "yesno", arrange: true,
    details: [{ key: "venueDrop.note", label: "Where to drop you", type: "text" }],
  },
  {
    key: "airportDrop", group: "Stay and travel", label: "Drop for departure", ask: "Shall we take you to the airport or station when you leave?", type: "yesno", arrange: true,
    details: [
      { key: "airportDrop.date", label: "Departure date", type: "date" },
      { key: "airportDrop.note", label: "Airport or station, flight or train number, and time", type: "text" },
    ],
  },
];

export const QUESTION_KEYS = QUESTIONS.map((q) => q.key) as [string, ...string[]];
export const QUESTION_GROUPS = ["Food", "Comfort and access", "Stay and travel"] as const;
export const DEFAULT_SPECIAL = ["hotel", "airportPickup", "venuePickup", "venueDrop", "airportDrop"];

/** Yes/no and text answers are strings; "counts" answers are { option: people }. */
export type Preferences = Record<string, string | Record<string, number>>;

export interface CustomQuestion {
  id: string;
  label: string;
}
export const customKey = (id: string) => `custom:${id}`;
export const customQuestionsOf = (json: unknown): CustomQuestion[] => (Array.isArray(json) ? (json as CustomQuestion[]) : []);

const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 300) : "");

/** Copies the answers to `keys` from untrusted input onto the old answers. Everything else is ignored. */
export function cleanPreferences(old: Preferences, input: Record<string, unknown>, keys: readonly string[], custom: CustomQuestion[]): Preferences {
  const out: Preferences = { ...old };
  const put = (key: string, value: string | Record<string, number>) => {
    if (typeof value === "string" ? value : Object.keys(value).length) out[key] = value;
    else delete out[key];
  };
  for (const q of QUESTIONS) {
    if (!keys.includes(q.key) || !(q.key in input)) continue;
    const v = input[q.key];
    if (q.type === "text") put(q.key, text(v));
    else if (q.type === "counts") {
      const counts: Record<string, number> = {};
      for (const o of q.options ?? []) {
        const n = Math.floor(Number((v as Record<string, unknown> | null)?.[o]));
        if (n > 0 && n <= 50) counts[o] = n;
      }
      put(q.key, counts);
    } else {
      put(q.key, v === "yes" || v === "no" ? v : "");
      for (const d of q.details ?? []) {
        const t = v === "yes" ? text(input[d.key]) : "";
        put(d.key, d.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(t) ? "" : t);
      }
    }
  }
  for (const c of custom) if (customKey(c.id) in input) put(customKey(c.id), text(input[customKey(c.id)]));
  return out;
}

/** "Hotel: yes, arriving on 2027-01-14" style lines for the team. */
export function describePreferences(p: Preferences, custom: CustomQuestion[] = [], onlyKey?: string): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  for (const q of QUESTIONS) {
    const v = p[q.key];
    if (!v || (onlyKey && q.key !== onlyKey)) continue;
    if (typeof v !== "string") {
      lines.push({ label: q.label, value: Object.entries(v).map(([o, n]) => `${n} ${o}`).join(", ") });
      continue;
    }
    const details = (q.details ?? []).filter((d) => p[d.key]).map((d) => `${d.label}: ${p[d.key]}`);
    lines.push({ label: q.label, value: q.type === "text" ? v : [v === "yes" ? "Yes" : "No", ...details].join(". ") });
  }
  if (!onlyKey) for (const c of custom) if (p[customKey(c.id)]) lines.push({ label: c.label, value: String(p[customKey(c.id)]) });
  return lines;
}

export const ARRANGE_KEYS = QUESTIONS.filter((q) => q.arrange).map((q) => q.key);
export const arrangementLabel = (type: string) => QUESTIONS.find((q) => q.key === type)?.label ?? "Something else";
