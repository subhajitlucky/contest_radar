import { expect, test } from "@playwright/test";

test.describe("watch rooms", () => {
  test("watch hub is auth-gated", async ({ request }) => {
    const response = await request.get("/watch", { maxRedirects: 0 });
    expect([302, 307]).toContain(response.status());
    expect(response.headers()["location"]).toContain("/login");
  });

  test("watch room page is auth-gated", async ({ request }) => {
    const response = await request.get("/watch/ABCDEFGH2", {
      maxRedirects: 0,
    });
    expect([302, 307]).toContain(response.status());
    expect(response.headers()["location"]).toContain("/login");
  });

  test("public invite landing is generic, noindex, and leaks no account data", async ({
    page,
  }) => {
    const response = await page.goto("/watch/join/ZZZZ23456");
    expect(response?.status()).toBe(200);
    await expect(page.locator("body")).not.toContainText("Application error");
    await expect(page.getByText("Watch room invite").first()).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/i,
    );
    await expect(page.locator("body")).not.toContainText("@example.com");
    await expect(page.locator("body")).not.toContainText("tourist");
  });
});
