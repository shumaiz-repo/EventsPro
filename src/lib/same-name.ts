const plain = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

/** Compares a typed name with the real one. Phones change capitals, spaces and quotes, so those do not matter. */
export const sameName = (typed: string, name: string) => plain(typed) === plain(name);
