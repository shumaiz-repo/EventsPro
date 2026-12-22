import { Lock } from "lucide-react";
import { Card } from "@/components/ui";

export const metadata = { title: "Invitations" };

// Phase 2 placeholder: schema hooks (inviteStatus, preferredChannel, inviteMeta) exist, nothing is sent.
export default function InvitationsPage() {
  return (
    <Card className="mx-auto max-w-xl py-10 text-center">
      <Lock className="mx-auto mb-3 size-8 text-stone-400" />
      <h1 className="text-lg font-semibold">Invitations (Unlocks After Finalization)</h1>
      <p className="mt-2 text-sm text-stone-600">
        Invitation cards and sending by WhatsApp, SMS or email are planned for a later version. Card details you enter in Settings are saved for it.
      </p>
    </Card>
  );
}
