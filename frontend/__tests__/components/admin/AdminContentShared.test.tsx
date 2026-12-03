import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderWithIntl } from "../../test-utils";
import { AdminTranslationGapButton, MissingBgLabel } from "@/components/admin/AdminTranslationGaps";
import { SaveConfirmation } from "@/components/admin/SaveConfirmation";

describe("localized shared content controls", () => {
  it("localizes the gap count, explanation and fix action in Bulgarian", async () => {
    const user = userEvent.setup();
    renderWithIntl(<><AdminTranslationGapButton gaps={[{ id: "heading", label: "Заглавие" }]} /><MissingBgLabel show /></>, { locale: "bg" });
    await user.click(screen.getByRole("button", { name: /1 липсващ превод на български/ }));
    expect(screen.getByRole("dialog", { name: "Липсващи преводи" })).toBeVisible();
    expect(screen.getByText("Полета без превод на български")).toBeVisible();
    expect(screen.getByRole("button", { name: "Попълни" })).toBeVisible();
    expect(screen.getByText("Липсва BG")).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /1 липсващ превод/ })).toHaveFocus();
  });

  it("uses localized save dismissal and preserves caller overrides", () => {
    const view = renderWithIntl(<SaveConfirmation message="Съдържанието е запазено" onDismiss={() => {}} />, { locale: "bg" });
    expect(screen.getByRole("status")).toHaveTextContent("Съдържанието е запазено");
    expect(screen.getByRole("button", { name: "Затвори" })).toBeVisible();
    view.rerender(<SaveConfirmation message="Saved" onDismiss={() => {}} dismissLabel="Close notice" />);
    expect(screen.getByRole("button", { name: "Close notice" })).toBeVisible();
  });
});
