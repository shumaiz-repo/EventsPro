// Every event can have its own name in front of the site's domain, such as xyzmarriage.example.com.
// Only guest pages live there. Signing in and managing stay on the main address, because Google
// sign-in does not accept wildcard addresses and login cookies must not reach other events' names.

export const siteUrl = () => (process.env.AUTH_URL || "http://localhost:3000").replace(/\/+$/, "");

/** Bare host names of the optional product page and the short registration address. */
const host = (v: string | undefined) => v?.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "") || null;
export const productHost = () => host(process.env.PRODUCT_HOST);
export const registerHost = () => host(process.env.REGISTER_HOST);
export const registerLink = () => (registerHost() ? `https://${registerHost()}` : `${siteUrl()}/register`);

/** The domain that event names go in front of, or null when the feature is off. */
export const rootDomain = () => process.env.ROOT_DOMAIN?.trim().toLowerCase().replace(/^\*?\./, "") || null;

/** Names an organiser cannot take: used by the site, by email, or easily mistaken for official pages. */
const RESERVED = new Set([
  "www", "app", "api", "admin", "administrator", "site", "root", "auth", "login", "signin", "signup", "account", "accounts", "sso",
  "mail", "email", "webmail", "smtp", "imap", "pop", "pop3", "mx", "autodiscover", "autoconfig", "ftp", "cpanel", "whm",
  "ns1", "ns2", "ns3", "ns4", "dns", "vpn", "dev", "test", "staging", "preview", "demo", "beta", "cdn", "static", "assets", "img", "images", "media", "files",
  "help", "support", "status", "docs", "blog", "news", "shop", "store", "pay", "payment", "payments", "billing", "secure", "security", "verify",
  "event", "events", "about", "contact", "legal", "privacy", "terms", "eventspro", "citfo", "official", "google", "whatsapp",
]);

/** Null when the name can be used, otherwise what is wrong with it. */
export function slugProblem(slug: string): string | null {
  if (slug.length < 3 || slug.length > 40) return "Use 3 to 40 characters";
  if (!/^[a-z0-9-]+$/.test(slug)) return "Use only English letters, numbers and hyphens";
  if (/^-|-$|--/.test(slug)) return "Hyphens can only be single and between letters or numbers";
  if (RESERVED.has(slug)) return "This name is reserved. Choose another one";
  return null;
}

/** Where guests of this event go. */
export function guestBase(slug: string | null | undefined): string {
  const root = rootDomain();
  return slug && root ? `${new URL(siteUrl()).protocol}//${slug}.${root}` : siteUrl();
}

/** The event name in a request's host, or null on the main address and other hosts. */
export function slugFromHost(host: string | null): string | null {
  const root = rootDomain();
  const h = host?.toLowerCase();
  if (!root || !h || h === new URL(siteUrl()).host || !h.endsWith(`.${root}`)) return null;
  return h.slice(0, -root.length - 1);
}
