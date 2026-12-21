import { describe, expect, it } from "vitest";
import { safeHttpsFetch } from "./safeOutboundFetch";

describe("safeHttpsFetch url guarding", () => {
  it("rejects non-HTTPS and private/literal targets before connecting", async () => {
    await expect(safeHttpsFetch("http://example.com/hook")).rejects.toThrow(
      /Blocked outbound URL/,
    );
    await expect(safeHttpsFetch("https://127.0.0.1/hook")).rejects.toThrow(
      /Blocked outbound URL/,
    );
    await expect(safeHttpsFetch("https://localhost/hook")).rejects.toThrow(
      /Blocked outbound URL/,
    );
    await expect(safeHttpsFetch("https://[::ffff:127.0.0.1]/hook")).rejects.toThrow(
      /Blocked outbound URL/,
    );
    await expect(safeHttpsFetch("https://169.254.169.254/latest/meta-data")).rejects.toThrow(
      /Blocked outbound URL/,
    );
  });
});
