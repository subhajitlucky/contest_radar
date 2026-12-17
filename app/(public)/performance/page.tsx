import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth";
import { parsePerformanceQuery } from "@/lib/performance";
import PerformanceClient from "./PerformanceClient";

export const metadata: Metadata = {
  title: "Multi-Platform Performance Tracker - ContestRadar",
  description:
    "Track Codeforces, AtCoder, LeetCode, CodeChef, and HackerRank ratings, contest activity, and practice gaps in one free shareable view. No login required.",
};

export const dynamic = "force-dynamic";

type PerformanceSearchParams = Record<string, string | string[] | undefined>;

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<PerformanceSearchParams>;
}) {
  const params = await searchParams;
  const initialSelections = parsePerformanceQuery(params);

  let signedIn = false;
  try {
    signedIn = Boolean(await getSessionUser());
  } catch (error) {
    console.error(
      "[performance] failed to read session:",
      error instanceof Error ? error.message : error,
    );
  }

  return (
    <PerformanceClient initialSelections={initialSelections} signedIn={signedIn} />
  );
}
