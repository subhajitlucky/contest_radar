import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createTestAccount, deleteUserByEmail } from "./helpers";

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${randomBytes(4).toString("hex")}@example.com`;
}

function sessionCookieFromResponse(setCookie: string | undefined): string {
  expect(setCookie).toBeTruthy();
  const match = /cr_session=([^;]+)/.exec(setCookie ?? "");
  expect(match?.[1]).toBeTruthy();
  return `cr_session=${match?.[1]}`;
}

type MockMessage = {
  to: string;
  subject: string;
  text: string;
};

async function messagesFor(email: string): Promise<MockMessage[]> {
  const base = process.env.RESEND_API_BASE_URL?.trim().replace(/\/+$/, "");
  if (!base) {
    throw new Error("RESEND_API_BASE_URL is required for auth-password E2E tests");
  }
  const response = await fetch(`${base}/messages?to=${encodeURIComponent(email)}`);
  expect(response.ok).toBe(true);
  const body = (await response.json()) as { messages?: MockMessage[] };
  return body.messages ?? [];
}

async function tokenFor(email: string, pattern: RegExp): Promise<string> {
  const messages = await messagesFor(email);
  for (const message of [...messages].reverse()) {
    const match = pattern.exec(message.text);
    if (match?.[1]) return match[1];
  }
  throw new Error(`No message for ${email} matched ${pattern}`);
}

test.describe("Email and password accounts", () => {
  const createdEmails: string[] = [];

  test.afterEach(async () => {
    for (const email of createdEmails.splice(0)) {
      await deleteUserByEmail(email);
    }
  });

  test("verifies email, signs out, and signs back in from /login", async ({
    page,
  }) => {
    const email = uniqueEmail("password-ui");
    createdEmails.push(email);
    const password = "correct-horse-battery";

    await page.goto("/login");
    await expect(
      page.getByRole("heading", { name: /Sign in, sync everything/i }),
    ).toBeVisible();

    await page.getByRole("tab", { name: "Create account" }).click();
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page.getByText(/Check your inbox to verify/i)).toBeVisible();
    const token = await tokenFor(email, /verify-email\?token=([a-f0-9]+)/);
    await page.goto(`/api/auth/verify-email?token=${token}`);
    await page.waitForURL(/\/dashboard\?login=verified/);
    await expect(page.locator("aside.app-sidebar").getByText(email)).toBeVisible();

    await page
      .locator("aside.app-sidebar")
      .getByRole("button", { name: "Sign out" })
      .click();
    await page.waitForURL("/");

    await page.goto("/login");
    await expect(page.getByRole("tab", { name: "Sign in" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();

    await page.waitForURL("/dashboard");
    await expect(page.locator("aside.app-sidebar").getByText(email)).toBeVisible();
  });

  test("auth APIs require email verification, keep original password, and return sessions", async ({
    request,
    baseURL,
  }) => {
    const email = uniqueEmail("password-api");
    createdEmails.push(email);
    const password = "long-enough-password";
    const origin = baseURL ?? "http://127.0.0.1:3000";

    const weak = await request.post("/api/auth/register", {
      headers: { origin },
      data: { email, password: "short" },
    });
    expect(weak.status()).toBe(400);

    const registered = await request.post("/api/auth/register", {
      headers: { origin },
      data: { email, password },
    });
    expect(registered.status()).toBe(202);
    const registeredBody = await registered.json();
    expect(registeredBody.ok).toBe(true);
    expect(registeredBody.verificationRequired).toBe(true);
    const registerSetCookie = registered.headers()["set-cookie"] ?? "";
    expect(registerSetCookie).toContain("cr_signup_binding=");
    expect(registerSetCookie).not.toContain("cr_session=");

    const pendingLogin = await request.post("/api/auth/login", {
      headers: { origin },
      data: { email, password },
    });
    expect(pendingLogin.status()).toBe(401);

    const token = await tokenFor(email, /verify-email\?token=([a-f0-9]+)/);
    const verified = await request.get(
      `/api/auth/verify-email?token=${token}`,
      { maxRedirects: 0 },
    );
    expect([302, 307]).toContain(verified.status());
    expect(verified.headers()["location"]).toContain("/dashboard?login=verified");
    const firstCookie = sessionCookieFromResponse(verified.headers()["set-cookie"]);

    const reused = await request.get(
      `/api/auth/verify-email?token=${token}`,
      { maxRedirects: 0 },
    );
    expect([302, 307]).toContain(reused.status());
    expect(reused.headers()["location"]).toContain("/login?error=");

    const me = await request.get("/api/auth/me", { headers: { cookie: firstCookie } });
    expect((await me.json()).user.email).toBe(email);

    const duplicateAfterVerify = await request.post("/api/auth/register", {
      headers: { origin },
      data: { email, password: "attacker-password-999" },
    });
    expect(duplicateAfterVerify.status()).toBe(202);

    const attackerPassword = await request.post("/api/auth/login", {
      headers: { origin },
      data: { email, password: "attacker-password-999" },
    });
    expect(attackerPassword.status()).toBe(401);

    const wrong = await request.post("/api/auth/login", {
      headers: { origin },
      data: { email, password: "wrong-password-here" },
    });
    expect(wrong.status()).toBe(401);

    const signedIn = await request.post("/api/auth/login", {
      headers: { origin },
      data: { email, password },
    });
    expect(signedIn.status()).toBe(200);
    const secondCookie = sessionCookieFromResponse(signedIn.headers()["set-cookie"]);
    const meAgain = await request.get("/api/auth/me", { headers: { cookie: secondCookie } });
    expect((await meAgain.json()).user.email).toBe(email);

    const logout = await request.post("/api/auth/logout", {
      headers: { origin, cookie: secondCookie },
      maxRedirects: 0,
    });
    expect(logout.status()).toBe(303);
    const afterLogout = await request.get("/api/auth/me", {
      headers: { cookie: secondCookie },
    });
    expect((await afterLogout.json()).user).toBeNull();
  });

  test("an existing magic-link account can set and change a password", async ({
    request,
    baseURL,
  }) => {
    const account = await createTestAccount("pwset");
    const origin = baseURL ?? "http://127.0.0.1:3000";
    const authHeaders = { cookie: account.cookieHeader, origin };
    try {
      const weak = await request.post("/api/user/password", {
        headers: authHeaders,
        data: { newPassword: "short" },
      });
      expect(weak.status()).toBe(400);

      const set = await request.post("/api/user/password", {
        headers: authHeaders,
        data: { newPassword: "first-password-123" },
      });
      expect(set.status()).toBe(200);
      expect((await set.json()).hasPassword).toBe(true);

      const signedIn = await request.post("/api/auth/login", {
        headers: { origin },
        data: { email: account.email, password: "first-password-123" },
      });
      expect(signedIn.status()).toBe(200);
      expect(sessionCookieFromResponse(signedIn.headers()["set-cookie"])).toContain(
        "cr_session=",
      );

      const missingCurrent = await request.post("/api/user/password", {
        headers: authHeaders,
        data: { newPassword: "second-password-456" },
      });
      expect(missingCurrent.status()).toBe(400);

      const changed = await request.post("/api/user/password", {
        headers: authHeaders,
        data: {
          currentPassword: "first-password-123",
          newPassword: "second-password-456",
        },
      });
      expect(changed.status()).toBe(200);

      const oldPassword = await request.post("/api/auth/login", {
        headers: { origin },
        data: { email: account.email, password: "first-password-123" },
      });
      expect(oldPassword.status()).toBe(401);

      const newPassword = await request.post("/api/auth/login", {
        headers: { origin },
        data: { email: account.email, password: "second-password-456" },
      });
      expect(newPassword.status()).toBe(200);
    } finally {
      await account.cleanup();
    }
  });

  test("password reset link changes the password once and revokes sessions", async ({
    request,
    baseURL,
  }) => {
    const account = await createTestAccount("pwreset");
    const origin = baseURL ?? "http://127.0.0.1:3000";
    const authHeaders = { cookie: account.cookieHeader, origin };
    try {
      const set = await request.post("/api/user/password", {
        headers: authHeaders,
        data: { newPassword: "before-reset-123" },
      });
      expect(set.status()).toBe(200);

      const forgot = await request.post("/api/auth/password/forgot", {
        headers: { origin },
        data: { email: account.email },
      });
      expect(forgot.status()).toBe(200);
      const forgotBody = await forgot.json();
      expect(forgotBody.ok).toBe(true);

      const token = await tokenFor(account.email, /reset-password\?token=([a-f0-9]+)/);
      const reset = await request.post("/api/auth/password/reset", {
        headers: { origin },
        data: { token, newPassword: "after-reset-456" },
      });
      expect(reset.status()).toBe(200);

      const reused = await request.post("/api/auth/password/reset", {
        headers: { origin },
        data: { token, newPassword: "third-password-789" },
      });
      expect(reused.status()).toBe(400);

      const oldSession = await request.get("/api/auth/me", {
        headers: { cookie: account.cookieHeader },
      });
      expect((await oldSession.json()).user).toBeNull();

      const oldPassword = await request.post("/api/auth/login", {
        headers: { origin },
        data: { email: account.email, password: "before-reset-123" },
      });
      expect(oldPassword.status()).toBe(401);

      const newPassword = await request.post("/api/auth/login", {
        headers: { origin },
        data: { email: account.email, password: "after-reset-456" },
      });
      expect(newPassword.status()).toBe(200);
    } finally {
      await account.cleanup();
    }
  });
});
