import type { Metadata } from "next";
import { ClipboardCheck } from "lucide-react";
import RegistrationsClient from "./RegistrationsClient";

export const metadata: Metadata = {
  title: "Registrations - ContestRadar",
  description:
    "Prepare contest registration drafts, check entry-fee coverage against signed scoped mandates, and track the official registration link — without fake payments or submissions.",
};

export const dynamic = "force-dynamic";

export default function RegistrationsPage() {
  return (
    <div>
      <section className="border-b border-line">
        <div className="px-4 py-10 sm:px-6 lg:px-8">
          <p className="eyebrow flex items-center gap-2">
            <ClipboardCheck className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Registration &amp; entry-fee agent
          </p>
          <h1 className="display mt-4 max-w-3xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl">
            Register with <span className="serif-accent">scoped consent.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
            Set fee ceilings and allowed platforms in an agent mandate. ContestRadar checks coverage and prepares a
            checklist — you still submit the official registration yourself.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="chip">Signed mandates</span>
            <span className="chip">Fee eligibility checks</span>
            <span className="chip">Checklist drafts</span>
            <span className="chip">No fake payments</span>
          </div>
        </div>
      </section>
      <section className="px-4 py-6 sm:px-6 lg:px-8">
        <RegistrationsClient />
      </section>
    </div>
  );
}
