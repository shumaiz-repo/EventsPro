import { slugFromHost } from "@/lib/address";
import { prisma } from "@/lib/db";

/** The web server asks this before it makes a certificate, so strangers cannot use up the limit with made-up names. */
export async function GET(req: Request) {
  const slug = slugFromHost(new URL(req.url).searchParams.get("domain"));
  const known = slug && (await prisma.eventFunction.findFirst({ where: { OR: [{ slug }, { oldSlugs: { has: slug } }] }, select: { id: true } }));
  return new Response(null, { status: known ? 200 : 404 });
}
