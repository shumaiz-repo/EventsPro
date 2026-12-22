// Function types and their presets. Adding a type here needs no migration.

export type ProfileKind = "WEDDING" | "COUPLE" | "HOST" | "ALUMNI" | "NONE";

export interface FunctionTypePreset {
  key: string;
  label: string;
  subFunctions: { name: string; isMain?: boolean; notes?: string }[];
  categories: string[];
  profile: ProfileKind;
}

const GENERIC_CATEGORIES = ["Family", "Relatives", "Friends", "Neighbours", "Colleagues", "Other"];

export const WEDDING_CATEGORIES = [
  "Father's Family",
  "Mother's Family",
  "Mahallu / Naattukar",
  "Friends",
  "Gulf / NRI Circle",
  "Colleagues",
  "Groom's Side",
];

export const FUNCTION_TYPES: FunctionTypePreset[] = [
  {
    key: "WEDDING",
    label: "Wedding",
    subFunctions: [
      { name: "Mailanchi / Previous Day" },
      { name: "Nikah" },
      { name: "Main Function Day (Marriage Day)", isMain: true },
      { name: "Salkaram / Next Day" },
    ],
    categories: WEDDING_CATEGORIES,
    profile: "WEDDING",
  },
  {
    key: "ENGAGEMENT",
    label: "Engagement",
    subFunctions: [{ name: "Engagement Day", isMain: true }],
    categories: GENERIC_CATEGORIES,
    profile: "COUPLE",
  },
  {
    key: "FAMILY_GATHERING",
    label: "Family Gathering",
    subFunctions: [{ name: "Main Event", isMain: true }],
    categories: GENERIC_CATEGORIES,
    profile: "HOST",
  },
  {
    key: "FRIENDS_GET_TOGETHER",
    label: "Friends Get-together",
    subFunctions: [{ name: "Main Event", isMain: true }],
    categories: GENERIC_CATEGORIES,
    profile: "HOST",
  },
  {
    key: "COLLEGE_ALUMNI",
    label: "College Alumni Meet",
    subFunctions: [{ name: "Main Event", isMain: true }],
    categories: [...GENERIC_CATEGORIES, "Batchmates", "Faculty"],
    profile: "ALUMNI",
  },
  {
    key: "BIRTHDAY_AQIQAH_HOUSEWARMING",
    label: "Birthday / Aqiqah / Housewarming",
    subFunctions: [{ name: "Main Event", isMain: true }],
    categories: GENERIC_CATEGORIES,
    profile: "HOST",
  },
  {
    key: "OTHER",
    label: "Other",
    subFunctions: [{ name: "Main Event", isMain: true }],
    categories: GENERIC_CATEGORIES,
    profile: "NONE",
  },
];

export const FUNCTION_TYPE_KEYS = FUNCTION_TYPES.map((t) => t.key) as [string, ...string[]];

export function getFunctionType(key: string): FunctionTypePreset | undefined {
  return FUNCTION_TYPES.find((t) => t.key === key);
}

export const DEFAULT_LOCATIONS = [
  "Kozhikode",
  "Malappuram",
  "Kannur",
  "Kochi",
  "Dubai",
  "Sharjah",
  "Abu Dhabi",
  "Riyadh",
  "Doha",
  "Other",
];

export const DEFAULT_ENTITLEMENT = {
  maxApprovedMembers: 50,
  maxSubFunctions: 10,
  canExportCsv: true,
  canSendInvites: false,
  canBuildCards: false,
};

/** Case-insensitive, whitespace-collapsed key used to dedupe category names. */
export function categoryKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}
