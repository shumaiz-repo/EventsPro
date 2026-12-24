// When two guests look like the same person, and how we say so. Shared by the browser and the server.

export type SameBy = "NUMBER" | "NAME";

export interface NamedPerson {
  /** Anything that is equal for equal categories. Null when none is set. */
  category: string | null;
  hasNumber: boolean;
}

/**
 * For two people with the same name.
 * SURE: the same category too, so everyone adding guests is told.
 * MAYBE: a category is missing, so we only compare when nothing else tells them apart. Told only to
 * people who may see that name.
 */
export function sameNameMatch(a: NamedPerson, b: NamedPerson): "SURE" | "MAYBE" | null {
  if (a.category && b.category) return a.category === b.category ? "SURE" : null;
  if (!a.category && !b.category) return "MAYBE";
  return a.hasNumber && b.hasNumber ? null : "MAYBE";
}

interface Card { name: string; category: string | null; location: string | null; addedByDisplayName: string }

export function duplicateMessage(card: Card, by: SameBy): string {
  if (by === "NAME") return `${card.name} is already ${card.category ? `in ${card.category}` : "on the list"}, added by ${card.addedByDisplayName}.`;
  const meta = [card.category, card.location].filter(Boolean).join(", ");
  return `Already added by ${card.addedByDisplayName} — ${card.name}${meta ? ` (${meta})` : ""}.`;
}
