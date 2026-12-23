import { prisma } from "../db";
import { ApiError, errors } from "../http";
import { requireSettings, type Access } from "../access";
import { AI_PROVIDERS, type AiProviderKey } from "../ai-options";
import { assertFeature } from "../entitlements";
import { open, seal } from "../secret-box";
import { aiKeyRemoveSchema, aiKeySchema } from "../validation";
import { AiFailure, checkKey, configuredProviders, siteKey } from "./ai-providers";

// Which key the assistant uses for an event: the organiser's own key first. The site's key is used
// only when the site owner allowed it for that event, because its costs go to the site owner.

/** The monthly limit in US dollars: one for the site's keys together, and the same again for each event with its own key. */
export const monthlyBudget = () => {
  const n = Number(process.env.AI_MONTHLY_BUDGET_USD || 5);
  return Number.isFinite(n) && n >= 0 ? n : 5;
};

export async function spentThisMonth(ownKeyOf: string | null): Promise<number> {
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const r = await prisma.aiUsage.aggregate({
    where: { createdAt: { gte: from }, ...(ownKeyOf ? { ownKey: true, functionId: ownKeyOf } : { ownKey: false }) },
    _sum: { costUsd: true },
  });
  return r._sum.costUsd ?? 0;
}

const savedKey = (access: Access) =>
  prisma.aiKey.findUnique({ where: { functionId_provider: { functionId: access.fn.id, provider: access.fn.aiProvider } } });

export async function hasKeyFor(access: Access): Promise<boolean> {
  return !!(await savedKey(access)) || (access.fn.aiSiteKey && !!siteKey(access.fn.aiProvider));
}

/** Only for the chosen service. A saved key that fails is never replaced by the site's key. */
export async function keyFor(access: Access): Promise<{ key: string; own: boolean } | null> {
  const saved = await savedKey(access);
  if (saved) {
    try {
      return { key: open(saved.keyBox), own: true };
    } catch {
      throw new ApiError(409, "AI_NOT_CONFIGURED", "The saved AI key can no longer be read. Ask the organiser to enter it again in Settings.");
    }
  }
  const key = access.fn.aiSiteKey ? siteKey(access.fn.aiProvider) : "";
  return key ? { key, own: false } : null;
}

/** For the Settings page. Never includes a key, only its last four characters. */
export async function getAssistantSettings(access: Access) {
  requireSettings(access);
  const [keys, spent] = await Promise.all([
    prisma.aiKey.findMany({ where: { functionId: access.fn.id }, select: { provider: true, ending: true, addedBy: true } }),
    spentThisMonth(access.fn.id),
  ]);
  return {
    enabled: access.fn.aiEnabled,
    provider: access.fn.aiProvider,
    keys,
    spent,
    limit: monthlyBudget(),
    siteKeyAllowed: access.fn.aiSiteKey,
    siteKeys: configuredProviders(),
    isSiteOwner: access.perms.isSuperAdmin,
  };
}
export type AssistantSettingsDto = Awaited<ReturnType<typeof getAssistantSettings>>;

/** The company a key belongs to, when its first letters show it. Stops one company's key being sent to another. */
function ownerOf(key: string): AiProviderKey | null {
  if (key.startsWith("sk-ant-")) return "CLAUDE";
  if (key.startsWith("sk-")) return "CHATGPT";
  if (key.startsWith("AIza")) return "GEMINI";
  return null;
}

/** Tries the key with the company before saving it. The check is free and sends no guest details. */
export async function saveAiKey(access: Access, input: unknown) {
  requireSettings(access);
  await assertFeature(prisma, access.fn.id, "ASSISTANT");
  const { provider, key } = aiKeySchema.parse(input);
  const { label, company } = AI_PROVIDERS[provider];
  const owner = ownerOf(key);
  if (owner && owner !== provider) throw errors.invalid(`This looks like a ${AI_PROVIDERS[owner].label} key. Choose ${AI_PROVIDERS[owner].label} above, or enter a ${label} key.`);
  try {
    await checkKey(provider, key);
  } catch (e) {
    if (!(e instanceof AiFailure)) throw e;
    if (e.reason === "key") throw errors.invalid(`${company} did not accept this key. Copy it again, and check that it is allowed to use the API.`);
    if (e.reason === "credit") throw errors.invalid(`This ${company} account has no credit left. Add some, then try again.`);
    if (e.status === 404) throw errors.invalid(`This key cannot use the ${label} model that EventsPro needs.`);
    throw new ApiError(502, "AI_FAILED", `${company} could not check the key just now. Nothing was saved. Try again in a minute.`);
  }
  const saved = { keyBox: seal(key), ending: key.slice(-4), addedBy: access.membership.displayName };
  const functionId = access.fn.id;
  await prisma.$transaction([
    prisma.aiKey.upsert({ where: { functionId_provider: { functionId, provider } }, update: saved, create: { functionId, provider, ...saved } }),
    prisma.eventFunction.update({ where: { id: functionId }, data: { aiProvider: provider } }),
  ]);
  return { ok: true };
}

export async function removeAiKey(access: Access, input: unknown) {
  requireSettings(access);
  const { provider } = aiKeyRemoveSchema.parse(input);
  await prisma.aiKey.deleteMany({ where: { functionId: access.fn.id, provider } });
  return { ok: true };
}
