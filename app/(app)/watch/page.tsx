import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Radio } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { getTimeZone } from "@/lib/timezoneServer";
import { normalizeCfHandle } from "@/lib/watchRooms";
import WatchHub from "@/app/components/watch/WatchHub";

export const metadata: Metadata = {
  title: "Live Watch Rooms - ContestRadar",
  description:
    "Host a free private watch room for a Codeforces round and watch live standings together with friends and teammates.",
};

export const dynamic = "force-dynamic";

async function loadCfHandle(userId: string): Promise<string | null> {
  if (!isDatabaseConfigured()) return null;
  try {
    const result = await getPool().query<{ cf_handle: string | null }>(
      "SELECT cf_handle FROM users WHERE id = $1",
      [userId],
    );
    return normalizeCfHandle(result.rows[0]?.cf_handle ?? null);
  } catch (error) {
    console.error(
      "[watch/hub] handle lookup failed:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

export default async function WatchPage() {
  const [user, timeZone] = await Promise.all([getSessionUser(), getTimeZone()]);
  if (!user) redirect("/login");

  const cfHandle = await loadCfHandle(user.id);

  return (
    <div>
      <section className="border-b border-line">
        <div className="px-4 py-10 sm:px-6 lg:px-8">
          <p className="eyebrow flex items-center gap-2">
            <Radio className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Live Watch Rooms · Free
          </p>
          <h1 className="display mt-4 max-w-3xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl">
            Watch the scoreboard{" "}
            <span className="serif-accent">together</span>.
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
            Host a private room for your friends, squad, or study group during a
            Codeforces round. Everyone joins by invite, links a Codeforces
            handle, and watches an opt-in live leaderboard built from public
            Codeforces standings — ranks, solved problems, and points updating
            together. Free, no paywall, and no emails shown inside rooms.
          </p>
        </div>
      </section>

      <WatchHub initialCfHandle={cfHandle} timeZone={timeZone} />
    </div>
  );
}
