import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { FUNCTION_TYPES } from "@/lib/presets";
import { canCreateFunctions } from "@/lib/services/functions";
import { CreateFunctionWizard } from "@/components/CreateFunctionWizard";

export const metadata = { title: "Create function" };

export default async function NewFunctionPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!(await canCreateFunctions(user)).allowed) redirect("/");
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <CreateFunctionWizard
        types={FUNCTION_TYPES.map((t) => ({ key: t.key, label: t.label, profile: t.profile, subFunctions: t.subFunctions.map((s) => s.name) }))}
        defaultHostName={user.name ?? ""}
      />
    </main>
  );
}
