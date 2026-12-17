import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Compass,
  Link2,
  LogIn,
  ShieldCheck,
  Users,
} from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { normalizeInviteCode } from "@/lib/teams";
import JoinTeamPanel from "./JoinTeamPanel";

export const metadata: Metadata = {
  title: "Join a team - ContestRadar",
  description:
    "You've been invited to a private ContestRadar team. Sign in with a magic link to join and compare ratings and streaks with your squad.",
};

export const dynamic = "force-dynamic";

interface TeamInvite {
  id: string;
  name: string;
  description: string | null;
}

function InviteNotice({
  eyebrowIcon,
  title,
  description,
  signedIn,
  tone = "neutral",
}: {
  eyebrowIcon: React.ReactNode;
  title: React.ReactNode;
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
            Team invite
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
                Ask a teammate for the latest invite link — owners can
                regenerate it from the team dashboard.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="mono text-[10px] leading-5 text-signal">02</span>
              <span>
                Sign in and create your own team for your club, squad, or
                college batch. Teams are free for every signed-in account.
              </span>
            </li>
          </ul>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link
              href={signedIn ? "/teams" : "/login"}
              className="btn btn-signal"
            >
              {signedIn ? "Open Teams hub" : "Sign in"}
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

export default async function TeamJoinPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const [{ code: rawCode }, user] = await Promise.all([
    params,
    getSessionUser(),
  ]);
  const signedIn = Boolean(user);
  const normalizedCode = normalizeInviteCode(rawCode);
  const databaseReady = isDatabaseConfigured();

  let team: TeamInvite | null = null;
  let lookupFailed = false;

  if (databaseReady && normalizedCode) {
    try {
      const result = await getPool().query<TeamInvite>(
        "SELECT id, name, description FROM teams WHERE invite_code = $1",
        [normalizedCode],
      );
      team = result.rows[0] ?? null;
    } catch (error) {
      console.error(
        "[teams/join-page] invite lookup failed:",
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
            Team spaces are <span className="serif-accent">warming up</span>.
          </>
        }
        description="Invite links need the team database, which isn't configured in this environment yet. Check back soon, or browse the contest schedule in the meantime."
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
            We couldn&apos;t check this <span className="serif-accent">invite</span>.
          </>
        }
        description="Something went wrong while looking up the invite. Reload this page in a moment to try again."
        signedIn={signedIn}
        tone="warning"
      />
    );
  }

  if (!team || !normalizedCode) {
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
            This invite link isn&apos;t{" "}
            <span className="serif-accent">active</span>.
          </>
        }
        description="The invite code may be invalid, or a team owner regenerated the link. Ask your team for the latest invite."
        signedIn={signedIn}
      />
    );
  }

  const description =
    typeof team.description === "string" && team.description.trim().length > 0
      ? team.description
      : "A private space to compare ratings, streaks, and upcoming rounds with your team.";

  return (
    <div>
      <section className="border-b border-line">
        <div className="px-4 py-10 sm:px-6 lg:px-8">
          <p className="eyebrow flex items-center gap-2">
            <Users className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
            Team invite
          </p>
          <h1 className="display mt-4 max-w-3xl break-words text-4xl font-semibold leading-[1.02] tracking-tight sm:text-5xl">
            You&apos;re invited to{" "}
            <span className="serif-accent">{team.name}</span>
          </h1>
          <p className="mt-4 max-w-2xl whitespace-pre-line break-words text-sm leading-relaxed text-muted">
            {description}
          </p>
        </div>
      </section>

      <section className="px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid max-w-5xl items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,21rem)]">
          <div className="panel min-w-0 p-6 sm:p-7">
            {signedIn ? (
              <JoinTeamPanel
                inviteCode={normalizedCode}
                teamName={team.name}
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
                  Sign in, then join the team.
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Team membership is tied to your ContestRadar account. Sign in
                  with a magic link — new accounts are created automatically —
                  then return to this invite page and press Join. No password
                  needed.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href="/login" className="btn btn-signal">
                    Sign in to continue
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <Link href="/contests" className="btn btn-outline">
                    Browse contests
                  </Link>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  Keep this invite page handy (or save the code in the card
                  beside it) so you can come back right after signing in.
                </p>
              </div>
            )}
          </div>

          <aside
            className="panel min-w-0 p-5 sm:p-6"
            aria-labelledby="team-invite-code-heading"
          >
            <p className="eyebrow flex items-center gap-2">
              <Link2 className="h-3.5 w-3.5 text-signal" aria-hidden="true" />
              Invite code
            </p>
            <code className="mono mt-2 block break-all rounded-lg border border-line bg-panel-2 px-3 py-2.5 text-sm text-ink">
              {normalizedCode}
            </code>

            <div className="mt-5 border-t border-line pt-4">
              <h2
                id="team-invite-code-heading"
                className="text-sm font-semibold"
              >
                How joining works
              </h2>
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
                    Join the team and land on its private dashboard.
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="mono text-[10px] leading-5 text-signal">
                    03
                  </span>
                  <span>
                    Compare ratings and streaks, and subscribe to the team
                    contest calendar.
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
                Private by default
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                Teammates see your linked Codeforces handle, rating, contest
                count, and weekly streak. Your email is never shown. Members
                without a linked handle appear as a private alias.
              </p>
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}
