import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { expect, test } from "@playwright/test";
import {
  authHeaders,
  createTestAccount,
  signInContext,
} from "./helpers";

const WORKER_TOKEN = process.env.JUDGE_WORKER_TOKEN ?? "e2e-judge-worker-token";
const WORKER_PATH = path.resolve(process.cwd(), "judge-worker/worker.mjs");

function runJudgeOnce(baseURL: string): string {
  const result = spawnSync(process.execPath, [WORKER_PATH, "--once"], {
    env: {
      ...process.env,
      JUDGE_WORKER_URL: baseURL,
      JUDGE_WORKER_TOKEN: WORKER_TOKEN,
    },
    encoding: "utf8",
    timeout: 90_000,
  });
  if (result.status !== 0) {
    throw new Error(`judge worker failed (${result.status}): ${result.stderr} ${result.stdout}`);
  }
  return result.stderr;
}

function startJudgeLoop(baseURL: string) {
  return spawn(
    process.execPath,
    [WORKER_PATH, "--max-seconds", "25", "--poll-ms", "300"],
    {
      env: {
        ...process.env,
        JUDGE_WORKER_URL: baseURL,
        JUDGE_WORKER_TOKEN: WORKER_TOKEN,
      },
      stdio: "ignore",
    }
  );
}

function isoMinutesFromNow(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

const SOLUTIONS: Record<string, string> = {
  "code-multiples-sum": `import sys\nn=int(sys.stdin.readline())\ndef f(k):\n m=n//k\n return k*m*(m+1)//2\nprint(f(3)+f(5)-f(15))\n`,
  "code-run-length": `s=input().strip()\nout=[];i=0\nwhile i<len(s):\n j=i\n while j<len(s) and s[j]==s[i]: j+=1\n out.append(s[i]+str(j-i)); i=j\nprint("".join(out))\n`,
  "code-balanced-brackets": `s=input().strip()\nst=[];pairs={')':'(',']':'[','}':'{'}\nok=True\nfor c in s:\n if c in '([{': st.append(c)\n elif not st or st[-1]!=pairs[c]: ok=False; break\n else: st.pop()\nprint("YES" if ok and not st else "NO")\n`,
  "code-max-subarray": `import sys\ndata=list(map(int,sys.stdin.read().split()))\nn=data[0];a=data[1:1+n]\nbest=cur=a[0]\nfor x in a[1:]:\n cur=max(x,cur+x);best=max(best,cur)\nprint(best)\n`,
  "code-grid-shortest-path": `import sys\nfrom collections import deque\nlines=sys.stdin.read().splitlines()\nr,c=map(int,lines[0].split())\ng=[lines[1+i].strip() for i in range(r)]\nif g[0][0]=='#' or g[r-1][c-1]=='#': print(-1)\nelse:\n q=deque([(0,0,0)]);seen={(0,0)};ans=-1\n while q:\n  x,y,d=q.popleft()\n  if (x,y)==(r-1,c-1): ans=d;break\n  for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):\n   nx,ny=x+dx,y+dy\n   if 0<=nx<r and 0<=ny<c and g[nx][ny]=='.' and (nx,ny) not in seen:\n    seen.add((nx,ny));q.append((nx,ny,d+1))\n print(ans)\n`,
  "code-pair-sum-count": `import sys\nfrom collections import Counter\ndata=list(map(int,sys.stdin.read().split()))\nn,k=data[0],data[1];a=data[2:2+n]\nc=Counter();ans=0\nfor x in a:\n ans+=c[k-x];c[x]+=1\nprint(ans)\n`,
};

function solution(problemId: string): string {
  const code = SOLUTIONS[problemId];
  if (!code) throw new Error(`Missing E2E solution for ${problemId}`);
  return code;
}

const CPP_SOLUTION = `#include <bits/stdc++.h>
using namespace std;
long long part(long long n, long long k) {
  long long m = n / k;
  return k * m * (m + 1) / 2;
}
int main() {
  ios::sync_with_stdio(false);
  cin.tie(nullptr);
  long long n;
  if (!(cin >> n)) return 0;
  cout << part(n, 3) + part(n, 5) - part(n, 15) << "\\n";
  return 0;
}
`;

const JS_SOLUTION = `const fs = require("fs");
const data = fs.readFileSync(0, "utf8").trim().split(/\\s+/).map(Number);
const n = data[0];
const a = data.slice(1, 1 + n);
let best = a[0];
let cur = a[0];
for (let i = 1; i < n; i += 1) {
  cur = Math.max(a[i], cur + a[i]);
  best = Math.max(best, cur);
}
console.log(best);
`;

test.describe("Radar Arena sandboxed code judge", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(150_000);

  test("public code contest detail hides hidden tests and starter code is present", async ({
    request,
    baseURL,
  }) => {
    const host = await createTestAccount("codehostpub");
    try {
      const created = await request.post("/api/arena/contests", {
        headers: authHeaders(host, baseURL),
        data: {
          title: "Public Code Round",
          startsAt: isoMinutesFromNow(-1),
          endsAt: isoMinutesFromNow(30),
          track: "code",
          mix: "balanced",
          count: 3,
        },
      });
      expect(created.status()).toBe(201);
      const createdBody = await created.json();
      const slug = createdBody.contest.slug as string;
      expect(createdBody.contest.track).toBe("code");

      const publicDetailRes = await request.get(`/api/arena/contests/${slug}`);
      expect(publicDetailRes.status()).toBe(200);
      const publicDetail = await publicDetailRes.json();
      expect(publicDetail.contest.track).toBe("code");
      expect(publicDetail.exercises).toEqual([]);
      expect(publicDetail.problems).toHaveLength(3);
      for (const problem of publicDetail.problems) {
        expect(problem.statement.length).toBeGreaterThan(20);
        expect(problem.samples.length).toBeGreaterThanOrEqual(2);
        expect(problem.samples[0]).toHaveProperty("input");
        expect(problem.samples[0]).toHaveProperty("output");
        expect(problem.starterCode).toHaveProperty("cpp");
        expect(problem.starterCode).toHaveProperty("python");
        expect(problem.starterCode).toHaveProperty("javascript");
        expect(problem.points).toBeGreaterThan(0);
        expect(problem.tests).toBeUndefined();
        expect(problem.expectedOutput).toBeUndefined();
        expect(JSON.stringify(problem)).not.toContain("999999999");
      }
      // Public exercises-contest-style rules: lists include track.
      const list = await (await request.get("/api/arena/contests")).json();
      const summary = list.contests.find((item: { slug: string }) => item.slug === slug);
      expect(summary.track).toBe("code");
      expect(summary.exerciseCount).toBe(3);

      // Validation: cross-track fields and unknown manual problems are rejected.
      const crossTrack = await request.post("/api/arena/contests", {
        headers: authHeaders(host, baseURL),
        data: {
          title: "Cross Track Bad",
          startsAt: isoMinutesFromNow(1),
          endsAt: isoMinutesFromNow(30),
          track: "code",
          exerciseIds: ["beginner-floor-mod", "easy-prefix-sum", "medium-factorial-recursion"],
        },
      });
      expect(crossTrack.status()).toBe(400);
      const wrongTrack = await request.post("/api/arena/contests", {
        headers: authHeaders(host, baseURL),
        data: {
          title: "Wrong Track Bad",
          startsAt: isoMinutesFromNow(1),
          endsAt: isoMinutesFromNow(30),
          track: "exercises",
          problemIds: ["code-multiples-sum", "code-run-length", "code-max-subarray"],
        },
      });
      expect(wrongTrack.status()).toBe(400);
      const unknownProblem = await request.post("/api/arena/contests", {
        headers: authHeaders(host, baseURL),
        data: {
          title: "Unknown Problems",
          startsAt: isoMinutesFromNow(1),
          endsAt: isoMinutesFromNow(30),
          track: "code",
          problemIds: ["code-multiples-sum", "no-such-problem-a", "no-such-problem-b"],
        },
      });
      expect(unknownProblem.status()).toBe(400);
      const twoProblems = await request.post("/api/arena/contests", {
        headers: authHeaders(host, baseURL),
        data: {
          title: "Too Few Problems",
          startsAt: isoMinutesFromNow(1),
          endsAt: isoMinutesFromNow(30),
          track: "code",
          problemIds: ["code-multiples-sum", "code-run-length"],
        },
      });
      expect(twoProblems.status()).toBe(400);
    } finally {
      await host.cleanup();
    }
  });

  test("worker auth, queue claim, completion conflicts, and empty queue handling", async ({
    request,
    baseURL,
  }) => {
    const missingAuth = await request.post("/api/judge/claim", { data: { workerId: "w" } });
    expect(missingAuth.status()).toBe(401);
    const badToken = await request.post("/api/judge/claim", {
      headers: { authorization: "Bearer definitely-wrong" },
      data: { workerId: "w" },
    });
    expect(badToken.status()).toBe(401);
    const missingWorker = await request.post("/api/judge/claim", {
      headers: { authorization: `Bearer ${WORKER_TOKEN}` },
      data: {},
    });
    expect(missingWorker.status()).toBe(400);
    const emptyClaim = await request.post("/api/judge/claim", {
      headers: { authorization: `Bearer ${WORKER_TOKEN}` },
      data: { workerId: "e2e-empty-worker" },
    });
    expect(emptyClaim.status()).toBe(204);
    const badComplete = await request.post("/api/judge/complete", {
      headers: { authorization: `Bearer ${WORKER_TOKEN}` },
      data: { submissionId: 999999, verdict: "accepted", passedTests: 1, totalTests: 1, runtimeMs: 5, workerId: "w" },
    });
    expect(badComplete.status()).toBe(409);
    const invalidComplete = await request.post("/api/judge/complete", {
      headers: { authorization: `Bearer ${WORKER_TOKEN}` },
      data: { submissionId: 1, verdict: "bogus" },
    });
    expect(invalidComplete.status()).toBe(400);
    void baseURL;
  });

  test("code contest: queue, worker verdicts (C++/Python/JS, WA, CE, TLE), limits, leaderboard, receipt, and UI", async ({
    page,
    context,
    request,
    baseURL,
  }) => {
    const host = await createTestAccount("codehost");
    const player = await createTestAccount("codeplayer");
    const outsider = await createTestAccount("codeout");
    let backgroundWorker: ReturnType<typeof startJudgeLoop> | null = null;
    try {
      await signInContext(context, player, baseURL);
      const hostHeaders = authHeaders(host, baseURL);
      const playerHeaders = authHeaders(player, baseURL);
      const outsiderHeaders = authHeaders(outsider, baseURL);

      const created = await request.post("/api/arena/contests", {
        headers: hostHeaders,
        data: {
          title: "E2E Code Contest",
          description: "Owned code judge end-to-end",
          startsAt: isoMinutesFromNow(-1),
          endsAt: isoMinutesFromNow(30),
          policy: "human-only",
          track: "code",
          problemIds: ["code-multiples-sum", "code-run-length", "code-max-subarray"],
        },
      });
      expect(created.status()).toBe(201);
      const slug = (await created.json()).contest.slug as string;

      const detail = await (
        await request.get(`/api/arena/contests/${slug}`, { headers: playerHeaders })
      ).json();
      expect(detail.problems).toHaveLength(3);
      const byId = new Map<string, { id: string; title: string; points: number }>(
        detail.problems.map((problem: { id: string; title: string; points: number }) => [problem.id, problem])
      );
      expect([...byId.keys()].sort()).toEqual([
        "code-max-subarray",
        "code-multiples-sum",
        "code-run-length",
      ]);
      expect(detail.viewer.joined).toBe(false);

      // Guest / non-joined / invalid submissions are rejected.
      const guestSubmit = await request.post(`/api/arena/contests/${slug}/code-submit`, {
        data: { problemId: "code-multiples-sum", language: "cpp", sourceCode: CPP_SOLUTION },
      });
      expect(guestSubmit.status()).toBe(401);
      const notJoined = await request.post(`/api/arena/contests/${slug}/code-submit`, {
        headers: playerHeaders,
        data: { problemId: "code-multiples-sum", language: "cpp", sourceCode: CPP_SOLUTION },
      });
      expect(notJoined.status()).toBe(403);
      const join = await request.post(`/api/arena/contests/${slug}/join`, {
        headers: playerHeaders,
        data: {},
      });
      expect(join.status()).toBe(200);
      const badLanguage = await request.post(`/api/arena/contests/${slug}/code-submit`, {
        headers: playerHeaders,
        data: { problemId: "code-multiples-sum", language: "ruby", sourceCode: "puts 1" },
      });
      expect(badLanguage.status()).toBe(400);
      const emptySource = await request.post(`/api/arena/contests/${slug}/code-submit`, {
        headers: playerHeaders,
        data: { problemId: "code-multiples-sum", language: "cpp", sourceCode: "   " },
      });
      expect(emptySource.status()).toBe(400);
      const unknownProblem = await request.post(`/api/arena/contests/${slug}/code-submit`, {
        headers: playerHeaders,
        data: { problemId: "code-pair-sum-count", language: "cpp", sourceCode: CPP_SOLUTION },
      });
      expect(unknownProblem.status()).toBe(404);

      // Queue three accepted reference solutions: C++, Python, JavaScript.
      const acceptedSpecs = [
        { problemId: "code-multiples-sum", language: "cpp", sourceCode: CPP_SOLUTION },
        { problemId: "code-run-length", language: "python", sourceCode: solution("code-run-length") },
        { problemId: "code-max-subarray", language: "javascript", sourceCode: JS_SOLUTION },
      ];
      const acceptedIds: string[] = [];
      for (const spec of acceptedSpecs) {
        const response = await request.post(`/api/arena/contests/${slug}/code-submit`, {
          headers: playerHeaders,
          data: spec,
        });
        expect(response.status()).toBe(201);
        const body = await response.json();
        expect(body.submission.status).toBe("queued");
        expect(body.submission.verdict).toBeNull();
        acceptedIds.push(body.submission.id as string);
      }

      // Pending cap: a 4th queued submission is rejected until judged.
      const overCap = await request.post(`/api/arena/contests/${slug}/code-submit`, {
        headers: playerHeaders,
        data: { problemId: "code-multiples-sum", language: "python", sourceCode: solution("code-multiples-sum") },
      });
      expect(overCap.status()).toBe(429);

      runJudgeOnce(baseURL ?? "http://127.0.0.1:3100");

      const afterAccepted = await (
        await request.get(`/api/arena/contests/${slug}/code-submissions`, { headers: playerHeaders })
      ).json();
      for (const id of acceptedIds) {
        const submission = afterAccepted.submissions.find((item: { id: string }) => item.id === id);
        expect(submission.status).toBe("completed");
        expect(submission.verdict).toBe("accepted");
        expect(submission.passedTests).toBe(submission.totalTests);
        expect(submission.runtimeMs).toBeGreaterThanOrEqual(0);
        expect(JSON.stringify(submission)).not.toContain("expected");
      }

      // Queue failures: wrong answer, compile error, time limit exceeded.
      const failureSpecs = [
        { problemId: "code-multiples-sum", language: "python", sourceCode: "print(0)\n" },
        { problemId: "code-run-length", language: "cpp", sourceCode: "int main( {" },
        { problemId: "code-run-length", language: "python", sourceCode: "while True:\n    pass\n" },
      ];
      const failureIds: string[] = [];
      for (const spec of failureSpecs) {
        const response = await request.post(`/api/arena/contests/${slug}/code-submit`, {
          headers: playerHeaders,
          data: spec,
        });
        expect(response.status()).toBe(201);
        failureIds.push((await response.json()).submission.id as string);
      }
      runJudgeOnce(baseURL ?? "http://127.0.0.1:3100");
      const afterFailures = await (
        await request.get(`/api/arena/contests/${slug}/code-submissions`, { headers: playerHeaders })
      ).json();
      const verdicts = failureIds.map(
        (id) =>
          afterFailures.submissions.find((item: { id: string }) => item.id === id)?.verdict as string
      );
      expect(verdicts).toEqual(["wrong_answer", "compile_error", "time_limit_exceeded"]);
      const compileSubmission = afterFailures.submissions.find(
        (item: { id: string }) => item.id === failureIds[1]
      );
      expect(compileSubmission.message.length).toBeGreaterThan(0);
      expect(JSON.stringify(afterFailures)).not.toContain("aaabbbcccd");
      const tleSubmission = afterFailures.submissions.find(
        (item: { id: string }) => item.id === failureIds[2]
      );
      expect(tleSubmission.message).toContain("Time limit exceeded");

      // Leaderboard: 3 solved (650 points) + 3 failed submissions => penalty >= 180s.
      const board = await (
        await request.get(`/api/arena/contests/${slug}/leaderboard`, { headers: playerHeaders })
      ).json();
      const playerRow = board.leaderboard.find((row: { isViewer: boolean }) => row.isViewer);
      expect(playerRow.rank).toBe(1);
      expect(playerRow.solvedCount).toBe(3);
      expect(playerRow.score).toBe(100 + 200 + 350);
      expect(playerRow.penaltySeconds).toBeGreaterThanOrEqual(180);
      const detailAfter = await (
        await request.get(`/api/arena/contests/${slug}`, { headers: playerHeaders })
      ).json();
      expect(detailAfter.viewer.solvedProblemIds.sort()).toEqual([
        "code-max-subarray",
        "code-multiples-sum",
        "code-run-length",
      ]);
      expect(detailAfter.problems.every((problem: { tests?: unknown }) => problem.tests === undefined)).toBe(true);

      // Host hits pending cap and wrong answers, confirming per-user isolation.
      const hostSubmits: string[] = [];
      for (let index = 0; index < 3; index += 1) {
        const response = await request.post(`/api/arena/contests/${slug}/code-submit`, {
          headers: hostHeaders,
          data: {
            problemId: "code-multiples-sum",
            language: "python",
            sourceCode: "print(0)\n",
          },
        });
        expect(response.status()).toBe(201);
        hostSubmits.push((await response.json()).submission.id as string);
      }
      const hostOverCap = await request.post(`/api/arena/contests/${slug}/code-submit`, {
        headers: hostHeaders,
        data: {
          problemId: "code-multiples-sum",
          language: "python",
          sourceCode: "print(0)\n",
        },
      });
      expect(hostOverCap.status()).toBe(429);
      runJudgeOnce(baseURL ?? "http://127.0.0.1:3100");
      const hostAfter = await (
        await request.get(`/api/arena/contests/${slug}/code-submissions`, { headers: hostHeaders })
      ).json();
      expect(hostAfter.submissions).toHaveLength(3);
      for (const submission of hostAfter.submissions) {
        expect(submission.verdict).toBe("wrong_answer");
      }

      // End contest via DB; late code submissions rejected; receipt includes solved code problems.
      await host.query(
        "UPDATE arena_contests SET starts_at = NOW() - INTERVAL '2 hours', ends_at = NOW() - INTERVAL '1 minute' WHERE slug = $1",
        [slug]
      );
      const lateCode = await request.post(`/api/arena/contests/${slug}/code-submit`, {
        headers: playerHeaders,
        data: { problemId: "code-multiples-sum", language: "python", sourceCode: solution("code-multiples-sum") },
      });
      expect(lateCode.status()).toBe(409);
      const receiptRes = await request.get(`/api/arena/contests/${slug}/receipt`, {
        headers: playerHeaders,
      });
      expect(receiptRes.status()).toBe(200);
      const receipt = await receiptRes.json();
      expect(receipt.receipt.subject.solvedProblems).toHaveLength(3);
      expect(receipt.receipt.subject.solvedExercises).toEqual([]);
      expect(receipt.receipt.subject.solvedCount).toBe(3);
      expect(receipt.receipt.subject.score).toBe(650);
      expect(receipt.signed.valid).toBe(true);
      const outsiderBoard = await (
        await request.get(`/api/arena/contests/${slug}`, { headers: outsiderHeaders })
      ).json();
      expect(outsiderBoard.viewer.joined).toBe(false);

      // UI: fresh live code contest; background worker judges a solution submitted in the UI.
      const uiContest = await request.post("/api/arena/contests", {
        headers: playerHeaders,
        data: {
          title: "E2E Code UI Contest",
          startsAt: isoMinutesFromNow(-1),
          endsAt: isoMinutesFromNow(30),
          track: "code",
          problemIds: ["code-multiples-sum", "code-run-length", "code-max-subarray"],
        },
      });
      expect(uiContest.status()).toBe(201);
      const uiSlug = (await uiContest.json()).contest.slug as string;
      await page.goto(`/arena/${uiSlug}`);
      await expect(page.getByRole("heading", { level: 1, name: "E2E Code UI Contest" })).toBeVisible();
      await expect(page.getByText("You're in")).toBeVisible();
      const problemSection = page.locator('section[aria-labelledby="arena-problems-heading"]');
      await expect(problemSection.getByText("Sum of Multiples")).toBeVisible();
      const problemRow = problemSection.locator("li").filter({ hasText: "Sum of Multiples" }).first();
      await problemRow.getByRole("button", { name: "Open" }).click();
      const codeRunner = page.locator('section[aria-labelledby="arena-code-runner-heading"]');
      await expect(codeRunner.getByText("Problem statement")).toBeVisible();
      await expect(codeRunner.getByText("Sample tests")).toBeVisible();
      await codeRunner.getByLabel("Language").selectOption("python");
      const editor = codeRunner.locator(".cm-content");
      await editor.click();
      await page.keyboard.press("Control+A");
      await page.keyboard.insertText(solution("code-multiples-sum"));
      backgroundWorker = startJudgeLoop(baseURL ?? "http://127.0.0.1:3100");
      await codeRunner.getByRole("button", { name: "Submit solution" }).click();
      await expect(codeRunner.getByRole("status").getByText("Accepted!")).toBeVisible({
        timeout: 25_000,
      });
      await expect(problemRow.getByText("Solved", { exact: true })).toBeVisible();

      await page.setViewportSize({ width: 360, height: 844 });
      await page.goto(`/arena/${uiSlug}`);
      await expect(page.getByRole("heading", { level: 1, name: "E2E Code UI Contest" })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(1);
    } finally {
      if (backgroundWorker) backgroundWorker.kill("SIGTERM");
      await host.cleanup();
      await player.cleanup();
      await outsider.cleanup();
    }
  });
});
