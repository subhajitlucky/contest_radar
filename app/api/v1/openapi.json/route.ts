import { NextResponse } from "next/server";
import { API_VERSION } from "@/lib/apiKeys";
import { getOpenApiSpec } from "@/lib/openapi";

export const dynamic = "force-static";

export async function GET() {
  return NextResponse.json(getOpenApiSpec(), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      "X-API-Version": String(API_VERSION),
    },
  });
}
