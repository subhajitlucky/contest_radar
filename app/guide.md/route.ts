import { NextResponse } from "next/server";
import { buildGuideMarkdown } from "@/lib/guideContent";

export const dynamic = "force-static";

export function GET() {
  return new NextResponse(buildGuideMarkdown(), {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": 'inline; filename="contestradar-guide.md"',
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
