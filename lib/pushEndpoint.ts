import * as dns from "node:dns";

export type ResolvedAddress = {
  address: string;
  family?: number;
};

export type DnsLookupAll = (hostname: string) => Promise<ReadonlyArray<ResolvedAddress>>;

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
