"use client";

import { useState } from "react";
import Link from "next/link";
import { BadgeCheck, ExternalLink, LoaderCircle } from "lucide-react";

export default function PublishCredentialButton({
  credentialType,
  sourceKey,
  label = "Publish to Passport Network",
  compact = false,
}: {
  credentialType: "skill" | "arena_result" | "daily_radar" | "integrity_attestation";
  sourceKey: string;
  label?: string;
  compact?: boolean;
}) {
  const [credential, setCredential] = useState<{ id: string; verifyPath: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const publish = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/user/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credentialType, sourceKey }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        credential?: { id: string; verifyPath: string };
      };
      if (!response.ok || !payload.ok || !payload.credential) {
        throw new Error(payload.error || "Could not publish the credential.");
      }
      setCredential(payload.credential);
    } catch (publishError) {
      setError(
        publishError instanceof Error
          ? publishError.message
          : "Could not publish the credential."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {credential ? (
        <Link href={credential.verifyPath} className="btn btn-outline btn-sm">
          <BadgeCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
          Published · verify
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </Link>
      ) : (
        <button
          type="button"
          className={`btn ${compact ? "btn-ghost" : "btn-outline"} btn-sm`}
          disabled={busy}
          onClick={() => void publish()}
        >
          {busy ? (
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {busy ? "Publishing…" : label}
        </button>
      )}
      {error && (
        <span role="alert" className="text-[10px] text-hot">
          {error}
        </span>
      )}
    </span>
  );
}
