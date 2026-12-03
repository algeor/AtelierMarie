"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import type { FaqSectionResponse } from "@/lib/types";
import { FaqAccordion } from "./FaqAccordion";

interface FaqCategoryBrowserProps {
  sections: FaqSectionResponse[];
  categoryLabel: string;
}

export function FaqCategoryBrowser({
  sections,
  categoryLabel,
}: FaqCategoryBrowserProps) {
  const visibleSections = useMemo(
    () => sections.filter((section) => section.items.length > 0),
    [sections],
  );
  const [activeSlug, setActiveSlug] = useState(visibleSections[0]?.slug ?? "");
  const activeSection =
    visibleSections.find((section) => section.slug === activeSlug) ??
    visibleSections[0];
  if (!activeSection) return null;

  return (
    <div className="space-y-7">
      <div
        role="group"
        aria-label={categoryLabel}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {visibleSections.map((section) => {
          const active = section.slug === activeSection.slug;
          return (
            <button
              key={section.slug}
              type="button"
              aria-pressed={active}
              aria-controls={`faq-section-${section.slug}`}
              onClick={() => setActiveSlug(section.slug)}
              className={cn(
                "inline-flex min-h-[82px] min-w-0 w-full flex-col items-start justify-between rounded-brand px-4 py-3 text-left text-sm transition-[box-shadow,background-color,color] duration-normal ease-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-page",
                active
                  ? "bg-text text-page shadow-2xl shadow-text/24 ring-2 ring-accent-soft/70"
                  : "bg-surface-elevated text-muted shadow-md shadow-border/10 ring-1 ring-border/25 hover:bg-surface hover:text-text hover:shadow-xl hover:shadow-border/18",
              )}
            >
              <span className="flex w-full items-center justify-between gap-3">
                <span className="min-w-0 break-words font-semibold leading-5">
                  {section.title}
                </span>
                {section.icon ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base",
                      active ? "bg-page/15" : "bg-page/70",
                    )}
                  >
                    {section.icon}
                  </span>
                ) : null}
              </span>
              <span
                className={cn(
                  "mt-3 h-1 rounded-full transition-[width,background-color] duration-normal ease-brand",
                  active ? "w-16 bg-accent-soft" : "w-10 bg-border/30",
                )}
              />
            </button>
          );
        })}
      </div>

      <section
        key={activeSection.slug}
        id={activeSection.slug}
        className="scroll-mt-28"
        aria-labelledby={`faq-section-${activeSection.slug}-title`}
      >
        <div
          id={`faq-section-${activeSection.slug}`}
          className="mb-5 flex items-center gap-4"
        >
          {activeSection.icon ? (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-elevated/70 text-xl shadow-sm shadow-border/10">
              {activeSection.icon}
            </span>
          ) : null}
          <div>
            <h2
              id={`faq-section-${activeSection.slug}-title`}
              className="font-heading text-2xl text-text sm:text-3xl"
            >
              {activeSection.title}
            </h2>
            <div className="mt-2 h-px w-24 bg-accent/70" />
          </div>
        </div>
        <FaqAccordion
          key={activeSection.slug}
          items={activeSection.items}
          staggered
        />
      </section>
    </div>
  );
}
