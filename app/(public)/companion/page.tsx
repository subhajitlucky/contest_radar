import type { Metadata } from "next";
import { getTimeZone } from "@/lib/timezoneServer";
import CompanionClient from "./CompanionClient";

export const metadata: Metadata = {
  title: "Contest Day Companion - ContestRadar",
  description:
    "A free contest-day companion: live countdown to the next round, a today and next-7-days agenda in your timezone, a tailored pre-contest checklist, and an offline snapshot once loaded. No login required.",
};

export const dynamic = "force-dynamic";

export default async function CompanionPage() {
  const timeZone = await getTimeZone();

  return (
    <div className="cr-page">
      <header className="grid min-w-0 gap-5 border-b border-line pb-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-end lg:gap-12 lg:pb-10">
        <div className="min-w-0">
          <p className="cr-kicker cr-rise">Contest Day Companion</p>
          <h1 className="display cr-rise cr-rise-1 mt-5 text-[clamp(2.8rem,6.2vw,5.1rem)]">
            <span className="block">Ready when</span>{" "}
            <span className="serif-accent block">the clock starts.</span>
          </h1>
        </div>
        <p className="cr-lede cr-rise cr-rise-2 max-w-md lg:pb-1">
          Live countdown, seven-day agenda, and a tailored pre-round checklist
          — saved offline once loaded.
        </p>
      </header>

      <CompanionClient initialTimeZone={timeZone} />
    </div>
  );
}
