import { expect, test } from "@playwright/test";
import {
  authHeaders,
  createTestAccount,
  signInContext,
  type TestAccount,
} from "./helpers";

async function exerciseAnswer(account: TestAccount, exerciseId: string) {
  const result = await account.query<{
    response_mode: string;
    correct_option: number | null;
    accepted_answers: string[];
  }>(
    "SELECT response_mode, correct_option, accepted_answers FROM gym_exercises WHERE id = $1",
    [exerciseId]
  );
  const row = result.rows[0];
  if (!row) throw new Error(`Missing exercise ${exerciseId}`);
  return row;
}

function correctResponse(
  answer: { response_mode: string; correct_option: number | null; accepted_answers: string[] }
): string {
  return answer.response_mode === "choice"
    ? String(answer.correct_option ?? 0)
    : answer.accepted_answers[0] ?? "";
}

function wrongResponse(answer: {
  response_mode: string;
  correct_option: number | null;
  accepted_answers: string[];
}): string {
  if (answer.response_mode === "choice") {
    return answer.correct_option === 0 ? "1" : "0";
  }
  return "__definitely_wrong__";
}

test.describe("Radar Arena", () => {
  test("public hub and daily contest render without leaking hints or answers", async ({
    page,
    request,
  }) => {
    const listResponse = await request.get("/api/arena/contests");
    expect(listResponse.status()).toBe(200);
    const list = await listResponse.json();
    expect(list.ok).toBe(true);
    const today = String(list.now).slice(0, 10);
    const daily = list.contests.find((item: { kind: string }) => item.kind === "daily");
    expect(daily).toBeTruthy();
    expect(daily.slug).toBe(`daily-${today}`);
    expect(daily.status).toBe("live");
    expect(daily.policy).toBe("human-only");
    expect(daily.exerciseCount).toBe(3);

    const detailResponse = await request.get(`/api/arena/contests/${daily.slug}`);
    expect(detailResponse.status()).toBe(200);
    const detail = await detailResponse.json();
    expect(detail.ok).toBe(true);
    expect(detail.signedIn).toBe(false);
    expect(detail.viewer).toBeNull();
    expect(detail.exercises).toHaveLength(3);
    for (const exercise of detail.exercises) {
      expect(exercise.points).toBeGreaterThan(0);
      expect(exercise.hints).toBeUndefined();
      expect(exercise.correctOption).toBeUndefined();
      expect(exercise.acceptedAnswers).toBeUndefined();
      expect(exercise.explanation).toBeUndefined();
    }
    expect(Array.isArray(detail.leaderboard)).toBe(true);

    const missing = await request.get("/api/arena/contests/no-such-contest-slug");
    expect(missing.status()).toBe(404);

    await page.goto("/arena");
    await expect(page.getByRole("heading", { level: 1, name: /Own the round/i })).toBeVisible();
    await expect(page.getByText(daily.title).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Open contest" }).first()).toBeVisible();
    await expect(page.getByText("Sign in to compete").first()).toBeVisible();

    await page.goto(`/arena/${daily.slug}`);
    await expect(page.getByRole("heading", { level: 1, name: daily.title })).toBeVisible();
    await expect(page.getByText("3 owned exercises")).toBeVisible();
    await expect(page.getByRole("button", { name: "Join first" }).first()).toBeDisabled();
    await expect(page.getByRole("link", { name: "Sign in to join or host" })).toBeVisible();

    await page.setViewportSize({ width: 360, height: 844 });
    await page.goto("/arena");
    await expect(page.getByText(daily.title).first()).toBeVisible();
    let overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await page.goto(`/arena/${daily.slug}`);
    await expect(page.getByRole("heading", { level: 1, name: daily.title })).toBeVisible();
    overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("signed-in host creates a contest through the Arena form", async ({
    page,
    context,
    baseURL,
  }) => {
    const host = await createTestAccount("arenaui");
    try {
      await signInContext(context, host, baseURL);
      await page.goto("/arena");
      await expect(page.getByRole("heading", { name: "Host a club contest" })).toBeVisible();
      await page.getByLabel("Contest title").fill("E2E UI Hosted Round");
      await page.getByLabel("Description (optional)").fill("Created through the Arena hub form");
      await page.getByRole("button", { name: /Create contest/i }).click();
      await expect(page).toHaveURL(/\/arena\/[a-z0-9-]+$/);
      await expect(
        page.getByRole("heading", { level: 1, name: "E2E UI Hosted Round" })
      ).toBeVisible();
      await expect(page.getByText("You're in")).toBeVisible();
      const slug = page.url().split("/arena/")[1];
      const detail = await host.query<{ kind: string; host_user_id: string; status: string }>(
        "SELECT kind, host_user_id::text, CASE WHEN NOW() < starts_at THEN 'upcoming' WHEN NOW() <= ends_at THEN 'live' ELSE 'ended' END AS status FROM arena_contests WHERE slug = $1",
        [slug]
      );
      expect(detail.rows[0].kind).toBe("club");
      expect(detail.rows[0].host_user_id).toBe(host.userId);
      expect(["upcoming", "live"]).toContain(detail.rows[0].status);
      const participants = await host.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM arena_participants p JOIN arena_contests c ON c.id = p.contest_id WHERE c.slug = $1 AND p.user_id = $2",
        [slug, host.userId]
      );
      expect(Number(participants.rows[0].count)).toBe(1);
    } finally {
      await host.cleanup();
    }
  });

  test("live club contest: join, UI and API submissions, scoring, end, and signed receipt", async ({
    page,
    context,
    request,
    baseURL,
  }) => {
    const host = await createTestAccount("arenahost");
    const player = await createTestAccount("arenaplayer");
    const outsider = await createTestAccount("arenaout");
    try {
      await signInContext(context, player, baseURL);
      const hostHeaders = authHeaders(host, baseURL);
      const playerHeaders = authHeaders(player, baseURL);
      const now = Date.now();
      const created = await request.post("/api/arena/contests", {
        headers: hostHeaders,
        data: {
          title: "E2E Live Club Sprint",
          description: "Live contest end-to-end",
          startsAt: new Date(now - 60_000).toISOString(),
          endsAt: new Date(now + 30 * 60_000).toISOString(),
          policy: "ai-assisted",
          mix: "balanced",
          count: 3,
        },
      });
      expect(created.status()).toBe(201);
      const createdBody = await created.json();
      const slug = createdBody.contest.slug as string;
      expect(slug).toMatch(/^e2e-live-club-sprint-[a-f0-9]{6}$/);

      // Host is auto-joined and sees host controls.
      const hostDetailRes = await request.get(`/api/arena/contests/${slug}`, {
        headers: hostHeaders,
      });
      expect(hostDetailRes.status()).toBe(200);
      const hostDetail = await hostDetailRes.json();
      expect(hostDetail.contest.status).toBe("live");
      expect(hostDetail.contest.policy).toBe("ai-assisted");
      expect(hostDetail.viewer.joined).toBe(true);
      expect(hostDetail.viewer.isHost).toBe(true);
      expect(hostDetail.exercises).toHaveLength(3);
      const exercises = hostDetail.exercises as Array<{
        id: string;
        title: string;
        points: number;
      }>;
      for (const exercise of hostDetail.exercises) {
        expect(exercise.hints).toBeUndefined();
        expect(exercise.explanation).toBeUndefined();
        expect(exercise.correctOption).toBeUndefined();
      }

      // Guests cannot submit; non-joined signed-in users get 403 until they join.
      const guestSubmit = await request.post(`/api/arena/contests/${slug}/submit`, {
        data: { exerciseId: exercises[0].id, response: "0" },
      });
      expect(guestSubmit.status()).toBe(401);
      const earlySubmit = await request.post(`/api/arena/contests/${slug}/submit`, {
        headers: playerHeaders,
        data: { exerciseId: exercises[0].id, response: "0" },
      });
      expect(earlySubmit.status()).toBe(403);
      const join1 = await request.post(`/api/arena/contests/${slug}/join`, {
        headers: playerHeaders,
        data: {},
      });
      expect(join1.status()).toBe(200);
      const join2 = await request.post(`/api/arena/contests/${slug}/join`, {
        headers: playerHeaders,
        data: {},
      });
      expect(join2.status()).toBe(200);
      expect((await join2.json()).participant.startedAt).toBe(
        (await join1.json()).participant.startedAt
      );

      const firstAnswer = await exerciseAnswer(player, exercises[0].id);
      const secondAnswer = await exerciseAnswer(player, exercises[1].id);

      // Player solves exercise 1 through the UI.
      await page.goto(`/arena/${slug}`);
      await expect(page.getByRole("heading", { level: 1, name: "E2E Live Club Sprint" })).toBeVisible();
      await expect(page.getByText("You're in")).toBeVisible();
      const firstRow = page
        .locator('section[aria-labelledby="arena-exercises-heading"] li')
        .filter({ hasText: exercises[0].title })
        .first();
      await firstRow.getByRole("button", { name: "Open" }).click();
      const runner = page.locator('section[aria-labelledby="arena-runner-heading"]');
      await expect(runner.getByRole("heading", { name: exercises[0].title })).toBeVisible();
      if (firstAnswer.response_mode === "choice") {
        await runner.locator("fieldset button").nth(Number(firstAnswer.correct_option)).click();
      } else {
        await runner.getByLabel("Your answer").fill(firstAnswer.accepted_answers[0]);
      }
      await runner.getByRole("button", { name: "Submit answer" }).click();
      await expect(runner.getByText(/Solved in this contest/)).toBeVisible();
      await expect(
        firstRow.getByText("Solved", { exact: true })
      ).toBeVisible();

      // Player submits a wrong answer on exercise 2 through the UI, then solves via API.
      const secondRow = page
        .locator('section[aria-labelledby="arena-exercises-heading"] li')
        .filter({ hasText: exercises[1].title })
        .first();
      await secondRow.getByRole("button", { name: "Open" }).click();
      await expect(runner.getByRole("heading", { name: exercises[1].title })).toBeVisible();
      if (secondAnswer.response_mode === "choice") {
        await runner.locator("fieldset button").nth(Number(wrongResponse(secondAnswer))).click();
      } else {
        await runner.getByLabel("Your answer").fill(wrongResponse(secondAnswer));
      }
      await runner.getByRole("button", { name: "Submit answer" }).click();
      await expect(runner.getByRole("status").getByText("Wrong answer.")).toBeVisible();
      await expect(runner.getByText(/60-second tie-break penalty/)).toBeVisible();

      const secondCorrect = await request.post(`/api/arena/contests/${slug}/submit`, {
        headers: playerHeaders,
        data: { exerciseId: exercises[1].id, response: correctResponse(secondAnswer) },
      });
      expect(secondCorrect.status()).toBe(200);
      expect((await secondCorrect.json()).correct).toBe(true);

      // Leaderboard ranks player first with two solves and the wrong-answer penalty.
      const boardRes = await request.get(`/api/arena/contests/${slug}/leaderboard`, {
        headers: playerHeaders,
      });
      expect(boardRes.status()).toBe(200);
      const board = await boardRes.json();
      const playerRow = board.leaderboard.find((row: { isViewer: boolean }) => row.isViewer);
      const hostRow = board.leaderboard.find(
        (row: { isViewer: boolean; displayName: string }) => !row.isViewer && row.displayName !== playerRow.displayName
      );
      expect(playerRow.rank).toBe(1);
      expect(playerRow.solvedCount).toBe(2);
      expect(playerRow.score).toBe(exercises[0].points + exercises[1].points);
      expect(playerRow.penaltySeconds).toBeGreaterThanOrEqual(60);
      expect(hostRow.score).toBe(0);
      expect(board.participantCount).toBe(2);

      // End the contest via DB, then verify hidden answers, rejected submits, and receipt.
      await host.query(
        "UPDATE arena_contests SET starts_at = NOW() - INTERVAL '2 hours', ends_at = NOW() - INTERVAL '1 minute' WHERE slug = $1",
        [slug]
      );
      const endedDetailRes = await request.get(`/api/arena/contests/${slug}`, {
        headers: playerHeaders,
      });
      const endedDetail = await endedDetailRes.json();
      expect(endedDetail.contest.status).toBe("ended");
      for (const exercise of endedDetail.exercises) {
        expect(exercise.hints).toBeUndefined();
        expect(exercise.correctOption).toBeUndefined();
        expect(exercise.acceptedAnswers).toBeUndefined();
        expect(exercise.explanation).toBeUndefined();
      }
      const lateSubmit = await request.post(`/api/arena/contests/${slug}/submit`, {
        headers: playerHeaders,
        data: { exerciseId: exercises[0].id, response: correctResponse(firstAnswer) },
      });
      expect(lateSubmit.status()).toBe(409);
      const joinEnded = await request.post(`/api/arena/contests/${slug}/join`, {
        headers: authHeaders(outsider, baseURL),
        data: {},
      });
      expect(joinEnded.status()).toBe(409);

      const receiptRes = await request.get(`/api/arena/contests/${slug}/receipt`, {
        headers: playerHeaders,
      });
      expect(receiptRes.status()).toBe(200);
      const receiptBody = await receiptRes.json();
      expect(receiptBody.ok).toBe(true);
      expect(receiptBody.receipt.type).toContain("ContestRadarArenaResultReceipt");
      expect(receiptBody.receipt.subject.contest.slug).toBe(slug);
      expect(receiptBody.receipt.subject.rank).toBe(1);
      expect(receiptBody.receipt.subject.solvedCount).toBe(2);
      expect(receiptBody.receipt.subject.score).toBe(exercises[0].points + exercises[1].points);
      expect(receiptBody.signed.valid).toBe(true);
      expect(receiptBody.signed.algorithm).toBe("Ed25519");

      const outsiderReceipt = await request.get(`/api/arena/contests/${slug}/receipt`, {
        headers: authHeaders(outsider, baseURL),
      });
      expect(outsiderReceipt.status()).toBe(403);

      // The UI shows the ended state and receipt panel for the joined player.
      await page.goto(`/arena/${slug}`);
      await expect(page.getByText("Contest ended").first()).toBeVisible();
      await page.getByRole("button", { name: "Get signed result receipt" }).click();
      await expect(page.getByText(/Ed25519 signed · key/)).toBeVisible();
      await expect(page.locator("pre").filter({ hasText: "ContestRadarArenaResultReceipt" })).toBeVisible();
    } finally {
      await host.cleanup();
      await player.cleanup();
      await outsider.cleanup();
    }
  });

  test("cancel permissions, validation, and daily arena participation", async ({
    request,
    baseURL,
  }) => {
    const host = await createTestAccount("arenacancel");
    const other = await createTestAccount("arenaother");
    try {
      const hostHeaders = authHeaders(host, baseURL);
      const otherHeaders = authHeaders(other, baseURL);

      // Unauthenticated create and invalid payloads are rejected.
      const unauth = await request.post("/api/arena/contests", {
        data: {
          title: "Unauthenticated Round",
          startsAt: new Date(Date.now() + 60_000).toISOString(),
          endsAt: new Date(Date.now() + 3_600_000).toISOString(),
        },
      });
      expect(unauth.status()).toBe(401);
      const shortTitle = await request.post("/api/arena/contests", {
        headers: hostHeaders,
        data: {
          title: "abc",
          startsAt: new Date(Date.now() + 60_000).toISOString(),
          endsAt: new Date(Date.now() + 3_600_000).toISOString(),
        },
      });
      expect(shortTitle.status()).toBe(400);
      const badTimes = await request.post("/api/arena/contests", {
        headers: hostHeaders,
        data: {
          title: "Bad times round",
          startsAt: new Date(Date.now() + 3_600_000).toISOString(),
          endsAt: new Date(Date.now() + 60_000).toISOString(),
        },
      });
      expect(badTimes.status()).toBe(400);
      const badIds = await request.post("/api/arena/contests", {
        headers: hostHeaders,
        data: {
          title: "Bad manual ids",
          startsAt: new Date(Date.now() + 60_000).toISOString(),
          endsAt: new Date(Date.now() + 3_600_000).toISOString(),
          exerciseIds: ["only-one", "only-two"],
        },
      });
      expect(badIds.status()).toBe(400);
      const unknownIds = await request.post("/api/arena/contests", {
        headers: hostHeaders,
        data: {
          title: "Unknown exercise ids",
          startsAt: new Date(Date.now() + 60_000).toISOString(),
          endsAt: new Date(Date.now() + 3_600_000).toISOString(),
          exerciseIds: ["beginner-floor-mod", "fake-exercise-a", "fake-exercise-b"],
        },
      });
      expect(unknownIds.status()).toBe(400);

      // Manual exercise selection works and host-only cancel is enforced.
      const created = await request.post("/api/arena/contests", {
        headers: hostHeaders,
        data: {
          title: "E2E Cancel Me Round",
          startsAt: new Date(Date.now() - 60_000).toISOString(),
          endsAt: new Date(Date.now() + 20 * 60_000).toISOString(),
          policy: "agent-allowed",
          exerciseIds: ["beginner-floor-mod", "easy-prefix-sum", "medium-factorial-recursion"],
        },
      });
      expect(created.status()).toBe(201);
      const slug = (await created.json()).contest.slug as string;

      const ids = await host.query<{ exercise_id: string; points: number }>(
        "SELECT ce.exercise_id, ce.points FROM arena_contest_exercises ce JOIN arena_contests c ON c.id = ce.contest_id WHERE c.slug = $1 ORDER BY ce.position",
        [slug]
      );
      expect(ids.rows.map((row) => row.exercise_id)).toEqual([
        "beginner-floor-mod",
        "easy-prefix-sum",
        "medium-factorial-recursion",
      ]);
      expect(ids.rows.map((row) => row.points)).toEqual([100, 200, 350]);

      const nonHostCancel = await request.patch(`/api/arena/contests/${slug}`, {
        headers: otherHeaders,
        data: { action: "cancel" },
      });
      expect(nonHostCancel.status()).toBe(403);
      const hostCancel = await request.patch(`/api/arena/contests/${slug}`, {
        headers: hostHeaders,
        data: { action: "cancel" },
      });
      expect(hostCancel.status()).toBe(200);
      const cancelledDetail = await request.get(`/api/arena/contests/${slug}`, {
        headers: hostHeaders,
      });
      const cancelledBody = await cancelledDetail.json();
      expect(cancelledBody.contest.status).toBe("cancelled");
      const joinCancelled = await request.post(`/api/arena/contests/${slug}/join`, {
        headers: otherHeaders,
        data: {},
      });
      expect(joinCancelled.status()).toBe(409);
      const cancelReceipt = await request.get(`/api/arena/contests/${slug}/receipt`, {
        headers: hostHeaders,
      });
      expect(cancelReceipt.status()).toBe(409);

      // Daily Arena is joinable and scorable through the same APIs.
      const list = await (await request.get("/api/arena/contests")).json();
      const daily = list.contests.find((item: { kind: string }) => item.kind === "daily");
      const dailyDetailRes = await request.get(`/api/arena/contests/${daily.slug}`, {
        headers: otherHeaders,
      });
      expect(dailyDetailRes.status()).toBe(200);
      const dailyDetail = await dailyDetailRes.json();
      const dailyJoin = await request.post(`/api/arena/contests/${daily.slug}/join`, {
        headers: otherHeaders,
        data: {},
      });
      expect(dailyJoin.status()).toBe(200);
      const firstExercise = dailyDetail.exercises[0] as { id: string; points: number };
      const answer = await exerciseAnswer(other, firstExercise.id);
      const submitted = await request.post(`/api/arena/contests/${daily.slug}/submit`, {
        headers: otherHeaders,
        data: { exerciseId: firstExercise.id, response: correctResponse(answer) },
      });
      expect(submitted.status()).toBe(200);
      expect((await submitted.json()).correct).toBe(true);
      const board = await (
        await request.get(`/api/arena/contests/${daily.slug}/leaderboard`, {
          headers: otherHeaders,
        })
      ).json();
      const viewerRow = board.leaderboard.find((row: { isViewer: boolean }) => row.isViewer);
      expect(viewerRow.solvedCount).toBe(1);
      expect(viewerRow.score).toBe(firstExercise.points);
    } finally {
      await host.cleanup();
      await other.cleanup();
    }
  });
});
