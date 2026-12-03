"use client";

import { useTranslations } from "next-intl";

/** For application-owned enum values only; never translate merchant/provider text. */
export function useOperationalLabel() {
  const t = useTranslations("admin");
  const order = useTranslations("orders");
  return (value: string | null | undefined): string => {
    if (!value) return "-";
    for (const namespace of ["operationalTerms", "inventory.labels", "returnWorkflow.status", "returnWorkflow.reasons", "returnWorkflow.restock", "returnWorkflow.claimStatusValue"]) {
      const key = namespace + "." + value;
      if (t.has(key)) return t(key);
    }
    for (const namespace of ["status", "payment.status"]) {
      const key = namespace + "." + value;
      if (order.has(key)) return order(key);
    }
    return value.replaceAll("_", " ");
  };
}
