import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import * as functionsRoute from "@/app/api/functions/route";
import * as functionRoute from "@/app/api/functions/[id]/route";
import * as guestRoute from "@/app/api/guests/[id]/route";
import * as checkRoute from "@/app/api/guests/bulk/check/route";
import * as commitRoute from "@/app/api/guests/bulk/commit/route";
import * as linksRoute from "@/app/api/self-add-links/route";
import * as linkRoute from "@/app/api/self-add-links/[id]/route";
import * as selfAddRoute from "@/app/api/self-add/[token]/route";
import * as dismissRoute from "@/app/api/guest-requests/dismiss/route";
import * as assistantRoute from "@/app/api/assistant/route";
import * as keyRoute from "@/app/api/assistant/key/route";
import { getSelfAddForm, listWaiting } from "@/lib/services/requests";
import { requireAccess } from "@/lib/access";
import { ADMIN_EMAIL, WEDDING, call, makeUser, resetDb, signInAs } from "./helpers";

type User = Awaited<ReturnType<typeof makeUser>>;
let admin: User;
let fnId: string;
let mainId: string;
let nikahId: string;

const q = (path: string) => `${path}?functionId=${fnId}`;
const row = (name: string, phone: string, extra: object = {}) => ({ name, phone, subFunctionIds: [mainId], ...extra });
const check = (rows: object[]) => call(checkRoute.POST, { method: "POST", url: q("/x"), body: { rows } });
const commit = (rows: object[]) => call(commitRoute.POST, { method: "POST", url: q("/x"), body: { rows } });

async function addMember(email: string, extra: object = {}) {
  const user = await makeUser(email);
  await prisma.membership.create({ data: { functionId: fnId, userId: user.id, role: "CONTRIBUTOR", status: "APPROVED", displayName: user.name!, ...extra } });
  return user;
}

beforeEach(async () => {
  await resetDb();
  admin = await makeUser(ADMIN_EMAIL, "Super Admin");
  signInAs(admin);
  fnId = (await call(functionsRoute.POST, { method: "POST", url: "/x", body: WEDDING })).json.id;
  const subs = await prisma.subFunction.findMany({ where: { functionId: fnId } });
  mainId = subs.find((s) => s.isMain)!.id;
  nikahId = subs.find((s) => s.name === "Nikah")!.id;
});

describe("review screen", () => {
  it("checks without saving, then saves only good rows", async () => {
    await commit([row("Rasheed", "9000000001")]);
    const rows = [
      row("Rasheed K", "+91 90000 00001"),
      row("Suhra", "9000000002", { subFunctionIds: [mainId, nikahId], gents: 1, ladies: 2, category: "Friends" }),
      row("Bad Number", "123"),
      row("Suhra again", "9000000002"),
      row("Nowhere", "9000000009", { subFunctionIds: [] }),
      row("Half", "9000000008", { headcount: "2.5" }),
    ];
    const c = await check(rows);
    expect(c.json.rows.map((r: { status: string }) => r.status)).toEqual(["DUPLICATE", "READY", "ERROR", "DUPLICATE", "ERROR", "ERROR"]);
    expect(c.json.rows[0].duplicateOf.name).toBe("Rasheed");
    expect(await prisma.guest.count()).toBe(1);

    const s = await commit(rows);
    expect(s.json).toMatchObject({ added: 1, addedRows: [3] });
    const g = await prisma.guest.findFirstOrThrow({ where: { name: "Suhra" }, include: { subFunctions: true } });
    expect(g.expectedHeadcount).toBe(3);
    expect(g.subFunctions).toHaveLength(2);
  });

  it("adds a duplicate only when asked, and compares the name and category too", async () => {
    await commit([row("Rasheed", "9000000001")]);
    const s = await commit([row("Rasheed K", "9000000001", { addAnyway: true }), row("Mariyam", ""), row("Khadeeja", "")]);
    expect(s.json.added).toBe(3);
    // Two guests without a number are not duplicates of each other, but the same name is.
    const again = await check([row("mariyam", ""), row("Mari%", ""), row("Khadeeja", "9000000005"), row("Rasheed", "9000000006", { category: "Friends" }), row("Suhra", "9000000007", { category: "Friends" }), row("Suhra", "")]);
    // Khadeeja is on the list without a number. A Rasheed in a category, with his own number, is someone else.
    expect(again.json.rows.map((r: { status: string }) => r.status)).toEqual(["DUPLICATE", "READY", "DUPLICATE", "READY", "READY", "DUPLICATE"]);
    expect(again.json.rows[2].addNumberTo).toBe((await prisma.guest.findFirstOrThrow({ where: { name: "Khadeeja" } })).id);
    expect(again.json.rows[0].addNumberTo).toBeNull();
    const friends = (name: string, phone: string) => row(name, phone, { category: "Friends" });
    const same = await check([friends("Shabeer", "9000000011"), friends("SHABEER", "9000000012"), row("Shabeer", "9000000013", { category: "Colleagues" }), friends("Shabeer K", "9000000014")]);
    expect(same.json.rows.map((r: { status: string }) => r.status)).toEqual(["READY", "DUPLICATE", "READY", "READY"]);
    expect(same.json.rows[1]).toMatchObject({ sameBy: "NAME", duplicateOfRow: 2 });
  });

  it("lets a guest without a number be edited, given one later, and lose it again", async () => {
    await commit([row("Mariyam", "")]);
    const g = await prisma.guest.findFirstOrThrow({ where: { name: "Mariyam" } });
    const patch = (body: object) => call(guestRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id: g.id }, body });
    expect((await patch({ phone: "", notes: "Aunt" })).status).toBe(200);
    expect((await patch({ phone: "9000000007" })).status).toBe(200);
    expect((await prisma.guest.findUniqueOrThrow({ where: { id: g.id } })).phoneRaw).toBe("9000000007");
    expect((await patch({ name: "Mariyam K" })).status).toBe(200); // leaving the number out keeps it
    expect((await prisma.guest.findUniqueOrThrow({ where: { id: g.id } })).phoneE164).toBe("+919000000007");
    expect((await patch({ phone: "" })).status).toBe(200);
    expect(await prisma.guest.findUniqueOrThrow({ where: { id: g.id } })).toMatchObject({ phoneRaw: "", phoneE164: "", phoneMatchKey: "" });
  });

  it("keeps a separate WhatsApp number, and finds duplicates by either one", async () => {
    await commit([row("Rasheed", "9000000001", { whatsapp: "+971 50 000 0001" }), row("Same", "9000000002", { whatsapp: "+91 90000 00002" })]);
    const g = async (name: string) => prisma.guest.findFirstOrThrow({ where: { name } });
    expect(await g("Rasheed")).toMatchObject({ phoneE164: "+919000000001", waE164: "+971500000001" });
    expect(await g("Same")).toMatchObject({ phoneE164: "+919000000002", waRaw: null, waE164: null });
    const c = await check([row("A B", "+971500000001"), row("C D", "", { whatsapp: "9000000002" }), row("E F", "", { whatsapp: "9000000003" }), row("G H", "9000000003"), row("I J", "", { whatsapp: "12" })]);
    expect(c.json.rows.map((r: { status: string }) => r.status)).toEqual(["DUPLICATE", "DUPLICATE", "READY", "DUPLICATE", "ERROR"]);
  });

  it("does not tell a restricted helper about a guest someone else added without a number", async () => {
    await commit([row("Mariyam", "")]);
    signInAs(await addMember("helper@test.local", { canBrowseAllGuests: false, canSearchExistingByName: false }));
    expect((await check([row("Mariyam", ""), row("Mariyam", "9000000001", { addAnyway: true })])).json.rows[0].status).toBe("READY");
  });

  it("is closed to outsiders, and to helpers once the list is final", async () => {
    const helper = await addMember("helper@test.local");
    signInAs(await makeUser("stranger@test.local"));
    expect((await commit([row("X Y", "9000000001")])).status).toBeGreaterThanOrEqual(403);
    await prisma.eventFunction.update({ where: { id: fnId }, data: { isListFinalized: true } });
    signInAs(helper);
    expect((await commit([row("X Y", "9000000001")])).status).toBe(403);
    expect(await prisma.guest.count()).toBe(0);
  });
});

describe("add yourself", () => {
  async function newLink() {
    const r = await call(linksRoute.POST, { method: "POST", url: q("/x"), body: { label: "Group", subFunctionIds: [nikahId], categoryId: "", expiresAt: "" } });
    expect(r.json.link.url).toContain("https://eventspro.example/add-me/");
    return { id: r.json.link.id as string, token: r.json.link.url.split("/").pop() as string };
  }
  const submit = (token: string, body: object) => call(selfAddRoute.POST, { method: "POST", url: "/x", params: { token }, body });
  const waiting = async () => listWaiting(await requireAccess(fnId));

  it("waits for approval, then becomes a guest once", async () => {
    const { token } = await newLink();
    signInAs(null);
    expect((await submit(token, { name: "Rasheed", phone: "9000000001", gentsCount: "2", ladiesCount: "1", kidsCount: "" })).status).toBe(200);
    expect(await prisma.guest.count()).toBe(0);

    signInAs(admin);
    const [w] = await waiting();
    expect(w).toMatchObject({ name: "Rasheed", headcount: 3, subFunctionIds: [nikahId] });
    const approve = row(w.name, w.phone, { gents: 2, ladies: 1, subFunctionIds: w.subFunctionIds, requestIds: [w.id] });
    expect((await commit([approve])).json.added).toBe(1);
    expect(await waiting()).toHaveLength(0);
    expect((await commit([{ ...approve, addAnyway: true }])).status).toBe(409);
    expect(await prisma.guest.count()).toBe(1);
  });

  it("never reveals the guest list", async () => {
    await commit([row("Secret Guest", "9000000001")]);
    const { token } = await newLink();
    signInAs(null);
    const known = await submit(token, { name: "Someone", phone: "9000000001" });
    const fresh = await submit(token, { name: "Someone", phone: "9000000002" });
    expect(known.json).toEqual(fresh.json);
    expect(JSON.stringify(await getSelfAddForm(token))).not.toMatch(/Secret|Nikah|Group|9000000001/);
  });

  it("rejects bad numbers and locations from other events, and ignores bots", async () => {
    const { token } = await newLink();
    const otherFn = (await call(functionsRoute.POST, { method: "POST", url: "/x", body: { ...WEDDING, name: "Other" } })).json.id;
    const loc = await prisma.location.findFirstOrThrow({ where: { functionId: otherFn } });
    signInAs(null);
    expect((await submit(token, { name: "Rasheed", phone: "12345" })).status).toBe(422);
    expect((await submit(token, { name: "Rasheed", phone: "9000000001", locationId: loc.id })).status).toBeGreaterThanOrEqual(400);
    expect((await submit(token, { name: "Bot", phone: "9000000001", website: "spam" })).status).toBe(200);
    expect(await prisma.guestRequest.count()).toBe(0);
  });

  it("stops when the link is closed, expired, unknown or the list is final", async () => {
    const { id, token } = await newLink();
    const body = { name: "Rasheed", phone: "9000000001" };
    await call(linkRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id }, body: { revoked: true } });
    expect((await submit(token, body)).status).toBe(410);
    await prisma.selfAddLink.update({ where: { id }, data: { closedAt: null, expiresAt: new Date(Date.now() - 1000) } });
    expect((await submit(token, body)).status).toBe(410);
    await prisma.selfAddLink.update({ where: { id }, data: { expiresAt: null } });
    await prisma.eventFunction.update({ where: { id: fnId }, data: { isListFinalized: true } });
    expect((await submit(token, body)).status).toBe(410);
    expect((await submit("nope", body)).status).toBe(410);
  });

  it("limits how many can be sent in an hour", async () => {
    const { id, token } = await newLink();
    await prisma.guestRequest.createMany({ data: Array.from({ length: 200 }, (_, i) => ({ functionId: fnId, linkId: id, name: `F${i}`, phoneRaw: "9000000001" })) });
    expect((await submit(token, { name: "Rasheed", phone: "9000000001" })).status).toBe(429);
  });

  it("is managed only by managers", async () => {
    const { id, token } = await newLink();
    await submit(token, { name: "Rasheed", phone: "9000000001" });
    const [w] = await waiting();
    signInAs(await addMember("helper@test.local"));
    expect((await call(linksRoute.POST, { method: "POST", url: q("/x"), body: { subFunctionIds: [mainId] } })).status).toBe(403);
    expect((await call(linkRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id }, body: { revoked: true } })).status).toBe(403);
    expect((await call(dismissRoute.POST, { method: "POST", url: q("/x"), body: { ids: [w.id] } })).status).toBe(403);
    expect((await commit([row("Rasheed", "9000000001", { requestIds: [w.id] })])).status).toBe(403);
    signInAs(admin);
    expect((await call(dismissRoute.POST, { method: "POST", url: q("/x"), body: { ids: [w.id] } })).json).toEqual({ dismissed: 1 });
    expect(await waiting()).toHaveLength(0);
  });
});

describe("assistant", () => {
  // The companies' own libraries run, but the network is replaced: tests send nothing and cost nothing.
  const net = vi.fn();
  const SERVICES = [
    ["CLAUDE", "ANTHROPIC_API_KEY", "api.anthropic.com", "authorization"],
    ["GEMINI", "GEMINI_API_KEY", "generativelanguage.googleapis.com", "x-goog-api-key"],
    ["CHATGPT", "OPENAI_API_KEY", "api.openai.com", "authorization"],
  ] as const;
  type Service = (typeof SERVICES)[number][0];
  type Outcome = "ok" | "too_long" | "refused";

  const ask = (body: object = {}) => call(assistantRoute.POST, { method: "POST", url: q("/x"), body: { message: "Add Rasheed", draft: [], ...body } });
  const change = { action: "add", row: 0, name: "Rasheed", phone: "9000000001", whatsapp: "", headcount: 5, gents: -1, ladies: -1, kids: -1, category: "friends", location: "Atlantis", invitedTo: ["nikah", "Made up"], notes: "" };
  const use = (aiProvider: Service) => prisma.eventFunction.update({ where: { id: fnId }, data: { aiEnabled: true, aiSiteKey: true, aiProvider } });
  const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  /** The same answer in each company's own format: 1,000 tokens in and 100 out. */
  function answer(service: Service, text: string, outcome: Outcome = "ok") {
    const pick = <T,>(ok: T, too_long: T, refused: T) => ({ ok, too_long, refused })[outcome];
    const body = {
      CLAUDE: { type: "message", role: "assistant", stop_reason: pick("end_turn", "max_tokens", "refusal"), usage: { input_tokens: 1000, output_tokens: 100 }, content: [{ type: "text", text }] },
      GEMINI: { candidates: [{ finishReason: pick("STOP", "MAX_TOKENS", "SAFETY"), content: { role: "model", parts: [{ text: "thinking", thought: true }, { text }] } }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 60, thoughtsTokenCount: 40 } },
      CHATGPT: {
        object: "response", status: pick("completed", "incomplete", "completed"), incomplete_details: pick(null, { reason: "max_output_tokens" }, null),
        output: [{ type: "message", role: "assistant", content: [outcome === "refused" ? { type: "refusal", refusal: "No" } : { type: "output_text", text, annotations: [] }] }],
        usage: { input_tokens: 1000, output_tokens: 100, total_tokens: 1100 },
      },
    }[service];
    net.mockImplementation(async () => json(body));
  }
  const good = JSON.stringify({ reply: "Added.", changes: [change, { ...change, action: "remove", row: 7 }] });

  /** What was sent, whichever way the library called fetch. */
  async function sent() {
    const [input, init] = net.mock.calls[0];
    const req = new Request(input, init);
    return { host: new URL(req.url).host, url: req.url, headers: req.headers, body: await req.text() };
  }

  beforeEach(() => {
    net.mockReset();
    vi.stubGlobal("fetch", net);
    for (const [service, key] of SERVICES) vi.stubEnv(key, `test-${service}`);
    for (const k of ["CLAUDE_MODEL", "GEMINI_MODEL", "OPENAI_MODEL"]) vi.stubEnv(k, "");
    vi.stubEnv("AI_MONTHLY_BUDGET_USD", "5");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("is off, and a manager cannot turn it on or switch the service", async () => {
    expect((await ask()).json.code).toBe("AI_OFF");
    const set = (body: object) => call(functionRoute.PATCH, { method: "PATCH", url: "/x", params: { id: fnId }, body });
    signInAs(await addMember("helper@test.local", { role: "FUNCTION_MANAGER" }));
    expect((await set({ aiEnabled: true })).status).toBe(403);
    expect((await set({ aiProvider: "GEMINI" })).status).toBe(403);
    signInAs(admin);
    expect((await set({ aiEnabled: true, aiProvider: "GEMINI" })).status).toBe(200);
    expect((await set({ aiProvider: "OTHER" })).status).toBe(422);
    expect((await prisma.eventFunction.findUniqueOrThrow({ where: { id: fnId } })).aiProvider).toBe("GEMINI");
    expect(net).not.toHaveBeenCalled();
  });

  it.each(SERVICES)("%s suggests changes and saves no guests", async (service, _key, host, header) => {
    await use(service);
    await commit([row("Private Person", "9000000099")]);
    answer(service, good);
    const r = await ask({ history: [{ role: "user", text: "Hello" }, { role: "assistant", text: "Hi" }], images: [{ mediaType: "image/jpeg", data: "QUJD" }] });
    expect(r.status).toBe(200);
    expect(r.json.changes).toHaveLength(1);
    expect(r.json.changes[0]).toMatchObject({ name: "Rasheed", headcount: "5", gents: "", category: "Friends", location: "", subIds: [nikahId] });
    expect(await prisma.guest.count()).toBe(1);

    expect(net).toHaveBeenCalledTimes(1);
    const s = await sent();
    expect(s.host).toBe(host);
    expect(s.headers.get(header)).toContain(`test-${service}`);
    expect(s.url).not.toContain("test-");
    for (const part of ["QUJD", "Add Rasheed", "Hello", "whatsapp", "Mailanchi"]) expect(s.body).toContain(part);
    expect(s.body).not.toMatch(/Private Person|9000000099/);
    if (service === "CHATGPT") expect(JSON.parse(s.body).store).toBe(false);

    const usage = await prisma.aiUsage.findFirstOrThrow();
    expect(usage).toMatchObject({ inputTokens: 1000, outputTokens: 100 });
    expect(usage.costUsd).toBeCloseTo({ CLAUDE: 0.006, GEMINI: 0.00225, CHATGPT: 0.003 }[service], 6);
  });

  it.each(SERVICES)("%s is never replaced by another service when its key is missing", async (service, key) => {
    await use(service);
    vi.stubEnv(key, "");
    expect((await ask()).json.code).toBe("AI_NOT_CONFIGURED");
    expect(net).not.toHaveBeenCalled();
  });

  it.each(SERVICES)("%s problems are explained", async (service) => {
    await use(service);
    for (const [text, outcome] of [["", "refused"], ["{", "too_long"], ["{oops", "ok"]] as const) {
      answer(service, text, outcome);
      expect((await ask()).status).toBe(502);
    }
    expect(await prisma.aiUsage.count()).toBe(3);

    const badKey = { CLAUDE: 401, GEMINI: 400, CHATGPT: 401 }[service];
    net.mockImplementation(async () => json({ error: { code: badKey, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } }, badKey));
    expect((await ask()).json).toMatchObject({ code: "AI_NOT_CONFIGURED" });
    net.mockImplementation(async () => json({ error: { code: 429, message: "slow down" } }, 429));
    expect((await ask()).json.message).toMatch(/busy/);
    net.mockRejectedValue(new TypeError("fetch failed"));
    expect((await ask()).status).toBeGreaterThanOrEqual(500);
  });

  it("explains when the account has no credit", async () => {
    await use("CHATGPT");
    net.mockImplementation(async () => json({ error: { code: "insufficient_quota", message: "You exceeded your current quota" } }, 429));
    expect((await ask()).json.code).toBe("AI_NO_CREDIT");
  });

  it("stops at the monthly limit, counted across services", async () => {
    await use("GEMINI");
    const membership = await prisma.membership.findFirstOrThrow({ where: { functionId: fnId } });
    await prisma.aiUsage.create({ data: { functionId: fnId, membershipId: membership.id, model: "x", inputTokens: 1, outputTokens: 1, costUsd: 5 } });
    expect((await ask()).json.code).toBe("AI_BUDGET");
    expect(net).not.toHaveBeenCalled();
  });

  describe("an organiser's own key", () => {
    const OWN = { CLAUDE: "sk-ant-own-key-000000000-CL01", GEMINI: "AIzaOwnKey0000000000000GE01", CHATGPT: "sk-proj-own-key-00000000-GP01" };
    const setKey = (provider: Service, key = OWN[provider]) => call(keyRoute.PUT, { method: "PUT", url: q("/x"), body: { provider, key } });
    const set = (body: object) => call(functionRoute.PATCH, { method: "PATCH", url: "/x", params: { id: fnId }, body });
    const owner = async () => { const u = await addMember("owner@test.local", { role: "OWNER" }); signInAs(u); return u; };

    it.each(SERVICES)("%s: is checked, stored encrypted and used instead of the site's key", async (service, _k, host, header) => {
      await owner();
      net.mockImplementation(async () => json({ id: "model", name: "models/x" }));
      expect((await setKey(service)).json).toEqual({ ok: true });
      const check = await sent();
      expect(check.host).toBe(host);
      expect(check.headers.get(header) ?? check.headers.get("x-api-key")).toContain(OWN[service]);
      expect(check.url).not.toContain(OWN[service]);

      const saved = await prisma.aiKey.findFirstOrThrow();
      expect(saved).toMatchObject({ provider: service, ending: OWN[service].slice(-4) });
      expect(JSON.stringify(saved)).not.toContain(OWN[service]);
      expect((await set({ aiEnabled: true })).status).toBe(200);

      net.mockReset();
      answer(service, good);
      const helper = await addMember("helper@test.local", { role: "CONTRIBUTOR" });
      signInAs(helper);
      expect((await ask()).status).toBe(200);
      const s = await sent();
      expect(s.headers.get(header) ?? s.headers.get("x-api-key")).toContain(OWN[service]);
      expect(await prisma.aiUsage.findFirstOrThrow()).toMatchObject({ ownKey: true, functionId: fnId });
    });

    it("saves nothing when the company refuses it, or it belongs to another company", async () => {
      await owner();
      net.mockImplementation(async () => json({ error: { code: 401, message: "bad" } }, 401));
      for (const service of ["CLAUDE", "GEMINI", "CHATGPT"] as const) {
        const r = await setKey(service);
        expect(r.status).toBe(422);
        expect(JSON.stringify(r.json)).not.toContain(OWN[service]);
      }
      net.mockReset();
      net.mockRejectedValue(new TypeError("fetch failed"));
      expect((await setKey("GEMINI")).status).toBe(502);
      net.mockReset();
      expect((await setKey("GEMINI", OWN.CHATGPT)).json.message).toMatch(/ChatGPT key/);
      expect((await setKey("CHATGPT", OWN.CLAUDE)).status).toBe(422);
      expect((await setKey("CLAUDE", "short")).status).toBe(422);
      expect(net).not.toHaveBeenCalled();
      expect(await prisma.aiKey.count()).toBe(0);
    });

    it("never falls back to the site's key unless the site owner allows it", async () => {
      await owner();
      expect((await set({ aiEnabled: true })).status).toBe(200);
      expect((await set({ aiSiteKey: true })).status).toBe(403);
      expect((await ask()).json.code).toBe("AI_NOT_CONFIGURED");
      expect(net).not.toHaveBeenCalled();
      signInAs(admin);
      expect((await set({ aiSiteKey: true })).status).toBe(200);
      answer("CLAUDE", good);
      expect((await ask()).status).toBe(200);
      expect(await prisma.aiUsage.findFirstOrThrow()).toMatchObject({ ownKey: false });
    });

    it("has its own monthly limit, separate from the site's", async () => {
      await owner();
      net.mockImplementation(async () => json({ id: "model" }));
      await setKey("CLAUDE");
      await set({ aiEnabled: true });
      const membership = await prisma.membership.findFirstOrThrow({ where: { functionId: fnId } });
      const spend = (ownKey: boolean) => prisma.aiUsage.create({ data: { functionId: fnId, membershipId: membership.id, model: "x", inputTokens: 1, outputTokens: 1, costUsd: 5, ownKey } });
      await spend(false);
      net.mockReset();
      answer("CLAUDE", good);
      expect((await ask()).status).toBe(200);
      await spend(true);
      expect((await ask()).json.code).toBe("AI_BUDGET");
    });

    it("can be set and removed only by the organiser or the site owner", async () => {
      net.mockImplementation(async () => json({ id: "model" }));
      const remove = () => call(keyRoute.DELETE, { method: "DELETE", url: q("/x"), body: { provider: "CLAUDE" } });
      expect((await setKey("CLAUDE")).status).toBe(200); // the site owner helping
      signInAs(await addMember("manager@test.local", { role: "FUNCTION_MANAGER" }));
      expect((await setKey("CLAUDE")).status).toBe(403);
      expect((await remove()).status).toBe(403);
      signInAs(await makeUser("outsider@test.local"));
      expect((await setKey("CLAUDE")).status).toBeGreaterThanOrEqual(403);
      expect(await prisma.aiKey.count()).toBe(1);
      await owner();
      expect((await remove()).status).toBe(200);
      expect(await prisma.aiKey.count()).toBe(0);
      await prisma.eventFunction.update({ where: { id: fnId }, data: { planKey: "FREE" } });
      expect((await setKey("CLAUDE")).status).toBeGreaterThanOrEqual(400);
      expect(await prisma.aiKey.count()).toBe(0);
    });
  });

  it("refuses strangers", async () => {
    await use("CLAUDE");
    signInAs(await makeUser("stranger@test.local"));
    expect((await ask()).status).toBeGreaterThanOrEqual(403);
    expect(net).not.toHaveBeenCalled();
  });
});
