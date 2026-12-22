import type { Access } from "./access";
import { prisma } from "./db";
import { getEntitlement } from "./entitlements";
import { customQuestionsOf } from "./preferences";

/** What the guest form may show for this event. */
export async function getCareOptions(access: Access) {
  const { features } = await getEntitlement(prisma, access.fn.id);
  return {
    preferences: features.has("PREFERENCES"),
    special: features.has("SPECIAL_CARE"),
    askAll: access.fn.askAll,
    askSpecial: access.fn.askSpecial,
    custom: features.has("CUSTOM_QUESTIONS") ? customQuestionsOf(access.fn.customQuestions) : [],
  };
}
