// What each plan includes out of the box. The site owner can change all of this on the Site page.
// Safe to import in the browser.

export const FEATURES = {
  RSVP: { label: "RSVP page", hint: "Guests confirm on their own link" },
  MESSAGES: { label: "Guest messages", hint: "Greetings and notes from guests, saved with the event" },
  EXPORT: { label: "CSV export", hint: "Download the guest list and report" },
  PREFERENCES: { label: "Guest preferences", hint: "Food, allergies, seating and access needs" },
  SPECIAL_CARE: { label: "Special guest care", hint: "Hotel, pickup and drop, handled by your team" },
  ENTRY_PASS: { label: "QR entry pass", hint: "Guests show a code, your team checks them in" },
  CUSTOM_QUESTIONS: { label: "Your own questions", hint: "Ask guests anything else" },
  WHATSAPP_SENDER: { label: "Connected WhatsApp sender", hint: "Send to many guests at once and record their replies" },
  ASSISTANT: { label: "AI assistant", hint: "Add guests by chatting" },
} as const;
export type Feature = keyof typeof FEATURES;
export const FEATURE_KEYS = Object.keys(FEATURES) as [Feature, ...Feature[]];

export interface PlanDef {
  key: string;
  name: string;
  /** Per event. null = the site owner has not set a price yet. */
  price: number | null;
  /** null = unlimited. One guest entry is one invited person or household. */
  maxGuests: number | null;
  maxApprovedMembers: number;
  maxSubFunctions: number;
  features: Feature[];
}

export const FREE_PLAN = "FREE";
const FREE: Feature[] = ["RSVP", "MESSAGES"];
const LITE: Feature[] = [...FREE, "EXPORT", "PREFERENCES", "SPECIAL_CARE", "ENTRY_PASS"];

export const DEFAULT_PLANS: PlanDef[] = [
  { key: FREE_PLAN, name: "Free", price: 0, maxGuests: 100, maxApprovedMembers: 5, maxSubFunctions: 4, features: FREE },
  { key: "LITE", name: "Lite", price: null, maxGuests: 1000, maxApprovedMembers: 20, maxSubFunctions: 10, features: LITE },
  { key: "PRO", name: "Pro", price: null, maxGuests: null, maxApprovedMembers: 200, maxSubFunctions: 50, features: [...FEATURE_KEYS] },
];

export function priceLabel(price: number | null, currency: string): string {
  if (price === null) return "Price not set";
  if (price === 0) return "Free";
  return `${new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: price % 1 ? 2 : 0 }).format(price)} per event`;
}
