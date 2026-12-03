"use client";

import { cloneElement, useId, type ReactElement } from "react";
import { AdminFieldLabel } from "@/components/admin/AdminFieldLabel";

/** Associates accounting captions and unit guidance with their existing control. */
export function AccountingField({ label, hint, children }: {
  label: string;
  hint?: string;
  children: ReactElement<{ id?: string; "aria-describedby"?: string }>;
}) {
  const generatedId = useId();
  const id = children.props.id ?? `accounting-${generatedId}`;
  const hintId = `${id}-hint`;
  return (
    <div className="min-w-0 [&>input]:w-full [&>select]:w-full [&>textarea]:w-full">
      <AdminFieldLabel htmlFor={id}>{label}</AdminFieldLabel>
      {cloneElement(children, {
        id,
        "aria-describedby": [children.props["aria-describedby"], hint ? hintId : null].filter(Boolean).join(" ") || undefined,
      })}
      {hint && <p id={hintId} className="mt-1 text-xs text-soft-brown">{hint}</p>}
    </div>
  );
}
