import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth";
import { getTimeZone } from "@/lib/timezoneServer";
import ArenaContestClient from "./ArenaContestClient";

export const metadata: Metadata = {
  title: "Arena Contest — ContestRadar",
  description:
    "Compete in a Radar Arena contest: owned exercises, server-side scoring, live leaderboard, and a signed result receipt when the round ends.",
};

export const dynamic = "force-dynamic";

export default async function ArenaContestPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  let signedIn = false;
  let timeZone = "Asia/Kolkata";
  try {
    const [user, tz] = await Promise.all([getSessionUser(), getTimeZone()]);
    signedIn = Boolean(user);
    timeZone = tz;
  } catch {
    signedIn = false;
  }

  return (
    <div className="mx-auto w-full max-w-[1320px] px-5 py-7 sm:px-8 sm:py-9 lg:px-11 lg:py-11">
      <ArenaContestClient slug={slug} signedIn={signedIn} timeZone={timeZone} />
    </div>
  );
}
