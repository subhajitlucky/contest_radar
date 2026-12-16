import * as dns from "node:dns";
import * as https from "node:https";

export type ResolvedAddress = {
  address: string;
  family?: number;
};

export type DnsLookupAll = (hostname: string) => Promise<ReadonlyArray<ResolvedAddress>>;

export type PushKeyKind = "p256dh" | "auth";

const PUSH_KEY_BOUNDS: Record<PushKeyKind, { min: number; max: number }> = {
  p256dh: { min: 40, max: 256 },
  auth: { min: 16, max: 128 },
};

const PUSH_KEY_PATTERN = /^[A-Za-z0-9_-]+=*$/;

export function isValidPushKey(value: unknown, kind: PushKeyKind): value is string {
  if (typeof value !== "string") return false;
  const bounds = PUSH_KEY_BOUNDS[kind];
  if (value.length < bounds.min || value.length > bounds.max) return false;
  return PUSH_KEY_PATTERN.test(value);
}

export function isValidPushP256dhKey(value: unknown): value is string {
  return isValidPushKey(value, "p256dh");
}

export function isValidPushAuthKey(value: unknown): value is string {
  return isValidPushKey(value, "auth");
}

export type SafePushLookup = (
  hostname: string,
  options: dns.LookupOptions,
  callback: (
    error: NodeJS.ErrnoException | null,
    address: string | dns.LookupAddress[],
    family?: number,
  ) => void,
) => void;

function pushLookupError(message: string, code: string): NodeJS.ErrnoException {
  const error = new Error(message) as NodeJS.ErrnoException;
  error.code = code;
  return error;
}

/**
 * Creates a Node-style DNS lookup that validates every resolved address immediately
 * before the socket connects, preventing DNS-rebinding TOCTOU between validation and use.
 */
export function createSafePushLookup(
  lookup: DnsLookupAll = defaultDnsLookup,
): SafePushLookup {
  return (hostname, options, callback) => {
    const cb = callback as (
      error: NodeJS.ErrnoException | null,
      address?: string | dns.LookupAddress[],
      family?: number,
    ) => void;
    const reject = (error: unknown) => {
      const err =
        error instanceof Error ? error : new Error("Push endpoint DNS lookup failed");
      cb(err as NodeJS.ErrnoException);
    };

    const host = normalizeHost(hostname);
    if (!host || isPrivateOrReservedHost(host)) {
      cb(pushLookupError("Blocked push endpoint hostname", "ERR_PUSH_ENDPOINT_BLOCKED"));
      return;
    }

    Promise.resolve()
      .then(() => lookup(host))
      .then((records) => {
        if (!Array.isArray(records) || records.length === 0) {
          cb(pushLookupError("Push endpoint DNS lookup returned no addresses", "ENOTFOUND"));
          return;
        }

        const validated: dns.LookupAddress[] = [];
        for (const record of records) {
          if (!record || typeof record.address !== "string" || !record.address) {
            cb(
              pushLookupError(
                "Push endpoint DNS lookup returned an invalid address",
                "ERR_PUSH_ENDPOINT_BLOCKED",
              ),
            );
            return;
          }

          if (isPrivateOrReservedAddress(record.address)) {
            cb(pushLookupError("Blocked push endpoint address", "ERR_PUSH_ENDPOINT_BLOCKED"));
            return;
          }

          validated.push({
            address: record.address,
            family: record.family === 6 || record.address.includes(":") ? 6 : 4,
          });
        }

        const requestedFamily =
          options?.family === 4 || options?.family === "IPv4"
            ? 4
            : options?.family === 6 || options?.family === "IPv6"
              ? 6
              : 0;
        const candidates = requestedFamily
          ? validated.filter((record) => record.family === requestedFamily)
          : validated;

        if (candidates.length === 0) {
          cb(
            pushLookupError(
              "No push endpoint addresses match the requested family",
              "ENOTFOUND",
            ),
          );
          return;
        }

        if (options?.all) {
          cb(null, candidates);
          return;
        }

        const first = candidates[0];
        cb(null, first.address, first.family);
      })
      .catch(reject);
  };
}

/**
 * HTTPS agent whose connection-time lookup rejects private/reserved/loopback answers
 * and pins the socket to the validated DNS result.
 */
export function createSafePushAgent(lookup: DnsLookupAll = defaultDnsLookup): https.Agent {
  return new https.Agent({
    lookup: createSafePushLookup(lookup),
    keepAlive: false,
  });
}

const PERMANENT_PUSH_ERROR_CODES = new Set(["ERR_CRYPTO_ECDH_INVALID_PUBLIC_KEY"]);

const PERMANENT_PUSH_ERROR_MESSAGES = new Set([
  "No user public key provided for encryption.",
  "No user auth provided for encryption.",
  "No authentication secret for webpush",
  "Unable to determine key",
]);

export function isPermanentPushSubscriptionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;

  if ("statusCode" in error) {
    const statusCode = Number((error as { statusCode?: unknown }).statusCode);
    if (statusCode === 404 || statusCode === 410) return true;
  }

  const code = "code" in error ? (error as { code?: unknown }).code : undefined;
  if (typeof code === "string" && PERMANENT_PUSH_ERROR_CODES.has(code)) return true;

  if (error instanceof Error) {
    if (PERMANENT_PUSH_ERROR_MESSAGES.has(error.message)) return true;
    if (/^The subscription (?:p256dh|auth) /.test(error.message)) return true;
  }

  return false;
}

async function defaultDnsLookup(hostname: string): Promise<ResolvedAddress[]> {
  const results = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  return results.map((entry) => ({ address: entry.address, family: entry.family }));
}

function normalizeHost(hostname: string): string {
  const lowered = hostname.toLowerCase();
  const unbracketed =
    lowered.startsWith("[") && lowered.endsWith("]") ? lowered.slice(1, -1) : lowered;
  if (unbracketed.includes(":")) return unbracketed;
  return unbracketed.replace(/\.+$/, "");
}

function parseIpv4(host: string): number[] | null {
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return null;

  const parts = match.slice(1).map(Number);
  if (parts.some((value) => value > 255)) return null;
  return parts;
}

function isPrivateIpv4Parts(parts: number[]): boolean {
  const [a, b, c] = parts;
  return (
    a === 0 ||
    a === 10 ||
    (a === 100 && b >= 64 && b <= 127) ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function parseIpv6(input: string): number[] | null {
  const host = normalizeHost(input);
  if (!host.includes(":") || host.includes("%")) return null;

  const halves = host.split("::");
  if (halves.length > 2) return null;

  const parseGroups = (part: string): number[] | null => {
    if (part === "") return [];
    const tokens = part.split(":");
    const groups: number[] = [];

    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index];
      if (!token) return null;

      if (token.includes(".")) {
        if (index !== tokens.length - 1) return null;
        const ipv4 = parseIpv4(token);
        if (!ipv4) return null;
        groups.push((ipv4[0] << 8) | ipv4[1], (ipv4[2] << 8) | ipv4[3]);
        continue;
      }

      if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
      groups.push(Number.parseInt(token, 16));
    }

    return groups;
  };

  let groups: number[];
  if (halves.length === 1) {
    const parsed = parseGroups(halves[0]);
    if (!parsed || parsed.length !== 8) return null;
    groups = parsed;
  } else {
    const head = parseGroups(halves[0]);
    const tail = parseGroups(halves[1]);
    if (!head || !tail) return null;
    const total = head.length + tail.length;
    if (total > 7) return null;
    groups = [...head, ...Array<number>(8 - total).fill(0), ...tail];
  }

  return groups.flatMap((group) => [(group >> 8) & 0xff, group & 0xff]);
}

function isPrivateIpv6(bytes: number[]): boolean {
  if (bytes.length !== 16) return true;

  const first = bytes[0];
  const second = bytes[1];

  // IPv4-mapped (::ffff:0:0/96) and IPv4-compatible (::/96) addresses, plus :: and ::1.
  if (bytes.slice(0, 10).every((byte) => byte === 0) && bytes[10] === 0xff && bytes[11] === 0xff) {
    return true;
  }
  if (bytes.slice(0, 12).every((byte) => byte === 0)) return true;

  // Unique local (fc00::/7).
  if ((first & 0xfe) === 0xfc) return true;

  // Link-local (fe80::/10) and site-local (fec0::/10).
  if (first === 0xfe && (second & 0xc0) === 0x80) return true;
  if (first === 0xfe && (second & 0xc0) === 0xc0) return true;

  // Multicast (ff00::/8).
  if (first === 0xff) return true;

  // Discard-only prefix (100::/64).
  if (first === 0x01 && second === 0x00 && bytes.slice(2, 8).every((byte) => byte === 0)) {
    return true;
  }

  // Documentation (2001:db8::/32), Teredo (2001::/32), and benchmarking (2001:2::/48).
  if (first === 0x20 && second === 0x01) {
    if (bytes[2] === 0x0d && bytes[3] === 0xb8) return true;
    if (bytes[2] === 0x00 && bytes[3] === 0x00) return true;
    if (bytes[2] === 0x00 && bytes[3] === 0x02 && bytes[4] === 0x00 && bytes[5] === 0x00) {
      return true;
    }
    // ORCHID / ORCHIDv2 (2001:10::/28 and 2001:20::/28).
    if (bytes[2] === 0x00 && ((bytes[3] & 0xf0) === 0x10 || (bytes[3] & 0xf0) === 0x20)) {
      return true;
    }
  }

  // 6to4 (2002::/16): reject when the embedded IPv4 address is private/reserved.
  if (first === 0x20 && second === 0x02) {
    if (isPrivateIpv4Parts([bytes[2], bytes[3], bytes[4], bytes[5]])) return true;
  }

  // NAT64 well-known/local-use prefixes (64:ff9b::/96 and 64:ff9b:1::/48).
  if (first === 0x00 && second === 0x64 && bytes[2] === 0xff && bytes[3] === 0x9b) {
    if (bytes[4] === 0x00 && bytes[5] === 0x00) return true;
    if (bytes[4] === 0x00 && bytes[5] === 0x01) return true;
  }

  // Only global unicast (2000::/3) is acceptable.
  return (first & 0xe0) !== 0x20;
}

export function isPrivateOrReservedAddress(address: string): boolean {
  const normalized = normalizeHost(address);
  if (!normalized) return true;

  if (normalized.includes(":")) {
    const bytes = parseIpv6(normalized);
    return bytes === null || isPrivateIpv6(bytes);
  }

  const ipv4 = parseIpv4(normalized);
  return ipv4 === null || isPrivateIpv4Parts(ipv4);
}

function isPrivateOrReservedHost(host: string): boolean {
  if (host.includes(":")) {
    const bytes = parseIpv6(host);
    return bytes === null || isPrivateIpv6(bytes);
  }

  const ipv4 = parseIpv4(host);
  if (ipv4) return isPrivateIpv4Parts(ipv4);

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".localdomain") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa") ||
    host.endsWith(".invalid") ||
    host.endsWith(".test") ||
    host.endsWith(".example")
  ) {
    return true;
  }

  // Single-label hostnames only resolve on local/private networks.
  if (!host.includes(".")) return true;

  return false;
}

export function isSafePushEndpoint(value: string): boolean {
  if (typeof value !== "string" || !value) return false;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;

  const host = normalizeHost(url.hostname);
  if (!host) return false;
  if (isPrivateOrReservedHost(host)) return false;

  return true;
}

export async function isSafePushEndpointAsync(
  value: string,
  lookup: DnsLookupAll = defaultDnsLookup,
): Promise<boolean> {
  if (!isSafePushEndpoint(value)) return false;

  const url = new URL(value);
  const host = normalizeHost(url.hostname);

  // IP literals were already range-checked synchronously; no DNS step needed.
  if (host.includes(":") || parseIpv4(host) !== null) return true;

  let records: ReadonlyArray<ResolvedAddress>;
  try {
    records = await lookup(host);
  } catch {
    return false;
  }

  if (!Array.isArray(records) || records.length === 0) return false;

  return records.every((record) => {
    if (!record || typeof record.address !== "string") return false;
    return !isPrivateOrReservedAddress(record.address);
  });
}
