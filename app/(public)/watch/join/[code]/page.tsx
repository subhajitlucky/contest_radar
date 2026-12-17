import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  CalendarDays,
  Compass,
  LogIn,
  Radio,
  ShieldCheck,
  Users,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { timeZoneLabel } from "@/lib/timezone";
import { getTimeZone } from "@/lib/timezoneServer";
import {
  MAX_WATCH_ROOM_MEMBERS,
  getWatchRoomStatus,
  normalizeCfHandle,
  normalizeRoomCode,
  projectPublicRoomSummary,
  roomStatusLabel,
  type PublicWatchRoomSummary,
  type RoomStatus,
} from "@/lib/watchRooms";
import JoinWatchRoomPanel from "@/app/components/watch/JoinWatchRoomPanel";

export const metadata: Metadata = {
  title: "Join a watch room - ContestRadar",
  description:
    "You've been invited to a private ContestRadar live watch room. Sign in to join and watch Codeforces standings together.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

function formatInviteDate(
  value: string | null | undefined,
  timeZone: string,
): string {
  if (!value) return "Time to be announced";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time to be announced";
  const day = date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone,
  });
  const time = date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  });
  return `${day} · ${time} ${timeZoneLabel(timeZone)}`;
}

function statusTone(status: RoomStatus): string {
  if (status === "live") return "border-signal/40 bg-signal/10 text-signal";
  if (status === "upcoming") return "border-cyan/40 bg-cyan/10 text-cyan";
  return "border-line bg-panel-2 text-muted";
}

function InviteNotice({
  eyebrowIcon,
  title,
  description,
  signedIn,
  tone = "neutral",
}: {
  eyebrowIcon: ReactNode;
  title: ReactNode;
  description: string;
  signedIn: boolean;
  tone?: "neutral" | "warning";
}) {
  return (
    <div>
      <section className="border-b border-line">
        <div className="px-4 py-10 sm:px-6 lg:px-8">
          <p className="eyebrow flex items-center gap-2">
            {eyebrowIcon}
            Watch room invite
          </p>
          <h1 className="display mt-4 max-w-3xl text-4xl font-semibold leading-[1] tracking-tight sm:text-5xl">
            {title}
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
            {description}
          </p>
        </div>
      </section>

      <section className="px-4 py-8 sm:px-6 lg:px-8">
        <div
          className={`panel max-w-2xl p-6 sm:p-7 ${
            tone === "warning" ? "border-signal/35" : ""
          }`}
        >
          <h2 className="text-lg font-semibold tracking-tight">
            What you can do next
          </h2>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-muted">
            <li className="flex gap-2">
              <span className="mono text-[10px] leading-5 text-signal">01</span>
              <span>
                Ask the host for a fresh invite link, or host your own watch
                room for your squad&apos;s next Codeforces round.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="mono text-[10px] leading-5 text-signal">02</span>
              <span>
                Watch rooms are free for every signed-in account with a linked
                Codeforces handle — no paywall, and no emails shown to members.
              </span>
            </li>
          </ul>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link
              href={signedIn ? "/watch" : "/login"}
              className="btn btn-signal"
            >
              {signedIn ? "Open watch hub" : "Sign in"}
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link href="/contests" className="btn btn-outline">
              Browse contests
            </Link>
            <Link href="/" className="btn btn-ghost">
              Home
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

export default async function WatchRoomJoinPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const [{ code: rawCode }, user, timeZone] = await Promise.all([
    params,
    getSessionUser(),
    getTimeZone(),
  ]);
  const signedIn = Boolean(user);
  const normalizedCode = normalizeRoomCode(rawCode);
  const databaseReady = isDatabaseConfigured();

  let summary: PublicWatchRoomSummary | null = null;
  let handleLinked = false;
  let lookupFailed = false;

  if (databaseReady && normalizedCode) {
    try {
      const pool = getPool();
      const result = await pool.query<{
        title: string;
        contest_name: string;
        contest_start: Date | string | null;
        contest_end: Date | string | null;
        member_count: number;
      }>(
        `SELECT r.title, r.contest_name, r.contest_start, r.contest_end,
                (SELECT COUNT(*)::int FROM watch_room_members m WHERE m.room_id = r.id) AS member_count
           FROM watch_rooms r
          WHERE r.code = $1
            AND r.expires_at > NOW()`,
        [normalizedCode],
      );
      const row = result.rows[0];
      if (row) {
        summary = projectPublicRoomSummary(
          row as unknown as Record<string, unknown>,
        );
        if (user) {
          try {
            const userResult = await pool.query<{ cf_handle: string | null }>(
              "SELECT cf_handle FROM users WHERE id = $1",
              [user.id],
            );
            handleLinked =
              normalizeCfHandle(userResult.rows[0]?.cf_handle ?? null) !== null;
          } catch (handleError) {
            console.error(
              "[watch/join-page] handle lookup failed:",
              handleError instanceof Error
                ? handleError.message
                : handleError,
            );
            handleLinked = false;
          }
        }
      }
    } catch (error) {
      console.error(
        "[watch/join-page] room lookup failed:",
        error instanceof Error ? error.message : error,
      );
      lookupFailed = true;
    }
  }

  if (!databaseReady) {
    return (
      <InviteNotice
        eyebrowIcon={
          <Compass className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
        }
        title={
          <>
            Watch rooms are <span className="serif-accent">warming up</span>.
          </>
        }
        description="Invite links need the watch room database, which isn't configured in this environment yet. Check back soon, or browse the contest schedule in the meantime."
        signedIn={signedIn}
      />
    );
  }

  if (lookupFailed) {
    return (
      <InviteNotice
        eyebrowIcon={
          <AlertCircle
            className="h-3.5 w-3.5 text-signal"
            aria-hidden="true"
          />
        }
        title={
          <>
            We couldn&apos;t check this{" "}
            <span className="serif-accent">invite</span>.
          </>
        }
        description="Something went wrong while looking up the invite. Reload this page in a moment to try again."
        signedIn={signedIn}
        tone="warning"
      />
    );
  }

  if (!summary || !normalizedCode) {
    return (
      <InviteNotice
        eyebrowIcon={
          <AlertCircle
            className="h-3.5 w-3.5 text-signal"
            aria-hidden="true"
          />
        }
        title={
          <>
            This invite isn&apos;t <span className="serif-accent">active</span>.
          </>
        }
        description="The invite code may be invalid, or the watch room has closed or expired. Ask the host for a fresh invite link."
        signedIn={signedIn}
      />
    );
  }

  const status = getWatchRoomStatus(
    summary.contestStart,
    summary.contestEnd,
    new Date(),
  );
  const startLabel = formatInviteDate(summary.contestStart, timeZone);
  const endLabel = formatInviteDate(summary.contestEnd, timeZone);

  return (
    <div>
      <section className="border-b border-line">
        <div className="px-4 py-10 sm:px-6 lg:px-8">
          <p className="eyebrow flex items-center gap-2">
            <Radio className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Watch room invite · Free
          </p>
          <h1 className="display mt-4 max-w-3xl break-words text-4xl font-semibold leading-[1.02] tracking-tight sm:text-5xl">
            You&apos;re invited to{" "}
            <span className="serif-accent">{summary.title}</span>
          </h1>
          <p className="mt-4 max-w-2xl break-words text-sm leading-relaxed text-muted">
            A private live watch room for {summary.contestName}. Sign in to
            join friends and teammates, link your Codeforces handle, and watch
            the standings move together.
          </p>
        </div>
      </section>

      <section className="px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid max-w-5xl items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,21rem)]">
          <div className="panel min-w-0 p-6 sm:p-7">
            {signedIn ? (
              <JoinWatchRoomPanel
                code={normalizedCode}
                roomTitle={summary.title}
                handleLinked={handleLinked}
              />
            ) : (
              <div>
                <p className="eyebrow flex items-center gap-2">
                  <LogIn
                    className="h-3.5 w-3.5 text-signal"
                    aria-hidden="true"
                  />
                  One step left
                </p>
                <h2 className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl">
                  Sign in to join this watch room.
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Watch rooms are tied to your ContestRadar account, so members
                  only see linked Codeforces handles and public standings —
                  never emails. Sign in with a magic link (new accounts are
                  created automatically), then return to this invite page and
                  press Join.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href="/login" className="btn btn-signal">
                    Sign in to join this watch room
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <Link href="/contests" className="btn btn-outline">
                    Browse contests
                  </Link>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  Keep this invite page handy so you can come back right after
                  signing in. You&apos;ll also need a linked Codeforces handle
                  in Profile before joining.
                </p>
              </div>
            )}
          </div>

          <aside
            className="panel min-w-0 p-5 sm:p-6"
            aria-labelledby="watch-invite-summary-heading"
          >
            <p className="eyebrow flex items-center gap-2">
              <Radio className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Invite details
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className={`chip ${statusTone(status)}`}>
                {roomStatusLabel(status)}
              </span>
              <span className="chip">
                <Users className="h-3 w-3" aria-hidden="true" />
                {summary.memberCount} watching
              </span>
            </div>

            <h2
              id="watch-invite-summary-heading"
              className="mt-4 break-words text-lg font-semibold tracking-tight"
            >
              {summary.title}
            </h2>
            <dl className="mt-3 space-y-3 text-xs">
              <div>
                <dt className="eyebrow">Contest</dt>
                <dd className="mt-1 break-words font-medium text-ink">
                  {summary.contestName}
                </dd>
              </div>
              <div>
                <dt className="eyebrow flex items-center gap-1.5">
                  <CalendarDays className="h-3 w-3" aria-hidden="true" />
                  Contest time
                </dt>
                <dd className="mt-1 flex items-start gap-1.5 leading-relaxed text-muted">
                  <span>
                    Starts {startLabel}
                    {summary.contestEnd ? (
                      <>
                        {" "}
                        <span className="block text-[11px]">
                          Ends {endLabel}
                        </span>
                      </>
                    ) : null}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="eyebrow">Room size</dt>
                <dd className="mt-1 text-muted">
                  {summary.memberCount} / {MAX_WATCH_ROOM_MEMBERS} members
                  watching
                </dd>
              </div>
            </dl>

            <div className="mt-5 border-t border-line pt-4">
              <h3 className="text-sm font-semibold">How joining works</h3>
              <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-muted">
                <li className="flex gap-2">
                  <span className="mono text-[10px] leading-5 text-signal">
                    01
                  </span>
                  <span>
                    Sign in with a magic link. New accounts are created
                    automatically — no password.
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="mono text-[10px] leading-5 text-signal">
                    02
                  </span>
                  <span>
                    Link your Codeforces handle in Profile so your public
                    standings row can be matched.
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="mono text-[10px] leading-5 text-signal">
                    03
                  </span>
                  <span>
                    Join the room and watch live ranks, solved problems, and
                    points alongside everyone invited.
                  </span>
                </li>
              </ol>
            </div>

            <div className="mt-5 rounded-lg border border-line bg-panel-2 p-3.5">
              <p className="flex items-center gap-2 text-xs font-semibold">
                <ShieldCheck
                  className="h-3.5 w-3.5 text-signal"
                  aria-hidden="true"
                />
                Private by invite
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                Only room members see the standings table of linked Codeforces
                handles. Emails are never shown to anyone, and all standings
                come from public Codeforces data.
              </p>
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}
