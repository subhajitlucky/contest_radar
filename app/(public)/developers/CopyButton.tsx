"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export default function CopyButton({
  value,
  label = "Copy",
  copiedLabel = "Copied",
  what = "Text",
  className = "btn btn-outline btn-sm",
}: {
  value: string;
  label?: string;
  copiedLabel?: string;
  what?: string;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("error");
    }
  };

  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <button type="button" onClick={() => void copy()} className={className}>
        {state === "copied" ? (
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {state === "copied" ? copiedLabel : state === "error" ? "Copy failed" : label}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {state === "copied"
          ? `${what} copied to clipboard.`
          : state === "error"
            ? `Could not copy ${what}. Select the text and copy manually.`
            : ""}
      </span>
    </span>
  );
}
