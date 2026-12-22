import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, KeyRound, ShieldCheck } from "lucide-react";
import CredentialVerifier from "./CredentialVerifier";

export const metadata: Metadata = {
  title: "Verify a credential - ContestRadar",
  description:
    "Verify an Ed25519-signed ContestRadar skill credential offline-ready JSON using the public verification key.",
};

export default function CredentialsPage() {
  return (
    <div className="cr-container py-10 sm:py-14">
      <header className="max-w-3xl border-b border-line pb-8">
        <p className="eyebrow flex items-center gap-2">
          <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
          Open verification
        </p>
        <h1 className="display mt-4 text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl">
          Verify a <span className="serif-accent">skill credential</span>.
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
          ContestRadar issues portable JSON credentials for signed-in users with linked
          handles. Each credential is signed with an Ed25519 key; anyone can check it against
          the public key without trusting this website.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/verify" className="btn btn-signal btn-sm">
            <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Open Skill Passport Network
          </Link>
          <Link href="/developers#agent-data" className="btn btn-outline btn-sm">
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            API and key details
          </Link>
          <a
            href="/api/contests/snapshot/key"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-ghost btn-sm"
          >
            Public verification key ↗
          </a>
        </div>
      </header>

      <div className="grid gap-6 py-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)] lg:items-start">
        <CredentialVerifier />

        <aside className="panel p-5 sm:p-6" aria-labelledby="credential-how-heading">
          <h2 id="credential-how-heading" className="flex items-center gap-2 text-sm font-semibold">
            <BadgeCheck className="h-4 w-4 text-signal" aria-hidden="true" />
            How to verify
          </h2>
          <ol className="mt-4 space-y-3 text-xs leading-relaxed text-muted">
            <li>
              <span className="font-semibold text-ink">1. Get your credential.</span> Sign
              in, link at least one platform handle in Profile, then choose{" "}
              <span className="font-medium text-ink">Signed credential JSON</span> in the
              skill graph panel.
            </li>
            <li>
              <span className="font-semibold text-ink">2. Paste it here.</span> The verifier
              sends the credential, signature, and embedded public key to{" "}
              <code className="mono text-[11px] text-ink">POST /api/credentials/verify</code>.
            </li>
            <li>
              <span className="font-semibold text-ink">3. Check independently.</span> The
              signing key is published at{" "}
              <code className="mono break-all text-[11px] text-ink">
                /api/contests/snapshot/key
              </code>{" "}
              with canonicalization rules, so the signature can also be checked offline.
            </li>
          </ol>
          <p className="mt-4 border-t border-line pt-3 text-[11px] leading-relaxed text-muted">
            The credential subject uses a hashed user id and platform handles. It never
            includes your email address or account id.
          </p>
        </aside>
      </div>
    </div>
  );
}
