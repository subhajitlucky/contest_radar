import { expect, test } from "@playwright/test";
import {
  authHeaders,
  createTestAccount,
  signInContext,
  type TestAccount,
} from "./helpers";

function nextDayKey(dayKey: string): string {
  const [year, month, day] = dayKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

test.describe("Mastery Gym & Daily Radar", () => {
  test("public gym renders Daily Radar, exercise runner, library, and guest flow", async ({
    page,
  }) => {
    await page.goto("/gym");
    await expect(
      page.getByRole("heading", { level: 1, name: /Three exercises/i }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Today's three exercises." })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Original exercises, owned by ContestRadar." }),
    ).toBeVisible();

    const dailySection = page.locator('section[aria-labelledby="daily-radar-heading"]');
    await expect(dailySection.locator("li")).toHaveCount(3);

    // Library filters work against the owned seed library.
    const difficultySelect = page.getByLabel("Difficulty");
    await expect(difficultySelect).toBeVisible();
    await difficultySelect.selectOption("beginner");
    await expect(page.getByText("12 exercises")).toBeVisible();

    // Guest opens the first Daily Radar exercise, submits an answer, and sees feedback.
    const firstDaily = dailySection.locator("li").first();
    await firstDaily.getByRole("button").click();
    const runner = page.locator('section[aria-labelledby="runner-heading"]');
    await expect(runner).toBeVisible();
    await expect(runner.getByText("Practice desk").first()).toBeVisible();

    const choiceFieldset = runner.locator("fieldset");
    if ((await choiceFieldset.count()) > 0) {
      await choiceFieldset.locator("button").first().click();
    } else {
      await runner.getByLabel("Your answer").fill("definitely-not-the-answer");
    }
    await runner.getByRole("button", { name: "Check answer" }).click();
    await expect(
      runner.getByRole("status").getByText(/Correct — nice work\.|Not quite yet\./),
    ).toBeVisible();
    await expect(runner.getByText(/Guest attempt — sign in to save/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in or create account" })).toBeVisible();

    await page.setViewportSize({ width: 360, height: 844 });
    await page.goto("/gym");
    await expect(dailySection.locator("li")).toHaveCount(3);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("guest attempts evaluate without saving and invalid payloads are rejected", async ({
    request,
  }) => {
    const dailyResponse = await request.get("/api/gym/daily?timeZone=Asia/Kolkata");
    expect(dailyResponse.status()).toBe(200);
    const daily = await dailyResponse.json();
    expect(daily.ok).toBe(true);
    expect(daily.signedIn).toBe(false);
    expect(daily.exercises).toHaveLength(3);
    expect(daily.progress).toBeNull();
    for (const exercise of daily.exercises) {
      expect(exercise.correctOption).toBeUndefined();
      expect(exercise.acceptedAnswers).toBeUndefined();
      expect(exercise.explanation).toBeUndefined();
      expect(Array.isArray(exercise.hints)).toBe(true);
    }

    const firstId = daily.exercises[0].id as string;
    const guestAttempt = await request.post("/api/gym/attempts", {
      data: {
        exerciseId: firstId,
        response: "___definitely_wrong___",
        hintsUsed: 1,
        elapsedSeconds: 10,
        source: "daily",
        timeZone: "Asia/Kolkata",
      },
    });
    expect(guestAttempt.status()).toBe(200);
    const guestBody = await guestAttempt.json();
    expect(guestBody.ok).toBe(true);
    expect(guestBody.correct).toBe(false);
    expect(guestBody.saved).toBe(false);
    expect(guestBody.explanation.length).toBeGreaterThan(10);
    expect(guestBody.correctAnswer.length).toBeGreaterThan(0);

    const badHints = await request.post("/api/gym/attempts", {
      data: { exerciseId: firstId, response: "x", hintsUsed: -1 },
    });
    expect(badHints.status()).toBe(400);
    const badElapsed = await request.post("/api/gym/attempts", {
      data: { exerciseId: firstId, response: "x", elapsedSeconds: 99999 },
    });
    expect(badElapsed.status()).toBe(400);
    const badSource = await request.post("/api/gym/attempts", {
      data: { exerciseId: firstId, response: "x", source: "bogus" },
    });
    expect(badSource.status()).toBe(400);
    const missingExercise = await request.post("/api/gym/attempts", {
      data: { exerciseId: "no-such-exercise", response: "x" },
    });
    expect(missingExercise.status()).toBe(404);

    const list = await request.get("/api/gym/exercises?difficulty=beginner");
    expect(list.status()).toBe(200);
    const listBody = await list.json();
    expect(listBody.total).toBe(12);
    expect(listBody.exercises.every((item: { difficulty: string }) => item.difficulty === "beginner")).toBe(
      true
    );
    expect(listBody.exercises[0].correctOption).toBeUndefined();
    const badFilter = await request.get("/api/gym/exercises?difficulty=totally-invalid");
    expect(badFilter.status()).toBe(400);
  });

  test("signed-in user completes Daily Radar, builds progress, and gets a signed receipt", async ({
    page,
    request,
    context,
    baseURL,
  }) => {
    const account: TestAccount = await createTestAccount("gym");
    try {
      await signInContext(context, account, baseURL);
      const headers = authHeaders(account, baseURL);
      const dayKey = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

      const dailyResponse = await request.get("/api/gym/daily?timeZone=Asia/Kolkata", { headers });
      expect(dailyResponse.status()).toBe(200);
      const daily = await dailyResponse.json();
      expect(daily.signedIn).toBe(true);
      expect(daily.dayKey).toBe(dayKey);
      expect(daily.exercises).toHaveLength(3);

      const incompleteReceipt = await request.get(
        `/api/gym/receipt?day=${dayKey}&timeZone=Asia/Kolkata`,
        { headers }
      );
      expect(incompleteReceipt.status()).toBe(404);
      const futureReceipt = await request.get(
        `/api/gym/receipt?day=${nextDayKey(dayKey)}&timeZone=Asia/Kolkata`,
        { headers }
      );
      expect(futureReceipt.status()).toBe(400);
      const invalidReceipt = await request.get("/api/gym/receipt?day=not-a-date", { headers });
      expect(invalidReceipt.status()).toBe(400);

      await page.goto("/gym");
    const dailySection = page.locator('section[aria-labelledby="daily-radar-heading"]');
    await expect(dailySection.locator("li")).toHaveCount(3);

      // Solve all three exercises through the UI using answers from the DB.
      for (const exercise of daily.exercises as Array<{ id: string; title: string }>) {
        const answerRow = await account.query<{
          response_mode: string;
          correct_option: number | null;
          accepted_answers: string[];
        }>(
          "SELECT response_mode, correct_option, accepted_answers FROM gym_exercises WHERE id = $1",
          [exercise.id]
        );
        const answer = answerRow.rows[0];
        expect(answer).toBeTruthy();

        const row = dailySection.locator("li").filter({ hasText: exercise.title }).first();
        await row.getByRole("button").click();
        const runner = page.locator('section[aria-labelledby="runner-heading"]');
        await expect(runner.getByRole("heading", { name: exercise.title })).toBeVisible();

        if (answer.response_mode === "choice") {
          await runner.locator("fieldset button").nth(Number(answer.correct_option)).click();
        } else {
          await runner.getByLabel("Your answer").fill(answer.accepted_answers[0]);
        }
        await runner.getByRole("button", { name: "Check answer" }).click();
        await expect(
          runner.getByRole("status").getByText("Correct — nice work."),
        ).toBeVisible();
        await expect(row.getByRole("button", { name: "Review" })).toBeVisible();
      }

      // Daily Radar completion unlocks the signed receipt panel.
      const dailyCompleteHeading = page.getByText("Daily Radar complete.");
      await expect(dailyCompleteHeading).toBeVisible();
      await page.getByRole("button", { name: "Get signed receipt" }).click();
      await expect(page.getByRole("button", { name: "Copy credential JSON" })).toBeVisible();
      await expect(page.getByText(/Ed25519 signed · key/)).toBeVisible();
      await expect(page.locator("pre").filter({ hasText: "ContestRadarDailyRadarReceipt" })).toBeVisible();

      const progressResponse = await request.get("/api/gym/progress?timeZone=Asia/Kolkata", {
        headers,
      });
      expect(progressResponse.status()).toBe(200);
      const progressBody = await progressResponse.json();
      expect(progressBody.progress.dailyComplete).toBe(true);
      expect(progressBody.progress.dailyCorrectCount).toBe(3);
      expect(progressBody.progress.streakCurrent).toBeGreaterThanOrEqual(1);
      expect(progressBody.progress.solvedExercises).toBeGreaterThanOrEqual(3);
      expect(progressBody.progress.accuracyPercent).toBe(100);
      expect(progressBody.progress.topics.length).toBeGreaterThan(0);

      const attempts = await account.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM gym_attempts WHERE user_id = $1 AND correct = TRUE",
        [account.userId]
      );
      expect(Number(attempts.rows[0].count)).toBeGreaterThanOrEqual(3);

      const receiptResponse = await request.get(
        `/api/gym/receipt?day=${dayKey}&timeZone=Asia/Kolkata`,
        { headers }
      );
      expect(receiptResponse.status()).toBe(200);
      const receiptBody = await receiptResponse.json();
      expect(receiptBody.ok).toBe(true);
      expect(receiptBody.receipt.type).toContain("ContestRadarDailyRadarReceipt");
      expect(receiptBody.receipt.subject.dayKey).toBe(dayKey);
      expect(receiptBody.receipt.subject.exercises).toHaveLength(3);
      expect(receiptBody.signed.valid).toBe(true);
      expect(receiptBody.signed.algorithm).toBe("Ed25519");

      // Dashboard and navigation expose the gym.
      await page.goto("/dashboard");
      await expect(page.getByRole("link", { name: "Open Daily Radar" })).toHaveAttribute(
        "href",
        "/gym"
      );
      await expect(page.getByRole("link", { name: "Mastery Gym" }).first()).toBeVisible();
    } finally {
      await account.cleanup();
    }
  });

  test("signed-out progress and receipt endpoints require a session", async ({ request }) => {
    const progress = await request.get("/api/gym/progress");
    expect(progress.status()).toBe(401);
    const receipt = await request.get("/api/gym/receipt?day=2026-12-21");
    expect(receipt.status()).toBe(401);
  });
});
