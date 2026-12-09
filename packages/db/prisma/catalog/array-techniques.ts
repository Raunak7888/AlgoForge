import { algo, f } from "./build";

export const ARRAY_TECHNIQUES = [
  algo({
    slug: "two-pointers", name: "Two Pointers", cat: "array-techniques", level: "beginner",
    tags: ["array", "two-pointers", "sorted-input"], time: ["O(1)", "O(n)", "O(n)"], space: "O(1)",
    desc: "Finds two numbers in a sorted array that add up to a target by moving two pointers inward.",
    js: `function twoSumSorted(arr, target) {
  let l = 0, r = arr.length - 1;
  while (l < r) {
    const sum = arr[l] + arr[r];
    if (sum === target) return [l, r];
    if (sum < target) l++;
    else r--;
  }
  return null;
}`,
    py: `def two_sum_sorted(arr, target):
    l, r = 0, len(arr) - 1
    while l < r:
        total = arr[l] + arr[r]
        if total == target:
            return [l, r]
        if total < target:
            l += 1
        else:
            r -= 1
    return None`,
    overview: "Two pointers uses one pointer at each end of a sorted array. Add the two numbers they point at. If the sum is too small, move the left pointer right to get a bigger number. If it is too big, move the right pointer left. One pass finds the pair.",
    how: `1. Put L on the first number and R on the last.
2. Add the two numbers.
3. If the sum equals the target, done.
4. If the sum is smaller, a bigger left number is needed: move L right.
5. If the sum is bigger, a smaller right number is needed: move R left.
6. Stop when the pointers meet: there is no such pair.

Sorted order guarantees that each move safely rules out a number.`,
    pseudo: `procedure twoSumSorted(A, target)
  l <- 0; r <- length(A) - 1
  while l < r
    sum <- A[l] + A[r]
    if sum = target then return (l, r)
    if sum < target then l <- l + 1
    else r <- r - 1
  return none`,
    uses: ["Pair or triple sum problems on sorted data.", "Checking whether a text is a palindrome.", "Merging two sorted lists, removing duplicates in place."],
    pitfalls: ["The array must be sorted for the moves to be safe.", "Stop at l < r, not l <= r, or a number pairs with itself.", "For unsorted data, sort first or use a hash map."],
    variants: [["Three sum", "Fix one number and run two pointers on the rest."], ["Fast and slow pointers", "Pointers that move at different speeds, used on linked lists."]],
    related: ["sliding-window", "binary-search"],
    spec: [
      f.arr("arr", "Sorted array", "Numbers in ascending order.", { minLength: 2, maxLength: 8, min: 0, max: 99, sorted: true, def: [1, 3, 4, 6, 8, 11, 15] }),
      f.int("target", "Target sum", "The sum we want.", 0, 198, 14),
    ],
    code: `
const values = inputs.arr.slice();
const target = inputs.target;
const n = values.length;
const A = viz.array("A", values);
A.createMark("L", 0);
A.createMark("R", n - 1);
viz.say("Two pointers: L starts at the left end and R at the right end. We look for two numbers that add up to " + target + ".");
let l = 0;
let r = n - 1;
let found = false;
let shown = false;
while (l < r && !found) {
  const sum = values[l] + values[r];
  viz.step();
  if (shown) A.clearHighlight();
  shown = true;
  A.highlight(l, ORANGE);
  A.highlight(r, ORANGE);
  if (sum === target) {
    found = true;
    A.highlight(l, GREEN);
    A.highlight(r, GREEN);
    viz.say(values[l] + " + " + values[r] + " = " + sum + ", which is " + target + ". Found the pair. Done!");
  } else {
    viz.say(values[l] + " + " + values[r] + " = " + sum + ".");
    viz.step();
    if (sum < target) {
      l++;
      A.moveMarkTo(l, "L");
      viz.say(sum + " is smaller than " + target + ", so move L right to get a bigger number.");
    } else {
      r--;
      A.moveMarkTo(r, "R");
      viz.say(sum + " is bigger than " + target + ", so move R left to get a smaller number.");
    }
  }
}
if (!found) {
  viz.step();
  A.clearHighlight();
  viz.say("The pointers met and no pair adds up to " + target + ".");
}
`,
  }),

  algo({
    slug: "sliding-window", name: "Sliding Window", cat: "array-techniques", level: "beginner",
    tags: ["array", "sliding-window", "subarray"], time: ["O(n)", "O(n)", "O(n)"], space: "O(1)",
    desc: "Finds the biggest sum of k numbers in a row by sliding a fixed-size window along the array.",
    js: `function maxWindowSum(arr, k) {
  let sum = 0;
  for (let i = 0; i < k; i++) sum += arr[i];
  let best = sum;
  for (let i = k; i < arr.length; i++) {
    sum += arr[i] - arr[i - k];
    best = Math.max(best, sum);
  }
  return best;
}`,
    py: `def max_window_sum(arr, k):
    total = sum(arr[:k])
    best = total
    for i in range(k, len(arr)):
        total += arr[i] - arr[i - k]
        best = max(best, total)
    return best`,
    overview: "A sliding window is a block of k neighbouring numbers. Instead of adding k numbers again for every position, slide the block one place right: add the new number that enters and subtract the old number that leaves. Each slide costs O(1).",
    how: `1. Add up the first k numbers. That is the first window sum.
2. Slide the window one place right.
3. New sum = old sum + the number that entered - the number that left.
4. Remember the biggest sum seen and where it started.
5. After the last slide, report the best.

Re-adding every window would cost O(n * k). Sliding costs O(n).`,
    pseudo: `procedure maxWindowSum(A, k)
  sum <- A[0] + ... + A[k - 1]; best <- sum
  for i from k to length(A) - 1
    sum <- sum + A[i] - A[i - k]
    best <- max(best, sum)
  return best`,
    uses: ["Maximum or average of every k consecutive values (moving average).", "Longest or shortest stretch that meets a rule (variable-size window).", "Rate limiting over the last k seconds."],
    pitfalls: ["Make sure k is not bigger than the array.", "Update the sum before comparing it with the best.", "A negative number can leave the window: the rule still works, but 'bigger' needs care for variable windows."],
    variants: [["Variable-size window", "Grow on the right, shrink on the left while a rule is broken."]],
    pre: ["two-pointers"], related: ["prefix-sum", "kadanes-max-subarray"],
    spec: [
      f.arr("arr", "Array", "The numbers to scan.", { minLength: 3, maxLength: 8, min: -9, max: 20, def: [2, 1, 5, 1, 3, 2, 9, 4] }),
      f.int("k", "Block size k", "How many numbers in a row to add.", 1, 5, 3),
    ],
    code: `
const values = inputs.arr.slice();
const n = values.length;
const k = Math.min(inputs.k, n);
const A = viz.array("A", values);
viz.say("Sliding span: add up " + k + " numbers in a row. Instead of re-adding them each time, slide one place right: add the new number and drop the old one.");
let sum = 0;
for (let i = 0; i < k; i++) sum += values[i];
let lit = false;
const paint = (start, color) => {
  if (lit) A.clearHighlight();
  lit = true;
  for (let i = start; i < start + k; i++) A.highlight(i, color);
};
let best = sum;
let bestStart = 0;
viz.step();
paint(0, BLUE);
viz.say("The first " + k + " numbers add up to " + sum + ".");
for (let s = 1; s + k <= n; s++) {
  const out = values[s - 1];
  const inn = values[s + k - 1];
  sum = sum - out + inn;
  viz.step();
  paint(s, BLUE);
  if (sum > best) {
    best = sum;
    bestStart = s;
    viz.say("Drop " + out + ", add " + inn + ": the sum is now " + sum + ". A new best!");
  } else {
    viz.say("Drop " + out + ", add " + inn + ": the sum is " + sum + ". The best so far stays " + best + ".");
  }
}
viz.step();
paint(bestStart, GREEN);
viz.say("Done! The biggest sum of " + k + " numbers in a row is " + best + ".");
`,
  }),

  algo({
    slug: "kadanes-max-subarray", name: "Kadane's Max Subarray", cat: "array-techniques", level: "intermediate",
    tags: ["array", "dynamic-programming", "subarray"], time: ["O(n)", "O(n)", "O(n)"], space: "O(1)",
    desc: "Finds the contiguous stretch of numbers with the biggest sum in one pass.",
    js: `function maxSubarray(arr) {
  let cur = arr[0], best = arr[0];
  for (let i = 1; i < arr.length; i++) {
    cur = Math.max(arr[i], cur + arr[i]);
    best = Math.max(best, cur);
  }
  return best;
}`,
    py: `def max_subarray(arr):
    cur = best = arr[0]
    for value in arr[1:]:
        cur = max(value, cur + value)
        best = max(best, cur)
    return best`,
    overview: "Kadane's algorithm finds the best contiguous run of numbers in one left-to-right pass. At every number it keeps the best sum of a run that ends there. If the run so far is negative, it only hurts, so the run restarts at the current number.",
    how: `1. cur is the best sum of a run ending at the current number. Start with the first number.
2. For the next number: if cur is negative, drop it and restart with the new number. Otherwise add the number to cur.
3. If cur beats the best sum so far, remember it and where the run started.
4. The row S in the animation shows cur for every position.

A negative running sum can never help a later run, so restarting is always right.`,
    pseudo: `procedure maxSubarray(A)
  cur <- A[0]; best <- A[0]
  for i from 1 to length(A) - 1
    cur <- max(A[i], cur + A[i])
    best <- max(best, cur)
  return best`,
    uses: ["Best profit stretch in a series of daily changes.", "Strongest signal segment in noisy data.", "A classic building block for 2D maximum-sum problems."],
    pitfalls: ["Start from the first number, not from 0, or an all-negative array returns 0.", "To report the stretch, remember where the run restarted.", "It finds a contiguous run only, not any subset."],
    variants: [["Circular max subarray", "Allow the run to wrap around the end."], ["Maximum product subarray", "Track both the biggest and smallest product."]],
    related: ["sliding-window", "prefix-sum"],
    spec: [f.arr("arr", "Array", "Numbers, positive and negative.", { minLength: 3, maxLength: 8, min: -9, max: 9, def: [-2, 1, -3, 4, -1, 2, 1, -5] })],
    code: `
const values = inputs.arr.slice();
const n = values.length;
const A = viz.array("A", values);
const S = viz.array("S", values.map(() => 0));
viz.say("Kadane's algorithm: S[i] is the best sum of a run that ends at position i. A run restarts whenever the sum so far is negative.");
let cur = 0;
let cs = 0;
let best = values[0];
let bs = 0;
let be = 0;
for (let i = 0; i < n; i++) {
  let note = "";
  if (i === 0) {
    cur = values[0];
    cs = 0;
    note = "The first number starts the run: " + cur + ".";
  } else if (cur < 0) {
    cur = values[i];
    cs = i;
    note = "The run so far was negative and would only hurt, so restart at " + values[i] + ".";
  } else {
    cur = cur + values[i];
    note = "Extend the run with " + values[i] + ": the sum is " + cur + ".";
  }
  if (cur > best) {
    best = cur;
    bs = cs;
    be = i;
    note = note + " A new best!";
  }
  viz.step();
  if (i > 0) A.clearHighlight();
  for (let k = cs; k <= i; k++) A.highlight(k, BLUE);
  S.update(i, cur);
  viz.say(note);
}
viz.step();
A.clearHighlight();
for (let k = bs; k <= be; k++) A.highlight(k, GREEN);
viz.say("Done! The best run is positions " + bs + " to " + be + " with sum " + best + ".");
`,
  }),

  algo({
    slug: "prefix-sum", name: "Prefix Sum", cat: "array-techniques", level: "beginner",
    tags: ["array", "prefix-sum", "range-query"], time: ["O(n)", "O(n)", "O(n)"], space: "O(n)",
    desc: "Builds running totals once so any range sum is a single subtraction.",
    js: `function buildPrefix(arr) {
  const prefix = [0];
  for (const v of arr) prefix.push(prefix[prefix.length - 1] + v);
  return prefix;
}

function rangeSum(prefix, left, right) {
  return prefix[right + 1] - prefix[left];
}`,
    py: `def build_prefix(arr):
    prefix = [0]
    for value in arr:
        prefix.append(prefix[-1] + value)
    return prefix

def range_sum(prefix, left, right):
    return prefix[right + 1] - prefix[left]`,
    overview: "A prefix sum array P stores, at position k, the sum of the first k numbers. Build it once in O(n). After that, the sum of any range is one subtraction: P[right + 1] - P[left]. This turns many slow range queries into fast ones.",
    how: `1. Start with P = [0].
2. For each number, append (last total + number).
3. To get the sum of positions left to right, compute P[right + 1] - P[left].

Why it works: P[right + 1] counts everything up to right, P[left] counts everything before left. The difference is exactly the range.`,
    pseudo: `procedure build(A)
  P <- [0]
  for i from 0 to length(A) - 1
    append P[i] + A[i] to P

procedure rangeSum(P, l, r)
  return P[r + 1] - P[l]`,
    uses: ["Many range-sum queries on fixed data.", "Counting how many items fall in a range (with counts as values).", "Finding sub-arrays with a given sum (with a hash map)."],
    pitfalls: ["P has n + 1 entries. Mind the off-by-one: use P[right + 1].", "If the data changes, the table is stale. Use a Fenwick tree for updates.", "Large sums can overflow fixed-size integers."],
    variants: [["2D prefix sum", "Totals over rectangles, so any rectangle sum takes 4 lookups."], ["Difference array", "The reverse trick: add to a whole range in O(1)."]],
    related: ["sliding-window", "kadanes-max-subarray"],
    spec: [
      f.arr("arr", "Array", "The numbers to add up.", { minLength: 3, maxLength: 8, min: -9, max: 20, def: [3, 1, 4, 1, 5, 9, 2] }),
      f.int("left", "Range start", "First position of the range (0-based).", 0, 7, 1),
      f.int("right", "Range end", "Last position of the range (0-based).", 0, 7, 4),
    ],
    code: `
const values = inputs.arr.slice();
const n = values.length;
let l = Math.min(inputs.left, n - 1);
let r = Math.min(inputs.right, n - 1);
if (l > r) {
  const t = l;
  l = r;
  r = t;
}
const A = viz.array("A", values);
const P = viz.array("P", [0]);
viz.say("Prefix sums: P[k] is the sum of the first k numbers. Build the table once; then any range sum is one subtraction.");
const pre = [0];
for (let i = 0; i < n; i++) {
  pre.push(pre[i] + values[i]);
  viz.step();
  if (i > 0) A.clearHighlight();
  A.highlight(i, ORANGE);
  P.append(pre[i + 1]);
  viz.say("Add " + values[i] + " to the running total " + pre[i] + " to get " + pre[i + 1] + ".");
}
const total = pre[r + 1] - pre[l];
viz.step();
A.clearHighlight();
P.highlight(r + 1, GREEN);
P.highlight(l, ORANGE);
viz.say("Range " + l + " to " + r + ": take P[" + (r + 1) + "] = " + pre[r + 1] + " and subtract P[" + l + "] = " + pre[l] + ".");
viz.step();
for (let k = l; k <= r; k++) A.highlight(k, GREEN);
viz.say("Done! The numbers in positions " + l + " to " + r + " add up to " + pre[r + 1] + " - " + pre[l] + " = " + total + ".");
`,
  }),

  algo({
    slug: "dutch-national-flag", name: "Dutch National Flag", cat: "array-techniques", level: "intermediate",
    tags: ["array", "partition", "three-way", "in-place"], time: ["O(n)", "O(n)", "O(n)"], space: "O(1)",
    desc: "Sorts an array of 0s, 1s and 2s in one pass using three pointers.",
    js: `function dutchFlag(a) {
  let lo = 0, mid = 0, hi = a.length - 1;
  while (mid <= hi) {
    if (a[mid] === 0) {
      [a[lo], a[mid]] = [a[mid], a[lo]];
      lo++; mid++;
    } else if (a[mid] === 1) {
      mid++;
    } else {
      [a[mid], a[hi]] = [a[hi], a[mid]];
      hi--;
    }
  }
  return a;
}`,
    py: `def dutch_flag(a):
    lo, mid, hi = 0, 0, len(a) - 1
    while mid <= hi:
        if a[mid] == 0:
            a[lo], a[mid] = a[mid], a[lo]
            lo += 1
            mid += 1
        elif a[mid] == 1:
            mid += 1
        else:
            a[mid], a[hi] = a[hi], a[mid]
            hi -= 1
    return a`,
    overview: "The Dutch national flag problem sorts three kinds of values (here 0, 1 and 2) in a single pass without extra memory. Three pointers split the array into four zones: zeros, ones, unknown and twos. The pointer mid scans the unknown zone.",
    how: `Everything left of lo is 0. From lo up to mid - 1 is 1. From hi + 1 on is 2. From mid to hi is not yet looked at.

1. Look at a[mid].
2. If it is 0: swap it with a[lo], then move lo and mid right.
3. If it is 1: it is already in the right zone, move mid right.
4. If it is 2: swap it with a[hi], then move hi left. Do not move mid: the swapped-in number is unknown.
5. Stop when mid passes hi.`,
    pseudo: `procedure dutchFlag(A)
  lo <- 0; mid <- 0; hi <- length(A) - 1
  while mid <= hi
    if A[mid] = 0 then swap A[lo], A[mid]; lo++; mid++
    else if A[mid] = 1 then mid++
    else swap A[mid], A[hi]; hi--`,
    uses: ["Sorting by three categories (colors, priorities, low/medium/high).", "The partition step of three-way quick sort.", "Moving all items of one kind to one side."],
    pitfalls: ["After swapping with hi, do not advance mid: the new number is unchecked.", "The loop condition is mid <= hi, not mid < hi.", "It needs exactly three kinds of values."],
    variants: [["Move zeros to the end", "The same idea with only two zones."]],
    related: ["two-pointers", "quick-sort"],
    spec: [f.arr("arr", "Array", "Only the values 0, 1 and 2.", { minLength: 3, maxLength: 8, min: 0, max: 2, def: [2, 0, 2, 1, 1, 0, 1, 2] })],
    code: `
const values = inputs.arr.slice();
const n = values.length;
const A = viz.array("A", values);
A.createMark("lo", 0);
A.createMark("mid", 0);
A.createMark("hi", n - 1);
viz.say("Dutch national flag: sort 0s, 1s and 2s in one pass. Left of lo are 0s, right of hi are 2s, and mid scans the numbers not yet looked at.");
const mv = (m, i) => { if (i >= 0 && i < n) A.moveMarkTo(i, m); };
let lo = 0;
let mid = 0;
let hi = n - 1;
let lit = false;
while (mid <= hi) {
  const v = values[mid];
  viz.step();
  if (lit) A.clearHighlight();
  lit = true;
  A.highlight(mid, ORANGE);
  if (v === 0) {
    if (lo !== mid) {
      values[mid] = values[lo];
      values[lo] = 0;
      A.swap(lo, mid);
    }
    lo++;
    mid++;
    mv("lo", lo);
    mv("mid", mid);
    viz.say("It is a 0, so it belongs at the front: swap it with position lo, then move lo and mid right.");
  } else if (v === 1) {
    mid++;
    mv("mid", mid);
    viz.say("It is a 1, which is already in the middle zone, so just move mid right.");
  } else {
    if (mid !== hi) {
      values[mid] = values[hi];
      values[hi] = 2;
      A.swap(mid, hi);
    }
    hi--;
    mv("hi", hi);
    viz.say("It is a 2, so it belongs at the back: swap it with position hi and move hi left. The swapped-in number is still unchecked.");
  }
}
viz.step();
A.clearHighlight();
for (let k = 0; k < n; k++) A.highlight(k, values[k] === 0 ? BLUE : values[k] === 1 ? PURPLE : ORANGE);
viz.say("Done! All the 0s (blue), then the 1s (purple), then the 2s (orange).");
`,
  }),
];
