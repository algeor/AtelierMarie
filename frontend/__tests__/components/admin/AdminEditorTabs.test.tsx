import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { AdminEditorPanel, AdminEditorTabs } from "@/components/admin/AdminEditorTabs";

function Editor({ disableItems = false }: { disableItems?: boolean }) {
  const [tab, setTab] = useState("content");
  const tabs = [
    { value: "content", label: "Content" },
    { value: "items", label: "Items", disabled: disableItems },
    { value: "settings", label: "Visibility & order" },
  ];
  return <>
    <AdminEditorTabs idPrefix="test-editor" label="Editor sections" tabs={tabs} value={tab} onChange={setTab} />
    {tabs.map((item) => <AdminEditorPanel key={item.value} idPrefix="test-editor" value={item.value} active={tab === item.value}>
      <button>{item.label} action</button>
    </AdminEditorPanel>)}
    <button>After editor</button>
  </>;
}

describe("AdminEditorTabs", () => {
  it("moves focus and selection together and wraps in both directions", async () => {
    const user = userEvent.setup();
    render(<Editor />);
    await user.tab();
    expect(screen.getByRole("tab", { name: "Content" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Items" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Items" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Items" })).toBeVisible();
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Content" })).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "Visibility & order" })).toHaveFocus();
  });

  it("supports Home/End, skips disabled tabs and exposes one tab stop", async () => {
    const user = userEvent.setup();
    render(<Editor disableItems />);
    await user.tab();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Visibility & order" })).toHaveFocus();
    await user.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: "Content" })).toHaveFocus();
    await user.keyboard("{End}");
    const selected = screen.getByRole("tab", { name: "Visibility & order" });
    expect(selected).toHaveFocus();
    expect(screen.getAllByRole("tab").filter((tab) => tab.tabIndex === 0)).toEqual([selected]);
    await user.tab();
    expect(screen.getByRole("button", { name: "Visibility & order action" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(selected).toHaveFocus();
  });

  it("links every tab to its panel and keeps inactive content out of keyboard navigation", async () => {
    const user = userEvent.setup();
    render(<Editor />);
    for (const tab of screen.getAllByRole("tab")) {
      const panel = document.getElementById(tab.getAttribute("aria-controls")!);
      expect(panel).toHaveAttribute("role", "tabpanel");
      expect(panel).toHaveAttribute("aria-labelledby", tab.id);
    }
    expect(screen.queryByRole("button", { name: "Items action" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Items" }));
    expect(screen.getByRole("tab", { name: "Items" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("tabpanel", { name: "Items" })).toBeVisible();
  });
});
