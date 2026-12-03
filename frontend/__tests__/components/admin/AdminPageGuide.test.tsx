import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminPageGuide } from "@/components/admin/AdminPageGuide";
import { renderWithIntl } from "../../test-utils";
let pathname = "/admin/privacy";
vi.mock("@/i18n/navigation", () => ({ usePathname: () => pathname }));

describe("AdminPageGuide", () => {
  it("starts collapsed and resets on route changes with accurate guidance", () => {
    pathname = "/admin/privacy";
    const { container, rerender } = renderWithIntl(<AdminPageGuide />);
    expect(container.querySelector("details")).not.toHaveAttribute("open");
    fireEvent.click(container.querySelector("summary")!);
    expect(container.querySelector("details")).toHaveAttribute("open");
    expect(screen.getByText("Edit the public Privacy Policy in English and Bulgarian.")).toBeInTheDocument();
    pathname = "/admin/seo-pages";
    rerender(<AdminPageGuide />);
    expect(container.querySelector("details")).not.toHaveAttribute("open");
    expect(screen.getByText(/Manage landing-page content/)).toBeInTheDocument();
    pathname = "/admin/unknown";
    rerender(<AdminPageGuide />);
    expect(screen.getByText(/Use the field labels/)).toBeInTheDocument();
    expect(screen.queryByText(/Overview of the shop/)).not.toBeInTheDocument();
  });
});
