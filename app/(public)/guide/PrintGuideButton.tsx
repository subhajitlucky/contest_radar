"use client";

import { Printer } from "lucide-react";

export default function PrintGuideButton() {
  return (
    <button
      type="button"
      className="btn btn-outline btn-sm"
      onClick={() => window.print()}
    >
      <Printer className="h-3.5 w-3.5" aria-hidden="true" />
      Print / Save as PDF
    </button>
  );
}
