// Seeds demo data only when SEED_DEMO=true. Names and numbers are fake.
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type PlanStatus } from "@prisma/client";
import { DEFAULT_LOCATIONS, categoryKey, getFunctionType } from "../src/lib/presets";
import { normalizePhone } from "../src/lib/phone";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

type Demo = {
  name: string;
  phone: string;
  category: string;
  location: string;
  subs: number[]; // indexes into the wedding sub-functions
  hc?: number;
  g?: number;
  l?: number;
  k?: number;
  status: PlanStatus;
};

const HOUSEHOLDS: Demo[] = [
  { name: "Abdul Rahman & family", phone: "+971 50 000 0001", category: "Gulf / NRI Circle", location: "Dubai", subs: [1, 2], g: 2, l: 2, k: 1, status: "VERIFIED" },
  { name: "Fathima Beevi", phone: "90000 00002", category: "Mother's Family", location: "Malappuram", subs: [0, 2], hc: 4, status: "VERIFIED" },
  { name: "Muhammed Ashraf", phone: "+91 90000 00003", category: "Father's Family", location: "Kozhikode", subs: [0, 1, 2, 3], g: 3, l: 3, k: 2, status: "DRAFT" },
  { name: "Haris & Shabna", phone: "+966 55 000 0004", category: "Gulf / NRI Circle", location: "Riyadh", subs: [2], g: 1, l: 1, k: 2, status: "DRAFT" },
  { name: "Mahallu Committee", phone: "90000 00005", category: "Mahallu / Naattukar", location: "Kozhikode", subs: [1], hc: 6, status: "VERIFIED" },
  { name: "Rasheed (office)", phone: "+974 3000 0006", category: "Colleagues", location: "Doha", subs: [2], hc: 1, status: "DRAFT" },
  { name: "Sajna Teacher", phone: "90000 00007", category: "Friends", location: "Kannur", subs: [2], l: 1, status: "DRAFT" },
  { name: "Kunhalavi Haji & family", phone: "90000 00008", category: "Groom's Side", location: "Malappuram", subs: [2, 3], g: 2, l: 3, k: 1, status: "VERIFIED" },
  { name: "Najeeb & friends", phone: "+971 56 000 0009", category: "Friends", location: "Sharjah", subs: [0], hc: 3, status: "EXCLUDED" },
  { name: "Ayisha Beevi", phone: "90000 00010", category: "Mother's Family", location: "Kochi", subs: [2], hc: 2, status: "DRAFT" },
];

async function main() {
  if (process.env.SEED_DEMO !== "true") {
    console.log("SEED_DEMO is not 'true' — nothing seeded.");
    return;
  }
  if (await prisma.eventFunction.findFirst({ where: { name: "Demo Wedding" } })) {
    console.log("Demo function already exists — skipped.");
    return;
  }

  const adminEmail = (process.env.SUPER_ADMIN_EMAIL || "admin@eventspro.local").trim().toLowerCase();
  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: { isSuperAdmin: true },
    create: { email: adminEmail, name: "Super Admin", isSuperAdmin: true },
  });

  const preset = getFunctionType("WEDDING")!;
  const eventDate = new Date("2027-01-17T00:00:00.000Z");
  const day = (offset: number) => new Date(eventDate.getTime() + offset * 86_400_000);

  await prisma.$transaction(async (tx) => {
    const fn = await tx.eventFunction.create({
      data: {
        name: "Demo Wedding",
        type: "WEDDING",
        eventDate,
        venueName: "Crescent Auditorium",
        venueCity: "Kozhikode",
        hostName: "Super Admin",
        createdByUserId: admin.id,
        planKey: "PRO",
      },
    });
    await tx.functionEntitlement.create({ data: { functionId: fn.id } });
    await tx.functionProfile.create({
      data: {
        functionId: fn.id,
        brideName: "Demo Bride",
        brideFatherName: "Demo Father",
        brideMotherName: "Demo Mother",
        brideHouseName: "Demo House",
        bridePlace: "Kozhikode",
        groomName: "Demo Groom",
        groomPlace: "Malappuram",
        invitationNote: "We request the honour of your presence.",
      },
    });
    await tx.functionRelative.createMany({
      data: [
        { functionId: fn.id, name: "Demo Grandfather", relation: "Grandfather", side: "BRIDE", sortOrder: 0 },
        { functionId: fn.id, name: "Demo Uncle", relation: "Uncle", side: "GROOM", sortOrder: 1 },
      ],
    });
    const offsets = [-1, 0, 0, 1];
    const subs: { id: string }[] = [];
    for (const [i, s] of preset.subFunctions.entries()) {
      subs.push(
        await tx.subFunction.create({
          data: {
            functionId: fn.id,
            name: s.name,
            isMain: !!s.isMain,
            sortOrder: i,
            date: day(offsets[i] ?? 0),
            venueName: s.name === "Nikah" ? "Juma Masjid" : "Crescent Auditorium",
            notes: s.isMain ? "Lunch" : null,
          },
        }),
      );
    }
    await tx.category.createMany({
      data: preset.categories.map((name) => ({ functionId: fn.id, name, nameKey: categoryKey(name) })),
    });
    await tx.location.createMany({
      data: DEFAULT_LOCATIONS.map((name, i) => ({ functionId: fn.id, name, sortOrder: i })),
    });
    const m = await tx.membership.create({
      data: {
        functionId: fn.id,
        userId: admin.id,
        role: "SUPER_ADMIN",
        status: "APPROVED",
        displayName: "Super Admin",
        canBrowseAllGuests: true,
        canSearchExistingByName: true,
        canSearchExistingByPhone: true,
        canVerifyGuests: true,
        approvedAt: new Date(),
      },
    });
    const cats = await tx.category.findMany({ where: { functionId: fn.id } });
    const locs = await tx.location.findMany({ where: { functionId: fn.id } });

    for (const h of HOUSEHOLDS) {
      const phone = normalizePhone(h.phone, fn.defaultCountryCode);
      const hasBreakdown = h.g !== undefined || h.l !== undefined || h.k !== undefined;
      await tx.guest.create({
        data: {
          functionId: fn.id,
          name: h.name,
          phoneRaw: h.phone,
          phoneE164: phone.e164,
          phoneMatchKey: phone.matchKey,
          categoryId: cats.find((c) => c.name === h.category)?.id,
          locationId: locs.find((l) => l.name === h.location)?.id,
          expectedHeadcount: hasBreakdown ? (h.g ?? 0) + (h.l ?? 0) + (h.k ?? 0) : (h.hc ?? 1),
          gentsCount: hasBreakdown ? (h.g ?? 0) : null,
          ladiesCount: hasBreakdown ? (h.l ?? 0) : null,
          kidsCount: hasBreakdown ? (h.k ?? 0) : null,
          planStatus: h.status,
          addedByMembershipId: m.id,
          subFunctions: { create: h.subs.map((i) => ({ functionId: fn.id, subFunctionId: subs[i].id })) },
        },
      });
    }
  });
  console.log(`Seeded "Demo Wedding" with ${HOUSEHOLDS.length} households (Super Admin: ${adminEmail}).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
