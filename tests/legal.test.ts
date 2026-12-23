import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import PrivacyPage from "@/app/privacy/page";
import TermsPage from "@/app/terms/page";

afterEach(() => vi.unstubAllEnvs());

it("shows the privacy policy and terms with a way to get in touch", () => {
  for (const [page, title] of [[PrivacyPage, "Privacy Policy"], [TermsPage, "Terms of Service"]] as const) {
    vi.stubEnv("CONTACT_EMAIL", "");
    expect(renderToStaticMarkup(page())).toContain("the support address that Google shows");
    vi.stubEnv("CONTACT_EMAIL", "help@example.com");
    const html = renderToStaticMarkup(page());
    expect(html).toContain(`${title}</h1>`);
    expect(html).toContain("Powered by Citfo Infotech");
    expect(html).toContain('href="mailto:help@example.com"');
  }
});
