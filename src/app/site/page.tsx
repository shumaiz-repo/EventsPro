import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentUser } from "@/lib/session";
import { siteOverview } from "@/lib/services/plans";
import { SiteAdmin } from "@/components/SiteAdmin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Site" };

export default async function SitePage() {
  const user = await getCurrentUser();
  if (!user?.isSuperAdmin) notFound();
  return (
    <main className="mx-auto max-w-4xl px-4 py-6">
      <Link href="/" className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-stone-600"><ArrowLeft className="size-4" /> Your functions</Link>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Site</h1>
      <SiteAdmin data={await siteOverview()} />
    </main>
  );
}
