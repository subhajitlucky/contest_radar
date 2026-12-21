import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import IntegrityClient from "./IntegrityClient";

export const metadata: Metadata = {
  title: "Integrity & AI-Use Passport - ContestRadar",
  description:
    "Declare how you used AI in each contest under its recorded policy, issue a signed integrity credential, and verify attestations publicly.",
};

export const dynamic = "force-dynamic";

export default async function IntegrityPage() {
  let signedIn = false;
  try {
    signedIn = Boolean(await getSessionUser());
  } catch {
    signedIn = false;
  }

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-56 right-[-12%] h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(circle,var(--cr-glow),transparent_64%)] blur-2xl"
        />
        <div className="relative mx-auto w-full max-w-[1320px] px-5 pb-9 pt-9 sm:px-8 sm:pb-11 sm:pt-12 lg:px-11">
          <p className="cr-kicker cr-rise flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Integrity &amp; AI-use passport
          </p>
          <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
            <h1 className="display cr-rise cr-rise-1 text-[clamp(2.6rem,8.5vw,4.9rem)] font-bold leading-[0.9] tracking-[-0.06em]">
              <span className="block sm:inline">Declare your</span>{" "}
              <span className="block text-signal sm:inline">AI-use honestly.</span>
            </h1>
            <p className="cr-lede cr-rise cr-rise-2 max-w-md text-[0.98rem] leading-relaxed lg:pb-2 lg:text-right">
              Policy-aware attestations for every round — human-only, limited AI, AI-allowed,
              or disclosed assistance — signed as portable credentials.
            </p>
          </div>
          <div className="mt-7 flex flex-wrap gap-2">
            <span className="chip">Policy-aware validation</span>
            <span className="chip">Ed25519 signed credentials</span>
            <span className="chip">Public verification</span>
            <span className="chip">Included in your passport</span>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1320px] px-5 py-7 sm:px-8 sm:py-9 lg:px-11 lg:py-11">
        <IntegrityClient signedIn={signedIn} />
      </section>
    </div>
  );
}
