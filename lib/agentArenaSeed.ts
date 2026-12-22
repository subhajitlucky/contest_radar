import {
  AGENT_ARENA_POINTS_BY_DIFFICULTY,
  type AgentArenaDifficulty,
  type AgentArenaKind,
  type AgentArenaTask,
} from "./agentArena";

type SeedInput = {
  id: string;
  title: string;
  kind: AgentArenaKind;
  difficulty: AgentArenaDifficulty;
  topic: string;
  prompt: string;
  code?: string | null;
  language?: AgentArenaTask["language"];
  responseMode: AgentArenaTask["responseMode"];
  options?: string[];
  correctOption?: number | null;
  acceptedAnswers?: string[];
  explanation: string;
  maxAttempts?: number;
};

function task(input: SeedInput): AgentArenaTask {
  return {
    id: input.id,
    version: 1,
    title: input.title,
    kind: input.kind,
    difficulty: input.difficulty,
    topic: input.topic,
    prompt: input.prompt,
    code: input.code ?? null,
    language: input.language ?? null,
    responseMode: input.responseMode,
    options: input.options ?? [],
    correctOption: input.correctOption ?? null,
    acceptedAnswers: input.acceptedAnswers ?? [],
    explanation: input.explanation,
    points: AGENT_ARENA_POINTS_BY_DIFFICULTY[input.difficulty],
    maxAttempts: input.maxAttempts ?? 6,
    active: true,
  };
}

/**
 * 12 original Agent Arena ladder tasks. Answers and explanations stay server-side;
 * every task is deterministically evaluable from its prompt and snippet.
 */
export const AGENT_ARENA_SEED_TASKS: AgentArenaTask[] = [
  task({
    id: "agent-trace-odd-sum",
    title: "Odd accumulator trace",
    kind: "predict",
    difficulty: "beginner",
    topic: "loops",
    prompt: "An agent runs this Python snippet. Which option is printed?",
    code: "total = 0\nfor i in range(1, 6):\n    if i % 2 == 1:\n        total += i\nprint(total)",
    language: "python",
    responseMode: "choice",
    options: ["6", "9", "15", "0"],
    correctOption: 1,
    explanation: "The loop adds only odd values: 1 + 3 + 5 = 9.",
  }),
  task({
    id: "agent-negative-mod",
    title: "Negative remainder",
    kind: "predict",
    difficulty: "beginner",
    topic: "math",
    prompt: "What single number does this Python expression print?",
    code: "print(-7 % 3)",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["2"],
    explanation: "Python's modulo result takes the divisor's sign: -7 = 3 * (-3) + 2.",
  }),
  task({
    id: "agent-slice-reverse",
    title: "Slice then reverse",
    kind: "predict",
    difficulty: "easy",
    topic: "strings",
    prompt: "What exact string does this Python snippet print? (Case matters.)",
    code: 'print("arena"[1:4][::-1])',
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["ner"],
    explanation: '"arena"[1:4] is "ren"; reversing it gives "ner".',
  }),
  task({
    id: "agent-js-lower-bound-mid",
    title: "Overflow-safe lower bound",
    kind: "fix",
    difficulty: "easy",
    topic: "binary-search",
    prompt:
      "This JavaScript lower_bound computes an integer midpoint but currently produces fractional indexes. Which replacement line fixes the bug without overflowing for large indexes?",
    code: "function lowerBound(a, target) {\n  let lo = 0, hi = a.length;\n  while (lo < hi) {\n    const mid = (lo + hi) / 2; // BUG\n    if (a[mid] < target) lo = mid + 1;\n    else hi = mid;\n  }\n  return lo;\n}",
    language: "js",
    responseMode: "choice",
    options: [
      "const mid = (lo + hi) / 2;",
      "const mid = Math.floor(lo + (hi - lo) / 2);",
      "const mid = lo + (hi - lo) / 2;",
      "const mid = (lo + hi) >> 2;",
    ],
    correctOption: 1,
    explanation:
      "lo + Math.floor((hi - lo) / 2) yields an integer midpoint and avoids adding two large indexes first.",
  }),
  task({
    id: "agent-bfs-complexity",
    title: "Adjacency-list BFS",
    kind: "complexity",
    difficulty: "easy",
    topic: "graphs",
    prompt:
      "A graph has V vertices and E edges and is stored as an adjacency list. A standard breadth-first search using a queue visits each vertex and edge once. Which bound is its tight worst-case running time?",
    responseMode: "choice",
    options: ["O(V)", "O(E)", "O(V + E)", "O(V * E)"],
    correctOption: 2,
    explanation:
      "BFS initializes/queues O(V) vertices and scans O(E) adjacency entries, giving O(V + E).",
  }),
  task({
    id: "agent-xor-and-trace",
    title: "XOR then mask",
    kind: "predict",
    difficulty: "medium",
    topic: "bitwise",
    prompt: "What single integer does this Python snippet print?",
    code: "x = 13\nx ^= 7\nx &= 12\nprint(x)",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["8"],
    explanation:
      "13 XOR 7 = 10 (1010 in binary); 10 AND 12 (1100) = 8 (1000).",
  }),
  task({
    id: "agent-js-bucket-aliasing",
    title: "Independent buckets",
    kind: "debug",
    difficulty: "medium",
    topic: "arrays",
    prompt:
      "makeBuckets(n) should return n separate empty arrays, but currently pushing into one bucket mutates all of them. Which replacement fixes the aliasing bug?",
    code: "function makeBuckets(n) {\n  return Array(n).fill([]);\n}",
    language: "js",
    responseMode: "choice",
    options: [
      "return Array(n).fill([]);",
      "return Array.from({ length: n }, () => []);",
      "return Array(n).fill({});",
      "return Array(n).fill(null).map(() => ({}));",
    ],
    correctOption: 1,
    explanation:
      "Array.from invokes the mapping callback for every index and creates a fresh array each time; fill reuses one reference.",
  }),
  task({
    id: "agent-prefix-sum-trace",
    title: "In-place prefix sum",
    kind: "predict",
    difficulty: "medium",
    topic: "arrays",
    prompt: "What single number does this JavaScript snippet print?",
    code: "const a = [1, 2, 3, 4];\nfor (let i = 1; i < a.length; i++) {\n  a[i] += a[i - 1];\n}\nconsole.log(a[1] + a[3]);",
    language: "js",
    responseMode: "text",
    acceptedAnswers: ["13"],
    explanation: "The array becomes [1, 3, 6, 10], so a[1] + a[3] = 3 + 10 = 13.",
  }),
  task({
    id: "agent-recursion-branch-count",
    title: "Recursion with an extra branch",
    kind: "predict",
    difficulty: "hard",
    topic: "recursion",
    prompt: "Which option is printed by this Python program?",
    code: "def f(n):\n    if n <= 1:\n        return 1\n    return f(n - 1) + f(n - 2) + 1\n\nprint(f(4))",
    language: "python",
    responseMode: "choice",
    options: ["8", "9", "13", "15"],
    correctOption: 1,
    explanation:
      "f(0)=1, f(1)=1, f(2)=3, f(3)=5, and f(4)=f(3)+f(2)+1=5+3+1=9.",
    maxAttempts: 8,
  }),
  task({
    id: "agent-js-sort-comparator",
    title: "Descending score, ascending name",
    kind: "edge",
    difficulty: "hard",
    topic: "sorting",
    prompt:
      "Records have numeric score and string name fields. Which Array.prototype.sort comparator orders by score descending and, for equal scores, by name ascending?",
    responseMode: "choice",
    options: [
      "(a, b) => b.score - a.score || a.name.localeCompare(b.name)",
      "(a, b) => b.score - a.score || b.name.localeCompare(a.name)",
      "(a, b) => a.score - b.score || a.name.localeCompare(b.name)",
      "(a, b) => b.score - a.score",
    ],
    correctOption: 0,
    explanation:
      "When b.score - a.score is 0, || evaluates the tie-breaker; a.name.localeCompare(b.name) orders names ascending.",
    maxAttempts: 8,
  }),
  task({
    id: "agent-master-recurrence-merge",
    title: "Heavy merge recurrence",
    kind: "complexity",
    difficulty: "elite",
    topic: "divide-and-conquer",
    prompt:
      "A divide-and-conquer algorithm solves two subproblems of size n/2. Combining their results for a segment of size k takes O(k log k) time at every node. Which recurrence and tight worst-case bound are correct?",
    responseMode: "choice",
    options: [
      "T(n) = 2T(n/2) + O(n log n), so T(n) = O(n log^2 n)",
      "T(n) = 2T(n/2) + O(n), so T(n) = O(n log n)",
      "T(n) = T(n/2) + O(n log n), so T(n) = O(n log n)",
      "T(n) = 2T(n/2) + O(n log n), so T(n) = O(n^2)",
    ],
    correctOption: 0,
    explanation:
      "Each level combines segments at total cost O(n log(n/2^d)) = O(n(log n - d)); summing over O(log n) levels gives O(n log^2 n).",
    maxAttempts: 8,
  }),
  task({
    id: "agent-coin-combinations-count",
    title: "Order-free coin combinations",
    kind: "predict",
    difficulty: "elite",
    topic: "dynamic-programming",
    prompt:
      "The program counts combinations (order does not matter) of coins [1, 2, 5] that sum to 11. What single integer does it print?",
    code: "coins = [1, 2, 5]\namount = 11\ndp = [0] * (amount + 1)\ndp[0] = 1\nfor coin in coins:\n    for x in range(coin, amount + 1):\n        dp[x] += dp[x - coin]\nprint(dp[amount])",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["11"],
    explanation:
      "Iterating coins in the outer loop visits each unordered combination once; the final dp[11] value is 11.",
  }),
];
