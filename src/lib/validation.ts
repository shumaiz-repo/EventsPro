import { z } from "zod";
import { INVITE_VIA } from "./invite-status";
import { AI_PROVIDER_KEYS } from "./ai-options";
import { slugProblem } from "./address";
import { FUNCTION_TYPE_KEYS } from "./presets";
import { DEFAULT_PLANS, FEATURE_KEYS } from "./plans";
import { cleanPhoneInput, normalizePhone } from "./phone";
import { QUESTION_KEYS } from "./preferences";

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

export const optText = (max = 200) =>
  z.preprocess(blankToNull, z.string().trim().max(max).nullable().optional());

export const reqText = (min: number, max: number, label = "This field") =>
  z
    .string({ error: (issue) => (issue.input === undefined ? `${label} is required` : undefined) })
    .trim()
    .min(min, min <= 1 ? `${label} is required` : `${label} needs at least ${min} characters`)
    .max(max);

export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-01-15");

const optDate = z.preprocess(blankToNull, dateStr.nullable().optional());

const optCount = z.preprocess(
  blankToNull,
  z.coerce.number().int().min(0, "Cannot be negative").max(50).nullable().optional(),
);

function isTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const optId = z.preprocess(blankToNull, z.string().min(1).nullable().optional());

// ---------- Function ----------

export const profileSchema = z.object({
  brideName: optText(120),
  brideFatherName: optText(120),
  brideMotherName: optText(120),
  brideHouseName: optText(120),
  bridePlace: optText(120),
  groomName: optText(120),
  groomFatherName: optText(120),
  groomMotherName: optText(120),
  groomHouseName: optText(120),
  groomPlace: optText(120),
  invitationNote: optText(1000),
  rsvpContacts: z
    .array(z.object({ name: z.string().trim().max(120), phone: z.string().trim().max(40) }))
    .max(10)
    .nullable()
    .optional(),
  extra: z.record(z.string(), z.string().max(500)).nullable().optional(),
});

export const relativeSchema = z.object({
  name: reqText(1, 120, "Name"),
  relation: reqText(1, 60, "Relation"),
  side: z.enum(["BRIDE", "GROOM", "HOST"]),
  showOnCard: z.boolean().default(true),
});

export const functionCreateSchema = z.object({
  name: reqText(2, 120, "Function name"),
  type: z.enum(FUNCTION_TYPE_KEYS),
  eventDate: dateStr,
  venueName: reqText(1, 160, "Venue name"),
  venueCity: reqText(1, 120, "Town or city"),
  hostName: reqText(1, 120, "Host name"),
  hostPhone: optText(40),
  notes: optText(1000),
  /** From the browser of whoever creates the event. */
  timeZone: z.string().max(60).refine(isTimeZone).optional().catch(undefined),
  profile: profileSchema.optional(),
  relatives: z.array(relativeSchema).max(100).optional(),
});

/** The event's own web address. Empty removes it. */
const slugSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toLowerCase() || null : v),
  z.string().superRefine((s, ctx) => {
    const message = slugProblem(s);
    if (message) ctx.addIssue({ code: "custom", message });
  }).nullable().optional(),
);

export const functionUpdateSchema = z.object({
  slug: slugSchema,
  name: reqText(2, 120, "Function name").optional(),
  eventDate: dateStr.optional(),
  venueName: reqText(1, 160, "Venue name").optional(),
  venueCity: reqText(1, 120, "Town or city").optional(),
  hostName: reqText(1, 120, "Host name").optional(),
  hostPhone: optText(40),
  notes: optText(1000),
  defaultCountryCode: z.string().regex(/^\+\d{1,3}$/, "Use a code like +91").optional(),
  kidsAgeLimit: z.coerce.number().int().min(1).max(18).optional(),
  kidPlateFactor: z.coerce.number().min(0).max(1).optional(),
  foodBufferPct: z.coerce.number().int().min(0).max(100).optional(),
  isListFinalized: z.boolean().optional(),
  aiEnabled: z.boolean().optional(),
  aiProvider: z.enum(AI_PROVIDER_KEYS).optional(),
  aiSiteKey: z.boolean().optional(),
  timeZone: z.string().max(60).refine(isTimeZone, "Choose a time zone from the list").optional(),
  eventStatus: z.enum(["ACTIVE", "POSTPONED", "CANCELLED"]).optional(),
  statusNote: optText(300),
  rsvpEnabled: z.boolean().optional(),
  rsvpDeadline: optDate,
  rsvpLimitToInvited: z.boolean().optional(),
  guestMessages: z.boolean().optional(),
  askAll: z.array(z.enum(QUESTION_KEYS)).max(50).optional(),
  askSpecial: z.array(z.enum(QUESTION_KEYS)).max(50).optional(),
  customQuestions: z.array(z.object({ id: z.string().regex(/^[a-z0-9]{1,20}$/), label: reqText(2, 160, "Question") })).max(10).optional(),
  passEnabled: z.boolean().optional(),
  inviteText: optText(1500),
  inviteGuestLink: z.boolean().optional(),
});

export const profileUpdateSchema = profileSchema.extend({
  relatives: z.array(relativeSchema).max(100).optional(),
});

export const aiKeyRemoveSchema = z.object({ provider: z.enum(AI_PROVIDER_KEYS) });
export const aiKeySchema = aiKeyRemoveSchema.extend({
  key: z.string().trim().regex(/^[\x21-\x7e]{20,400}$/, "That does not look like an API key. Copy the whole key, without spaces."),
});

// ---------- Sub-functions, categories, locations ----------

export const subFunctionSchema = z.object({
  name: reqText(1, 120, "Name"),
  isMain: z.boolean().optional(),
  date: optDate,
  startTime: optText(20),
  venueName: optText(160),
  venueAddress: optText(300),
  mapUrl: z.preprocess(blankToNull, z.string().url("Enter a full link").max(500).nullable().optional()),
  notes: optText(500),
  sortOrder: z.coerce.number().int().optional(),
});

export const categoryCreateSchema = z.object({ name: reqText(1, 60, "Category name") });

export const categoryMergeSchema = z.object({
  sourceIds: z.array(z.string()).min(1, "Pick at least one category to merge"),
  targetId: z.string().min(1),
});

export const locationSchema = z.object({
  name: reqText(1, 80, "Location name"),
  isHidden: z.boolean().optional(),
  sortOrder: z.coerce.number().int().optional(),
});

// ---------- Guests ----------

export const PLAN_STATUSES = ["DRAFT", "VERIFIED", "EXCLUDED"] as const;

/** Blank when there is no number yet. */
const optPhone = z.string().trim().max(40).nullable().optional();

export const guestCreateSchema = z.object({
  name: reqText(2, 120, "Name"),
  phone: optPhone,
  /** Only when it is not the calling number. */
  whatsapp: optPhone,
  subFunctionIds: z.array(z.string()).min(1, "Choose at least one sub-function"),
  categoryId: optId,
  locationId: optId,
  expectedHeadcount: z.coerce.number().int().min(1, "At least 1").max(50).default(1),
  gentsCount: optCount,
  ladiesCount: optCount,
  kidsCount: optCount,
  notes: optText(500),
  isSpecial: z.boolean().optional(),
  preferences: z.record(z.string(), z.unknown()).optional(), // cleaned by cleanPreferences
  askExtra: z.array(z.enum(QUESTION_KEYS)).max(50).optional(),
  force: z.boolean().optional(),
});

export const guestUpdateSchema = guestCreateSchema
  .partial()
  .extend({
    planStatus: z.enum(PLAN_STATUSES).optional(),
    // No default here: zod 4 applies defaults even to optional fields, so an edit that
    // leaves the headcount out would reset it to 1.
    expectedHeadcount: z.coerce.number().int().min(1, "At least 1").max(50).optional(),
  });

export const guestVerifySchema = z.object({
  guestIds: z.array(z.string()).min(1).max(2000),
  planStatus: z.enum(PLAN_STATUSES),
});

// ---------- Quick add ----------

export const MAX_BULK_ROWS = 500;

/** Kept as typed, so a bad count marks its own row instead of failing the whole list. */
const bulkCount = z.union([z.string().max(10), z.number()]).nullable().optional();

export const bulkRowSchema = z.object({
  name: z.string().max(300),
  phone: z.string().max(60),
  whatsapp: z.string().max(60).default(""),
  category: z.string().max(100).default(""),
  location: z.string().max(100).default(""),
  subFunctionIds: z.array(z.string()).max(50),
  headcount: bulkCount,
  gents: bulkCount,
  ladies: bulkCount,
  kids: bulkCount,
  notes: z.string().max(500).default(""),
  /** Save this guest although it looks like a duplicate. */
  addAnyway: z.boolean().default(false),
  /** "Add yourself" requests this row answers. */
  requestIds: z.array(z.string()).max(50).default([]),
});
export type BulkRow = z.infer<typeof bulkRowSchema>;

export const bulkSchema = z.object({
  rows: z.array(bulkRowSchema).min(1, "Add at least one guest").max(MAX_BULK_ROWS, `Add up to ${MAX_BULK_ROWS} at a time`),
  source: z.enum(["CONTACTS", "CONTACTS_FILE", "PASTE", "REQUESTS", "ASSISTANT"]).default("PASTE"),
});

export const selfAddLinkSchema = z.object({
  label: optText(80),
  subFunctionIds: z.array(z.string()).min(1, "Choose at least one sub-function").max(50),
  categoryId: optId,
  expiresAt: z.preprocess(blankToNull, z.coerce.date().nullable().optional()),
});

export const selfAddSchema = z.object({
  name: reqText(2, 120, "Name"),
  phone: reqText(5, 40, "Phone number"),
  locationId: optId,
  headcount: z.coerce.number().int().min(1, "At least 1").max(50).default(1),
  gentsCount: optCount,
  ladiesCount: optCount,
  kidsCount: optCount,
  notes: optText(300),
});

export const requestDismissSchema = z.object({ ids: z.array(z.string()).min(1).max(MAX_BULK_ROWS) });

// ---------- Invites and members ----------

export const inviteCreateSchema = z.object({
  role: z.enum(["FUNCTION_MANAGER", "CONTRIBUTOR"]),
  requiresApproval: z.boolean().default(true),
  label: optText(80),
  expiresAt: z.preprocess(blankToNull, z.coerce.date().nullable().optional()),
  maxUses: z.preprocess(blankToNull, z.coerce.number().int().min(1).max(10000).nullable().optional()),
});

export const inviteUpdateSchema = z.object({ revoked: z.boolean() });

export const helperCreateSchema = z.object({ name: reqText(2, 80, "Name"), phone: reqText(5, 40, "Mobile number") });
export const helperUpdateSchema = z.object({ removed: z.boolean() });

export const memberUpdateSchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "BLOCKED"]).optional(),
  role: z.enum(["FUNCTION_MANAGER", "CONTRIBUTOR"]).optional(),
  displayName: reqText(1, 80, "Display name").optional(),
  canBrowseAllGuests: z.boolean().optional(),
  canSearchExistingByName: z.boolean().optional(),
  canSearchExistingByPhone: z.boolean().optional(),
  canVerifyGuests: z.boolean().optional(),
  canCheckIn: z.boolean().optional(),
});

export const displayNameSchema = z.object({ displayName: reqText(1, 80, "Display name") });

export type FunctionCreateInput = z.infer<typeof functionCreateSchema>;
export type GuestCreateInput = z.infer<typeof guestCreateSchema>;
export type GuestUpdateInput = z.infer<typeof guestUpdateSchema>;

// ---------- RSVP, messages, arrangements, check-in ----------

export const RSVP_ANSWERS = ["YES", "NO", "MAYBE"] as const;

export const rsvpSchema = z.object({
  /** Sub-function id -> answer. */
  answers: z.record(z.string(), z.enum(RSVP_ANSWERS)),
  headcount: z.preprocess(blankToNull, z.coerce.number().int().min(1, "At least 1").max(50).nullable().optional()),
  gentsCount: optCount,
  ladiesCount: optCount,
  kidsCount: optCount,
  preferences: z.record(z.string(), z.unknown()).optional(),
  message: optText(1000),
});

export const guestMessageSchema = z.object({ message: reqText(1, 1000, "Message") });

export const MESSAGE_KINDS = ["INVITE", "REMINDER", "PASS"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

export const markInvitedSchema = z.object({ guestIds: z.array(z.string()).min(1).max(5000), invited: z.boolean(), via: z.enum(INVITE_VIA).optional() });
export const markSharedSchema = z.object({
  guestId: z.string().min(1),
  kind: z.enum(MESSAGE_KINDS),
  via: z.enum(INVITE_VIA).default("WHATSAPP"),
  cardId: optText(50),
  /** The file itself was shared, so its link is not in the message. */
  attach: z.boolean().default(false),
});
export const queueSchema = z.object({
  guestId: z.string().optional(),
  categoryId: z.string().optional(),
  subFunctionId: z.string().optional(),
  via: z.enum(INVITE_VIA),
  kind: z.enum(MESSAGE_KINDS).default("INVITE"),
  cardId: optText(50),
  attach: z.boolean().default(false),
});
export const cardLinkSchema = z.object({
  name: reqText(1, 80, "Name"),
  url: z.string().trim().max(1000).transform((s) => (/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`)).refine((s) => {
    try {
      const u = new URL(s);
      return (u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes(".") && !u.username;
    } catch {
      return false;
    }
  }, "Enter a web link, such as https://example.com/card"),
});
export const sendSchema = z.object({
  guestIds: z.array(z.string()).min(1).max(25),
  kind: z.enum(MESSAGE_KINDS),
  /** Send again to people who already got this. */
  again: z.boolean().default(false),
  agreed: z.literal(true, { error: "Confirm that these guests agreed to get WhatsApp messages." }),
});
export const replySchema = z.object({ guestId: z.string().min(1), text: reqText(1, 1000, "Message") });

export const whatsAppSchema = z.object({
  phoneNumberId: z.string().trim().regex(/^\d{5,30}$/, "The phone number ID has digits only. It is not the phone number itself."),
  wabaId: z.string().trim().regex(/^\d{5,30}$/, "The WhatsApp Business Account ID has digits only."),
  /** Blank keeps the saved one. */
  token: optText(1000),
  appSecret: optText(200),
});

export const arrangementCreateSchema = z.object({ guestId: z.string().min(1), type: z.string().min(1).max(40) });
export const arrangementUpdateSchema = z.object({
  status: z.enum(["NEW", "IN_PROGRESS", "ARRANGED", "CANCELLED"]).optional(),
  assigneeId: optId,
  note: optText(1000),
  guestNote: optText(1000),
});

export const checkInSchema = z.object({
  guestId: z.string().min(1),
  subFunctionId: z.string().min(1),
  count: z.coerce.number().int().min(1, "At least 1").max(50),
  /** Let in more people than expected. */
  force: z.boolean().default(false),
});

// ---------- Site owner ----------

export const planSchema = z.object({
  name: reqText(1, 40, "Name"),
  price: z.preprocess(blankToNull, z.coerce.number().min(0).max(1_000_000).nullable()),
  maxGuests: z.preprocess(blankToNull, z.coerce.number().int().min(1).max(1_000_000).nullable()),
  maxApprovedMembers: z.coerce.number().int().min(1).max(10_000),
  maxSubFunctions: z.coerce.number().int().min(1).max(200),
  features: z.array(z.enum(FEATURE_KEYS)),
});
export const eventPlanSchema = z.object({ planKey: z.string().min(1), planUntil: optDate });
export const planRequestSchema = z.object({ planKey: z.string().min(1) });
export const siteSchema = z.object({
  openSignup: z.boolean(),
  maxEventsPerUser: z.coerce.number().int().min(1).max(1000),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter code such as USD, AED or INR"),
});

// ---------- Customers ----------

export const registerSchema = z.object({
  name: reqText(1, 120, "Name"),
  phone: reqText(1, 30, "WhatsApp number").refine((p) => /^\+[1-9]\d{7,14}$/.test(cleanPhoneInput(p)) && normalizePhone(p).valid, "Start with the country code, such as +91 or +971"),
  city: reqText(1, 120, "City"),
  eventType: z.enum(FUNCTION_TYPE_KEYS),
  expectedGuests: z.preprocess(blankToNull, z.coerce.number().int().min(1).max(100_000).nullable().optional()),
  message: optText(500),
  requestedPlan: z.string().refine((k) => DEFAULT_PLANS.some((p) => p.key === k), "Unknown plan"),
  acceptTerms: z.literal(true, { error: "Please accept the Terms of Service" }),
});
export const customerDecisionSchema = z.object({
  status: z.enum(["ACTIVE", "DECLINED", "PAUSED"]),
  planKey: z.string().min(1),
  maxEvents: z.preprocess(blankToNull, z.coerce.number().int().min(1).max(1000).nullable()),
  decisionNote: optText(500),
  adminNote: optText(1000),
});
