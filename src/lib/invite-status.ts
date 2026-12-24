import type { InviteStatus } from "@prisma/client";

export const INVITE_LABEL: Record<InviteStatus, string> = {
  NOT_STARTED: "Not invited",
  MANUAL: "Invited by phone or in person",
  SHARED: "Opened in WhatsApp",
  SENDING: "Sending",
  SENT: "Sent",
  DELIVERED: "Delivered",
  READ: "Read",
  FAILED: "Not delivered",
};

/** Can be marked as invited by hand. */
export const NOT_INVITED: InviteStatus[] = ["NOT_STARTED", "FAILED"];
/** Marked by a person, so a person can undo it. What the connected sender delivered stays. */
export const CAN_UNDO: InviteStatus[] = ["MANUAL", "SHARED"];
export const isInvited = (s: InviteStatus) => !NOT_INVITED.includes(s) && s !== "SENDING";
