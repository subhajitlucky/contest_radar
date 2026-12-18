import { NextResponse } from "next/server";
import { readRecentContestChanges } from "@/lib/contestChangeAlerts";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const changes = await readRecentContestChanges(12);
    return NextResponse.json({
      success: true,
      data: changes.map((change) => ({
        snapshotId: change.snapshotId,
        snapshotAt: change.snapshotAt,
        platform: change.platform,
        platformName: change.platformName,
        contestId: change.contestId,
        kind: change.kind,
        title: change.title,
        url: change.url,
        previousStart: change.previousStart,
        nextStart: change.nextStart,
        previousEnd: change.previousEnd,
        nextEnd: change.nextEnd,
      })),
      count: changes.length,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[API/contests/changes] failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ success: false, error: "Could not read schedule changes." }, { status: 500 });
  }
}
