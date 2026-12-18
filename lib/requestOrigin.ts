import type { NextRequest } from "next/server";

function firstHeaderValue(value: string | null | undefined): string | null {
  if (!value) return null;
  const first = value.split(",")[0]?.trim();
  return first || null;
}

export function resolveRequestOrigin(input: {
  requestUrl: string;
  host?: string | null;
  forwardedHost?: string | null;
  forwardedProto?: string | null;
}): string {
  let fallback: string;
  try {
    fallback = new URL(input.requestUrl).origin;
  } catch {
    fallback = "http://localhost";
  }

  const host = firstHeaderValue(input.forwardedHost) ?? firstHeaderValue(input.host);
  if (!host) return fallback;

  const protocolHeader = firstHeaderValue(input.forwardedProto)?.replace(/:$/, "").toLowerCase();
  const protocol =
    protocolHeader === "http" || protocolHeader === "https"
      ? protocolHeader
      : fallback.startsWith("https:")
        ? "https"
        : "http";

  try {
    return new URL(`${protocol}://${host}`).origin;
  } catch {
    return fallback;
  }
}

export function isSameOrigin(
  requestUrl: string,
  origin: string | null,
  secFetchSite: string | null,
  requestOriginOverride?: string | null,
): boolean {
  let expected: string;
  try {
    expected = new URL(requestUrl).origin;
  } catch {
    return false;
  }

  const allowed = new Set([expected]);
  if (requestOriginOverride) {
    try {
      allowed.add(new URL(requestOriginOverride).origin);
    } catch {
      // Ignore malformed override.
    }
  }

  if (origin && !allowed.has(origin)) {
    return false;
  }

  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return false;
  }

  return true;
}

export function requestOrigin(request: NextRequest): string {
  return resolveRequestOrigin({
    requestUrl: request.url,
    host: request.headers.get("host"),
    forwardedHost: request.headers.get("x-forwarded-host"),
    forwardedProto: request.headers.get("x-forwarded-proto"),
  });
}

export function isSameOriginRequest(request: NextRequest): boolean {
  return isSameOrigin(
    request.url,
    request.headers.get("origin"),
    request.headers.get("sec-fetch-site"),
    requestOrigin(request),
  );
}
