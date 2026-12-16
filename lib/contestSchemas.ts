import { z } from "zod";

export const codeforcesContestSchema = z.object({
  id: z.number(),
  name: z.string(),
  type: z.string(),
  phase: z.string(),
  frozen: z.boolean(),
  durationSeconds: z.number(),
  startTimeSeconds: z.number().optional(),
  relativeTimeSeconds: z.number().optional(),
  organization: z.string().optional(),
});

export type CodeforcesContestAPI = z.infer<typeof codeforcesContestSchema>;

export const codeforcesResponseSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("OK"),
    result: z.array(codeforcesContestSchema),
  }),
  z.object({
    status: z.literal("FAILED"),
    comment: z.string().optional(),
  }),
]);

export type CodeforcesResponse = z.infer<typeof codeforcesResponseSchema>;

export const leetcodeContestSchema = z.object({
  title: z.string(),
  titleSlug: z.string(),
  startTime: z.number(),
  duration: z.number(),
});

export type LeetCodeContest = z.infer<typeof leetcodeContestSchema>;

export const leetcodeResponseSchema = z.object({
  data: z.object({
    upcomingContests: z.array(leetcodeContestSchema),
  }),
});

export type LeetCodeResponse = z.infer<typeof leetcodeResponseSchema>;

export const codechefContestSchema = z.object({
  contest_id: z.union([z.string(), z.number()]),
  contest_code: z.string(),
  contest_name: z.string(),
  contest_start_date_iso: z.string().optional(),
  contest_end_date_iso: z.string().optional(),
  contest_duration: z.union([z.string(), z.number()]).optional(),
});

export type CodeChefContest = z.infer<typeof codechefContestSchema>;

export const codechefResponseSchema = z.object({
  present_contests: z.array(codechefContestSchema),
  future_contests: z.array(codechefContestSchema),
});

export type CodeChefResponse = z.infer<typeof codechefResponseSchema>;

export const atcoderContestSchema = z.object({
  id: z.string(),
  start_epoch_second: z.number(),
  duration_second: z.number(),
  title: z.string(),
});

export type AtCoderContest = z.infer<typeof atcoderContestSchema>;

export const atcoderContestsResponseSchema = z.array(atcoderContestSchema);

export const hackerrankContestSchema = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string(),
  epoch_starttime: z.number(),
  epoch_endtime: z.number(),
  ended: z.boolean(),
  rated: z.boolean(),
});

export type HackerRankContest = z.infer<typeof hackerrankContestSchema>;

export const hackerrankResponseSchema = z.object({
  models: z.array(hackerrankContestSchema),
});

export type HackerRankResponse = z.infer<typeof hackerrankResponseSchema>;

export function parseUpstreamPayload<S extends z.ZodType>(
  platform: string,
  schema: S,
  input: unknown,
): z.infer<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => {
        const path =
          issue.path.length > 0 ? issue.path.map(String).join(".") : "(root)";
        return `${path}: ${issue.message}`;
      })
      .join("; ");
    throw new Error(`${platform} API payload invalid: ${details}`);
  }
  return result.data;
}
