import { NextResponse } from "next/server";
import { buildA2AAgentCard } from "@/lib/agentProtocol";

export const dynamic = "force-static";

export function GET() {
  return NextResponse.json(buildA2AAgentCard(), {
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
