export type PracticeTier = "core" | "advanced";
export type PracticeDifficulty = "easy" | "medium" | "hard";
export type PracticePlatformKey = "codeforces" | "cses" | "atcoder" | "leetcode";

export type PracticeProblem = {
  id: string;
  title: string;
  url: string;
  platform: string;
  platformKey: PracticePlatformKey;
  difficulty: PracticeDifficulty;
  meta?: string;
  checkpoint?: boolean;
};

export type PracticeSet = {
  id: string;
  tier: PracticeTier;
  order: number;
  title: string;
  summary: string;
  targetRating: string;
  estimatedHours: string;
  prerequisites: string[];
  topics: string[];
  problems: PracticeProblem[];
};

function cses(id: number, title: string, difficulty: PracticeDifficulty): PracticeProblem {
  return {
    id: `cses-${id}`,
    title,
    url: `https://cses.fi/problemset/task/${id}`,
    platform: "CSES",
    platformKey: "cses",
    difficulty,
  };
}

function cf(contestId: number, index: string, title: string, rating: number, difficulty: PracticeDifficulty): PracticeProblem {
  return {
    id: `cf-${contestId}-${index}`,
    title,
    url: `https://codeforces.com/problemset/problem/${contestId}/${index}`,
    platform: "Codeforces",
    platformKey: "codeforces",
    difficulty,
    meta: `CF ${rating}`,
  };
}

function atcoder(contestId: string, taskId: string, title: string, difficulty: PracticeDifficulty): PracticeProblem {
  return {
    id: `atcoder-${taskId}`,
    title,
    url: `https://atcoder.jp/contests/${contestId}/tasks/${taskId}`,
    platform: "AtCoder",
    platformKey: "atcoder",
    difficulty,
  };
}

function leetcode(slug: string, title: string, difficulty: PracticeDifficulty): PracticeProblem {
  return {
    id: `lc-${slug}`,
    title,
    url: `https://leetcode.com/problems/${slug}/`,
    platform: "LeetCode",
    platformKey: "leetcode",
    difficulty,
  };
}

function defineSet(input: Omit<PracticeSet, "problems"> & { problems: PracticeProblem[] }): PracticeSet {
  const problems = input.problems.map((problem, index) => ({
    ...problem,
    checkpoint: index === input.problems.length - 1,
  }));
  return { ...input, problems };
}

export const PRACTICE_SETS: PracticeSet[] = [
  defineSet({
    id: "arrays-prefix-sums",
    tier: "core",
    order: 1,
    title: "Arrays, Prefix Sums & Bit Basics",
    summary: "Build index fluency with prefix sums, Kadane's algorithm, and remainder-count maps.",
    targetRating: "0–1100",
    estimatedHours: "2–3h",
    prerequisites: [],
    topics: ["Prefix sums","Kadane’s algorithm","Remainders"],
    problems: [
      cses(1068, "Weird Algorithm", "easy"),
      cses(1094, "Increasing Array", "easy"),
      cses(1617, "Bit Strings", "easy"),
      cses(1643, "Maximum Subarray Sum", "easy"),
      cses(1661, "Subarray Sums II", "medium"),
      cses(1662, "Subarray Divisibility", "medium"),
    ],
  }),
  defineSet({
    id: "two-pointers-sliding-window",
    tier: "core",
    order: 2,
    title: "Two Pointers & Sliding Window",
    summary: "Turn O(n²) scans into linear windows on sorted arrays and substrings.",
    targetRating: "900–1400",
    estimatedHours: "3–4h",
    prerequisites: ["arrays-prefix-sums"],
    topics: ["Two pointers","Sliding window","Sorted pairs"],
    problems: [
      cses(1084, "Apartments", "medium"),
      cses(1090, "Ferris Wheel", "medium"),
      cses(1640, "Sum of Two Values", "easy"),
      cses(1141, "Playlist", "medium"),
      cses(3221, "Sliding Window Minimum", "medium"),
      cses(1641, "Sum of Three Values", "medium"),
    ],
  }),
  defineSet({
    id: "sorting-sweeps",
    tier: "core",
    order: 3,
    title: "Sorting, Sweeps & Scheduling",
    summary: "Sort first, then sweep events, intervals, and queries in order.",
    targetRating: "900–1400",
    estimatedHours: "3–4h",
    prerequisites: ["arrays-prefix-sums"],
    topics: ["Sorting","Sweep line","Intervals","Ordered sets"],
    problems: [
      cses(1621, "Distinct Numbers", "easy"),
      cses(1074, "Stick Lengths", "easy"),
      cses(1091, "Concert Tickets", "medium"),
      cses(1619, "Restaurant Customers", "medium"),
      cses(1163, "Traffic Lights", "medium"),
      cses(2168, "Nested Ranges Check", "hard"),
    ],
  }),
  defineSet({
    id: "binary-search-answer",
    tier: "core",
    order: 4,
    title: "Binary Search & Search on Answer",
    summary: "Binary search arrays and monotone predicates to find the smallest feasible answer.",
    targetRating: "1000–1500",
    estimatedHours: "3–4h",
    prerequisites: ["arrays-prefix-sums","sorting-sweeps"],
    topics: ["Binary search","Monotone predicates","Greedy check"],
    problems: [
      cses(1620, "Factory Machines", "medium"),
      cses(1085, "Array Division", "medium"),
      cf(474, "B", "Worms", 1200, "medium"),
      cf(1352, "C", "K-th Not Divisible by n", 1200, "medium"),
      cf(1613, "C", "Poisoned Dagger", 1200, "medium"),
      cf(1671, "C", "Dolce Vita", 1200, "medium"),
    ],
  }),
  defineSet({
    id: "stacks-queues-monotonic",
    tier: "core",
    order: 5,
    title: "Stacks, Queues & Monotonic Structures",
    summary: "Manage nested state and nearest-greater problems with linear-time stack patterns.",
    targetRating: "900–1600",
    estimatedHours: "3–4h",
    prerequisites: ["arrays-prefix-sums"],
    topics: ["Monotonic stack","Queues","Parentheses"],
    problems: [
      leetcode("valid-parentheses", "Valid Parentheses", "easy"),
      leetcode("min-stack", "Min Stack", "easy"),
      cses(1645, "Nearest Smaller Values", "medium"),
      cf(821, "C", "Okabe and Boxes", 1500, "medium"),
      leetcode("sliding-window-maximum", "Sliding Window Maximum", "hard"),
      leetcode("largest-rectangle-in-histogram", "Largest Rectangle in Histogram", "hard"),
    ],
  }),
  defineSet({
    id: "recursion-backtracking",
    tier: "core",
    order: 6,
    title: "Recursion & Backtracking",
    summary: "Generate permutations, subsets, and board states with clean recursion trees.",
    targetRating: "800–1400",
    estimatedHours: "3–4h",
    prerequisites: ["arrays-prefix-sums"],
    topics: ["Recursion","Subsets","Backtracking"],
    problems: [
      cses(1622, "Creating Strings", "easy"),
      cses(1623, "Apple Division", "easy"),
      cses(2165, "Tower of Hanoi", "easy"),
      leetcode("subsets", "Subsets", "medium"),
      leetcode("permutations", "Permutations", "medium"),
      cses(1624, "Chessboard and Queens", "medium"),
    ],
  }),
  defineSet({
    id: "hashing-maps",
    tier: "core",
    order: 7,
    title: "Hashing, Maps & Frequency Counting",
    summary: "Trade memory for speed with frequency maps, prefix-count maps, and canonical keys.",
    targetRating: "800–1500",
    estimatedHours: "3–4h",
    prerequisites: ["arrays-prefix-sums"],
    topics: ["Hash maps","Prefix counting","Canonical forms"],
    problems: [
      leetcode("two-sum", "Two Sum", "easy"),
      leetcode("group-anagrams", "Group Anagrams", "medium"),
      leetcode("longest-consecutive-sequence", "Longest Consecutive Sequence", "medium"),
      leetcode("subarray-sum-equals-k", "Subarray Sum Equals K", "medium"),
      cf(4, "C", "Registration System", 1300, "medium"),
      cf(702, "B", "Powers of Two", 1500, "medium"),
    ],
  }),
  defineSet({
    id: "linked-lists",
    tier: "core",
    order: 8,
    title: "Linked Lists (Interview Core)",
    summary: "Pointer surgery, cycle detection, and list + hash designs asked in interviews.",
    targetRating: "Interview core",
    estimatedHours: "2–3h",
    prerequisites: ["arrays-prefix-sums"],
    topics: ["Pointers","Fast & slow","LRU"],
    problems: [
      leetcode("reverse-linked-list", "Reverse Linked List", "easy"),
      leetcode("merge-two-sorted-lists", "Merge Two Sorted Lists", "easy"),
      leetcode("linked-list-cycle", "Linked List Cycle", "easy"),
      leetcode("reorder-list", "Reorder List", "medium"),
      leetcode("lru-cache", "LRU Cache", "medium"),
      leetcode("merge-k-sorted-lists", "Merge k Sorted Lists", "hard"),
    ],
  }),
  defineSet({
    id: "trees-bst",
    tier: "core",
    order: 9,
    title: "Trees, BST & Traversals",
    summary: "DFS, BFS, BST invariants, and binary-tree LCA on rooted trees.",
    targetRating: "1000–1600",
    estimatedHours: "3–4h",
    prerequisites: ["recursion-backtracking"],
    topics: ["DFS/BFS","BST","LCA"],
    problems: [
      leetcode("maximum-depth-of-binary-tree", "Maximum Depth of Binary Tree", "easy"),
      leetcode("invert-binary-tree", "Invert Binary Tree", "easy"),
      leetcode("binary-tree-level-order-traversal", "Binary Tree Level Order Traversal", "medium"),
      leetcode("validate-binary-search-tree", "Validate Binary Search Tree", "medium"),
      cses(1674, "Subordinates", "medium"),
      leetcode("lowest-common-ancestor-of-a-binary-tree", "Lowest Common Ancestor of a Binary Tree", "medium"),
    ],
  }),
  defineSet({
    id: "heaps-priority-queues",
    tier: "core",
    order: 10,
    title: "Heaps & Priority Queues",
    summary: "Maintain dynamic minimums, top-k sets, and medians with heaps and multisets.",
    targetRating: "1100–1700",
    estimatedHours: "3–4h",
    prerequisites: ["sorting-sweeps"],
    topics: ["Heaps","Top-k","Median maintenance"],
    problems: [
      cses(1073, "Towers", "medium"),
      cses(1164, "Room Allocation", "medium"),
      cf(845, "C", "Two TVs", 1500, "medium"),
      leetcode("kth-largest-element-in-an-array", "Kth Largest Element in an Array", "medium"),
      leetcode("top-k-frequent-elements", "Top K Frequent Elements", "medium"),
      leetcode("find-median-from-data-stream", "Find Median from Data Stream", "hard"),
    ],
  }),
  defineSet({
    id: "graphs-traversal-connectivity",
    tier: "core",
    order: 11,
    title: "Graphs I: Traversal & Connectivity",
    summary: "Grid and adjacency traversals, connected components, bipartite checks, and multi-source BFS.",
    targetRating: "1100–1600",
    estimatedHours: "4–5h",
    prerequisites: ["arrays-prefix-sums","stacks-queues-monotonic"],
    topics: ["BFS/DFS","Components","Bipartite","Grids"],
    problems: [
      cses(1192, "Counting Rooms", "medium"),
      cses(1666, "Building Roads", "medium"),
      cses(1668, "Building Teams", "medium"),
      cses(1667, "Message Route", "medium"),
      cses(1193, "Labyrinth", "hard"),
      cses(1194, "Monsters", "hard"),
    ],
  }),
  defineSet({
    id: "graphs-shortest-paths",
    tier: "core",
    order: 12,
    title: "Graphs II: Shortest Paths & DAGs",
    summary: "Dijkstra, Floyd–Warshall, topological order, and path-count DP on DAGs.",
    targetRating: "1300–1800",
    estimatedHours: "4–5h",
    prerequisites: ["graphs-traversal-connectivity"],
    topics: ["Dijkstra","Floyd–Warshall","Topological sort"],
    problems: [
      cses(1671, "Shortest Routes I", "medium"),
      cses(1672, "Shortest Routes II", "medium"),
      cses(1679, "Course Schedule", "medium"),
      cses(1680, "Longest Flight Route", "medium"),
      cses(1195, "Flight Discount", "hard"),
      cses(1673, "High Score", "hard"),
    ],
  }),
  defineSet({
    id: "dsu-mst",
    tier: "core",
    order: 13,
    title: "Disjoint Set Union & MST",
    summary: "Dynamic connectivity and minimum spanning trees with DSU and Kruskal.",
    targetRating: "1200–1800",
    estimatedHours: "4–5h",
    prerequisites: ["graphs-traversal-connectivity"],
    topics: ["DSU","Kruskal","Dynamic connectivity"],
    problems: [
      cf(1249, "B2", "Books Exchange (hard version)", 1300, "medium"),
      cf(217, "A", "Ice Skating", 1200, "medium"),
      cf(755, "C", "PolandBall and Forest", 1300, "medium"),
      cses(1676, "Road Construction", "medium"),
      cf(1055, "B", "Alice and Hairdresser", 1300, "medium"),
      cses(1675, "Road Reparation", "hard"),
    ],
  }),
  defineSet({
    id: "greedy",
    tier: "core",
    order: 14,
    title: "Greedy & Exchange Arguments",
    summary: "Prove local choices with sorting, deadlines, and scheduling exchanges.",
    targetRating: "1000–1500",
    estimatedHours: "3–4h",
    prerequisites: ["sorting-sweeps"],
    topics: ["Scheduling","Exchange argument","Sorting"],
    problems: [
      cses(1629, "Movie Festival", "easy"),
      cses(1630, "Tasks and Deadlines", "medium"),
      cf(489, "B", "BerSU Ball", 1200, "medium"),
      cf(1355, "B", "Young Explorers", 1200, "medium"),
      cf(1406, "B", "Maximum Product", 1200, "medium"),
      cses(1632, "Movie Festival II", "hard"),
    ],
  }),
  defineSet({
    id: "dp-1d-knapsack",
    tier: "core",
    order: 15,
    title: "Dynamic Programming I: 1D, Grids & Knapsack",
    summary: "The first DP toolkit: counting, minimizing, grids, and 0/1 knapsack.",
    targetRating: "1100–1700",
    estimatedHours: "4–5h",
    prerequisites: ["recursion-backtracking"],
    topics: ["1D DP","Grid DP","Knapsack"],
    problems: [
      cses(1633, "Dice Combinations", "easy"),
      cses(1634, "Minimizing Coins", "easy"),
      cses(1637, "Removing Digits", "easy"),
      cses(1638, "Grid Paths I", "medium"),
      cses(1158, "Book Shop", "medium"),
      cses(1746, "Array Description", "medium"),
    ],
  }),
  defineSet({
    id: "dp-sequences-intervals",
    tier: "core",
    order: 16,
    title: "Dynamic Programming II: Sequences & Intervals",
    summary: "LIS, LCS, edit distance, and interval game DP.",
    targetRating: "1300–1900",
    estimatedHours: "4–5h",
    prerequisites: ["dp-1d-knapsack"],
    topics: ["LIS","LCS","Interval DP"],
    problems: [
      cses(1145, "Increasing Subsequence", "medium"),
      cses(3403, "Longest Common Subsequence", "medium"),
      cses(1639, "Edit Distance", "medium"),
      cses(1097, "Removal Game", "medium"),
      atcoder("dp", "dp_l", "Deque", "hard"),
      atcoder("dp", "dp_n", "Slimes", "hard"),
    ],
  }),
  defineSet({
    id: "bit-manipulation-bitmask-dp",
    tier: "core",
    order: 17,
    title: "Bit Manipulation & Bitmask DP",
    summary: "XOR tricks, subset enumeration, and DP over bitmasks.",
    targetRating: "1200–1800",
    estimatedHours: "4–5h",
    prerequisites: ["dp-1d-knapsack"],
    topics: ["Bit tricks","XOR","Bitmask DP"],
    problems: [
      cses(1146, "Counting Bits", "easy"),
      cf(1097, "B", "Petr and a Combination Lock", 1200, "medium"),
      cf(1042, "B", "Vitamins", 1200, "medium"),
      cses(1655, "Maximum Xor Subarray", "medium"),
      cses(1653, "Elevator Rides", "hard"),
      atcoder("dp", "dp_o", "Matching", "hard"),
    ],
  }),
  defineSet({
    id: "number-theory-combinatorics",
    tier: "core",
    order: 18,
    title: "Number Theory & Combinatorics Basics",
    summary: "Divisors, modular exponentiation, binomial coefficients, and counting arrangements.",
    targetRating: "1200–1700",
    estimatedHours: "4–5h",
    prerequisites: ["arrays-prefix-sums"],
    topics: ["Divisors","Modular arithmetic","Binomials","Counting"],
    problems: [
      cses(1095, "Exponentiation", "medium"),
      cses(1713, "Counting Divisors", "medium"),
      cses(1081, "Common Divisors", "medium"),
      cses(1079, "Binomial Coefficients", "medium"),
      cses(1715, "Creating Strings II", "medium"),
      cses(1716, "Distributing Apples", "medium"),
    ],
  }),
  defineSet({
    id: "strings-matching",
    tier: "core",
    order: 19,
    title: "String Algorithms I: Matching & Palindromes",
    summary: "KMP borders, periods, rotations, palindromes, and string hashing patterns.",
    targetRating: "1200–1800",
    estimatedHours: "4–5h",
    prerequisites: ["hashing-maps"],
    topics: ["KMP","Borders","Hashing","Palindromes"],
    problems: [
      cses(1753, "String Matching", "medium"),
      cses(1732, "Finding Borders", "medium"),
      cses(1733, "Finding Periods", "medium"),
      cses(1110, "Minimal Rotation", "hard"),
      cses(1111, "Longest Palindrome", "hard"),
      cf(126, "B", "Password", 1700, "hard"),
    ],
  }),
  defineSet({
    id: "fenwick-segment-tree",
    tier: "advanced",
    order: 20,
    title: "Fenwick Tree & Segment Tree",
    summary: "Range queries, point updates, order statistics, and segment-tree monoids.",
    targetRating: "1500–2100",
    estimatedHours: "4–6h",
    prerequisites: ["arrays-prefix-sums"],
    topics: ["Fenwick","Segment tree","Coordinate compression"],
    problems: [
      cses(1646, "Static Range Sum Queries", "easy"),
      cses(1648, "Dynamic Range Sum Queries", "medium"),
      cses(1649, "Dynamic Range Minimum Queries", "medium"),
      cses(1144, "Salary Queries", "hard"),
      cses(1749, "List Removals", "hard"),
      cses(1190, "Subarray Sum Queries", "hard"),
    ],
  }),
  defineSet({
    id: "binary-lifting-lca",
    tier: "advanced",
    order: 21,
    title: "Binary Lifting, LCA & Tree Queries",
    summary: "Jump pointers, LCA, subtree/path aggregates, and rooted-tree query patterns.",
    targetRating: "1500–2100",
    estimatedHours: "4–6h",
    prerequisites: ["trees-bst","graphs-traversal-connectivity"],
    topics: ["Binary lifting","LCA","Tree queries"],
    problems: [
      cses(1687, "Company Queries I", "medium"),
      cses(1688, "Company Queries II", "medium"),
      cses(1135, "Distance Queries", "medium"),
      cses(1136, "Counting Paths", "hard"),
      cses(1137, "Subtree Queries", "hard"),
      cses(1138, "Path Queries", "hard"),
    ],
  }),
  defineSet({
    id: "scc-bridges-2sat",
    tier: "advanced",
    order: 22,
    title: "SCC, Bridges & 2-SAT",
    summary: "Directed condensation, articulation/bridges, and boolean implication graphs.",
    targetRating: "1700–2200",
    estimatedHours: "5–7h",
    prerequisites: ["graphs-traversal-connectivity"],
    topics: ["SCC","Bridges","Articulation","2-SAT"],
    problems: [
      cses(1682, "Flight Routes Check", "medium"),
      cses(1683, "Planets and Kingdoms", "hard"),
      cses(1686, "Coin Collector", "hard"),
      cses(2076, "Necessary Roads", "hard"),
      cses(2077, "Necessary Cities", "hard"),
      cses(1684, "Giant Pizza", "hard"),
    ],
  }),
  defineSet({
    id: "advanced-strings",
    tier: "advanced",
    order: 23,
    title: "Advanced String Algorithms",
    summary: "Tries with DP, Z-function, suffix arrays, suffix automata, and subsequence counting.",
    targetRating: "1700–2200",
    estimatedHours: "5–7h",
    prerequisites: ["strings-matching"],
    topics: ["Trie","Z-function","Suffix array","Suffix automaton"],
    problems: [
      cses(1731, "Word Combinations", "hard"),
      cses(2107, "String Functions", "hard"),
      cses(1149, "Distinct Subsequences", "hard"),
      cses(1112, "Required Substring", "hard"),
      cses(2105, "Distinct Substrings", "hard"),
      cses(2108, "Substring Order I", "hard"),
    ],
  }),
  defineSet({
    id: "advanced-dp",
    tier: "advanced",
    order: 24,
    title: "Advanced DP: Trees, Digits & Optimization",
    summary: "Tree DP, digit DP, broken-profile tilings, divide-and-conquer DP, and Knuth optimization.",
    targetRating: "1700–2200",
    estimatedHours: "6–8h",
    prerequisites: ["dp-sequences-intervals","bit-manipulation-bitmask-dp"],
    topics: ["Tree DP","Digit DP","Profile DP","D&C DP","Knuth"],
    problems: [
      atcoder("dp", "dp_p", "Independent Set", "hard"),
      atcoder("dp", "dp_v", "Subtree", "hard"),
      cses(2181, "Counting Tilings", "hard"),
      cses(2220, "Counting Numbers", "hard"),
      cses(2086, "Subarray Squares", "hard"),
      cses(2088, "Knuth Division", "hard"),
    ],
  }),
  defineSet({
    id: "flows-matching",
    tier: "advanced",
    order: 25,
    title: "Network Flow & Matching",
    summary: "Max flow, min cut, bipartite matching, edge-disjoint routes, and min-cost flow.",
    targetRating: "1800–2300",
    estimatedHours: "6–8h",
    prerequisites: ["graphs-shortest-paths","dsu-mst"],
    topics: ["Max flow","Min cut","Matching","Min-cost flow"],
    problems: [
      cses(1694, "Download Speed", "hard"),
      cses(1695, "Police Chase", "hard"),
      cses(1696, "School Dance", "hard"),
      cses(1711, "Distinct Routes", "hard"),
      cses(2129, "Task Assignment", "hard"),
      cses(2130, "Distinct Routes II", "hard"),
    ],
  }),
  defineSet({
    id: "geometry",
    tier: "advanced",
    order: 26,
    title: "Computational Geometry",
    summary: "Orientation, segment intersection, polygon area, point-in-polygon, convex hull, and sweep.",
    targetRating: "1400–2000",
    estimatedHours: "4–6h",
    prerequisites: ["arrays-prefix-sums"],
    topics: ["Cross product","Sweep line","Convex hull"],
    problems: [
      cses(2189, "Point Location Test", "medium"),
      cses(2190, "Line Segment Intersection", "medium"),
      cses(2191, "Polygon Area", "medium"),
      cses(2192, "Point in Polygon", "medium"),
      cses(2195, "Convex Hull", "hard"),
      cses(1740, "Intersection Points", "hard"),
    ],
  }),
  defineSet({
    id: "combinatorics-games",
    tier: "advanced",
    order: 27,
    title: "Combinatorics, Probability & Game Theory",
    summary: "Catalan-style counting, dice probability, matrix exponentiation, Nim, and Grundy numbers.",
    targetRating: "1400–2000",
    estimatedHours: "5–7h",
    prerequisites: ["number-theory-combinatorics","dp-1d-knapsack"],
    topics: ["Counting","Probability","Matrix exponentiation","Games"],
    problems: [
      cses(2064, "Bracket Sequences I", "medium"),
      cses(1725, "Dice Probability", "medium"),
      cses(1723, "Graph Paths I", "medium"),
      cses(1730, "Nim Game I", "medium"),
      cses(2207, "Grundy's Game", "hard"),
      cses(1724, "Graph Paths II", "hard"),
    ],
  }),
  defineSet({
    id: "offline-meet-middle",
    tier: "advanced",
    order: 28,
    title: "Offline, Meet-in-the-Middle & Dynamic Connectivity",
    summary: "Meet-in-the-middle, offline query ordering, parallel binary search, and rollback DSU.",
    targetRating: "1700–2200",
    estimatedHours: "6–8h",
    prerequisites: ["fenwick-segment-tree","graphs-traversal-connectivity"],
    topics: ["Meet-in-the-middle","Offline queries","Rollback DSU"],
    problems: [
      cses(1628, "Meet in the Middle", "medium"),
      cses(2136, "Hamming Distance", "medium"),
      cses(1734, "Distinct Values Queries", "hard"),
      cses(2101, "New Roads Queries", "hard"),
      cses(2133, "Dynamic Connectivity", "hard"),
      cses(2087, "Houses and Schools", "hard"),
    ],
  }),
];

export const CORE_PRACTICE_SETS = PRACTICE_SETS.filter((set) => set.tier === "core");
export const ADVANCED_PRACTICE_SETS = PRACTICE_SETS.filter((set) => set.tier === "advanced");
export const PRACTICE_PROBLEM_COUNT = PRACTICE_SETS.reduce((sum, set) => sum + set.problems.length, 0);

export const PRACTICE_PROGRESS_STORAGE_KEY = "cr-practice-progress-v1";

export function parsePracticeProgress(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const known = new Set(PRACTICE_SETS.flatMap((set) => set.problems.map((problem) => problem.id)));
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item === "string" && known.has(item)) seen.add(item);
    }
    return Array.from(seen);
  } catch {
    return [];
  }
}

export function practiceSetTitle(setId: string): string {
  return PRACTICE_SETS.find((set) => set.id === setId)?.title ?? setId;
}

export function practiceSetProgress(set: PracticeSet, completedIds: ReadonlySet<string>): number {
  return set.problems.filter((problem) => completedIds.has(problem.id)).length;
}

