import { algo, f } from "./build";

export const DYNAMIC_PROGRAMMING = [
  algo({
    slug: "fibonacci", name: "Fibonacci", cat: "dynamic-programming", level: "beginner",
    tags: ["dynamic-programming", "tabulation", "recurrence"], time: ["O(n)", "O(n)", "O(n)"], space: "O(n)",
    desc: "Computes Fibonacci numbers with a table, so every value is calculated only once.",
    js: `function fib(n) {
  const dp = [0, 1];
  for (let i = 2; i <= n; i++) {
    dp[i] = dp[i - 1] + dp[i - 2];
  }
  return dp[n];
}`,
    py: `def fib(n):
    dp = [0, 1]
    for i in range(2, n + 1):
        dp.append(dp[i - 1] + dp[i - 2])
    return dp[n]`,
    overview: "Each Fibonacci number is the sum of the two before it. The plain recursive version recomputes the same values over and over and takes exponential time. Dynamic programming stores every answer in a table the first time, so each value is computed once.",
    how: `1. Base cases: F(0) = 0 and F(1) = 1.
2. For i from 2 to n: F(i) = F(i - 1) + F(i - 2). Both values are already in the table.
3. The answer is F(n).

This bottom-up approach is called tabulation. Only the last two values are ever needed, so the table can be shrunk to two variables (O(1) space).`,
    pseudo: `procedure fib(n)
  T[0] <- 0; T[1] <- 1
  for i from 2 to n
    T[i] <- T[i - 1] + T[i - 2]
  return T[n]`,
    uses: ["The standard first example of dynamic programming.", "Any problem with a recurrence on the previous few values.", "Teaching why remembering answers beats recomputing them."],
    pitfalls: ["Plain recursion without memory is O(2^n).", "Fibonacci numbers grow fast. Use big integers for large n.", "Remember the base cases, or the table has nothing to start from."],
    variants: [["Memoization (top-down)", "Recurse, but store each result the first time."], ["Matrix power", "Compute F(n) in O(log n) time."]],
    related: ["climbing-stairs"],
    spec: [f.int("n", "n", "Which Fibonacci number to compute.", 2, 12, 8)],
    code: `
const n = inputs.n;
const dp = [];
for (let i = 0; i <= n; i++) dp.push(0);
const T = viz.array("T", dp.slice());
viz.say("Fibonacci with a table: each number is the sum of the two before it. Store every answer in T once so it is never computed again.");
dp[1] = 1;
viz.step();
T.update(1, 1);
T.highlight(1, GREEN);
viz.say("Base cases: F(0) = 0 and F(1) = 1.");
for (let i = 2; i <= n; i++) {
  dp[i] = dp[i - 1] + dp[i - 2];
  viz.step();
  T.clearHighlight();
  T.highlight(i - 1, ORANGE);
  T.highlight(i - 2, ORANGE);
  T.update(i, dp[i]);
  T.highlight(i, GREEN);
  viz.say("F(" + i + ") = F(" + (i - 1) + ") + F(" + (i - 2) + ") = " + dp[i - 1] + " + " + dp[i - 2] + " = " + dp[i] + ".");
}
viz.step();
T.clearHighlight();
T.highlight(n, GREEN);
viz.say("Done! F(" + n + ") = " + dp[n] + ".");
`,
  }),

  algo({
    slug: "climbing-stairs", name: "Climbing Stairs", cat: "dynamic-programming", level: "beginner",
    tags: ["dynamic-programming", "counting", "recurrence"], time: ["O(n)", "O(n)", "O(n)"], space: "O(n)",
    desc: "Counts the ways to climb n stairs taking one or two steps at a time.",
    js: `function climbStairs(n) {
  const ways = [1, 1];
  for (let i = 2; i <= n; i++) {
    ways[i] = ways[i - 1] + ways[i - 2];
  }
  return ways[n];
}`,
    py: `def climb_stairs(n):
    ways = [1, 1]
    for i in range(2, n + 1):
        ways.append(ways[i - 1] + ways[i - 2])
    return ways[n]`,
    overview: "You climb a staircase taking 1 or 2 steps at a time. How many different ways reach step n? The last move was either a 1-step from step n - 1 or a 2-step from step n - 2, so ways(n) = ways(n - 1) + ways(n - 2). A table stores each answer once.",
    how: `1. There is 1 way to stand at step 0 (do nothing) and 1 way to reach step 1.
2. For each later step i: ways(i) = ways(i - 1) + ways(i - 2).
3. The answer is ways(n).

It is the Fibonacci recurrence with different starting values. Many counting problems follow the same pattern: split by the last choice you made.`,
    pseudo: `procedure climb(n)
  W[0] <- 1; W[1] <- 1
  for i from 2 to n
    W[i] <- W[i - 1] + W[i - 2]
  return W[n]`,
    uses: ["Counting paths and arrangements with small moves.", "A gentle second DP problem after Fibonacci.", "Tiling and domino counting problems."],
    pitfalls: ["Do not forget ways(0) = 1: it is the 'empty path'.", "Counts grow fast: watch for overflow.", "If other step sizes are allowed, add them to the sum."],
    variants: [["Steps of 1, 2 or 3", "Add ways(i - 3) to the sum."], ["With a cost per step", "Take the minimum cost instead of counting."]],
    pre: ["fibonacci"],
    spec: [f.int("n", "Stairs", "How many stairs to climb.", 2, 10, 6)],
    code: `
const n = inputs.n;
const ways = [];
for (let i = 0; i <= n; i++) ways.push(0);
ways[0] = 1;
ways[1] = 1;
const W = viz.array("W", ways.slice());
viz.say("Climbing stairs with 1 or 2 steps: W[i] counts the ways to reach stair i. The last move came from stair i - 1 or from stair i - 2.");
viz.step();
W.highlight(0, GREEN);
W.highlight(1, GREEN);
viz.say("There is 1 way to stand on stair 0 (do nothing) and 1 way to reach stair 1.");
for (let i = 2; i <= n; i++) {
  ways[i] = ways[i - 1] + ways[i - 2];
  viz.step();
  W.clearHighlight();
  W.highlight(i - 1, ORANGE);
  W.highlight(i - 2, ORANGE);
  W.update(i, ways[i]);
  W.highlight(i, GREEN);
  viz.say("Stair " + i + ": " + ways[i - 1] + " ways come from stair " + (i - 1) + " (one step) plus " + ways[i - 2] + " ways from stair " + (i - 2) + " (two steps) = " + ways[i] + ".");
}
viz.step();
W.clearHighlight();
W.highlight(n, GREEN);
viz.say("Done! There are " + ways[n] + " different ways to climb " + n + " stairs.");
`,
  }),

  algo({
    slug: "coin-change", name: "Coin Change", cat: "dynamic-programming", level: "intermediate",
    tags: ["dynamic-programming", "tabulation", "optimization"], time: ["O(n * k)", "O(n * k)", "O(n * k)"], space: "O(n)",
    desc: "Finds the fewest coins that add up to an amount.",
    js: `function minCoins(coins, amount) {
  const dp = new Array(amount + 1).fill(Infinity);
  dp[0] = 0;
  for (let x = 1; x <= amount; x++) {
    for (const c of coins) {
      if (c <= x) dp[x] = Math.min(dp[x], dp[x - c] + 1);
    }
  }
  return dp[amount] === Infinity ? -1 : dp[amount];
}`,
    py: `def min_coins(coins, amount):
    dp = [0] + [float("inf")] * amount
    for x in range(1, amount + 1):
        for c in coins:
            if c <= x:
                dp[x] = min(dp[x], dp[x - c] + 1)
    return -1 if dp[amount] == float("inf") else dp[amount]`,
    overview: "Given coin values and a target amount, find the fewest coins that make the amount exactly. Greedy (always take the biggest coin) can fail. Dynamic programming is safe: T[x] is the fewest coins for amount x, built from smaller amounts.",
    how: `1. T[0] = 0 (no coins make 0). Every other entry starts as infinity (not reachable yet).
2. For each amount x from 1 up to the target, try every coin c that fits (c <= x): using it needs T[x - c] + 1 coins.
3. T[x] is the smallest of those options.
4. If T[target] is still infinity, the amount cannot be made.

Example with coins 1, 3, 4 and amount 6: greedy takes 4 + 1 + 1 (3 coins), but 3 + 3 uses only 2. The table finds it.`,
    pseudo: `procedure minCoins(coins, amount)
  T[0] <- 0; T[1..amount] <- infinity
  for x from 1 to amount
    for each coin c with c <= x
      T[x] <- min(T[x], T[x - c] + 1)
  return T[amount] if finite, else -1`,
    uses: ["Making change with the fewest coins or notes.", "Any 'fewest pieces to reach a total' problem.", "A model for unbounded knapsack."],
    pitfalls: ["Greedy is wrong for many coin sets.", "Use infinity (not 0) for 'unreachable', or the minimum goes wrong.", "Check the answer is finite before reporting it."],
    variants: [["Count the ways", "Add up combinations instead of taking the minimum."], ["0/1 knapsack", "Each item can be used only once."]],
    pre: ["fibonacci"], related: ["longest-common-subsequence"],
    spec: [
      f.arr("coins", "Coins", "Coin values (no repeats).", { minLength: 1, maxLength: 4, min: 1, max: 9, unique: true, def: [1, 3, 4] }),
      f.int("amount", "Amount", "The total to make.", 1, 12, 6),
    ],
    code: `
const coins = inputs.coins.slice().sort((x, y) => x - y);
const amount = inputs.amount;
const dp = [0];
for (let x = 1; x <= amount; x++) dp.push(Infinity);
const show = (v) => (v === Infinity ? "inf" : v);
const T = viz.array("T", dp.map(show));
viz.say("Coin change: T[x] is the fewest coins that make the amount x (inf = not reachable yet). Fill it from small amounts to big ones: T[x] = 1 + the best T[x - coin].");
viz.step();
T.highlight(0, GREEN);
viz.say("Zero coins make the amount 0.");
let lit = true;
for (let x = 1; x <= amount; x++) {
  let best = Infinity;
  let via = -1;
  for (let k = 0; k < coins.length; k++) {
    const c = coins[k];
    if (c <= x && dp[x - c] + 1 < best) {
      best = dp[x - c] + 1;
      via = c;
    }
  }
  dp[x] = best;
  viz.step();
  if (lit) T.clearHighlight();
  lit = false;
  for (let k = 0; k < coins.length; k++) {
    if (coins[k] <= x && dp[x - coins[k]] !== Infinity) {
      T.highlight(x - coins[k], ORANGE);
      lit = true;
    }
  }
  if (best !== Infinity) {
    T.update(x, best);
    T.highlight(x, GREEN);
    lit = true;
    viz.say("Amount " + x + ": the best choice is the coin " + via + " on top of the answer for " + (x - via) + ". That gives " + best + " coin(s).");
  } else {
    viz.say("Amount " + x + ": no coin fits on top of a reachable amount, so it stays inf.");
  }
}
viz.step();
if (lit) T.clearHighlight();
if (dp[amount] !== Infinity) {
  T.highlight(amount, GREEN);
  viz.say("Done! The amount " + amount + " needs at least " + dp[amount] + " coin(s).");
} else {
  T.highlight(amount, RED);
  viz.say("Done! The amount " + amount + " cannot be made with these coins.");
}
`,
  }),

  algo({
    slug: "longest-common-subsequence", name: "Longest Common Subsequence", cat: "dynamic-programming", level: "advanced",
    tags: ["dynamic-programming", "string", "table"], time: ["O(m * n)", "O(m * n)", "O(m * n)"], space: "O(m * n)",
    desc: "Finds the longest sequence of letters that appears, in order, in both strings.",
    js: `function lcsLength(a, b) {
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] === b[j - 1]) dp[i][j] = dp[i - 1][j - 1] + 1;
      else dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return dp[a.length][b.length];
}`,
    py: `def lcs_length(a, b):
    dp = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i in range(1, len(a) + 1):
        for j in range(1, len(b) + 1):
            if a[i - 1] == b[j - 1]:
                dp[i][j] = dp[i - 1][j - 1] + 1
            else:
                dp[i][j] = max(dp[i - 1][j], dp[i][j - 1])
    return dp[len(a)][len(b)]`,
    overview: "A subsequence keeps the order of letters but may skip some. The longest common subsequence (LCS) of two strings is the longest one that both strings contain. It powers diff tools and DNA comparison. A table solves it by comparing prefixes.",
    how: `Cell (i, j) of the table holds the LCS length of the first i letters of A and the first j letters of B. Row 0 and column 0 are 0.

1. If A[i] equals B[j], the match extends the best answer for one letter less in both: cell(i - 1, j - 1) + 1.
2. If they differ, take the better of dropping a letter from A (cell above) or from B (cell to the left).
3. The bottom-right cell is the LCS length.
4. Walk back from that cell to find the letters themselves.

The animation draws each table row as its own small array (R0, R1, ...), because the visualizer has no 2D grid. This is a simplified view.`,
    pseudo: `procedure lcs(A, B)
  T[0..m][0..n] <- 0
  for i from 1 to m
    for j from 1 to n
      if A[i] = B[j] then T[i][j] <- T[i - 1][j - 1] + 1
      else T[i][j] <- max(T[i - 1][j], T[i][j - 1])
  return T[m][n]`,
    uses: ["File diff and version control.", "DNA and protein sequence comparison.", "Spell checkers and plagiarism tools."],
    pitfalls: ["A subsequence is not a substring: letters need not be next to each other.", "The table uses O(m * n) memory. Keep only two rows if you need just the length.", "To recover the letters, keep the whole table."],
    variants: [["Edit distance", "Same table, counting insertions, deletions and replacements."], ["Longest common substring", "Reset to 0 on a mismatch."]],
    related: ["coin-change"],
    spec: [f.str("a", "String A", "The first string (up to 6 letters).", 6, "ABCBD"), f.str("b", "String B", "The second string (up to 6 letters).", 6, "BDCB")],
    code: `
const a = inputs.a.length > 0 ? inputs.a : "A";
const b = inputs.b.length > 0 ? inputs.b : "A";
const ac = a.split("");
const bc = b.split("");
const m = ac.length;
const n = bc.length;
const A = viz.array("A", ac);
const B = viz.array("B", bc);
const dp = [];
const rows = [];
for (let i = 0; i <= m; i++) {
  const row = [];
  for (let j = 0; j <= n; j++) row.push(0);
  dp.push(row);
  rows.push(viz.array("R" + i, row.slice()));
}
viz.say("Longest common subsequence: row i of the table (R0, R1, ...) holds in cell j the best answer for the first i letters of A and the first j letters of B. Row 0 and column 0 are 0. This is a simplified view of the 2D table.");
for (let i = 1; i <= m; i++) {
  for (let j = 1; j <= n; j++) {
    const same = ac[i - 1] === bc[j - 1];
    if (same) dp[i][j] = dp[i - 1][j - 1] + 1;
    else dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
    viz.step();
    if (i + j > 2) {
      A.clearHighlight();
      B.clearHighlight();
    }
    A.highlight(i - 1, ORANGE);
    B.highlight(j - 1, ORANGE);
    rows[i].update(j, dp[i][j]);
    if (same) {
      viz.say(ac[i - 1] + " in A and " + bc[j - 1] + " in B are the same letter, so take the diagonal value and add 1: " + dp[i][j] + ".");
    } else {
      viz.say(ac[i - 1] + " and " + bc[j - 1] + " differ, so take the larger of the cell above and the cell to the left: " + dp[i][j] + ".");
    }
  }
}
const match = [];
let ti = m;
let tj = n;
while (ti > 0 && tj > 0) {
  if (ac[ti - 1] === bc[tj - 1]) {
    match.push([ti - 1, tj - 1]);
    ti--;
    tj--;
  } else if (dp[ti - 1][tj] >= dp[ti][tj - 1]) {
    ti--;
  } else {
    tj--;
  }
}
match.reverse();
let word = "";
for (let k = 0; k < match.length; k++) word = word + ac[match[k][0]];
viz.step();
A.clearHighlight();
B.clearHighlight();
for (let k = 0; k < match.length; k++) A.highlight(match[k][0], GREEN);
if (match.length === 0) {
  viz.say("Done! The two strings share no letter, so the longest common subsequence is empty (length 0).");
} else {
  viz.say("Walk back from the last cell. The letters of A that belong to a longest common subsequence are green.");
  viz.step();
  for (let k = 0; k < match.length; k++) B.highlight(match[k][1], GREEN);
  viz.say("Done! A longest common subsequence is " + word + ", with length " + dp[m][n] + ". Its letters in B are green too.");
}
`,
  }),
];
