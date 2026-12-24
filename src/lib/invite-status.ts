import type { InviteStatus } from "@prisma/client";

export const INVITE_VIA = ["WHATSAPP", "SMS", "CALL", "IN_PERSON"] as const;
export type InviteVia = (typeof INVITE_VIA)[number];
export const VIA_LABEL: Record<InviteVia, string> = { WHATSAPP: "WhatsApp", SMS: "SMS", CALL: "Phone call", IN_PERSON: "In person or card" };
const INVITED_VIA: Record<InviteVia, string> = {
  WHATSAPP: "Invited on WhatsApp",
  SMS: "Invited by SMS",
  CALL: "Invited by phone call",
  IN_PERSON: "Invited in person or with a card",
};

const LABEL: Record<InviteStatus, string> = {
  NOT_STARTED: "Not invited",
  MANUAL: "Invited",
  SHARED: "Invited",
  SENDING: "Sending",
  SENT: "Sent",
  DELIVERED: "Delivered",
  READ: "Read",
  FAILED: "Not delivered",
};

export function inviteLabel(g: { inviteStatus: InviteStatus; invitedVia: string | null }): string {
  const byHand = g.inviteStatus === "MANUAL" || g.inviteStatus === "SHARED";
  return (byHand && INVITED_VIA[g.invitedVia as InviteVia]) || LABEL[g.inviteStatus];
}

/** Can be marked as invited by hand. */
export const NOT_INVITED: InviteStatus[] = ["NOT_STARTED", "FAILED"];
/** Marked by a person, so a person can undo it. What the connected sender delivered stays. */
export const CAN_UNDO: InviteStatus[] = ["MANUAL", "SHARED"];
export const isInvited = (s: InviteStatus) => !NOT_INVITED.includes(s) && s !== "SENDING";
