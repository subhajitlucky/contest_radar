"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export default function CopyLinkButton() {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  async function copyLink() {
    setError("");
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard?.writeText &&
        window.isSecureContext
      ) {
        await navigator.clipboard.writeText(window.location.href);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = window.location.href;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.top = "-1000px";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand("copy");
        textarea.remove();
        if (!ok) throw new Error("Copy failed");
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy the link. Copy it from the address bar instead.");
    }
  }

  return (
    <div className="inline-flex max-w-full flex-col gap-1">
      <button
        type="button"
        onClick={() => void copyLink()}
        className="btn btn-outline"
      >
        {copied ? (
          <Check className="h-4 w-4 text-signal" aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4" aria-hidden="true" />
        )}
        {copied ? "Link copied" : "Copy link"}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? "Contest link copied to clipboard." : ""}
      </span>
      {error && (
        <span role="alert" className="break-words text-xs leading-relaxed text-hot">
          {error}
        </span>
      )}
    </div>
  );
}
