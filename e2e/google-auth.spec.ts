import { expect, test } from "@playwright/test";

test.describe("Google OAuth sign-in", () => {
  test("login page shows Google and the start route redirects with PKCE and state", async ({
    page,
    request,
    baseURL,
  }) => {
    await page.goto("/login");
    const googleLink = page.getByRole("link", { name: "Continue with Google" });
    await expect(googleLink).toBeVisible();
    await expect(googleLink).toHaveAttribute("href", "/api/auth/google");

    const start = await request.get("/api/auth/google", { maxRedirects: 0 });
    expect([302, 307]).toContain(start.status());
    const location = start.headers()["location"];
    expect(location).toBeTruthy();
    const authUrl = new URL(location);
    expect(authUrl.origin + authUrl.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(authUrl.searchParams.get("client_id")).toBe(process.env.GOOGLE_CLIENT_ID);
    expect(authUrl.searchParams.get("response_type")).toBe("code");
    expect(authUrl.searchParams.get("scope")).toBe("openid email profile");
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authUrl.searchParams.get("code_challenge")).toBeTruthy();
    expect(authUrl.searchParams.get("state")).toBeTruthy();
    const expectedOrigin = new URL(baseURL ?? "http://127.0.0.1:3000").origin;
    expect(authUrl.searchParams.get("redirect_uri")).toBe(
      `${expectedOrigin}/api/auth/google/callback`,
    );

    const setCookie = start.headers()["set-cookie"] ?? "";
    expect(setCookie).toContain("cr_google_oauth=");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Path=/api/auth/google");
  });

  test("callback rejects missing or mismatched state and the login page maps OAuth errors", async ({
    page,
    request,
  }) => {
    const callback = await request.get(
      "/api/auth/google/callback?code=fake-code&state=wrong-state",
      { maxRedirects: 0 },
    );
    expect([302, 307]).toContain(callback.status());
    expect(callback.headers()["location"]).toContain("/login?error=google_failed");

    await page.goto("/login?error=google_cancelled");
    await expect(
      page.getByRole("alert").filter({ hasText: "Google sign-in was cancelled" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Continue with Google" })).toBeVisible();
  });
});
