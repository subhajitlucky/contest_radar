import { DEFAULT_TIME_ZONE, isValidTimeZone } from "./timezone";

export const GYM_KINDS = ["debug", "predict", "complexity", "edge", "fix"] as const;
export type GymKind = (typeof GYM_KINDS)[number];

export const GYM_DIFFICULTIES = ["beginner", "easy", "medium", "hard", "elite"] as const;
export type GymDifficulty = (typeof GYM_DIFFICULTIES)[number];

export const GYM_RESPONSE_MODES = ["choice", "text"] as const;
export type GymResponseMode = (typeof GYM_RESPONSE_MODES)[number];

export const GYM_LANGUAGES = ["python", "cpp", "js", "text"] as const;
export type GymLanguage = (typeof GYM_LANGUAGES)[number];

export const GYM_SOURCES = ["daily", "practice"] as const;
export type GymSource = (typeof GYM_SOURCES)[number];

export const GYM_DAILY_COUNT = 3;

export const GYM_DIFFICULTY_LABELS: Record<GymDifficulty, string> = {
  beginner: "Beginner",
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
  elite: "Elite",
};

export const GYM_KIND_LABELS: Record<GymKind, string> = {
  debug: "Find the bug",
  predict: "Predict output",
  complexity: "Complexity",
  edge: "Edge cases",
  fix: "Fix the line",
};

export interface GymExercise {
  id: string;
  title: string;
  version: number;
  kind: GymKind;
  difficulty: GymDifficulty;
  topic: string;
  prompt: string;
  code: string | null;
  language: GymLanguage | null;
  responseMode: GymResponseMode;
  options: string[];
  correctOption: number | null;
  acceptedAnswers: string[];
  hints: string[];
  explanation: string;
  estimatedSeconds: number;
  active: boolean;
}

export type GymPublicExercise = Omit<
  GymExercise,
  "correctOption" | "acceptedAnswers" | "explanation" | "version" | "active"
>;

export interface GymEvaluation {
  correct: boolean;
  correctAnswer: string;
  correctOption: number | null;
  acceptedAnswers: string[];
  explanation: string;
}

export interface GymAttemptRecord {
  exerciseId: string;
  correct: boolean;
  hintsUsed: number;
  elapsedSeconds: number;
  source: GymSource;
  dayKey: string;
  createdAt: string;
}

export interface GymTopicProgress {
  topic: string;
  total: number;
  attempted: number;
  solved: number;
  masteryPercent: number;
}

export interface GymRecentAttempt {
  exerciseId: string;
  title: string;
  kind: GymKind;
  difficulty: GymDifficulty;
  topic: string;
  correct: boolean;
  hintsUsed: number;
  elapsedSeconds: number;
  source: GymSource;
  createdAt: string;
}

export interface GymProgressSummary {
  totalAttempts: number;
  correctAttempts: number;
  accuracyPercent: number;
  solvedExercises: number;
  totalExercises: number;
  streakCurrent: number;
  streakLongest: number;
  dailyComplete: boolean;
  dailyCorrectCount: number;
  dailyTotal: number;
  topics: GymTopicProgress[];
  recentAttempts: GymRecentAttempt[];
}

export function isGymKind(value: unknown): value is GymKind {
  return typeof value === "string" && (GYM_KINDS as readonly string[]).includes(value);
}

export function isGymDifficulty(value: unknown): value is GymDifficulty {
  return typeof value === "string" && (GYM_DIFFICULTIES as readonly string[]).includes(value);
}

export function isGymResponseMode(value: unknown): value is GymResponseMode {
  return typeof value === "string" && (GYM_RESPONSE_MODES as readonly string[]).includes(value);
}

export function isGymSource(value: unknown): value is GymSource {
  return typeof value === "string" && (GYM_SOURCES as readonly string[]).includes(value);
}

export function resolveGymTimeZone(raw: unknown): string {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed && isValidTimeZone(trimmed)) return trimmed;
  }
  return DEFAULT_TIME_ZONE;
}

function toValidDate(now: number | Date): Date {
  if (now instanceof Date) {
    return Number.isNaN(now.getTime()) ? new Date() : now;
  }
  if (typeof now === "number" && Number.isFinite(now)) {
    const date = new Date(now);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return new Date();
}

export function dayKeyForTimeZone(timeZone: string, now: number | Date = Date.now()): string {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;
  const date = toValidDate(now);
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: safeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
    const year = get("year");
    const month = get("month");
    const day = get("day");
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // Fall back to UTC below.
  }
  return date.toISOString().slice(0, 10);
}

export function isValidGymDayKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function addDaysToDayKey(dayKey: string, delta: number): string {
  if (!isValidGymDayKey(dayKey) || !Number.isFinite(delta)) return dayKey;
  const [year, month, day] = dayKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day) + Math.trunc(delta) * 86_400_000);
  return date.toISOString().slice(0, 10);
}

export function normalizeGymTextAnswer(value: string): string {
  let text = value.trim();
  // Strip matching outer quotes/backticks (users often copy formatted output).
  for (let pass = 0; pass < 2; pass += 1) {
    const first = text[0];
    const last = text[text.length - 1];
    if (
      text.length >= 2 &&
      ((first === "`" && last === "`") ||
        (first === '"' && last === '"') ||
        (first === "'" && last === "'"))
    ) {
      text = text.slice(1, -1).trim();
    }
  }
  return text.replace(/\s+/g, " ").toLowerCase();
}

export function evaluateGymExercise(
  exercise: GymExercise,
  rawResponse: string | number
): GymEvaluation {
  if (exercise.responseMode === "choice") {
    const parsed =
      typeof rawResponse === "number"
        ? Math.trunc(rawResponse)
        : /^\d+$/.test(String(rawResponse).trim())
          ? Number(String(rawResponse).trim())
          : Number.NaN;
    const validIndex =
      Number.isInteger(parsed) && parsed >= 0 && parsed < exercise.options.length;
    const correct = validIndex && parsed === exercise.correctOption;
    const answer =
      exercise.correctOption !== null &&
      exercise.correctOption >= 0 &&
      exercise.correctOption < exercise.options.length
        ? exercise.options[exercise.correctOption]
        : "";
    return {
      correct,
      correctAnswer: answer,
      correctOption: exercise.correctOption,
      acceptedAnswers: answer ? [answer] : [],
      explanation: exercise.explanation,
    };
  }

  const normalized = normalizeGymTextAnswer(String(rawResponse ?? ""));
  const accepted = exercise.acceptedAnswers.filter((item) => item.trim().length > 0);
  const correct =
    normalized.length > 0 &&
    accepted.some((item) => normalizeGymTextAnswer(item) === normalized);
  return {
    correct,
    correctAnswer: accepted[0] ?? "",
    correctOption: null,
    acceptedAnswers: accepted,
    explanation: exercise.explanation,
  };
}

export function toPublicGymExercise(exercise: GymExercise): GymPublicExercise {
  return {
    id: exercise.id,
    title: exercise.title,
    kind: exercise.kind,
    difficulty: exercise.difficulty,
    topic: exercise.topic,
    prompt: exercise.prompt,
    code: exercise.code,
    language: exercise.language,
    responseMode: exercise.responseMode,
    options: [...exercise.options],
    hints: [...exercise.hints],
    estimatedSeconds: exercise.estimatedSeconds,
  };
}

function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

const DAILY_BANDS: readonly GymDifficulty[][] = [
  ["beginner", "easy"],
  ["easy", "medium"],
  ["hard", "elite"],
];

/**
 * Deterministic daily set: one warm-up, one core, one stretch exercise chosen
 * from the same library for everyone on a given local day. Prefers distinct
 * kinds and topics; falls back gracefully when the library is small.
 */
export function selectDailyExercises(
  exercises: readonly GymExercise[],
  dayKey: string,
  count: number = GYM_DAILY_COUNT
): GymExercise[] {
  const active = exercises.filter((exercise) => exercise.active);
  const targetCount = Math.max(1, Math.min(Math.max(1, Math.trunc(count)), 6));
  const chosen: GymExercise[] = [];
  const chosenIds = new Set<string>();
  const chosenKinds = new Set<GymKind>();
  const chosenTopics = new Set<string>();
  const score = (exercise: GymExercise) => hashString(`${dayKey}:${exercise.id}`);

  for (let slot = 0; slot < targetCount; slot += 1) {
    const band = DAILY_BANDS[slot % DAILY_BANDS.length];
    let pool = active.filter(
      (exercise) => !chosenIds.has(exercise.id) && band.includes(exercise.difficulty)
    );
    if (pool.length === 0) {
      pool = active.filter((exercise) => !chosenIds.has(exercise.id));
    }
    if (pool.length === 0) break;

    const sorted = [...pool].sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id));
    const pick =
      sorted.find(
        (exercise) => !chosenKinds.has(exercise.kind) && !chosenTopics.has(exercise.topic)
      ) ??
      sorted.find((exercise) => !chosenTopics.has(exercise.topic)) ??
      sorted.find((exercise) => !chosenKinds.has(exercise.kind)) ??
      sorted[0];

    chosen.push(pick);
    chosenIds.add(pick.id);
    chosenKinds.add(pick.kind);
    chosenTopics.add(pick.topic);
  }

  return chosen;
}

export function computeDayStreaks(
  activeDays: readonly string[],
  todayKey: string
): { current: number; longest: number } {
  if (!isValidGymDayKey(todayKey)) return { current: 0, longest: 0 };
  const days = Array.from(
    new Set(activeDays.filter((day) => isValidGymDayKey(day) && day <= todayKey))
  ).sort();
  if (days.length === 0) return { current: 0, longest: 0 };

  let longest = 0;
  let run = 0;
  let previous: string | null = null;
  for (const day of days) {
    if (previous && addDaysToDayKey(previous, 1) === day) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    previous = day;
  }

  const daySet = new Set(days);
  const yesterday = addDaysToDayKey(todayKey, -1);
  let cursor = daySet.has(todayKey) ? todayKey : daySet.has(yesterday) ? yesterday : null;
  let current = 0;
  while (cursor && daySet.has(cursor)) {
    current += 1;
    cursor = addDaysToDayKey(cursor, -1);
  }

  return { current, longest };
}

export function buildGymProgress(input: {
  exercises: readonly GymExercise[];
  attempts: readonly GymAttemptRecord[];
  todayKey: string;
  dailyExerciseIds: readonly string[];
  recentLimit?: number;
}): GymProgressSummary {
  const exerciseById = new Map(input.exercises.map((exercise) => [exercise.id, exercise]));
  const attempts = input.attempts;
  const totalAttempts = attempts.length;
  const correctAttempts = attempts.filter((attempt) => attempt.correct).length;
  const solvedIds = new Set<string>();
  const attemptedIds = new Set<string>();
  for (const attempt of attempts) {
    attemptedIds.add(attempt.exerciseId);
    if (attempt.correct) solvedIds.add(attempt.exerciseId);
  }

  const activeDays = attempts
    .filter((attempt) => attempt.correct)
    .map((attempt) => attempt.dayKey);
  const streaks = computeDayStreaks(activeDays, input.todayKey);

  const dailyIds = Array.from(
    new Set(input.dailyExerciseIds.filter((id) => exerciseById.has(id)))
  );
  const dailyCorrect = new Set(
    attempts
      .filter(
        (attempt) => attempt.correct && attempt.dayKey === input.todayKey
      )
      .map((attempt) => attempt.exerciseId)
  );
  const dailyCorrectCount = dailyIds.filter((id) => dailyCorrect.has(id)).length;
  const dailyTotal = dailyIds.length;

  const topics: GymTopicProgress[] = [];
  const topicNames = Array.from(
    new Set(input.exercises.map((exercise) => exercise.topic))
  ).sort();
  for (const topic of topicNames) {
    const topicExercises = input.exercises.filter((exercise) => exercise.topic === topic);
    const ids = new Set(topicExercises.map((exercise) => exercise.id));
    const total = topicExercises.length;
    const solved = Array.from(ids).filter((id) => solvedIds.has(id)).length;
    const attempted = Array.from(ids).filter((id) => attemptedIds.has(id)).length;
    topics.push({
      topic,
      total,
      attempted,
      solved,
      masteryPercent: total > 0 ? Math.round((solved / total) * 100) : 0,
    });
  }

  const recentLimit = Math.max(1, Math.min(50, Math.trunc(input.recentLimit ?? 8)));
  const recentAttempts = [...attempts]
    .sort(
      (a, b) =>
        Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
        a.exerciseId.localeCompare(b.exerciseId)
    )
    .flatMap((attempt) => {
      const exercise = exerciseById.get(attempt.exerciseId);
      if (!exercise) return [];
      return [
        {
          exerciseId: attempt.exerciseId,
          title: exercise.title,
          kind: exercise.kind,
          difficulty: exercise.difficulty,
          topic: exercise.topic,
          correct: attempt.correct,
          hintsUsed: attempt.hintsUsed,
          elapsedSeconds: attempt.elapsedSeconds,
          source: attempt.source,
          createdAt: attempt.createdAt,
        },
      ];
    })
    .slice(0, recentLimit);

  return {
    totalAttempts,
    correctAttempts,
    accuracyPercent:
      totalAttempts > 0 ? Math.round((correctAttempts / totalAttempts) * 100) : 0,
    solvedExercises: solvedIds.size,
    totalExercises: input.exercises.length,
    streakCurrent: streaks.current,
    streakLongest: streaks.longest,
    dailyComplete: dailyTotal > 0 && dailyCorrectCount === dailyTotal,
    dailyCorrectCount,
    dailyTotal,
    topics,
    recentAttempts,
  };
}
