import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FormErrorSummary } from "@/components/ui/FormErrorSummary";
import { renderWithIntl } from "../../test-utils";

describe("FormErrorSummary", () => {
  it("focuses on each request, links to fields, and keeps focus stable during corrections", () => {
    const items = [{ id: "name", label: "Name", message: "Required", targetId: "test-name" }];
    const view = (focusRequest: number, message = "Required") => <>
      <FormErrorSummary focusRequest={focusRequest} items={items.map(item => ({ ...item, message }))} />
      <div><input id="test-name" aria-label="Name" /></div>
    </>;
    const { rerender } = renderWithIntl(view(1));
    const summary = screen.getByRole("heading", { name: "Please correct the following errors" }).parentElement!;
    expect(summary).toHaveFocus();
    fireEvent.click(screen.getByRole("link", { name: "Name: Required" }));
    expect(screen.getByLabelText("Name")).toHaveFocus();
    rerender(view(1, "Too short"));
    expect(screen.getByLabelText("Name")).toHaveFocus();
    rerender(view(2, "Too short"));
    expect(summary).toHaveFocus();
  });
});
