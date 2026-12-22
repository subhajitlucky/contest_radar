import type { ArenaCodeLanguage, ArenaCodeProblem } from "./arenaCode";
import { ARENA_CODE_LANGUAGES, isArenaCodeLanguage } from "./arenaCode";
import { GYM_DIFFICULTIES } from "./gym";

export interface ArenaCodeSeedTest {
  input: string;
  output: string;
  isSample: boolean;
}

export interface ArenaCodeSeedEntry {
  problem: ArenaCodeProblem;
  tests: ArenaCodeSeedTest[];
}

const STARTER_CODE: Record<ArenaCodeLanguage, string> = {
  cpp: `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    // Read input and print the answer.

    return 0;
}
`,
  python: `import sys


def solve() -> None:
    data = sys.stdin.read().split()
    # Write your solution here.


if __name__ == "__main__":
    solve()
`,
  javascript: `const fs = require("fs");

const data = fs.readFileSync(0, "utf8").trim().split(/\\s+/);
// Write your solution here.
`,
};

function starterCode(): Record<string, string> {
  return { ...STARTER_CODE };
}

export const ARENA_CODE_SEED: ArenaCodeSeedEntry[] = [
  {
    problem: {
      id: "code-multiples-sum",
      title: "Sum of Multiples",
      version: 1,
      difficulty: "beginner",
      topic: "math",
      statement:
        "Given an integer n, compute the sum of every positive integer k with k <= n that is divisible by 3 or by 5.",
      inputFormat: "A single line containing one integer n.",
      outputFormat: "Print one integer: the sum of all qualifying positive integers.",
      constraints: "1 <= n <= 10^9. The answer can exceed 32-bit integers; use 64-bit integers in C++.",
      timeLimitMs: 1000,
      memoryLimitMb: 256,
      starterCode: starterCode(),
      active: true,
    },
    tests: [
      { input: "10\n", output: "33\n", isSample: true },
      { input: "1\n", output: "0\n", isSample: true },
      { input: "20\n", output: "98\n", isSample: false },
      { input: "15\n", output: "60\n", isSample: false },
      { input: "1000\n", output: "234168\n", isSample: false },
      { input: "999999999\n", output: "233333333166666668\n", isSample: false },
    ],
  },
  {
    problem: {
      id: "code-run-length",
      title: "Run-Length Encode",
      version: 1,
      difficulty: "easy",
      topic: "strings",
      statement:
        "Given a non-empty lowercase string s, compress each maximal run of equal consecutive characters into the character followed by the run length. For example, aaabbc becomes a3b2c1.",
      inputFormat: "A single line containing the lowercase string s.",
      outputFormat: "Print the run-length encoded string with no separators.",
      constraints: "1 <= |s| <= 100000. s contains only lowercase English letters.",
      timeLimitMs: 1000,
      memoryLimitMb: 256,
      starterCode: starterCode(),
      active: true,
    },
    tests: [
      { input: "aaabbc\n", output: "a3b2c1\n", isSample: true },
      { input: "abcd\n", output: "a1b1c1d1\n", isSample: true },
      { input: "zzzzz\n", output: "z5\n", isSample: false },
      { input: "aabbaa\n", output: "a2b2a2\n", isSample: false },
      { input: "q\n", output: "q1\n", isSample: false },
      { input: "aaabbbcccd\n", output: "a3b3c3d1\n", isSample: false },
    ],
  },
  {
    problem: {
      id: "code-balanced-brackets",
      title: "Balanced Brackets",
      version: 1,
      difficulty: "easy",
      topic: "data-structures",
      statement:
        "Given a string made only of the characters ()[]{}, determine whether the brackets are properly balanced and nested. Print YES if balanced, otherwise NO.",
      inputFormat: "A single line containing the bracket string s.",
      outputFormat: "Print YES or NO.",
      constraints: "1 <= |s| <= 100000. s contains only bracket characters.",
      timeLimitMs: 1000,
      memoryLimitMb: 256,
      starterCode: starterCode(),
      active: true,
    },
    tests: [
      { input: "([]{})\n", output: "YES\n", isSample: true },
      { input: "([)]\n", output: "NO\n", isSample: true },
      { input: "((\n", output: "NO\n", isSample: false },
      { input: "{}[]()\n", output: "YES\n", isSample: false },
      { input: "]\n", output: "NO\n", isSample: false },
      { input: "{[()()]}\n", output: "YES\n", isSample: false },
    ],
  },
  {
    problem: {
      id: "code-max-subarray",
      title: "Maximum Subarray Sum",
      version: 1,
      difficulty: "medium",
      topic: "dp",
      statement:
        "Given an array of n integers, find the maximum sum of a non-empty contiguous subarray.",
      inputFormat:
        "The first line contains n. The second line contains n space-separated integers a[1..n].",
      outputFormat: "Print one integer: the maximum non-empty subarray sum.",
      constraints: "1 <= n <= 200000. -10^9 <= a[i] <= 10^9. Use 64-bit integers in C++.",
      timeLimitMs: 2000,
      memoryLimitMb: 256,
      starterCode: starterCode(),
      active: true,
    },
    tests: [
      {
        input: "9\n-2 1 -3 4 -1 2 1 -5 4\n",
        output: "6\n",
        isSample: true,
      },
      { input: "3\n-1 -2 -3\n", output: "-1\n", isSample: true },
      { input: "1\n0\n", output: "0\n", isSample: false },
      { input: "5\n5 -1 5 -10 4\n", output: "9\n", isSample: false },
      { input: "6\n1 2 3 -100 10 20\n", output: "30\n", isSample: false },
      { input: "4\n-2 -1 -5 -3\n", output: "-1\n", isSample: false },
    ],
  },
  {
    problem: {
      id: "code-grid-shortest-path",
      title: "Shortest Grid Path",
      version: 1,
      difficulty: "medium",
      topic: "graphs",
      statement:
        "You are given a grid of R rows and C columns made of '.' (open) and '#' (blocked). Starting at (0,0), find the minimum number of moves (up, down, left, right) needed to reach (R-1, C-1). If either endpoint is blocked or no path exists, print -1.",
      inputFormat:
        "The first line contains R and C. The next R lines each contain a string of C characters from '.' and '#'.",
      outputFormat: "Print the minimum number of moves, or -1 if no path exists.",
      constraints: "1 <= R, C <= 300. Each cell is '.' or '#'.",
      timeLimitMs: 2000,
      memoryLimitMb: 256,
      starterCode: starterCode(),
      active: true,
    },
    tests: [
      { input: "3 3\n...\n.#.\n...\n", output: "4\n", isSample: true },
      { input: "1 1\n.\n", output: "0\n", isSample: true },
      { input: "2 2\n.#\n#.\n", output: "-1\n", isSample: false },
      { input: "2 3\n...\n.#.\n", output: "3\n", isSample: false },
      { input: "2 2\n#.\n..\n", output: "-1\n", isSample: false },
      { input: "4 4\n....\n###.\n....\n.##.\n", output: "6\n", isSample: false },
    ],
  },
  {
    problem: {
      id: "code-pair-sum-count",
      title: "Count Pairs with Sum K",
      version: 1,
      difficulty: "hard",
      topic: "hashing",
      statement:
        "Given n integers and a target k, count the number of pairs of indices (i, j) with i < j such that a[i] + a[j] = k. The array is not necessarily sorted and may contain duplicates and negative numbers.",
      inputFormat:
        "The first line contains n and k. The second line contains n space-separated integers a[1..n].",
      outputFormat: "Print one integer: the number of valid index pairs.",
      constraints:
        "1 <= n <= 200000. -10^9 <= a[i] <= 10^9. -2*10^9 <= k <= 2*10^9. The count can exceed 32-bit integers.",
      timeLimitMs: 2000,
      memoryLimitMb: 256,
      starterCode: starterCode(),
      active: true,
    },
    tests: [
      { input: "4 5\n1 2 3 4\n", output: "2\n", isSample: true },
      { input: "3 2\n1 1 1\n", output: "3\n", isSample: true },
      { input: "5 0\n-2 -1 1 2 0\n", output: "2\n", isSample: false },
      { input: "6 10\n5 5 5 5 5 5\n", output: "15\n", isSample: false },
      { input: "4 -1\n-3 2 -1 0\n", output: "2\n", isSample: false },
      { input: "5 100\n1 2 3 4 5\n", output: "0\n", isSample: false },
    ],
  },
  {
    problem: {
      id: "code-anagram-check",
      title: "Anagram Check",
      version: 1,
      difficulty: "easy",
      topic: "strings",
      statement:
        "Given two lowercase strings s and t, determine whether one is an anagram of the other (both contain exactly the same letters with the same multiplicities). Print YES or NO.",
      inputFormat: "A single line containing s and t separated by one space.",
      outputFormat: "Print YES if the strings are anagrams, otherwise NO.",
      constraints: "1 <= |s|, |t| <= 100000. Both strings contain only lowercase English letters.",
      timeLimitMs: 1000,
      memoryLimitMb: 256,
      starterCode: starterCode(),
      active: true,
    },
    tests: [
      { input: "listen silent\n", output: "YES\n", isSample: true },
      { input: "aabb bbaa\n", output: "YES\n", isSample: true },
      { input: "abc abcd\n", output: "NO\n", isSample: false },
      { input: "aab abb\n", output: "NO\n", isSample: false },
      { input: "racecar carrace\n", output: "YES\n", isSample: false },
      { input: "zz z\n", output: "NO\n", isSample: false },
    ],
  },
  {
    problem: {
      id: "code-stock-profit",
      title: "Best Single Trade",
      version: 1,
      difficulty: "easy",
      topic: "greedy",
      statement:
        "You are given n daily prices for a stock. You may buy on one day and sell on a later day at most once. Find the maximum profit possible; if no profitable trade exists, print 0.",
      inputFormat: "The first line contains n. The second line contains n space-separated integers prices[1..n].",
      outputFormat: "Print one integer: the maximum achievable profit.",
      constraints: "1 <= n <= 200000. 0 <= prices[i] <= 10^9. Use 64-bit integers in C++.",
      timeLimitMs: 1000,
      memoryLimitMb: 256,
      starterCode: starterCode(),
      active: true,
    },
    tests: [
      { input: "6\n7 1 5 3 6 4\n", output: "5\n", isSample: true },
      { input: "1\n5\n", output: "0\n", isSample: true },
      { input: "5\n1 2 3 4 5\n", output: "4\n", isSample: false },
      { input: "5\n5 4 3 2 1\n", output: "0\n", isSample: false },
      { input: "4\n2 8 1 9\n", output: "8\n", isSample: false },
      { input: "6\n3 3 3 3 3 3\n", output: "0\n", isSample: false },
    ],
  },
  {
    problem: {
      id: "code-lower-bound",
      title: "First Not Less",
      version: 1,
      difficulty: "medium",
      topic: "binary-search",
      statement:
        "Given a sorted array a of n integers and an integer target, find the smallest 0-based index i such that a[i] >= target. If every element is smaller than target, print n.",
      inputFormat: "The first line contains n and target. The second line contains n space-separated sorted integers a[0..n-1].",
      outputFormat: "Print the smallest qualifying index, or n if none exists.",
      constraints: "1 <= n <= 200000. -10^9 <= a[i], target <= 10^9. Aim for O(log n) time.",
      timeLimitMs: 1000,
      memoryLimitMb: 256,
      starterCode: starterCode(),
      active: true,
    },
    tests: [
      { input: "5 5\n1 3 5 7 9\n", output: "2\n", isSample: true },
      { input: "3 10\n1 2 3\n", output: "3\n", isSample: true },
      { input: "4 1\n1 2 2 3\n", output: "0\n", isSample: false },
      { input: "5 2\n1 2 2 2 4\n", output: "1\n", isSample: false },
      { input: "1 -5\n-5\n", output: "0\n", isSample: false },
      { input: "6 4\n1 2 3 5 6 7\n", output: "3\n", isSample: false },
    ],
  },
  {
    problem: {
      id: "code-island-count",
      title: "Count Islands",
      version: 1,
      difficulty: "medium",
      topic: "graphs",
      statement:
        "Given a grid of R rows and C columns containing '.' (water) and '#' (land), count the number of islands. An island is a maximal group of '#' cells connected horizontally or vertically (diagonals do not connect).",
      inputFormat: "The first line contains R and C. The next R lines each contain a string of C characters from '.' and '#'.",
      outputFormat: "Print one integer: the number of islands.",
      constraints: "1 <= R, C <= 300. Each cell is '.' or '#'.",
      timeLimitMs: 2000,
      memoryLimitMb: 256,
      starterCode: starterCode(),
      active: true,
    },
    tests: [
      { input: "3 3\n.#.\n###\n.#.\n", output: "1\n", isSample: true },
      { input: "3 3\n#.#\n...\n#.#\n", output: "4\n", isSample: true },
      { input: "1 1\n#\n", output: "1\n", isSample: false },
      { input: "2 2\n##\n##\n", output: "1\n", isSample: false },
      { input: "3 4\n####\n#..#\n####\n", output: "1\n", isSample: false },
      { input: "4 4\n#.#.\n.#.#\n#.#.\n.#.#\n", output: "8\n", isSample: false },
    ],
  },
  {
    problem: {
      id: "code-longest-unique",
      title: "Longest Unique Window",
      version: 1,
      difficulty: "medium",
      topic: "sliding-window",
      statement:
        "Given a non-empty lowercase string s, find the length of the longest substring that contains no repeated character.",
      inputFormat: "A single line containing s.",
      outputFormat: "Print one integer: the maximum length.",
      constraints: "1 <= |s| <= 200000. s contains only lowercase English letters.",
      timeLimitMs: 1000,
      memoryLimitMb: 256,
      starterCode: starterCode(),
      active: true,
    },
    tests: [
      { input: "abcabcbb\n", output: "3\n", isSample: true },
      { input: "bbbbb\n", output: "1\n", isSample: true },
      { input: "pwwkew\n", output: "3\n", isSample: false },
      { input: "abcdef\n", output: "6\n", isSample: false },
      { input: "abba\n", output: "2\n", isSample: false },
      { input: "dvdf\n", output: "3\n", isSample: false },
    ],
  },
  {
    problem: {
      id: "code-top-k-frequent",
      title: "Top K Frequent Values",
      version: 1,
      difficulty: "hard",
      topic: "heap",
      statement:
        "Given n integers and an integer k, print the k most frequent values. Sort them by frequency descending; when frequencies tie, put the smaller value first.",
      inputFormat: "The first line contains n and k. The second line contains n space-separated integers a[1..n].",
      outputFormat: "Print k space-separated integers in the required order.",
      constraints: "1 <= k <= number of distinct values <= n <= 200000. -10^9 <= a[i] <= 10^9.",
      timeLimitMs: 2000,
      memoryLimitMb: 256,
      starterCode: starterCode(),
      active: true,
    },
    tests: [
      { input: "6 2\n1 1 1 2 2 3\n", output: "1 2\n", isSample: true },
      { input: "5 3\n4 4 5 5 6\n", output: "4 5 6\n", isSample: true },
      { input: "7 3\n1 2 2 3 3 3 4\n", output: "3 2 1\n", isSample: false },
      { input: "4 2\n-1 -1 0 0\n", output: "-1 0\n", isSample: false },
      { input: "9 3\n9 9 8 8 8 7 7 6 6\n", output: "8 6 7\n", isSample: false },
      { input: "6 3\n2 2 1 1 3 3\n", output: "1 2 3\n", isSample: false },
    ],
  },
];

export function validateArenaCodeSeed(entries: readonly ArenaCodeSeedEntry[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const entry of entries) {
    const problem = entry.problem;
    const label = problem.id || "(missing id)";
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(problem.id)) {
      problems.push(`${label}: id must be a lowercase slug`);
    }
    if (ids.has(problem.id)) problems.push(`${label}: duplicate id`);
    ids.add(problem.id);
    if (!Number.isInteger(problem.version) || problem.version < 1) {
      problems.push(`${label}: version must be a positive integer`);
    }
    if (!GYM_DIFFICULTIES.includes(problem.difficulty)) {
      problems.push(`${label}: invalid difficulty`);
    }
    if (!problem.title.trim() || !problem.topic.trim()) {
      problems.push(`${label}: title and topic are required`);
    }
    if (!problem.statement.trim()) problems.push(`${label}: missing statement`);
    if (!problem.inputFormat.trim() || !problem.outputFormat.trim()) {
      problems.push(`${label}: missing input/output format`);
    }
    if (
      !Number.isInteger(problem.timeLimitMs) ||
      problem.timeLimitMs < 500 ||
      problem.timeLimitMs > 10_000
    ) {
      problems.push(`${label}: timeLimitMs must be 500-10000`);
    }
    if (
      !Number.isInteger(problem.memoryLimitMb) ||
      problem.memoryLimitMb < 64 ||
      problem.memoryLimitMb > 1024
    ) {
      problems.push(`${label}: memoryLimitMb must be 64-1024`);
    }
    for (const language of ARENA_CODE_LANGUAGES) {
      if (!isArenaCodeLanguage(language)) problems.push(`${label}: invalid language`);
      if (!problem.starterCode?.[language]?.trim()) {
        problems.push(`${label}: missing starter code for ${language}`);
      }
    }
    const sampleCount = entry.tests.filter((test) => test.isSample).length;
    const hiddenCount = entry.tests.filter((test) => !test.isSample).length;
    if (sampleCount < 2) problems.push(`${label}: needs at least 2 sample tests`);
    if (hiddenCount < 4) problems.push(`${label}: needs at least 4 hidden tests`);
    if (new Set(entry.tests.map((test) => test.input)).size !== entry.tests.length) {
      problems.push(`${label}: duplicate test inputs`);
    }
  }
  return problems;
}

export const ARENA_CODE_SEED_STATS = {
  total: ARENA_CODE_SEED.length,
  sampleTests: ARENA_CODE_SEED.reduce(
    (count, entry) => count + entry.tests.filter((test) => test.isSample).length,
    0
  ),
  hiddenTests: ARENA_CODE_SEED.reduce(
    (count, entry) => count + entry.tests.filter((test) => !test.isSample).length,
    0
  ),
};
