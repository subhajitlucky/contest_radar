import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { isValidPostmortemHandle, parsePostmortemQuery } from "@/lib/postmortem";
import PostmortemClient from "./PostmortemClient";

export const metadata: Metadata = {
  title: "Contest Post-Mortem & Upsolve Coach - ContestRadar",
  description:
    "Free Codeforces contest post-mortem: deterministic analysis of one rated round with solved vs. attempted problems, rule-based coaching narrative, tag strengths and focus areas, a bounded upsolve queue with spaced review, and an optional bring-your-own-key AI coach. No login required.",
};

export const dynamic = "force-dynamic";

const PRINT_STYLES = `
@media print {
  body { background: #fff !important; color: #111 !important; }
  header, footer { display: none !important; }
  .pm-no-print { display: none !important; }
  .pm-root { color: #111 !important; background: #fff !important; }
  .pm-root .panel,
  .pm-root article,
  .pm-root .rounded-xl,
  .pm-root .rounded-lg { background: #fff !important; border-color: #d4d4d4 !important; box-shadow: none !important; }
  .pm-root h1, .pm-root h2, .pm-root h3, .pm-root h4, .pm-root .text-foreground { color: #111 !important; }
  .pm-root .text-muted, .pm-root .eyebrow, .pm-root .mono, .pm-root dt, .pm-root dd { color: #374151 !important; }
  .pm-root .chip { border-color: #d4d4d4 !important; color: #111 !important; background: #fff !important; }
  .pm-root .text-signal, .pm-root .serif-accent { color: #111 !important; }
  .pm-root a { color: #111 !important; text-decoration: underline; }
  .pm-root .overflow-x-auto { overflow: visible !important; }
  .pm-root table { font-size: 10px !important; min-width: 0 !important; width: 100% !important; }
  .pm-print-break { break-inside: avoid; }
}
`;

async function loadInitialHandle(): Promise<{
  initialHandle: string | null;
  signedIn: boolean;
}> {
  let user = null;
  try {
    user = await getSessionUser();
  } catch (error) {
    console.error("[postmortem] failed to read session:", error);
  }
  if (!user) return { initialHandle: null, signedIn: false };
  if (!isDatabaseConfigured()) return { initialHandle: null, signedIn: true };

  try {
    const result = await getPool().query<{ cf_handle: string | null }>(
      "SELECT cf_handle FROM users WHERE id = $1",
      [user.id],
    );
    const handle = result.rows[0]?.cf_handle?.trim() ?? "";
    return {
      initialHandle: handle && isValidPostmortemHandle(handle) ? handle : null,
      signedIn: true,
    };
  } catch (error) {
    console.error("[postmortem] failed to load linked Codeforces handle:", error);
    return { initialHandle: null, signedIn: true };
  }
}

export default async function PostmortemPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [queryParams, session] = await Promise.all([
    searchParams.catch(
      () => ({}) as Record<string, string | string[] | undefined>,
    ),
    loadInitialHandle(),
  ]);
  const query = parsePostmortemQuery(queryParams);
  const { initialHandle, signedIn } = session;

  return (
    <>
      <style>{PRINT_STYLES}</style>
      <PostmortemClient
        initialHandle={initialHandle}
        signedIn={signedIn}
        initialQueryHandle={query.handle || null}
        initialContestId={query.contestId}
      />
    </>
  );
}
