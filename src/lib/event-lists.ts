import type { Access } from "@/lib/access";
import { listCategories, listLocations, listSubFunctions } from "@/lib/services/setup";

/** What the quick-add screens need, trimmed for the browser. */
export async function getEventLists(access: Access) {
  const [subFunctions, categories, locations] = await Promise.all([listSubFunctions(access), listCategories(access), listLocations(access)]);
  return {
    functionId: access.fn.id,
    kidsAgeLimit: access.fn.kidsAgeLimit,
    defaultCountryCode: access.fn.defaultCountryCode,
    subFunctions: subFunctions.map((s) => ({ id: s.id, name: s.name, isMain: s.isMain })),
    categories: categories.map((c) => ({ id: c.id, name: c.name })),
    locations: locations.map((l) => ({ id: l.id, name: l.name })),
  };
}
