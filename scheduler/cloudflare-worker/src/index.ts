export type SchedulerEnv = {
  SITE_URL?: string;
  CRON_SECRET: string;
};

type ScheduledEvent = {
  scheduledTime: number;
};

const DEFAULT_SITE_URL = "https://contestradar.vercel.app";

/**
 * Work out which ContestRadar endpoints are due for the given UTC time.
 * Cloudflare triggers this worker every five minutes.
 */
export function dueJobs(date: Date): string[] {
  const jobs = ["/api/alerts/cron"];
  const minute = date.getUTCMinutes();
  const hour = date.getUTCHours();
  const day = date.getUTCDay();

  if (minute % 15 === 0) {
    jobs.push("/api/cron/refresh-contests");
    jobs.push("/api/cron/calendar-sync");
  }
  if (minute === 0 && hour % 6 === 0) jobs.push("/api/ratings/refresh");
  if (minute === 0 && hour === 4 && day === 1) jobs.push("/api/alerts/digest");

  return jobs;
}

export async function runScheduled(
  date: Date,
  env: SchedulerEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  if (!env.CRON_SECRET) {
    throw new Error("CRON_SECRET is not configured");
  }

  const site = (env.SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, "");
  const jobs = dueJobs(date);
  const failures: string[] = [];

  await Promise.all(
    jobs.map(async (path) => {
      try {
        const response = await fetchImpl(`${site}${path}`, {
          headers: {
            Authorization: `Bearer ${env.CRON_SECRET}`,
            "User-Agent": "ContestRadar-Scheduler/1.0",
          },
          signal: AbortSignal.timeout(50_000),
        });
        if (!response.ok) {
          failures.push(`${path} returned HTTP ${response.status}`);
        }
      } catch (error) {
        failures.push(`${path} failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }),
  );

  if (failures.length > 0) {
    throw new Error(failures.join("; "));
  }

  return jobs;
}

const worker = {
  async scheduled(event: ScheduledEvent, env: SchedulerEnv): Promise<void> {
    await runScheduled(new Date(event.scheduledTime || Date.now()), env);
  },
};

export default worker;
