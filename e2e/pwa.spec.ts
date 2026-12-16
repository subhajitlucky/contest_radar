import { expect, test } from "@playwright/test";

test.describe("PWA", () => {
  test("serves an installable manifest and valid icons", async ({ request }) => {
    const response = await request.get("/manifest.webmanifest");
    expect(response.status()).toBe(200);

    const manifest = await response.json();
    expect(manifest.name).toBe("ContestRadar");
    expect(manifest.short_name).toBe("ContestRadar");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.background_color).toBe("#0b0b0c");
    expect(manifest.theme_color).toBe("#0b0b0c");
    expect(manifest.description).toBeTruthy();
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizes: "192x192", type: "image/png" }),
        expect.objectContaining({ sizes: "512x512", type: "image/png" }),
      ])
    );

    for (const icon of manifest.icons as Array<{ src: string }>) {
      const iconResponse = await request.get(icon.src);
      expect(iconResponse.status()).toBe(200);
      expect(iconResponse.headers()["content-type"]).toContain("image/png");
    }
  });

  test("links the manifest from the document head", async ({ page }) => {
    await page.goto("/");
    const manifestLink = page.locator('link[rel="manifest"]');
    await expect(manifestLink).toHaveAttribute("href", /\/manifest\.webmanifest$/);
  });

  test("service worker keeps push handling and adds offline fetch handling", async ({
    request,
  }) => {
    const response = await request.get("/sw.js");
    expect(response.status()).toBe(200);

    const body = await response.text();
    expect(body).toContain('addEventListener("push"');
    expect(body).toContain('addEventListener("notificationclick"');
    expect(body).toContain('addEventListener("install"');
    expect(body).toContain('addEventListener("activate"');
    expect(body).toContain('addEventListener("fetch"');
    expect(body).toContain("/offline");
    expect(body).toContain("X-ContestRadar-Offline");
    expect(body).toContain("X-Cached-At");
  });

  test("renders a noindex offline fallback page", async ({ page }) => {
    const response = await page.goto("/offline");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: /offline/i })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("link", { name: /try again/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /open last-known schedule/i })).toBeVisible();
  });
});
