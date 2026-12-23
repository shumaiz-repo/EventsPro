import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentUser } from "@/lib/session";
import { siteOverview } from "@/lib/services/plans";
import { listCustomers } from "@/lib/services/customers";
import { registerLink } from "@/lib/address";
import { CustomerAdmin } from "@/components/CustomerAdmin";
import { SiteAdmin } from "@/components/SiteAdmin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Site" };

export default async function SitePage() {
  const user = await getCurrentUser();
  if (!user?.isSuperAdmin) notFound();
  const [data, customers] = await Promise.all([siteOverview(), listCustomers()]);
  return (
    <main className="mx-auto max-w-4xl px-4 py-6">
      <Link href="/" className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-stone-600"><ArrowLeft className="size-4" /> Your functions</Link>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Site</h1>
      <div className="space-y-8">
        <CustomerAdmin customers={customers} plans={data.plans} maxEvents={data.site.maxEventsPerUser} registerUrl={registerLink()} />
        <SiteAdmin data={data} />
      </div>
    </main>
  );
}
