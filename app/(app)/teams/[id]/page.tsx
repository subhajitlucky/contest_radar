import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Users } from "lucide-react";
import { isUuid } from "@/lib/teams";
import { getTimeZone } from "@/lib/timezoneServer";
import TeamDashboard from "./TeamDashboard";

export const metadata: Metadata = {
  title: "Team - ContestRadar",
  description:
    "Private team dashboard with members, invite link, upcoming contests, and a Codeforces rating leaderboard.",
};

export const dynamic = "force-dynamic";

export default async function TeamPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, timeZone] = await Promise.all([params, getTimeZone()]);

  if (!isUuid(id)) {
    return (
      <div className="px-4 py-10 sm:px-6 lg:px-8">
        <div className="panel mx-auto flex max-w-xl flex-col items-center gap-3 px-6 py-12 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-panel-2">
            <Users className="h-5 w-5 text-muted" aria-hidden="true" />
          </span>
          <h1 className="display text-2xl font-semibold tracking-tight">
            Team not found
          </h1>
          <p className="max-w-md text-xs leading-relaxed text-muted">
            That team link doesn&apos;t look right. Head back to the Teams hub
            to open one of your teams or join with an invite.
          </p>
          <Link href="/teams" className="btn btn-signal btn-sm mt-2">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to teams
          </Link>
        </div>
      </div>
    );
  }

  return <TeamDashboard teamId={id} timeZone={timeZone} />;
}
