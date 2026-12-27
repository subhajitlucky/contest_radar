import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PLATFORM_META, type PlatformKey } from "@/lib/contestService";
import { summarizeContests, getUpcomingContests } from "@/lib/contestSchedule";
import { readLastRefresh } from "@/lib/contestStore";
import { getTimeZone } from "@/lib/timezoneServer";
import ContestsExplorer from "@/app/components/ContestsExplorer";

export default async function ContestsPage({
  searchParams,
}: {
  searchParams: Promise<{
    platform?: string;
    q?: string;
    highlight?: string;
    view?: string;
    range?: string;
    favorites?: string;
  }>;
}) {
  const params = await searchParams;
  const initialPlatform =
    params.platform && Object.hasOwn(PLATFORM_META, params.platform)
      ? (params.platform as PlatformKey)
      : "all";
  const initialView = params.view === "grid" ? "grid" : "agenda";
  const initialRange =
    params.range === "live" || params.range === "next24h" || params.range === "week"
      ? params.range
      : "all";
  const initialFavorites = params.favorites === "1" || params.favorites === "true";
  const [contests, timeZone, lastRefreshAt] = await Promise.all([
    getUpcomingContests(),
    getTimeZone(),
    readLastRefresh().catch((error) => {
      console.error("[ContestsPage] Could not read last refresh time:", error);
      return null;
    }),
  ]);
  const stats = summarizeContests(contests);

  return (
    <div>
      <section className="border-b border-line">
        <div className="cr-container grid gap-8 pb-10 pt-10 sm:pt-14 lg:grid-cols-[1.05fr_0.95fr] lg:items-end lg:gap-16">
          <div className="cr-rise min-w-0">
            <p className="cr-kicker">Live schedule</p>
            <h1
              className="cr-title mt-5"
              style={{ fontSize: "clamp(2.6rem, 5.6vw, 4.7rem)" }}
            >
              The schedule, <span className="cr-title-accent">decoded</span>.
            </h1>
            <p className="cr-lede mt-5">
              Every upcoming round across five platforms, in one calm list. Search it, filter
              it, or send it straight to your calendar.
            </p>
          </div>

          <div className="cr-rise cr-rise-2 flex flex-col gap-6 lg:items-end">
            <div className="flex flex-wrap gap-2.5">
              <Link href="/alerts" className="btn btn-signal">
                Get alerts
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a href="/api/calendar.ics" className="btn btn-outline">
                Subscribe .ics
              </a>
            </div>

            <div className="grid w-full grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5 sm:grid-cols-4 lg:max-w-lg">
              <Stat value={String(stats.upcoming)} label="Upcoming" />
              <Stat value={String(stats.active)} label="Live now" />
              <Stat value={String(stats.next24h)} label="Next 24h" />
              <Stat value={String(stats.platforms.length)} label="Platforms" />
            </div>
          </div>
        </div>
      </section>

      <ContestsExplorer
        contests={contests}
        initialPlatform={initialPlatform}
        initialQuery={typeof params.q === "string" ? params.q : ""}
        initialView={initialView}
        initialRange={initialRange}
        initialFavorites={initialFavorites}
        initialHighlight={typeof params.highlight === "string" ? params.highlight : undefined}
        lastRefreshAt={lastRefreshAt}
        timeZone={timeZone}
      />
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <p className="display text-3xl font-bold leading-none text-foreground">{value}</p>
      <p className="mt-1.5 text-xs font-medium text-muted">{label}</p>
    </div>
  );
}
