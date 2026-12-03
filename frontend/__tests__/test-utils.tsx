/**
 * Shared test utilities for rendering components that use next-intl translations.
 */
import React from "react";
import { render, type RenderOptions } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import bgMessages from "@/messages/bg.json";

/**
 * Wraps a component with NextIntlClientProvider; English is the default.
 * Use this for tests that need to render components using useTranslations().
 */
export function renderWithIntl(
  ui: React.ReactElement,
  options?: Omit<RenderOptions, "wrapper"> & { locale?: "en" | "bg" }
) {
  const { locale = "en", ...renderOptions } = options ?? {};
  function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <NextIntlClientProvider locale={locale} messages={locale === "bg" ? bgMessages : enMessages}>
        {children}
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper, ...renderOptions });
}
