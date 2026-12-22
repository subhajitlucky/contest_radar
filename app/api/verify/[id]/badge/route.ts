import { NextRequest, NextResponse } from "next/server";
import {
  buildVerificationBadgeSvg,
  credentialBadgeLabel,
  isUuid,
} from "@/lib/passportNetwork";
import { readCredentialForVerification } from "@/lib/passportNetworkStore";
import { clientKey, rateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

function badgeResponse(svg: string) {
  return new NextResponse(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const limit = await rateLimit("public-verify-badge", clientKey(request), 240, 60);
  if (!limit.ok) return rateLimitResponse(limit);
  const { id } = await context.params;
  if (!isUuid(id)) {
    return badgeResponse(buildVerificationBadgeSvg("ContestRadar Credential", "not_found"));
  }
  try {
    const record = await readCredentialForVerification(id);
    if (!record) {
      return badgeResponse(buildVerificationBadgeSvg("ContestRadar Credential", "not_found"));
    }
    return badgeResponse(
      buildVerificationBadgeSvg(credentialBadgeLabel(record.credentialType), record.status)
    );
  } catch (error) {
    console.error(
      "[verify/[id]/badge] GET failed:",
      error instanceof Error ? error.message : error
    );
    return badgeResponse(buildVerificationBadgeSvg("ContestRadar Credential", "invalid"));
  }
}
