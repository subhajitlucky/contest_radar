import { expect, test } from "@playwright/test";

const publicRoutes = [
  "/",
  "/contests",
  "/practice",
  "/status",
  "/developers",
  "/timefold",
  "/alerts",
  "/credentials",
  "/verify",
  "/agent-arena",
  "/arena/problems",
  "/login",
];

test.describe("public site", () => {
  for (const route of publicRoutes) {
    test(`${route} renders`, async ({ page }) => {
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);
      await expect(page.locator("body")).not.toContainText("Application error");
    });
  }

  test("uses IST by default", async ({ page }) => {
    await page.goto("/contests");
    await expect(page.getByText(/times in IST/i).first()).toBeVisible();
  });

  test("respects the timezone cookie", async ({ context, page, baseURL }) => {
    await context.addCookies([
      {
        name: "cr_tz",
        value: "America/New_York",
        url: baseURL ?? "http://127.0.0.1:3000",
      },
    ]);

    await page.goto("/contests");
    await expect(page.getByText(/times in ET/i).first()).toBeVisible();
    await expect(page.getByLabel("Time zone").first()).toHaveValue(
      "America/New_York",
    );
  });

  test("embed honors the tz override", async ({ page }) => {
    await page.goto("/embed/calendar?tz=UTC");
    await expect(page.getByText(/Times in UTC/i).first()).toBeVisible();
  });

  test("sends a single nonce-based CSP and scopes framing to embeds", async ({
    request,
  }) => {
    const home = await request.get("/");
    expect(home.status()).toBe(200);

    const homeCspHeaders = home
      .headersArray()
      .filter((header) => header.name.toLowerCase() === "content-security-policy");
    expect(homeCspHeaders).toHaveLength(1);

    const homeCsp = homeCspHeaders[0].value;
    expect(homeCsp).toMatch(
      /script-src 'self' 'nonce-[A-Za-z0-9+/=_-]+' 'strict-dynamic'/
    );
    expect(homeCsp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(homeCsp).toContain("object-src 'none'");
    expect(homeCsp).toContain("base-uri 'self'");
    expect(homeCsp).toContain("frame-ancestors 'none'");

    const embed = await request.get("/embed/calendar");
    expect(embed.status()).toBe(200);

    const embedCspHeaders = embed
      .headersArray()
      .filter((header) => header.name.toLowerCase() === "content-security-policy");
    expect(embedCspHeaders).toHaveLength(1);

    const embedCsp = embedCspHeaders[0].value;
    expect(embedCsp).toMatch(
      /script-src 'self' 'nonce-[A-Za-z0-9+/=_-]+' 'strict-dynamic'/
    );
    expect(embedCsp).toContain("frame-ancestors *");
    expect(embedCsp).not.toContain("frame-ancestors 'none'");
  });

  test("renders a branded 404", async ({ page }) => {
    const response = await page.goto("/this-page-does-not-exist");
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: /drifted off the radar/i }),
    ).toBeVisible();
    await expect(page.getByLabel("Time zone").first()).toBeVisible();
  });
});
