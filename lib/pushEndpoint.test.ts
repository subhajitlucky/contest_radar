import * as https from "node:https";
import webpush from "web-push";
import { describe, expect, it } from "vitest";
import {
  createSafePushAgent,
  createSafePushLookup,
  isPermanentPushSubscriptionError,
  isSafePushEndpoint,
  isSafePushEndpointAsync,
  isValidPushAuthKey,
  isValidPushKey,
  isValidPushP256dhKey,
  type ResolvedAddress,
  type SafePushLookup,
} from "./pushEndpoint";

describe("isSafePushEndpoint", () => {
  it("accepts public HTTPS push endpoints", () => {
    expect(isSafePushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isSafePushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
    expect(isSafePushEndpoint("https://example.com./push")).toBe(true);
    expect(isSafePushEndpoint("https://8.8.8.8/push")).toBe(true);
    expect(isSafePushEndpoint("https://[2606:4700:4700::1111]/push")).toBe(true);
  });

  it("rejects non-HTTPS endpoints", () => {
    expect(isSafePushEndpoint("http://example.com/push")).toBe(false);
  });

  it("rejects loopback and private hosts", () => {
    expect(isSafePushEndpoint("https://localhost/push")).toBe(false);
    expect(isSafePushEndpoint("https://localhost./push")).toBe(false);
    expect(isSafePushEndpoint("https://sub.localhost./push")).toBe(false);
    expect(isSafePushEndpoint("https://127.0.0.1/push")).toBe(false);
    expect(isSafePushEndpoint("https://10.0.0.1/push")).toBe(false);
    expect(isSafePushEndpoint("https://192.168.1.10/push")).toBe(false);
    expect(isSafePushEndpoint("https://172.16.0.1/push")).toBe(false);
    expect(isSafePushEndpoint("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isSafePushEndpoint("https://100.64.0.1/push")).toBe(false);
    expect(isSafePushEndpoint("https://198.18.0.1/push")).toBe(false);
    expect(isSafePushEndpoint("https://224.0.0.1/push")).toBe(false);
    expect(isSafePushEndpoint("https://240.0.0.1/push")).toBe(false);
  });

  it("rejects IPv6 loopback, unspecified, link-local, ULA, mapped, and reserved ranges", () => {
    expect(isSafePushEndpoint("https://[::1]/push")).toBe(false);
    expect(isSafePushEndpoint("https://[::]/push")).toBe(false);
    expect(isSafePushEndpoint("https://[::ffff:127.0.0.1]/push")).toBe(false);
    expect(isSafePushEndpoint("https://[::ffff:7f00:1]/push")).toBe(false);
    expect(isSafePushEndpoint("https://[::ffff:10.0.0.1]/push")).toBe(false);
    expect(isSafePushEndpoint("https://[fe80::1]/push")).toBe(false);
    expect(isSafePushEndpoint("https://[fc00::1]/push")).toBe(false);
    expect(isSafePushEndpoint("https://[fd12:3456::1]/push")).toBe(false);
    expect(isSafePushEndpoint("https://[ff02::1]/push")).toBe(false);
    expect(isSafePushEndpoint("https://[2001:db8::1]/push")).toBe(false);
    expect(isSafePushEndpoint("https://[2002:7f00:1::]/push")).toBe(false);
  });

  it("rejects credential-bearing URLs", () => {
    expect(isSafePushEndpoint("https://user:pass@example.com/push")).toBe(false);
  });
});

describe("isSafePushEndpointAsync", () => {
  const lookupReturning = (addresses: ResolvedAddress[]) => async () => addresses;

  it("rejects attacker DNS names resolving to loopback or metadata addresses", async () => {
    expect(
      await isSafePushEndpointAsync(
        "https://127.0.0.1.nip.io/x",
        lookupReturning([{ address: "127.0.0.1", family: 4 }]),
      ),
    ).toBe(false);

    expect(
      await isSafePushEndpointAsync(
        "https://metadata.attacker.example/x",
        lookupReturning([{ address: "169.254.169.254", family: 4 }]),
      ),
    ).toBe(false);

    expect(
      await isSafePushEndpointAsync(
        "https://v6.attacker.example/x",
        lookupReturning([{ address: "::ffff:127.0.0.1", family: 6 }]),
      ),
    ).toBe(false);
  });

  it("rejects when any resolved address is private or reserved", async () => {
    expect(
      await isSafePushEndpointAsync(
        "https://mixed.attacker.example/x",
        lookupReturning([
          { address: "93.184.216.34", family: 4 },
          { address: "10.0.0.5", family: 4 },
        ]),
      ),
    ).toBe(false);
  });

  it("accepts hostnames that resolve only to public addresses", async () => {
    expect(
      await isSafePushEndpointAsync(
        "https://push.example.com/x",
        lookupReturning([
          { address: "93.184.216.34", family: 4 },
          { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 },
        ]),
      ),
    ).toBe(true);
  });

  it("rejects DNS lookup failures and empty answers", async () => {
    expect(
      await isSafePushEndpointAsync("https://push.example.com/x", async () => {
        throw new Error("NXDOMAIN");
      }),
    ).toBe(false);
    expect(await isSafePushEndpointAsync("https://push.example.com/x", lookupReturning([]))).toBe(
      false,
    );
  });

  it("does not resolve explicit public IP literals", async () => {
    let called = false;
    const lookup = async (): Promise<ResolvedAddress[]> => {
      called = true;
      return [{ address: "127.0.0.1", family: 4 }];
    };

    expect(await isSafePushEndpointAsync("https://8.8.8.8/x", lookup)).toBe(true);
    expect(await isSafePushEndpointAsync("https://[2606:4700:4700::1111]/x", lookup)).toBe(true);
    expect(called).toBe(false);
  });
});

describe("push subscription key validation", () => {
  const p256dh = Buffer.alloc(65, 4).toString("base64url");
  const auth = Buffer.alloc(16, 7).toString("base64url");

  it("accepts typical browser-generated base64url keys", () => {
    expect(p256dh).toHaveLength(87);
    expect(auth).toHaveLength(22);
    expect(isValidPushP256dhKey(p256dh)).toBe(true);
    expect(isValidPushAuthKey(auth)).toBe(true);
    expect(isValidPushKey(p256dh, "p256dh")).toBe(true);
    expect(isValidPushKey(auth, "auth")).toBe(true);
  });

  it("enforces bounded lengths", () => {
    expect(isValidPushP256dhKey("A".repeat(40))).toBe(true);
    expect(isValidPushP256dhKey("A".repeat(256))).toBe(true);
    expect(isValidPushP256dhKey("A".repeat(39))).toBe(false);
    expect(isValidPushP256dhKey("A".repeat(257))).toBe(false);

    expect(isValidPushAuthKey("B".repeat(16))).toBe(true);
    expect(isValidPushAuthKey("B".repeat(128))).toBe(true);
    expect(isValidPushAuthKey("B".repeat(15))).toBe(false);
    expect(isValidPushAuthKey("B".repeat(129))).toBe(false);
  });

  it("rejects non-base64url characters, empty values, and non-strings", () => {
    expect(isValidPushP256dhKey("")).toBe(false);
    expect(isValidPushAuthKey("")).toBe(false);
    expect(isValidPushP256dhKey(`${p256dh.slice(0, 86)}+`)).toBe(false);
    expect(isValidPushAuthKey(`${auth.slice(0, 21)}/`)).toBe(false);
    expect(isValidPushAuthKey(`${auth.slice(0, 21)} `)).toBe(false);
    expect(isValidPushAuthKey(`${auth.slice(0, 21)}\n`)).toBe(false);
    expect(isValidPushP256dhKey(null)).toBe(false);
    expect(isValidPushAuthKey(123)).toBe(false);
    expect(isValidPushP256dhKey(`${p256dh.slice(0, 86)}=`)).toBe(true);
  });
});

describe("createSafePushLookup", () => {
  const lookupReturning = (addresses: ResolvedAddress[]) => async () => addresses;

  const invokeLookup = (
    lookup: SafePushLookup,
    hostname: string,
    options: Parameters<SafePushLookup>[1],
  ) =>
    new Promise<{ address: string | { address: string; family: number }[]; family?: number }>(
      (resolve, reject) => {
        lookup(hostname, options, (error, address, family) => {
          if (error) reject(error);
          else resolve({ address, family });
        });
      },
    );

  it("returns validated public addresses for connection-time DNS lookups", async () => {
    const safeLookup = createSafePushLookup(
      lookupReturning([
        { address: "93.184.216.34", family: 4 },
        { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 },
      ]),
    );

    const all = await invokeLookup(safeLookup, "push.example.com", { all: true });
    expect(all.address).toEqual([
      { address: "93.184.216.34", family: 4 },
      { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 },
    ]);

    const single = await invokeLookup(safeLookup, "push.example.com", {});
    expect(single.address).toBe("93.184.216.34");
    expect(single.family).toBe(4);

    const ipv6 = await invokeLookup(safeLookup, "push.example.com", { family: 6 });
    expect(ipv6.address).toBe("2606:2800:220:1:248:1893:25c8:1946");
    expect(ipv6.family).toBe(6);
  });

  it("aborts connections when any resolved address is private, reserved, or loopback", async () => {
    const addresses: ResolvedAddress[][] = [
      [{ address: "127.0.0.1", family: 4 }],
      [{ address: "169.254.169.254", family: 4 }],
      [{ address: "10.0.0.5", family: 4 }],
      [{ address: "::1", family: 6 }],
      [{ address: "::ffff:127.0.0.1", family: 6 }],
      [
        { address: "93.184.216.34", family: 4 },
        { address: "192.168.1.10", family: 4 },
      ],
    ];

    for (const records of addresses) {
      const safeLookup = createSafePushLookup(lookupReturning(records));
      await expect(
        invokeLookup(safeLookup, "rebind.example.com", { all: true }),
      ).rejects.toMatchObject({ code: "ERR_PUSH_ENDPOINT_BLOCKED" });
    }
  });

  it("rejects private hostnames, empty DNS answers, and lookup failures", async () => {
    let called = false;
    const hostLookup = createSafePushLookup(async () => {
      called = true;
      return [{ address: "93.184.216.34", family: 4 }];
    });
    await expect(invokeLookup(hostLookup, "localhost", {})).rejects.toMatchObject({
      code: "ERR_PUSH_ENDPOINT_BLOCKED",
    });
    expect(called).toBe(false);

    const emptyLookup = createSafePushLookup(lookupReturning([]));
    await expect(
      invokeLookup(emptyLookup, "push.example.com", { all: true }),
    ).rejects.toMatchObject({ code: "ENOTFOUND" });

    const failingLookup = createSafePushLookup(async () => {
      throw new Error("NXDOMAIN");
    });
    await expect(
      invokeLookup(failingLookup, "push.example.com", { all: true }),
    ).rejects.toThrow("NXDOMAIN");
  });

  it("wires the validating lookup into the https agent used by web-push", async () => {
    const publicAgent = createSafePushAgent(
      lookupReturning([{ address: "93.184.216.34", family: 4 }]),
    );
    expect(publicAgent).toBeInstanceOf(https.Agent);

    const details = webpush.generateRequestDetails(
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/abc",
        keys: { p256dh: "placeholder", auth: "placeholder" },
      },
      undefined,
      { TTL: 3600, agent: publicAgent },
    );
    expect((details as { agent?: unknown }).agent).toBe(publicAgent);

    const storedLookup = (
      publicAgent as unknown as { options?: { lookup?: SafePushLookup } }
    ).options?.lookup;
    expect(typeof storedLookup).toBe("function");
    const resolved = await invokeLookup(storedLookup as SafePushLookup, "push.example.com", {
      all: true,
    });
    expect(resolved.address).toEqual([{ address: "93.184.216.34", family: 4 }]);

    const blockedAgent = createSafePushAgent(
      lookupReturning([{ address: "127.0.0.1", family: 4 }]),
    );
    const blockedLookup = (
      blockedAgent as unknown as { options?: { lookup?: SafePushLookup } }
    ).options?.lookup;
    await expect(
      invokeLookup(blockedLookup as SafePushLookup, "rebind.example.com", { all: true }),
    ).rejects.toMatchObject({ code: "ERR_PUSH_ENDPOINT_BLOCKED" });
  });
});

describe("isPermanentPushSubscriptionError", () => {
  it("treats gone subscriptions and local invalid-key errors as permanent", () => {
    expect(isPermanentPushSubscriptionError({ statusCode: 404 })).toBe(true);
    expect(isPermanentPushSubscriptionError({ statusCode: 410 })).toBe(true);
    expect(
      isPermanentPushSubscriptionError(
        new Error("The subscription p256dh value should be 65 bytes long."),
      ),
    ).toBe(true);
    expect(
      isPermanentPushSubscriptionError(
        Object.assign(new Error("Public key is not valid for specified curve"), {
          code: "ERR_CRYPTO_ECDH_INVALID_PUBLIC_KEY",
        }),
      ),
    ).toBe(true);
  });

  it("keeps transient server, network, and timeout errors retryable", () => {
    expect(isPermanentPushSubscriptionError({ statusCode: 500 })).toBe(false);
    expect(isPermanentPushSubscriptionError({ statusCode: 429 })).toBe(false);
    expect(
      isPermanentPushSubscriptionError(
        Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }),
      ),
    ).toBe(false);
    expect(isPermanentPushSubscriptionError(new Error("Socket timeout"))).toBe(false);
  });
});
