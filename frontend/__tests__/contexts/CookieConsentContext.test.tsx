import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CookieConsentProvider } from "@/contexts/CookieConsentContext";
import { CONSENT_COOKIE_NAME, CONSENT_VERSION } from "@/lib/analytics";
import { renderWithIntl } from "../test-utils";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
  usePathname: () => "/",
}));

describe("CookieConsentProvider", () => {
  beforeEach(() => {
    document.cookie = "atelier_cookie_consent=; Max-Age=0; Path=/";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 200 })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows the popup without consent and hides after necessary-only choice", async () => {
    renderWithIntl(
      <CookieConsentProvider>
        <div>Storefront</div>
      </CookieConsentProvider>
    );

    expect(screen.getByRole("region", { name: "Cookie preferences" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Necessary only" }));

    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Cookie preferences" })).not.toBeInTheDocument()
    );
    const consentCookie = document.cookie
      .split("; ")
      .find((cookie) => cookie.startsWith(`${CONSENT_COOKIE_NAME}=`));
    expect(consentCookie).toBeDefined();
    const preference = JSON.parse(decodeURIComponent(consentCookie!.split("=")[1]!));
    expect(preference).toMatchObject({
      analytics: false,
      version: CONSENT_VERSION,
      locale: "en",
    });
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/v1/analytics/consent"),
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        body: JSON.stringify({ analytics: false, consent_version: CONSENT_VERSION, locale: "en" }),
      })
    );
  });
});
