import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminShell } from "@/components/admin/AdminShell";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { renderWithIntl } from "../../test-utils";

let mockedPathname = "/admin/analytics";

vi.mock("@/contexts/AdminContext", () => ({
  useAdmin: () => ({ user: { name: "Admin", email: "admin@example.com" } }),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, className, ...props }: { children: React.ReactNode; href: string; className?: string }) => (
    <a href={href} className={className} {...props}>{children}</a>
  ),
  usePathname: () => mockedPathname,
}));

vi.mock("@/lib/api", () => ({
  getAdminSeoLandingPages: vi.fn(async () => ({ pages: [] })),
  getAdminAbout: vi.fn(async () => ({
    sections: [{ slug: "hero", heading_en: "Atelier hero" }],
  })),
  getAdminFaq: vi.fn(async () => ({
    sections: [{ slug: "care", title_en: "Candle care" }],
  })),
  getAdminTerms: vi.fn(async () => ({
    sections: [{ slug: "returns", title_en: "Returns", body_en: ["One"] }],
  })),
  getAdminPrivacy: vi.fn(async () => ({
    sections: [{ slug: "controller", title_en: "Controller", body_en: ["One", "Two"] }],
  })),
  getAdminCookies: vi.fn(async () => ({
    cookies: [{ name: "atelier_cookie_consent" }],
    sections: [{ slug: "controls", title_en: "Cookie controls", body_en: ["One"] }],
  })),
}));

afterEach(() => vi.unstubAllGlobals());

describe("AdminSidebar nav", () => {
  beforeEach(() => {
    mockedPathname = "/admin/analytics";
  });

  it("renders Analytics link with active state", () => {
    renderWithIntl(<AdminSidebar />);

    const link = screen.getByRole("link", { name: /analytics/i });
    expect(link).toHaveAttribute("href", "/admin/analytics");
    expect(link).toHaveAttribute("aria-current", "page");
  });

  it("groups Econt and Speedy under Delivery", () => {
    mockedPathname = "/admin/delivery/econt";

    renderWithIntl(<AdminSidebar />);

    const delivery = screen.getByRole("button", { name: /collapse delivery/i });
    const econt = screen.getByRole("link", { name: "Econt" });
    const speedy = screen.getByRole("link", { name: "Speedy" });

    expect(delivery).toHaveAttribute("aria-expanded", "true");
    expect(econt).toHaveAttribute("href", "/admin/delivery/econt");
    expect(speedy).toHaveAttribute("href", "/admin/delivery/speedy");
    expect(econt).toHaveAttribute("aria-current", "page");
  });

  it("groups editable pages", async () => {
    const user = userEvent.setup();
    renderWithIntl(<AdminSidebar />);

    expect(screen.getByRole("button", { name: /collapse pages/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Site media" })).toHaveAttribute("href", "/admin/site-media");
    expect(screen.getByRole("link", { name: "Atelier" })).toHaveAttribute("href", "/admin/atelier");
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/admin/terms");
    expect(screen.getByRole("link", { name: "Cookies" })).toHaveAttribute("href", "/admin/cookies");
    expect(screen.getByRole("link", { name: "Legal identity" })).toHaveAttribute("href", "/admin/legal");
    expect(screen.getByRole("link", { name: "FAQ" })).toHaveAttribute("href", "/admin/faq");

    await user.click(await screen.findByRole("button", { name: /expand atelier/i }));
    expect(screen.getByRole("link", { name: /01 · Atelier hero/ })).toHaveAttribute("href", "/admin/atelier?section=hero&part=content");
  });

  it("renders the store return button in the admin shell", () => {
    renderWithIntl(
      <AdminShell>
        <div>Admin content</div>
      </AdminShell>
    );

    const backToStore = screen.getByRole("link", { name: /back to shop/i });
    expect(backToStore).toHaveAttribute("href", "/");
    expect(screen.getByText("Menu")).toHaveClass("truncate");
    expect(screen.getByText("Atelier Marie")).toHaveClass("italic");
  });

  it("lists stock work directly under Stock and production", async () => {
    const user = userEvent.setup();
    renderWithIntl(<AdminSidebar />);

    await user.click(screen.getByRole("button", { name: /expand stock and production/i }));
    expect(screen.getByRole("button", { name: /collapse stock and production/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Stock" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Materials" })).toHaveAttribute("href", "/admin/inventory/materials");
  });

  it("collapses and expands inactive groups", async () => {
    const user = userEvent.setup();
    renderWithIntl(<AdminSidebar />);

    expect(screen.getByRole("link", { name: "Atelier" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /collapse pages/i }));
    expect(screen.queryByRole("link", { name: "Atelier" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /expand pages/i }));
    expect(screen.getByRole("link", { name: "Atelier" })).toBeInTheDocument();
  });
});


it("removes closed navigation from accessibility and restores focus on mobile dismissal", async () => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  const user = userEvent.setup();
  const { container } = renderWithIntl(<AdminShell><button>Workspace action</button></AdminShell>);
  await waitFor(() => expect(container.querySelector("aside")).toHaveAttribute("inert"));
  expect(screen.queryByRole("link", { name: "Orders" })).not.toBeInTheDocument();
  const opener = screen.getByRole("button", { name: "Open navigation menu" });
  await user.click(opener);
  const close = screen.getByRole("button", { name: "Close navigation menu" });
  await waitFor(() => expect(close).toHaveFocus());
  expect(screen.getByRole("button", { name: "Workspace action", hidden: true }).closest("[inert]")).not.toBeNull();
  await user.keyboard("{Shift>}{Tab}{/Shift}");
  expect(container.querySelector("aside")?.contains(document.activeElement)).toBe(true);
  await user.keyboard("{Escape}");
  await waitFor(() => expect(opener).toHaveFocus());
  expect(container.querySelector("aside")).toHaveAttribute("inert");
  await user.click(opener);
  await user.click(screen.getByRole("link", { name: "Orders" }));
  await waitFor(() => expect(opener).toHaveFocus());
});
