import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ContactForm } from "@/components/contact/ContactForm";
import { renderWithIntl } from "@/__tests__/test-utils";
import { ApiError } from "@/lib/api-client";
import bgMessages from "@/messages/bg.json";

const submitContactMock = vi.fn();
const scrollIntoViewMock = vi.fn();

vi.mock("@/lib/api", () => ({
  submitContact: (...args: unknown[]) => submitContactMock(...args),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));

describe("ContactForm", () => {
  const originalScrollIntoView = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "scrollIntoView",
  );

  beforeAll(() => {
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoViewMock,
    });
  });

  afterAll(() => {
    if (originalScrollIntoView) {
      Object.defineProperty(HTMLElement.prototype, "scrollIntoView", originalScrollIntoView);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
    }
  });

  beforeEach(() => {
    submitContactMock.mockReset();
    scrollIntoViewMock.mockReset();
  });

  it("shows the privacy notice before submission", () => {
    renderWithIntl(<ContactForm />);

    expect(screen.getByText(/We use your contact details and message/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute(
      "href",
      "/privacy"
    );
  });

  it("shows required validation errors", async () => {
    renderWithIntl(<ContactForm />);

    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    expect(await screen.findByText("Name is required")).toBeInTheDocument();
    expect(screen.getByText("Email is required")).toBeInTheDocument();
    expect(screen.getByText("Message is required")).toBeInTheDocument();
    expect(submitContactMock).not.toHaveBeenCalled();
  });

  it("focuses the first invalid field after its error is available and reveals its group", async () => {
    const user = userEvent.setup();
    renderWithIntl(<ContactForm />);
    const name = screen.getByLabelText(/name/i);
    let errorAtFocus: string | null | undefined;
    name.addEventListener("focus", () => {
      const descriptionId = name.getAttribute("aria-describedby");
      errorAtFocus = descriptionId
        ? document.getElementById(descriptionId)?.textContent
        : null;
    });

    await user.click(screen.getByRole("button", { name: /send message/i }));

    expect(name).toHaveFocus();
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(errorAtFocus).toBe("Name is required");
    expect(scrollIntoViewMock).toHaveBeenCalledWith({ block: "center", behavior: "instant" });
    expect(scrollIntoViewMock.mock.contexts[0]).toBe(name.parentElement);

    await user.click(screen.getByRole("button", { name: /send message/i }));
    expect(name).toHaveFocus();
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(2);
  });

  it("focuses Email and then Message as preceding fields are corrected", async () => {
    const user = userEvent.setup();
    renderWithIntl(<ContactForm />);
    const name = screen.getByLabelText(/name/i);
    const email = screen.getByLabelText(/email/i);
    const message = screen.getByLabelText(/message/i);
    const submit = screen.getByRole("button", { name: /send message/i });

    await user.type(name, "Mira");
    await user.click(submit);
    expect(email).toHaveFocus();
    expect(email).toHaveAccessibleDescription("Email is required");

    await user.type(email, "mira@example.com");
    await user.click(submit);
    expect(message).toHaveFocus();
    expect(message).toHaveAccessibleDescription("Message is required");
    expect(submitContactMock).not.toHaveBeenCalled();
  });

  it("does not validate initial typing before a failed submission", async () => {
    const user = userEvent.setup();
    renderWithIntl(<ContactForm />);
    const email = screen.getByLabelText(/email/i);

    await user.type(email, "invalid");
    await user.tab();

    expect(email).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText("Please enter a valid email address")).not.toBeInTheDocument();
    expect(scrollIntoViewMock).not.toHaveBeenCalled();
  });

  it("updates errors on correction and regression without stealing focus", async () => {
    const user = userEvent.setup();
    renderWithIntl(<ContactForm />);
    const name = screen.getByLabelText(/name/i);
    const email = screen.getByLabelText(/email/i);
    const message = screen.getByLabelText(/message/i);

    await user.click(screen.getByRole("button", { name: /send message/i }));
    await user.type(email, "bad-email");
    expect(email).toHaveFocus();
    expect(email).toHaveAccessibleDescription("Please enter a valid email address");
    expect(screen.queryByText("Email is required")).not.toBeInTheDocument();

    await user.clear(email);
    expect(email).toHaveAccessibleDescription("Email is required");
    await user.type(email, "mira@example.com");
    expect(email).not.toHaveAttribute("aria-invalid");
    expect(email).not.toHaveAttribute("aria-describedby");

    await user.type(name, "Mira");
    expect(name).not.toHaveAttribute("aria-invalid");
    await user.type(message, "Hello");
    expect(message).not.toHaveAttribute("aria-invalid");
    expect(message).toHaveAttribute("aria-describedby", "contact-message-help");
    await user.clear(name);
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription("Name is required");
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
  });

  it("focuses and updates localized Bulgarian validation errors", async () => {
    const user = userEvent.setup();
    render(
      <NextIntlClientProvider locale="bg" messages={bgMessages}>
        <ContactForm />
      </NextIntlClientProvider>,
    );
    const name = screen.getByLabelText(/^Име\s/);
    const email = screen.getByLabelText(/Имейл/);

    await user.click(screen.getByRole("button", { name: "Изпрати съобщение" }));
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription("Името е задължително");
    await user.type(email, "invalid");
    expect(email).toHaveFocus();
    expect(email).toHaveAccessibleDescription("Моля, въведете валиден имейл адрес");
  });

  it("validates email format", async () => {
    renderWithIntl(<ContactForm />);

    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: "Mira" } });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "bad-email" } });
    fireEvent.change(screen.getByLabelText(/message/i), { target: { value: "Hello" } });
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    expect(await screen.findByText("Please enter a valid email address")).toBeInTheDocument();
    expect(submitContactMock).not.toHaveBeenCalled();
  });

  it("submits valid data and clears the form", async () => {
    submitContactMock.mockResolvedValue({ status: "received", message_id: 12 });
    renderWithIntl(<ContactForm />);
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: "Mira" } });
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "mira@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/message/i), {
      target: { value: "Do you make custom candles?" },
    });
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() => expect(submitContactMock).toHaveBeenCalledTimes(1));
    expect(submitContactMock).toHaveBeenCalledWith({
      name: "Mira",
      email: "mira@example.com",
      message: "Do you make custom candles?",
      locale: "en",
      website: "",
    });
    expect(await screen.findByText("Thank you. We will get back to you soon.")).toBeInTheDocument();
    expect(screen.getByLabelText(/name/i)).toHaveValue("");
    expect(screen.getByLabelText(/email/i)).toHaveValue("");
    expect(screen.getByLabelText(/message/i)).toHaveValue("");
    expect(screen.queryByText("Name is required")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "invalid" } });
    expect(screen.getByLabelText(/email/i)).not.toHaveAttribute("aria-invalid");
  });

  it("preserves entered data on backend error", async () => {
    submitContactMock.mockRejectedValue(
      new ApiError({ error: { code: "RATE_LIMITED", message: "Too many", details: null } })
    );
    renderWithIntl(<ContactForm />);

    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: "Mira" } });
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "mira@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/message/i), { target: { value: "Hello" } });
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    expect(await screen.findByText("Too many requests. Please wait a moment.")).toBeInTheDocument();
    expect(screen.getByLabelText(/name/i)).toHaveValue("Mira");
    expect(screen.getByLabelText(/email/i)).toHaveValue("mira@example.com");
    expect(screen.getByLabelText(/message/i)).toHaveValue("Hello");
  });

  it("disables the submit button while a request is in flight", async () => {
    let resolve: (value: unknown) => void;
    submitContactMock.mockImplementation(
      () => new Promise((res) => { resolve = res; })
    );
    renderWithIntl(<ContactForm />);

    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: "Mira" } });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "mira@example.com" } });
    fireEvent.change(screen.getByLabelText(/message/i), { target: { value: "Hello" } });
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /sending/i })).toBeDisabled()
    );
    expect(submitContactMock).toHaveBeenCalledTimes(1);

    resolve!({ status: "received", message_id: 1 });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /send message/i })).not.toBeDisabled()
    );
  });
});
