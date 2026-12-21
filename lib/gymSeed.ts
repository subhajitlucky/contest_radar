import {
  GYM_DIFFICULTIES,
  GYM_KINDS,
  GYM_LANGUAGES,
  GYM_RESPONSE_MODES,
  isGymDifficulty,
  isGymKind,
  isGymResponseMode,
  normalizeGymTextAnswer,
  type GymDifficulty,
  type GymExercise,
  type GymKind,
} from "./gym";

type SeedInput = Pick<
  GymExercise,
  | "id"
  | "title"
  | "kind"
  | "difficulty"
  | "topic"
  | "prompt"
  | "responseMode"
  | "hints"
  | "explanation"
  | "estimatedSeconds"
> & {
  code?: string | null;
  language?: GymExercise["language"];
  options?: string[];
  correctOption?: number | null;
  acceptedAnswers?: string[];
};

function ex(input: SeedInput): GymExercise {
  return {
    id: input.id,
    title: input.title,
    version: 1,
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
    hints: input.hints,
    explanation: input.explanation,
    estimatedSeconds: input.estimatedSeconds,
    active: true,
  };
}

/**
 * 48 original ContestRadar exercises. No third-party problem statements,
 * no external links, no user code execution required. Every answer can be
 * verified deterministically from the prompt/snippet.
 */
export const GYM_SEED_EXERCISES: GymExercise[] = [
  // ---------------------------------------------------------------- Beginner (12)
  ex({
    id: "beginner-floor-mod",
    title: "Floor division and remainder",
    kind: "predict",
    difficulty: "beginner",
    topic: "math",
    prompt: "What does this Python snippet print?",
    code: "print(7 // 2 + 7 % 2)",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["4"],
    hints: ["`//` is floor division.", "`%` is the remainder after division."],
    explanation: "7 // 2 is 3 and 7 % 2 is 1, so 3 + 1 = 4.",
    estimatedSeconds: 45,
  }),
  ex({
    id: "beginner-last-element",
    title: "Last element times two",
    kind: "predict",
    difficulty: "beginner",
    topic: "arrays",
    prompt: "What is the output of this Python code?",
    code: "nums = [1, 2, 3]\nprint(nums[-1] * 2)",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["6"],
    hints: ["Negative indexes count from the end in Python.", "Which value is nums[-1]?"],
    explanation: "nums[-1] is the last element, 3, and 3 * 2 = 6.",
    estimatedSeconds: 45,
  }),
  ex({
    id: "beginner-string-repeat",
    title: "String repetition",
    kind: "predict",
    difficulty: "beginner",
    topic: "strings",
    prompt: "What does this Python expression produce?",
    code: 'print("ab" * 3)',
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["ababab"],
    hints: ["Multiplication of a string repeats it.", "`ab` appears three times."],
    explanation: "Repeating `ab` three times produces `ababab`.",
    estimatedSeconds: 45,
  }),
  ex({
    id: "beginner-off-by-one-loop",
    title: "Fix the off-by-one loop",
    kind: "fix",
    difficulty: "beginner",
    topic: "arrays",
    prompt:
      "This loop should visit every element of an array of length `n` exactly once. Which change fixes the bug?",
    code: "int sum = 0;\nfor (int i = 0; i <= n; i++) {\n  sum += a[i];\n}",
    language: "cpp",
    responseMode: "choice",
    options: [
      "Change `i = 0` to `i = 1`",
      "Change `i <= n` to `i < n`",
      "Change `i++` to `++i`",
      "Change `sum = 0` to `sum = a[0]`",
    ],
    correctOption: 1,
    hints: ["Valid array indices are 0 through n - 1.", "What value of i currently runs after n - 1?"],
    explanation: "With `i <= n`, the loop reads `a[n]`, which is out of bounds. `i < n` visits 0..n-1.",
    estimatedSeconds: 60,
  }),
  ex({
    id: "beginner-mid-overflow",
    title: "Binary search midpoint overflow",
    kind: "edge",
    difficulty: "beginner",
    topic: "binary-search",
    prompt:
      "On a 32-bit signed `int` platform, which pair can overflow inside `int mid = (lo + hi) / 2;`?",
    code: "int mid = (lo + hi) / 2;",
    language: "cpp",
    responseMode: "choice",
    options: [
      "lo = 0, hi = 10",
      "lo = 1, hi = 2",
      "lo = 1_500_000_000, hi = 2_000_000_000",
      "lo = 0, hi = 1_000",
    ],
    correctOption: 2,
    hints: [
      "The int maximum is a bit above 2 billion.",
      "Add the two values before dividing; which sum exceeds the 32-bit limit?",
    ],
    explanation:
      "1,500,000,000 + 2,000,000,000 = 3,500,000,000, which overflows a 32-bit signed int. Prefer `lo + (hi - lo) / 2`.",
    estimatedSeconds: 60,
  }),
  ex({
    id: "beginner-self-add",
    title: "Assign and add",
    kind: "predict",
    difficulty: "beginner",
    topic: "fundamentals",
    prompt: "What does this Python snippet print?",
    code: "x = 5\nx += x\nprint(x)",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["10"],
    hints: ["`x += x` means `x = x + x`.", "Evaluate the right-hand side using the old x first."],
    explanation: "x becomes 5 + 5 = 10.",
    estimatedSeconds: 40,
  }),
  ex({
    id: "beginner-truthy-zero",
    title: "Truthiness of zero",
    kind: "predict",
    difficulty: "beginner",
    topic: "fundamentals",
    prompt: "What does this Python snippet print?",
    code: 'print("yes" if 0 else "no")',
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["no"],
    hints: ["Zero is falsy in Python.", "The conditional picks the else branch."],
    explanation: "0 is falsy, so the expression evaluates to `no`.",
    estimatedSeconds: 40,
  }),
  ex({
    id: "beginner-even-bug",
    title: "Spot the parity bug",
    kind: "debug",
    difficulty: "beginner",
    topic: "math",
    prompt:
      "This function should return True for even numbers and False for odd numbers. Which line contains the bug?",
    code: "def is_even(n):\n    if n % 2 == 1:\n        return True\n    return False",
    language: "python",
    responseMode: "choice",
    options: [
      "Line 1: def is_even(n):",
      "Line 2: if n % 2 == 1:",
      "Line 3: return True",
      "Line 4: return False",
    ],
    correctOption: 1,
    hints: ["Even numbers have remainder 0 when divided by 2.", "The condition checks for remainder 1."],
    explanation: "`n % 2 == 1` is true for odd numbers. It should check `n % 2 == 0` for even numbers.",
    estimatedSeconds: 60,
  }),
  ex({
    id: "beginner-nested-loop-complexity",
    title: "Nested triangle loop complexity",
    kind: "complexity",
    difficulty: "beginner",
    topic: "fundamentals",
    prompt: "What is the time complexity of this Python loop in terms of `n`?",
    code: "total = 0\nfor i in range(n):\n    for j in range(i):\n        total += 1",
    language: "python",
    responseMode: "choice",
    options: ["O(1)", "O(log n)", "O(n)", "O(n^2)"],
    correctOption: 3,
    hints: ["The outer loop runs n times.", "The inner loop runs up to i times; sum 0 + 1 + ... + (n - 1)."],
    explanation: "The inner work is 0 + 1 + ... + (n - 1) = n(n - 1)/2, which is O(n^2).",
    estimatedSeconds: 60,
  }),
  ex({
    id: "beginner-range-list",
    title: "Printing a range list",
    kind: "predict",
    difficulty: "beginner",
    topic: "fundamentals",
    prompt: "What does this Python snippet print?",
    code: "print(list(range(3)))",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["[0, 1, 2]", "[0,1,2]"],
    hints: ["range(3) starts at 0.", "The stop value 3 is excluded."],
    explanation: "range(3) yields 0, 1, 2, so list(range(3)) prints `[0, 1, 2]`.",
    estimatedSeconds: 40,
  }),
  ex({
    id: "beginner-sum-loop-bug",
    title: "Array sum loop bug",
    kind: "debug",
    difficulty: "beginner",
    topic: "arrays",
    prompt:
      "This function should return the sum of the first `n` elements of `a`. Which option describes the bug?",
    code: "int sum = 0;\nfor (int i = 0; i <= n; ++i) {\n  sum += a[i];\n}\nreturn sum;",
    language: "cpp",
    responseMode: "choice",
    options: [
      "The loop should start at i = 1",
      "The condition should be i < n",
      "sum should start at 1",
      "There is no bug",
    ],
    correctOption: 1,
    hints: ["The valid indices for n elements are 0 through n - 1.", "The extra iteration reads a[n]."],
    explanation: "`i <= n` runs one extra time and reads `a[n]`, outside the first n elements. Use `i < n`.",
    estimatedSeconds: 60,
  }),
  ex({
    id: "beginner-negative-index",
    title: "Negative index result",
    kind: "edge",
    difficulty: "beginner",
    topic: "arrays",
    prompt: "In Python, what does `a[-1]` evaluate to when `a = [4, 8, 15]`?",
    code: "a = [4, 8, 15]\nprint(a[-1])",
    language: "python",
    responseMode: "choice",
    options: ["4", "8", "15", "IndexError"],
    correctOption: 2,
    hints: ["Python allows negative indexing from the end.", "-1 refers to the last item."],
    explanation: "`a[-1]` is the last item, 15.",
    estimatedSeconds: 40,
  }),

  // ---------------------------------------------------------------- Easy (12)
  ex({
    id: "easy-prefix-sum",
    title: "Prefix sum value",
    kind: "predict",
    difficulty: "easy",
    topic: "prefix-sums",
    prompt: "What does this Python code print?",
    code: "arr = [1, 2, 3, 4]\npref = [0]\nfor value in arr:\n    pref.append(pref[-1] + value)\nprint(pref[3])",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["6"],
    hints: ["pref starts with 0 and appends each running sum.", "Compute pref[0..3] before indexing."],
    explanation: "pref is [0, 1, 3, 6, 10], so pref[3] = 6.",
    estimatedSeconds: 60,
  }),
  ex({
    id: "easy-reverse-string",
    title: "Reverse a palindrome",
    kind: "predict",
    difficulty: "easy",
    topic: "strings",
    prompt: "What does this Python snippet print?",
    code: 'print("radar"[::-1])',
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["radar"],
    hints: ["The slice [::-1] reverses a string.", "radar is a palindrome."],
    explanation: "Reversing `radar` gives `radar`.",
    estimatedSeconds: 40,
  }),
  ex({
    id: "easy-range-sum",
    title: "Range loop sum",
    kind: "predict",
    difficulty: "easy",
    topic: "math",
    prompt: "What does this Python snippet print?",
    code: "x = 0\nfor i in range(1, 5):\n    x += i\nprint(x)",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["10"],
    hints: ["range(1, 5) includes 1 through 4.", "Add the four values."],
    explanation: "1 + 2 + 3 + 4 = 10.",
    estimatedSeconds: 45,
  }),
  ex({
    id: "easy-counter-frequency",
    title: "Counter frequency",
    kind: "predict",
    difficulty: "easy",
    topic: "strings",
    prompt: "What does this Python snippet print?",
    code: 'from collections import Counter\nc = Counter("aab")\nprint(c["a"])',
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["2"],
    hints: ["Counter stores how many times each character appears.", "Count the letter a in aab."],
    explanation: "The letter `a` appears 2 times.",
    estimatedSeconds: 45,
  }),
  ex({
    id: "easy-left-shift",
    title: "Left shift value",
    kind: "predict",
    difficulty: "easy",
    topic: "bit-manipulation",
    prompt: "What does this Python snippet print?",
    code: "print(1 << 4)",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["16"],
    hints: ["Shifting left by k multiplies by 2^k.", "1 * 2^4 = ?"],
    explanation: "1 << 4 is 1 * 2^4 = 16.",
    estimatedSeconds: 45,
  }),
  ex({
    id: "easy-floor-negative",
    title: "Floor division with negatives",
    kind: "predict",
    difficulty: "easy",
    topic: "math",
    prompt: "What does this Python snippet print?",
    code: "print(-7 // 2)",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["-4"],
    hints: ["Python floor division rounds toward negative infinity.", "-7 / 2 is -3.5."],
    explanation: "Floor division rounds -3.5 down to -4.",
    estimatedSeconds: 60,
  }),
  ex({
    id: "easy-lower-bound-fix",
    title: "Fix the lower-bound loop",
    kind: "fix",
    difficulty: "easy",
    topic: "binary-search",
    prompt: "This binary search can loop forever. Which change fixes it?",
    code: "def lower_bound(a, target):\n    lo, hi = 0, len(a)\n    while lo < hi:\n        mid = (lo + hi) // 2\n        if a[mid] < target:\n            lo = mid\n        else:\n            hi = mid\n    return lo",
    language: "python",
    responseMode: "choice",
    options: [
      "Change `lo = mid` to `lo = mid + 1`",
      "Change `hi = mid` to `hi = mid + 1`",
      "Change `mid = (lo + hi) // 2` to `mid = lo`",
      "Change `while lo < hi` to `while lo <= hi`",
    ],
    correctOption: 0,
    hints: [
      "When a[mid] < target, mid is known to be too small.",
      "Staying at mid repeats the same midpoint forever when hi = lo + 1.",
    ],
    explanation:
      "`mid` cannot be the answer when a[mid] < target, so the search must advance to `mid + 1`. `lo = mid` stalls when hi = lo + 1.",
    estimatedSeconds: 90,
  }),
  ex({
    id: "easy-halving-complexity",
    title: "Halving loop complexity",
    kind: "complexity",
    difficulty: "easy",
    topic: "fundamentals",
    prompt: "What is the time complexity of this loop in terms of `n`?",
    code: "while n > 1:\n    n //= 2",
    language: "python",
    responseMode: "choice",
    options: ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
    correctOption: 1,
    hints: ["Each iteration roughly halves n.", "How many times can you halve n before reaching 1?"],
    explanation: "Halving n each step reaches 1 in about log2(n) iterations, so O(log n).",
    estimatedSeconds: 45,
  }),
  ex({
    id: "easy-array-out-of-bounds",
    title: "Loop reading past the array",
    kind: "edge",
    difficulty: "easy",
    topic: "arrays",
    prompt: "Which statement about this C++ loop is correct?",
    code: "int n = 3;\nint a[3] = {1, 2, 3};\nint sum = 0;\nfor (int i = 0; i <= n; i++) sum += a[i];",
    language: "cpp",
    responseMode: "choice",
    options: [
      "It is safe because i <= n includes every element",
      "It reads a[3], which is outside the array",
      "It only fails when n = 0",
      "It only fails if the array is sorted",
    ],
    correctOption: 1,
    hints: ["An array of size 3 has indices 0, 1, and 2.", "When i reaches 3, i <= n is still true."],
    explanation: "The loop runs for i = 0, 1, 2, 3 and reads a[3], which is out of bounds.",
    estimatedSeconds: 60,
  }),
  ex({
    id: "easy-string-slice",
    title: "String slice",
    kind: "predict",
    difficulty: "easy",
    topic: "strings",
    prompt: "What does this Python snippet print?",
    code: 's = "code"\nprint(s[1:3])',
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["od"],
    hints: ["Slices include the start index and exclude the end index.", "Take characters at indices 1 and 2."],
    explanation: "s[1] is `o` and s[2] is `d`, so the slice is `od`.",
    estimatedSeconds: 45,
  }),
  ex({
    id: "easy-sorted-list",
    title: "Sorted list output",
    kind: "predict",
    difficulty: "easy",
    topic: "sorting",
    prompt: "What does this Python snippet print?",
    code: "a = [3, 1, 2]\nprint(sorted(a))",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["[1, 2, 3]", "[1,2,3]"],
    hints: ["sorted returns a new ascending list.", "Arrange 1, 2, 3 in order."],
    explanation: "sorted([3, 1, 2]) returns `[1, 2, 3]`.",
    estimatedSeconds: 40,
  }),
  ex({
    id: "easy-pairs-complexity",
    title: "All pairs complexity",
    kind: "complexity",
    difficulty: "easy",
    topic: "sorting",
    prompt:
      "What is the time complexity of visiting every pair `(i, j)` with `0 <= i < j < n`?",
    code: "for i in range(n):\n    for j in range(i + 1, n):\n        check(a[i], a[j])",
    language: "python",
    responseMode: "choice",
    options: ["O(n)", "O(n log n)", "O(n^2)", "O(2^n)"],
    correctOption: 2,
    hints: ["There are about n/2 choices for i.", "Each i pairs with roughly n - i values of j."],
    explanation: "The number of pairs is n(n - 1)/2, so the complexity is O(n^2).",
    estimatedSeconds: 45,
  }),

  // ---------------------------------------------------------------- Medium (12)
  ex({
    id: "medium-factorial-recursion",
    title: "Recursive factorial",
    kind: "predict",
    difficulty: "medium",
    topic: "recursion",
    prompt: "What does this Python snippet print?",
    code: "def f(n):\n    return 1 if n <= 1 else n * f(n - 1)\nprint(f(4))",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["24"],
    hints: ["The base case returns 1.", "Expand f(4) = 4 * f(3)."],
    explanation: "f(4) = 4 * 3 * 2 * 1 = 24.",
    estimatedSeconds: 60,
  }),
  ex({
    id: "medium-xor-cancel",
    title: "XOR cancel",
    kind: "predict",
    difficulty: "medium",
    topic: "bit-manipulation",
    prompt: "What does this Python snippet print?",
    code: "x = 0\nfor v in [4, 1, 5]:\n    x ^= v\nprint(x)",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["0"],
    hints: ["XOR is associative and a ^ a = 0.", "4 ^ 1 = 5; now XOR that with 5."],
    explanation: "4 ^ 1 = 5, then 5 ^ 5 = 0.",
    estimatedSeconds: 60,
  }),
  ex({
    id: "medium-knapsack-direction",
    title: "0/1 knapsack loop direction",
    kind: "edge",
    difficulty: "medium",
    topic: "dp",
    prompt:
      "In a 1D 0/1 knapsack DP (`dp[c]` = best value for capacity `c`), which inner loop prevents using the same item more than once?",
    code: "for weight, value in items:\n    for capacity in ???:\n        dp[capacity] = max(dp[capacity], dp[capacity - weight] + value)",
    language: "python",
    responseMode: "choice",
    options: [
      "for capacity in range(W, weight - 1, -1)",
      "for capacity in range(weight, W + 1)",
      "Either direction is always safe",
      "Sort items by value first",
    ],
    correctOption: 0,
    hints: [
      "Descending order keeps `dp[capacity - weight]` from the previous item layer.",
      "Ascending order can reuse the current item multiple times.",
    ],
    explanation:
      "Iterating capacity downward ensures `dp[capacity - weight]` still represents a state before the current item, so each item is used at most once.",
    estimatedSeconds: 90,
  }),
  ex({
    id: "medium-lis-binary-search-fix",
    title: "Fix the LIS binary search",
    kind: "fix",
    difficulty: "medium",
    topic: "binary-search",
    prompt:
      "This function should compute the length of the longest strictly increasing subsequence, but the binary search update is reversed. Which change fixes it?",
    code: "def lis(a):\n    tails = []\n    for x in a:\n        lo, hi = 0, len(tails)\n        while lo < hi:\n            mid = (lo + hi) // 2\n            if tails[mid] < x:\n                hi = mid\n            else:\n                lo = mid + 1\n        if lo == len(tails):\n            tails.append(x)\n        else:\n            tails[lo] = x\n    return len(tails)",
    language: "python",
    responseMode: "choice",
    options: [
      "Swap the assignments so `< x` sets `lo = mid + 1` and the else sets `hi = mid`",
      "Change `tails[mid] < x` to `tails[mid] > x` only",
      "Return `len(tails) - 1`",
      "Append every x to tails",
    ],
    correctOption: 0,
    hints: [
      "We want the first index where tails[index] >= x (lower_bound).",
      "If tails[mid] < x, the answer is to the right of mid.",
    ],
    explanation:
      "For lower_bound, when tails[mid] < x the left boundary must move to mid + 1; otherwise the right boundary moves to mid. The branches are swapped in the buggy code.",
    estimatedSeconds: 120,
  }),
  ex({
    id: "medium-dijkstra-heap-complexity",
    title: "Dijkstra with a binary heap",
    kind: "complexity",
    difficulty: "medium",
    topic: "graphs",
    prompt:
      "What is the time complexity of Dijkstra's algorithm using a binary heap on a graph with V vertices and E edges?",
    code: "Standard lazy Dijkstra: pop min from heap, relax outgoing edges, push improved distances.",
    language: "text",
    responseMode: "choice",
    options: ["O(V^2)", "O((V + E) log V)", "O(V log E)", "O(E^2)"],
    correctOption: 1,
    hints: [
      "Each edge causes at most one successful relaxation push.",
      "Heap operations cost O(log(size)) and there are O(V + E) of them.",
    ],
    explanation:
      "There are O(V + E) heap pushes/pops and each costs O(log V), giving O((V + E) log V) with a binary heap.",
    estimatedSeconds: 75,
  }),
  ex({
    id: "medium-bfs-mark-on-enqueue",
    title: "BFS visited timing",
    kind: "edge",
    difficulty: "medium",
    topic: "graphs",
    prompt:
      "Why is it better to mark a node visited when it is enqueued in BFS rather than when it is popped?",
    code: "queue = deque([start])\nvisited = {start}\n# Mark neighbors visited before pushing them.",
    language: "python",
    responseMode: "choice",
    options: [
      "A node can otherwise be enqueued multiple times before its first pop",
      "BFS would become depth-first search",
      "It changes shortest paths into longest paths",
      "It prevents remembering distances",
    ],
    correctOption: 0,
    hints: ["Several neighbors can point to the same unvisited node.", "If you wait until pop, every path to that node may enqueue it."],
    explanation:
      "Without marking on enqueue, the same node can be pushed by multiple frontier nodes before it is popped, doing duplicate work. Distances are still discovered at enqueue time.",
    estimatedSeconds: 75,
  }),
  ex({
    id: "medium-halving-recursion",
    title: "Recursive halving calls",
    kind: "predict",
    difficulty: "medium",
    topic: "recursion",
    prompt: "What does this Python snippet print?",
    code: "def f(n):\n    return 0 if n == 0 else 1 + f(n // 2)\nprint(f(13))",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["4"],
    hints: ["Trace 13 -> 6 -> 3 -> 1 -> 0.", "Count how many recursive calls return 1 before reaching 0."],
    explanation: "f(13) = 1 + f(6) = 2 + f(3) = 3 + f(1) = 4 + f(0) = 4.",
    estimatedSeconds: 60,
  }),
  ex({
    id: "medium-even-square-sum",
    title: "Filtered comprehension",
    kind: "predict",
    difficulty: "medium",
    topic: "arrays",
    prompt: "What does this Python snippet print?",
    code: "a = [1, 2, 3, 4]\nb = [x * x for x in a if x % 2 == 0]\nprint(sum(b))",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["20"],
    hints: ["Keep only even values from a.", "2 squared is 4 and 4 squared is 16."],
    explanation: "b is [4, 16], whose sum is 20.",
    estimatedSeconds: 60,
  }),
  ex({
    id: "medium-interval-greedy",
    title: "Interval scheduling count",
    kind: "predict",
    difficulty: "medium",
    topic: "greedy",
    prompt: "What does this Python snippet print?",
    code: "intervals = [(1, 3), (2, 4), (3, 5), (6, 7)]\nintervals.sort(key=lambda x: x[1])\ncount, end = 0, -10**9\nfor s, e in intervals:\n    if s >= end:\n        count += 1\n        end = e\nprint(count)",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["3"],
    hints: ["Greedily keep every interval that starts at or after the last chosen end.", "After (1,3), (3,5) is compatible, then (6,7)."],
    explanation: "The greedy choice selects (1,3), (3,5), and (6,7) for a count of 3.",
    estimatedSeconds: 90,
  }),
  ex({
    id: "medium-two-pointer-fix",
    title: "Fix the two-pointer pair search",
    kind: "fix",
    difficulty: "medium",
    topic: "two-pointers",
    prompt:
      "This function should return True when a sorted array has two distinct indices summing to `target`. Which change fixes it?",
    code: "def has_pair(a, target):\n    i, j = 0, len(a) - 1\n    while i < j:\n        s = a[i] + a[j]\n        if s == target:\n            return True\n        elif s < target:\n            j -= 1\n        else:\n            i += 1\n    return False",
    language: "python",
    responseMode: "choice",
    options: [
      "Swap `j -= 1` and `i += 1`",
      "Start with `j = len(a)`",
      "Change `while i < j` to `while i <= j`",
      "Return False whenever s != target",
    ],
    correctOption: 0,
    hints: [
      "If the sum is too small, we need a larger value.",
      "Moving i right increases the sum; moving j left decreases it.",
    ],
    explanation:
      "For a sorted array, when s < target we must increase the sum by moving i right; when s > target we reduce it by moving j left. The branches are swapped.",
    estimatedSeconds: 90,
  }),
  ex({
    id: "medium-merge-sort-complexity",
    title: "Merge sort recurrence",
    kind: "complexity",
    difficulty: "medium",
    topic: "sorting",
    prompt:
      "Merge sort follows the recurrence `T(n) = 2T(n/2) + O(n)`. What is its time complexity?",
    code: "T(n) = 2 * T(n / 2) + O(n)",
    language: "text",
    responseMode: "choice",
    options: ["O(n)", "O(n log n)", "O(n^2)", "O(log n)"],
    correctOption: 1,
    hints: ["There are log n levels of recursion.", "Each level does O(n) merging work."],
    explanation: "With log n levels and O(n) work per level, merge sort is O(n log n).",
    estimatedSeconds: 60,
  }),
  ex({
    id: "medium-dp-base-case",
    title: "Climbing stairs base case",
    kind: "edge",
    difficulty: "medium",
    topic: "dp",
    prompt:
      "A DP counts ways to climb `n` stairs using steps of 1 or 2, with `dp[0] = 1`. Which initialization correctly handles `n = 1` when the recurrence is `dp[i] = dp[i-1] + dp[i-2]`?",
    code: "dp = [0] * (n + 1)\ndp[0] = 1\nif n >= 1:\n    dp[1] = ???",
    language: "python",
    responseMode: "choice",
    options: ["1", "0", "2", "n"],
    correctOption: 0,
    hints: ["There is exactly one way to climb 1 stair: a single step of size 1.", "dp[1] = dp[0] + dp[-1] is not a valid recurrence; set the base explicitly."],
    explanation: "There is one way to climb one stair, so dp[1] = 1. Then dp[2] = 1 + 1 = 2 and so on.",
    estimatedSeconds: 60,
  }),

  // ---------------------------------------------------------------- Hard (9)
  ex({
    id: "hard-mutable-default-arg",
    title: "Mutable default argument",
    kind: "predict",
    difficulty: "hard",
    topic: "fundamentals",
    prompt: "What does this Python snippet print?",
    code: "def add(x, acc=[]):\n    acc.append(x)\n    return acc\n\nadd(1)\nprint(add(2))",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["[1, 2]", "[1,2]"],
    hints: ["Default arguments are evaluated once when the function is defined.", "Both calls share the same list object."],
    explanation:
      "The default list is created once. `add(1)` appends 1, then `add(2)` appends 2 to the same list, returning `[1, 2]`.",
    estimatedSeconds: 90,
  }),
  ex({
    id: "hard-lis-tails-output",
    title: "LIS tails array",
    kind: "predict",
    difficulty: "hard",
    topic: "binary-search",
    prompt: "What does this Python snippet print?",
    code: "from bisect import bisect_left\ntails = []\nfor x in [3, 1, 2, 5, 4]:\n    i = bisect_left(tails, x)\n    if i == len(tails):\n        tails.append(x)\n    else:\n        tails[i] = x\nprint(tails)",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["[1, 2, 4]", "[1,2,4]"],
    hints: ["`bisect_left` finds the first position with value >= x.", "Trace the array after each of 3, 1, 2, 5, 4."],
    explanation:
      "The tails array evolves as [3] -> [1] -> [1, 2] -> [1, 2, 5] -> [1, 2, 4]. It stores the smallest tail for each LIS length.",
    estimatedSeconds: 90,
  }),
  ex({
    id: "hard-bit-trick-count",
    title: "Bit trick count",
    kind: "predict",
    difficulty: "hard",
    topic: "bit-manipulation",
    prompt: "What does this Python snippet print?",
    code: "x = 0\nfor i in range(8):\n    if i & (i - 1):\n        x += 1\nprint(x)",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["4"],
    hints: ["`i & (i - 1)` is 0 exactly for powers of two and zero.", "In 0..7, which numbers are not powers of two or zero?"],
    explanation:
      "i & (i - 1) is 0 for 0, 1, 2, 4. The non-zero cases in 0..7 are 3, 5, 6, 7 — four values — so x = 4.",
    estimatedSeconds: 90,
  }),
  ex({
    id: "hard-modular-multiply",
    title: "Safe modular multiplication",
    kind: "edge",
    difficulty: "hard",
    topic: "math",
    prompt:
      "In C++, `a` and `b` are 64-bit integers up to 10^18. Which expression safely computes `(a * b) % MOD` without overflow?",
    code: "const long long MOD = 1000000007;\nlong long a, b;\nlong long result = ???;",
    language: "cpp",
    responseMode: "choice",
    options: [
      "(a * b) % MOD",
      "(long long)((a * b) % MOD)",
      "(__int128)(a % MOD) * (b % MOD) % MOD",
      "(a % MOD) * (b % MOD)",
    ],
    correctOption: 2,
    hints: [
      "a * b can reach about 10^36, far beyond a 64-bit integer.",
      "Reduce each factor first, then use a 128-bit intermediate product.",
    ],
    explanation:
      "Reducing a and b modulo MOD keeps each factor below 1e9+7, and casting to __int128 before multiplying avoids overflow while computing the product. Plain long long multiplication of the reduced values (~1e18) would fit, but the cast is the robust general pattern; multiplying unreduced 10^18 values in long long would overflow.",
    estimatedSeconds: 120,
  }),
  ex({
    id: "hard-next-greater-stack-fix",
    title: "Fix next greater element with duplicates",
    kind: "fix",
    difficulty: "hard",
    topic: "data-structures",
    prompt:
      "This monotonic-stack function should return the next strictly greater element to the right, or -1 if none exists. With duplicate values it returns an equal value as if it were greater. Which change fixes it?",
    code: "def next_greater(a):\n    res = [-1] * len(a)\n    stack = []\n    for i, x in enumerate(a):\n        while stack and a[stack[-1]] <= x:\n            res[stack.pop()] = x\n        stack.append(i)\n    return res",
    language: "python",
    responseMode: "choice",
    options: [
      "Change `a[stack[-1]] <= x` to `a[stack[-1]] < x`",
      "Change `a[stack[-1]] <= x` to `a[stack[-1]] >= x`",
      "Initialize `res` with zeros instead of -1",
      "Iterate over the array in reverse",
    ],
    correctOption: 0,
    hints: [
      "We want to pop an index only when the current value is strictly greater than its value.",
      "With `<=`, equal values are treated as the next greater element.",
    ],
    explanation:
      "Changing the condition to `<` keeps equal values on the stack so they are not resolved by an equal element. Only strictly larger values pop earlier indices.",
    estimatedSeconds: 120,
  }),
  ex({
    id: "hard-grid-path-dp",
    title: "Grid path count",
    kind: "predict",
    difficulty: "hard",
    topic: "dp",
    prompt: "What does this Python snippet print?",
    code: "dp = [[0] * 3 for _ in range(3)]\nfor r in range(3):\n    for c in range(3):\n        if r == 0 and c == 0:\n            dp[r][c] = 1\n        else:\n            dp[r][c] = (dp[r - 1][c] if r else 0) + (dp[r][c - 1] if c else 0)\nprint(dp[2][2])",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["6"],
    hints: ["This counts monotone lattice paths from (0,0) to (r,c).", "The 3x3 DP table is 1 1 1 / 1 2 3 / 1 3 6."],
    explanation: "dp[2][2] = dp[1][2] + dp[2][1] = 3 + 3 = 6.",
    estimatedSeconds: 90,
  }),
  ex({
    id: "hard-fenwick-range-sum",
    title: "Fenwick tree range sum",
    kind: "predict",
    difficulty: "hard",
    topic: "data-structures",
    prompt: "What does this Python snippet print?",
    code: "bit = [0] * 8\n\ndef add(i, v):\n    while i < len(bit):\n        bit[i] += v\n        i += i & -i\n\ndef query(i):\n    s = 0\n    while i > 0:\n        s += bit[i]\n        i -= i & -i\n    return s\n\nfor idx, val in [(1, 5), (2, 3), (3, 4)]:\n    add(idx, val)\nprint(query(3) - query(1))",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["7"],
    hints: [
      "add(i, v) updates the 1-indexed Fenwick tree.",
      "query(i) returns the prefix sum of positions 1 through i.",
    ],
    explanation:
      "query(3) = 5 + 3 + 4 = 12 and query(1) = 5, so the sum over indices 2..3 is 12 - 5 = 7.",
    estimatedSeconds: 120,
  }),
  ex({
    id: "hard-negative-edge-dijkstra",
    title: "Dijkstra limitation",
    kind: "edge",
    difficulty: "hard",
    topic: "graphs",
    prompt: "Which graph property breaks Dijkstra's algorithm even when implemented with a priority queue?",
    code: "Dijkstra assumes each settled vertex's distance is final.",
    language: "text",
    responseMode: "choice",
    options: [
      "A cycle with positive weights",
      "A negative edge weight",
      "Vertices numbered starting from 1",
      "Two parallel edges with equal weights",
    ],
    correctOption: 1,
    hints: [
      "Dijkstra settles the closest unsettled vertex greedily.",
      "A later path through a negative edge could make a settled distance smaller.",
    ],
    explanation:
      "A negative edge can improve a vertex after it has already been settled, so Dijkstra's greedy finality argument fails. Use Bellman-Ford/SPFA for negative edges.",
    estimatedSeconds: 75,
  }),
  ex({
    id: "hard-kosaraju-complexity",
    title: "Kosaraju SCC complexity",
    kind: "complexity",
    difficulty: "hard",
    topic: "graphs",
    prompt:
      "What is the time complexity of Kosaraju's strongly connected components algorithm on a graph with n vertices and m edges?",
    code: "Two DFS passes over the graph and its transpose, plus finishing order.",
    language: "text",
    responseMode: "choice",
    options: ["O(n + m)", "O(n log n)", "O(n * m)", "O(2^n)"],
    correctOption: 0,
    hints: [
      "Each pass visits every vertex and every edge a constant number of times.",
      "Sorting by finish time is avoided by ordering on DFS exit.",
    ],
    explanation:
      "Kosaraju's algorithm performs two linear graph traversals, so it is O(n + m) with adjacency lists.",
    estimatedSeconds: 75,
  }),

  // ---------------------------------------------------------------- Elite (3)
  ex({
    id: "elite-modular-exponentiation",
    title: "Binary modular exponentiation",
    kind: "predict",
    difficulty: "elite",
    topic: "math",
    prompt: "What does this Python snippet print?",
    code: "def mod_pow(a, e, m):\n    r = 1\n    while e:\n        if e & 1:\n            r = (r * a) % m\n        a = (a * a) % m\n        e >>= 1\n    return r\nprint(mod_pow(2, 10, 1000))",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["24"],
    hints: [
      "This computes 2^10 mod 1000 by repeated squaring.",
      "2^10 = 1024; reduce modulo 1000.",
    ],
    explanation: "2^10 = 1024, and 1024 % 1000 = 24.",
    estimatedSeconds: 90,
  }),
  ex({
    id: "elite-dsu-size-fix",
    title: "Fix union-by-size",
    kind: "fix",
    difficulty: "elite",
    topic: "data-structures",
    prompt:
      "This disjoint-set union should keep trees shallow by merging the smaller set into the larger one. Which change fixes the size bookkeeping?",
    code: "parent = list(range(n))\nsize = [1] * n\n\ndef find(x):\n    while parent[x] != x:\n        x = parent[x]\n    return x\n\ndef union(a, b):\n    ra, rb = find(a), find(b)\n    if ra == rb:\n        return\n    if size[ra] < size[rb]:\n        ra, rb = rb, ra\n    parent[rb] = ra\n    size[ra] += 1",
    language: "python",
    responseMode: "choice",
    options: [
      "Change `size[ra] += 1` to `size[ra] += size[rb]`",
      "Swap the comparison so the smaller root becomes ra",
      "Always set parent[ra] = rb",
      "Remove the `ra == rb` check",
    ],
    correctOption: 0,
    hints: [
      "When rb is attached under ra, the new component size is the sum of both sizes.",
      "Adding 1 forgets how many nodes rb's tree already contains.",
    ],
    explanation:
      "Attaching rb's tree under ra merges both components, so size[ra] must increase by size[rb], not by 1. Otherwise future unions make the wrong choice.",
    estimatedSeconds: 120,
  }),
  ex({
    id: "elite-nim-move-sum",
    title: "Nim winning move",
    kind: "predict",
    difficulty: "elite",
    topic: "math",
    prompt: "What does this Python snippet print?",
    code: "piles = [3, 4, 5]\nxor_sum = 0\nfor p in piles:\n    xor_sum ^= p\npiles[0] ^= xor_sum\nprint(sum(piles))",
    language: "python",
    responseMode: "text",
    acceptedAnswers: ["10"],
    hints: [
      "Compute the nim-sum 3 ^ 4 ^ 5 first.",
      "XORing pile 0 with the nim-sum makes the total XOR zero; then sum the piles.",
    ],
    explanation:
      "3 ^ 4 ^ 5 = 2. Updating piles[0] = 3 ^ 2 = 1 gives [1, 4, 5], whose XOR is 0. The sum is 1 + 4 + 5 = 10.",
    estimatedSeconds: 90,
  }),
];

export function validateGymSeed(exercises: readonly GymExercise[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const exercise of exercises) {
    const label = exercise.id || "(missing id)";
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(exercise.id)) {
      problems.push(`${label}: id must be a lowercase slug`);
    }
    if (ids.has(exercise.id)) problems.push(`${label}: duplicate id`);
    ids.add(exercise.id);
    if (!Number.isInteger(exercise.version) || exercise.version < 1) {
      problems.push(`${label}: version must be a positive integer`);
    }
    if (!isGymKind(exercise.kind)) problems.push(`${label}: invalid kind`);
    if (!isGymDifficulty(exercise.difficulty)) problems.push(`${label}: invalid difficulty`);
    if (!isGymResponseMode(exercise.responseMode)) {
      problems.push(`${label}: invalid responseMode`);
    }
    if (!GYM_KINDS.includes(exercise.kind as GymKind)) problems.push(`${label}: unknown kind`);
    if (!GYM_DIFFICULTIES.includes(exercise.difficulty as GymDifficulty)) {
      problems.push(`${label}: unknown difficulty`);
    }
    if (!GYM_RESPONSE_MODES.includes(exercise.responseMode)) {
      problems.push(`${label}: unknown responseMode`);
    }
    if (exercise.language !== null && !GYM_LANGUAGES.includes(exercise.language)) {
      problems.push(`${label}: invalid language`);
    }
    if (!exercise.title.trim()) problems.push(`${label}: missing title`);
    if (!exercise.topic.trim()) problems.push(`${label}: missing topic`);
    if (!exercise.prompt.trim()) problems.push(`${label}: missing prompt`);
    if (!exercise.explanation.trim()) problems.push(`${label}: missing explanation`);
    if (exercise.code !== null && typeof exercise.code !== "string") {
      problems.push(`${label}: code must be a string or null`);
    }
    if (!Array.isArray(exercise.hints) || exercise.hints.length < 2 || exercise.hints.length > 3) {
      problems.push(`${label}: expected 2-3 hints`);
    } else if (exercise.hints.some((hint) => !hint.trim())) {
      problems.push(`${label}: hints must be non-empty`);
    }
    if (
      !Number.isInteger(exercise.estimatedSeconds) ||
      exercise.estimatedSeconds < 15 ||
      exercise.estimatedSeconds > 1800
    ) {
      problems.push(`${label}: estimatedSeconds must be 15-1800`);
    }
    if (exercise.responseMode === "choice") {
      if (exercise.options.length < 2 || exercise.options.length > 6) {
        problems.push(`${label}: choice exercises need 2-6 options`);
      }
      if (exercise.options.some((option) => !option.trim())) {
        problems.push(`${label}: options must be non-empty`);
      }
      if (new Set(exercise.options).size !== exercise.options.length) {
        problems.push(`${label}: options must be unique`);
      }
      if (
        exercise.correctOption === null ||
        !Number.isInteger(exercise.correctOption) ||
        exercise.correctOption < 0 ||
        exercise.correctOption >= exercise.options.length
      ) {
        problems.push(`${label}: correctOption must index an option`);
      }
      if (exercise.acceptedAnswers.length > 0) {
        problems.push(`${label}: choice exercises should not define acceptedAnswers`);
      }
    } else {
      if (exercise.options.length > 0 || exercise.correctOption !== null) {
        problems.push(`${label}: text exercises should not define options/correctOption`);
      }
      const accepted = exercise.acceptedAnswers.filter((item) => item.trim().length > 0);
      if (accepted.length === 0) {
        problems.push(`${label}: text exercises need acceptedAnswers`);
      }
      const normalized = accepted.map(normalizeGymTextAnswer);
      if (new Set(normalized).size !== normalized.length) {
        problems.push(`${label}: acceptedAnswers must be unique after normalization`);
      }
    }
  }
  return problems;
}

export const GYM_SEED_STATS: { total: number; byDifficulty: Record<GymDifficulty, number> } = {
  total: GYM_SEED_EXERCISES.length,
  byDifficulty: {
    beginner: GYM_SEED_EXERCISES.filter((item) => item.difficulty === "beginner").length,
    easy: GYM_SEED_EXERCISES.filter((item) => item.difficulty === "easy").length,
    medium: GYM_SEED_EXERCISES.filter((item) => item.difficulty === "medium").length,
    hard: GYM_SEED_EXERCISES.filter((item) => item.difficulty === "hard").length,
    elite: GYM_SEED_EXERCISES.filter((item) => item.difficulty === "elite").length,
  },
};
