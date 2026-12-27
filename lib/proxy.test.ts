import { unstable_doesMiddlewareMatch as matches } from "next/experimental/testing/server";
import { expect, it } from "vitest";
import settings from "../next.config";
import { config } from "../proxy";

it("keeps page nonces and serves a script-free API policy without invocation", async () => {
  for (const url of ["/", "/apiary", "/embed/widget", "/dashboard"]) {
    expect(matches({ config, url })).toBe(true);
  }
  for (const url of ["/api", "/api/contests", "/api/alerts/confirm?token=test"]) {
    expect(matches({ config, url })).toBe(false);
  }
  const rules = await settings.headers!();
  const policy = rules.find(rule => rule.source === "/api/:path*")?.headers
    .find(header => header.key === "Content-Security-Policy")?.value;
  expect(policy).toContain("default-src 'none'");
  expect(policy).toContain("form-action 'self'");
  expect(policy).toContain("frame-ancestors 'none'");
});
