import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { FaqAccordion, parseFaqAnswer } from "@/components/faq/FaqAccordion";

const FIRST_SECTION = [
  { id: 1, question: "First question", answer: "First answer" },
  { id: 2, question: "Second question", answer: "Second answer" },
];

const SECOND_SECTION = [
  { id: 3, question: "Third question", answer: "Third answer" },
  { id: 4, question: "Fourth question", answer: "Fourth answer" },
];

describe("FaqAccordion", () => {
  it("starts collapsed and keeps one item open per section while sections stay independent", () => {
    render(
      <>
        <FaqAccordion items={FIRST_SECTION} />
        <FaqAccordion items={SECOND_SECTION} />
      </>
    );

    expect(screen.getByRole("button", { name: /First question/ })).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    expect(screen.getByRole("button", { name: /Third question/ })).toHaveAttribute(
      "aria-expanded",
      "false"
    );

    fireEvent.click(screen.getByRole("button", { name: /First question/ }));
    fireEvent.click(screen.getByRole("button", { name: /Third question/ }));

    fireEvent.click(screen.getByRole("button", { name: /Second question/ }));

    expect(screen.getByRole("button", { name: /First question/ })).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    expect(screen.getByRole("button", { name: /Second question/ })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    expect(screen.getByRole("button", { name: /Third question/ })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
  });

  it("renders bullet markers as list items", () => {
    render(
      <FaqAccordion
        items={[{ id: 1, question: "Safety", answer: "Intro\n\n* First\n- Second" }]}
      />
    );

    expect(screen.getByText("Intro")).toBeInTheDocument();
    expect(screen.getByText("First").tagName).toBe("LI");
    expect(screen.getByText("Second").tagName).toBe("LI");
  });

  it("renders relative markdown links only in expanded accessible answers", async () => {
    const user = userEvent.setup();
    render(
      <FaqAccordion
        items={[
          {
            id: 1,
            question: "Returns",
            answer:
              "Read the [Terms returns section](/en/terms#returns) before sending a parcel back.",
          },
        ]}
      />
    );

    const trigger = screen.getByRole("button", { name: "Returns" });
    const panel = document.getElementById(trigger.getAttribute("aria-controls")!);
    expect(panel).toHaveAttribute("inert", "");
    expect(panel).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("region", { name: "Returns" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Terms returns section" })).not.toBeInTheDocument();

    trigger.focus();
    await user.keyboard("{Enter}");

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(panel).not.toHaveAttribute("inert");
    expect(screen.getByRole("region", { name: "Returns" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Terms returns section" })).toHaveAttribute(
      "href",
      "/en/terms#returns"
    );

    await user.keyboard(" ");

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(panel).toHaveAttribute("inert", "");
    expect(panel).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("link", { name: "Terms returns section" })).not.toBeInTheDocument();
  });

  it.each(["Returns", "Shipping"])(
    "moves focus out of the closing answer when activating %s",
    (question) => {
      render(
        <FaqAccordion
          items={[
            { id: 1, question: "Returns", answer: "Read [Terms](/en/terms#returns)." },
            { id: 2, question: "Shipping", answer: "Shipping information" },
          ]}
        />
      );
      const returns = screen.getByRole("button", { name: "Returns" });
      fireEvent.click(returns);
      screen.getByRole("link", { name: "Terms" }).focus();

      const activatedTrigger = screen.getByRole("button", { name: question });
      // A click need not focus its target, as on browsers with pointer focus disabled.
      fireEvent.click(activatedTrigger);

      expect(activatedTrigger).toHaveFocus();
      expect(returns).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("link", { name: "Terms" })).not.toBeInTheDocument();
      expect(document.getElementById("faq-panel-1")).toHaveAttribute("inert", "");
    }
  );

  it("parses paragraphs and bullet groups", () => {
    expect(parseFaqAnswer("A line\ncontinued\n\n* One\n* Two")).toEqual([
      { type: "paragraph", text: "A line continued" },
      { type: "list", items: ["One", "Two"] },
    ]);
  });
});
