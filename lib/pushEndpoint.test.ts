import { describe, expect, it } from "vitest";
import {
  isSafePushEndpoint,
  isSafePushEndpointAsync,
  type ResolvedAddress,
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
