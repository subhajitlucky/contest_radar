/**
 * Optional zero-cost event trigger for the GitHub Actions judge worker.
 * When GITHUB_DISPATCH_TOKEN is configured (fine-grained token with Actions: write),
 * queueing a submission or run asks GitHub to start the worker workflow immediately.
 * Without the token, the 5-minute schedule + overlapping continuous worker still runs.
 */
let lastDispatchAt = 0;

export function triggerJudgeWorkerRun(now: number = Date.now()): void {
  const token = process.env.GITHUB_DISPATCH_TOKEN?.trim();
  if (!token) return;
  if (now - lastDispatchAt < 15_000) return;
  lastDispatchAt = now;
  const repo =
    process.env.GITHUB_DISPATCH_REPO?.trim() || "subhajitlucky/contest_radar";
  const ref = process.env.GITHUB_DISPATCH_REF?.trim() || "main";
  void fetch(`https://api.github.com/repos/${repo}/actions/workflows/judge-worker.yml/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: JSON.stringify({ ref }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {
    // Best-effort wake-up only; the scheduled continuous worker remains the fallback.
  });
}
