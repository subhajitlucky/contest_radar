import type { Metadata } from "next";
import { ListChecks } from "lucide-react";
import UpsolveClient from "./UpsolveClient";

export const metadata: Metadata = {
  title: "Upsolve queue - ContestRadar",
  description:
    "Track problems you could not solve during contests, sync unsolved Codeforces submissions, and close the loop.",
};

export default function UpsolvePage() {
  return (
    <div>
      <section className="border-b border-line">
        <div className="px-4 py-10 sm:px-6 lg:px-8">
          <p className="eyebrow flex items-center gap-2">
            <ListChecks className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Upsolve autopilot
          </p>
          <h1 className="display mt-4 max-w-3xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl">
            Close the <span className="serif-accent">loop</span>.
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
            Sync unsolved Codeforces submissions from a recent contest or add problems by hand.
            Keep the queue short, mark progress, and let the weekly agent brief surface your focus tags.
          </p>
        </div>
      </section>

      <section className="px-4 py-6 sm:px-6 lg:px-8">
        <UpsolveClient />
      </section>
    </div>
  );
}
