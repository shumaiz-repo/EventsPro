import Link from "next/link";
import { prisma } from "@/lib/db";
import { countApprovedMembers, getEntitlement } from "@/lib/entitlements";
import { rootDomain } from "@/lib/address";
import { customQuestionsOf } from "@/lib/preferences";
import { AddressSettings } from "@/components/settings/AddressSettings";
import { DEFAULT_INVITE_TEXT } from "@/lib/services/invitations";
import { getSite, loadPlans } from "@/lib/services/plans";
import { getWhatsAppSettings } from "@/lib/services/whatsapp";
import { localTime } from "@/lib/services/backup";
import { driveReady } from "@/lib/services/drive";
import { BackupSettings } from "@/components/settings/BackupSettings";
import { DeleteEvent } from "@/components/settings/DeleteEvent";
import { PlanSettings } from "@/components/settings/PlanSettings";
import { RsvpSettings } from "@/components/settings/RsvpSettings";
import { WhatsAppSettings } from "@/components/settings/WhatsAppSettings";
import { approvedPageAccess } from "@/lib/page-access";
import { getFunctionType } from "@/lib/presets";
import { getAssistantSettings } from "@/lib/services/ai-keys";
import { AssistantSettings } from "@/components/settings/AssistantSettings";
import { getProfile, profileCompletion } from "@/lib/services/functions";
import { HelperManager } from "@/components/HelperManager";
import { listHelpers } from "@/lib/services/helper-invites";
import { listInviteLinks, listMembers } from "@/lib/services/members";
import { listCategories, listLocations, listSubFunctions } from "@/lib/services/setup";
import { FunctionSettings, ProfileSettings } from "@/components/settings/FunctionSettings";
import { SubFunctionSettings } from "@/components/settings/SubFunctionSettings";
import { InviteSettings, MemberSettings } from "@/components/settings/PeopleSettings";
import { CategorySettings, LocationSettings } from "@/components/settings/ListSettings";
import type { ProfileKind } from "@/components/ProfileFields";
import { Card, cn } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

const TABS = [
  ["function", "Function"],
  ["rsvp", "Replies and guests"],
  ["backup", "Backup"],
  ["assistant", "Assistant"],
  ["whatsapp", "WhatsApp"],
  ["plan", "Plan"],
  ["profile", "Card details"],
  ["sub-functions", "Sub-functions"],
  ["helpers", "Helpers"],
  ["invites", "Invite links"],
  ["members", "Members"],
  ["categories", "Categories"],
  ["locations", "Locations"],
] as const;

export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ functionId: string }>;
  searchParams: Promise<{ tab?: string; drive?: string }>;
}) {
  const { functionId } = await params;
  const access = await approvedPageAccess(functionId);
  if (!access) return null;
  if (!access.perms.canManageSettings) {
    return <Card className="text-center text-stone-600">Only the organiser can change settings.</Card>;
  }
  const { tab = "function", drive } = await searchParams;
  const fn = access.fn;

  let content: React.ReactNode = null;
  if (tab === "function") {
    const [guests, members] = await Promise.all([
      prisma.guest.count({ where: { functionId, deletedAt: null } }), prisma.membership.count({ where: { functionId } }),
    ]);
    content = (
      <div className="space-y-4">
      <FunctionSettings
        fn={{
          id: fn.id, name: fn.name, eventDate: fn.eventDate.toISOString().slice(0, 10), venueName: fn.venueName, venueCity: fn.venueCity,
          hostName: fn.hostName, hostPhone: fn.hostPhone ?? "", notes: fn.notes ?? "", defaultCountryCode: fn.defaultCountryCode,
          kidsAgeLimit: fn.kidsAgeLimit, kidPlateFactor: fn.kidPlateFactor, foodBufferPct: fn.foodBufferPct, isListFinalized: fn.isListFinalized,
          typeLabel: getFunctionType(fn.type)?.label ?? fn.type,
        }}
      />
      <DeleteEvent functionId={functionId} name={fn.name} guests={guests} members={members} />
      </div>
    );
  } else if (tab === "rsvp") {
    const ent = await getEntitlement(prisma, functionId);
    const zones = Intl.supportedValuesOf("timeZone");
    const root = rootDomain();
    content = (
      <div className="space-y-4">
      {root && <AddressSettings key={fn.slug ?? "none"} functionId={functionId} slug={fn.slug} eventName={fn.name} root={root} />}
      <RsvpSettings
        functionId={functionId}
        features={[...ent.features]}
        defaultInviteText={DEFAULT_INVITE_TEXT}
        timeZones={zones.includes(fn.timeZone) ? zones : [fn.timeZone, ...zones]}
        initial={{
          rsvpEnabled: fn.rsvpEnabled, rsvpDeadline: fn.rsvpDeadline?.toISOString().slice(0, 10) ?? "", rsvpLimitToInvited: fn.rsvpLimitToInvited,
          guestMessages: fn.guestMessages, passEnabled: fn.passEnabled, timeZone: fn.timeZone, eventStatus: fn.eventStatus, statusNote: fn.statusNote ?? "",
          askAll: fn.askAll, askSpecial: fn.askSpecial, customQuestions: customQuestionsOf(fn.customQuestions), inviteText: fn.inviteText ?? "", inviteGuestLink: fn.inviteGuestLink,
        }}
      />
      </div>
    );
  } else if (tab === "backup") {
    content = (
      <BackupSettings
        functionId={functionId} guests={await prisma.guest.count({ where: { functionId, deletedAt: null } })} driveReady={driveReady()} result={drive}
        last={fn.driveBackupAt && { at: localTime(fn.driveBackupAt, fn.timeZone), by: fn.driveBackupBy, url: fn.driveBackupUrl }}
      />
    );
  } else if (tab === "assistant") {
    const [data, ent] = await Promise.all([getAssistantSettings(access), getEntitlement(prisma, functionId)]);
    content = <AssistantSettings functionId={functionId} data={data} inPlan={ent.features.has("ASSISTANT")} />;
  } else if (tab === "whatsapp") {
    const [data, ent] = await Promise.all([getWhatsAppSettings(access), getEntitlement(prisma, functionId)]);
    content = <WhatsAppSettings key={data.connection?.phoneNumberId ?? "none"} functionId={functionId} data={data} inPlan={ent.features.has("WHATSAPP_SENDER")} />;
  } else if (tab === "plan") {
    const [ent, plans, site, members, guests] = await Promise.all([
      getEntitlement(prisma, functionId), loadPlans(), getSite(), countApprovedMembers(prisma, functionId),
      prisma.guest.count({ where: { functionId, deletedAt: null } }),
    ]);
    content = (
      <PlanSettings
        functionId={functionId} plans={plans} currency={site.currency} current={ent.planKey} requested={fn.planRequest} planUntil={fn.planUntil?.toISOString().slice(0, 10) ?? null}
        guests={guests} maxGuests={ent.maxGuests} members={members} maxMembers={ent.maxApprovedMembers} isSiteOwner={access.perms.isSuperAdmin}
      />
    );
  } else if (tab === "profile") {
    const { profile, relatives } = await getProfile(access);
    content = (
      <ProfileSettings
        functionId={functionId}
        kind={(getFunctionType(fn.type)?.profile ?? "NONE") as ProfileKind}
        completion={profileCompletion(profile as Record<string, unknown> | null, relatives.length, fn.type)}
        initial={{
          brideName: profile?.brideName ?? "", brideFatherName: profile?.brideFatherName ?? "", brideMotherName: profile?.brideMotherName ?? "",
          brideHouseName: profile?.brideHouseName ?? "", bridePlace: profile?.bridePlace ?? "",
          groomName: profile?.groomName ?? "", groomFatherName: profile?.groomFatherName ?? "", groomMotherName: profile?.groomMotherName ?? "",
          groomHouseName: profile?.groomHouseName ?? "", groomPlace: profile?.groomPlace ?? "",
          invitationNote: profile?.invitationNote ?? "",
          extra: (profile?.extra as Record<string, string> | null) ?? {},
          rsvpContacts: (profile?.rsvpContacts as { name: string; phone: string }[] | null) ?? [],
          relatives: relatives.map((r) => ({ name: r.name, relation: r.relation, side: r.side, showOnCard: r.showOnCard })),
        }}
      />
    );
  } else if (tab === "sub-functions") {
    const [subs, ent] = await Promise.all([listSubFunctions(access), getEntitlement(prisma, functionId)]);
    content = (
      <SubFunctionSettings
        functionId={functionId}
        max={ent.maxSubFunctions}
        items={subs.map((s) => ({
          id: s.id, name: s.name, isMain: s.isMain, date: s.date?.toISOString().slice(0, 10) ?? "", startTime: s.startTime ?? "",
          venueName: s.venueName ?? "", venueAddress: s.venueAddress ?? "", mapUrl: s.mapUrl ?? "", notes: s.notes ?? "", sortOrder: s.sortOrder,
        }))}
      />
    );
  } else if (tab === "helpers") {
    content = <HelperManager functionId={functionId} data={await listHelpers(access)} />;
  } else if (tab === "invites") {
    content = <InviteSettings functionId={functionId} links={await listInviteLinks(access)} />;
  } else if (tab === "members") {
    content = <MemberSettings functionId={functionId} data={await listMembers(access)} />;
  } else if (tab === "categories") {
    content = <CategorySettings functionId={functionId} categories={await listCategories(access)} />;
  } else if (tab === "locations") {
    const locs = await listLocations(access, true);
    content = <LocationSettings functionId={functionId} locations={locs.map((l) => ({ id: l.id, name: l.name, isHidden: l.isHidden }))} />;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
      <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1">
        {TABS.map(([key, label]) => (
          <Link key={key} href={`?tab=${key}`} className={cn("shrink-0 rounded-full px-4 py-2 text-sm font-medium", tab === key ? "bg-brand-700 text-white" : "bg-white text-stone-700 ring-1 ring-stone-200")}>
            {label}
          </Link>
        ))}
      </nav>
      {content}
    </div>
  );
}
