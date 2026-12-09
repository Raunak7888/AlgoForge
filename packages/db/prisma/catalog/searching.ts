import { algo, f } from "./build";

const sortedArr = (def: number[]) =>
  f.arr("arr", "Sorted array", "Numbers in ascending order, no repeats.", { minLength: 2, maxLength: 10, min: 0, max: 99, sorted: true, unique: true, def });

export const SEARCHING = [
  algo({
    slug: "linear-search", name: "Linear Search", cat: "searching", level: "beginner",
    tags: ["searching", "sequential"], time: ["O(1)", "O(n)", "O(n)"], space: "O(1)",
    desc: "Checks every element in order until the target is found.",
    js: `function linearSearch(arr, target) {
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] === target) return i;
  }
  return -1;
}`,
    py: `def linear_search(arr, target):
    for i, value in enumerate(arr):
        if value == target:
            return i
    return -1`,
    overview: "Linear search looks at each element from left to right and stops at the first match. It needs no sorting and no setup, so it works on any list. The price is time: in the worst case it reads every element.",
    how: `Start at index 0. Compare the element with the target. If equal, return the index. If not, move on. If you pass the last element, the target is not there: return -1.

1. Check position 0, then 1, then 2, and so on.
2. Stop at the first match (best case: one check).
3. If nothing matches, every element was checked (worst case).`,
    pseudo: `procedure linearSearch(A, target)
  for i from 0 to length(A) - 1
    if A[i] = target then return i
  return -1`,
    uses: ["Small lists, where setup cost would beat the search cost.", "Unsorted data that you search only once.", "Linked lists and streams, where you cannot jump to the middle."],
    pitfalls: ["It returns the first match only. Later duplicates are not reported.", "Decide how to signal 'not found'. -1 is fine for indexes.", "For many searches on the same data, sort once and use binary search or build a hash map."],
    variants: [["Sentinel search", "Put the target at the end first, so the loop needs no bounds check."], ["Find all matches", "Do not stop at the first hit. Collect every matching index."]],
    related: ["binary-search"],
    spec: [
      f.arr("arr", "Array", "The numbers to search through.", { minLength: 2, maxLength: 8, min: 0, max: 99, def: [7, 3, 9, 4, 12, 5] }),
      f.int("target", "Target", "The number to look for.", 0, 99, 4),
    ],
    code: `
const values = inputs.arr.slice();
const target = inputs.target;
const A = viz.array("A", values);
viz.say("Linear search: look at the numbers one by one, from the left, until we find " + target + ".");
let found = -1;
let shown = false;
for (let i = 0; i < values.length && found < 0; i++) {
  viz.step();
  if (shown) A.clearHighlight();
  shown = true;
  A.highlight(i, ORANGE);
  if (values[i] === target) {
    found = i;
    A.highlight(i, GREEN);
    viz.say("Position " + i + " holds " + values[i] + ". That is " + target + ", so we stop. Done!");
  } else {
    viz.say(values[i] + " is not " + target + ", so move on to the next number.");
  }
}
if (found < 0) {
  viz.step();
  A.clearHighlight();
  viz.say("Every number was checked and " + target + " is not in the list.");
}
`,
  }),

  algo({
    slug: "binary-search", name: "Binary Search", cat: "searching", level: "beginner",
    tags: ["searching", "divide-and-conquer", "sorted-input"], time: ["O(1)", "O(log n)", "O(log n)"], space: "O(1)",
    desc: "Halves a sorted array on every step to locate the target.",
    js: `function binarySearch(arr, target) {
  let lo = 0, hi = arr.length - 1;
  while (lo <= hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (arr[mid] === target) return mid;
    if (arr[mid] < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}`,
    py: `def binary_search(arr, target):
    lo, hi = 0, len(arr) - 1
    while lo <= hi:
        mid = lo + (hi - lo) // 2
        if arr[mid] == target:
            return mid
        if arr[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1`,
    overview: "Binary search finds a value in a sorted array by cutting the search area in half each step. Look at the middle. If it is the target, done. If the target is bigger, discard the left half. If smaller, discard the right half. Doubling the data adds only one more step.",
    how: `Keep two bounds, lo and hi, around the part that may still hold the target.

1. Pick mid between them.
2. If arr[mid] equals the target, return mid.
3. If arr[mid] is smaller, the target must be to the right: set lo = mid + 1.
4. If larger, set hi = mid - 1.
5. If lo passes hi, the search area is empty: return -1.

The sorted order is what makes discarding a half safe.`,
    pseudo: `procedure binarySearch(A, target)   // A is sorted
  lo <- 0; hi <- length(A) - 1
  while lo <= hi
    mid <- lo + floor((hi - lo) / 2)
    if A[mid] = target then return mid
    if A[mid] < target then lo <- mid + 1
    else hi <- mid - 1
  return -1`,
    uses: ["Looking up a value in a large sorted array or file.", "Finding where to insert a value so the array stays sorted.", "Searching an answer range: the smallest x for which a yes/no test turns true."],
    pitfalls: ["The input must be sorted. On unsorted data the result is wrong, with no error.", "Write mid as lo + (hi - lo) / 2. The form (lo + hi) / 2 can overflow with fixed-size integers.", "Update with mid + 1 and mid - 1. Using mid can loop forever."],
    variants: [["Lower bound", "Returns the first position whose value is not smaller than the target. Handles duplicates."], ["Recursive binary search", "Same idea with the bounds passed as arguments. Uses O(log n) stack."]],
    pre: ["linear-search"], related: ["jump-search", "interpolation-search"],
    spec: [sortedArr([2, 5, 8, 12, 16, 23, 38, 56]), f.int("target", "Target", "The number to look for.", 0, 99, 23)],
    code: `
const values = inputs.arr.slice();
const target = inputs.target;
const n = values.length;
const A = viz.array("A", values);
A.createMark("lo", 0);
A.createMark("hi", n - 1);
A.createMark("mid", 0);
viz.say("Binary search: the list is sorted, so check the middle and throw away the half that cannot hold " + target + ".");
const mv = (m, i) => { if (i >= 0 && i < n) A.moveMarkTo(i, m); };
let lo = 0;
let hi = n - 1;
let found = -1;
let shown = false;
while (lo <= hi && found < 0) {
  const mid = Math.floor((lo + hi) / 2);
  viz.step();
  if (shown) A.clearHighlight();
  shown = true;
  mv("lo", lo);
  mv("hi", hi);
  mv("mid", mid);
  A.highlight(mid, ORANGE);
  if (values[mid] === target) {
    found = mid;
    A.highlight(mid, GREEN);
    viz.say("The middle number is " + values[mid] + ". That is " + target + ", found at position " + mid + ". Done!");
  } else if (values[mid] < target) {
    viz.say("The middle number " + values[mid] + " is smaller than " + target + ", so the left half cannot hold it. Search the right half.");
    lo = mid + 1;
  } else {
    viz.say("The middle number " + values[mid] + " is bigger than " + target + ", so the right half cannot hold it. Search the left half.");
    hi = mid - 1;
  }
}
if (found < 0) {
  viz.step();
  A.clearHighlight();
  viz.say("The search area is empty, so " + target + " is not in the list.");
}
`,
  }),

  algo({
    slug: "jump-search", name: "Jump Search", cat: "searching", level: "beginner",
    tags: ["searching", "sorted-input", "blocks"], time: ["O(1)", "O(sqrt(n))", "O(sqrt(n))"], space: "O(1)",
    desc: "Jumps ahead in fixed blocks of about the square root of n, then scans back inside one block.",
    js: `function jumpSearch(arr, target) {
  const n = arr.length;
  const step = Math.max(1, Math.floor(Math.sqrt(n)));
  let prev = 0, cur = step - 1;
  while (cur < n - 1 && arr[cur] < target) {
    prev = cur + 1;
    cur += step;
  }
  for (let i = prev; i <= Math.min(cur, n - 1); i++) {
    if (arr[i] === target) return i;
  }
  return -1;
}`,
    py: `import math

def jump_search(arr, target):
    n = len(arr)
    step = max(1, int(math.sqrt(n)))
    prev, cur = 0, step - 1
    while cur < n - 1 and arr[cur] < target:
        prev = cur + 1
        cur += step
    for i in range(prev, min(cur, n - 1) + 1):
        if arr[i] == target:
            return i
    return -1`,
    overview: "Jump search is a middle road between linear and binary search. On a sorted array it leaps ahead in blocks of about the square root of n until it passes the target, then scans only the last block.",
    how: `Choose a block size m close to the square root of n.

1. Look at the last element of the current block.
2. If it is smaller than the target, jump to the next block.
3. When the block's last element is at least the target, the target can only be inside that block.
4. Scan that block from left to right.

With 16 numbers the block size is 4, so at most 4 jumps and 4 scans.`,
    pseudo: `procedure jumpSearch(A, target)
  m <- floor(sqrt(length(A)))
  prev <- 0; cur <- m - 1
  while cur < length(A) - 1 and A[cur] < target
    prev <- cur + 1; cur <- cur + m
  for i from prev to min(cur, length(A) - 1)
    if A[i] = target then return i
  return -1`,
    uses: ["Sorted data where jumping forward is cheap but jumping backward is costly (for example tapes).", "When binary search's jumps back and forth are too expensive."],
    pitfalls: ["The input must be sorted.", "The best block size is the square root of n. Other sizes make it slower.", "Binary search is usually faster when random access is cheap."],
    variants: [["Two-level jump search", "Jump with a big block, then jump again with a smaller block inside it."]],
    pre: ["linear-search"], related: ["binary-search", "interpolation-search"],
    spec: [sortedArr([2, 5, 8, 12, 16, 23, 38, 56, 72, 91]), f.int("target", "Target", "The number to look for.", 0, 99, 56)],
    code: `
const values = inputs.arr.slice();
const target = inputs.target;
const n = values.length;
const A = viz.array("A", values);
const m = Math.max(1, Math.floor(Math.sqrt(n)));
viz.say("Jump search: leap ahead in blocks of " + m + " until we reach a block that could hold " + target + ", then scan inside that block.");
let prev = 0;
let cur = m - 1;
let jumping = true;
let shown = false;
while (jumping) {
  const at = Math.min(cur, n - 1);
  viz.step();
  if (shown) A.clearHighlight();
  shown = true;
  A.highlight(at, ORANGE);
  if (values[at] < target && at < n - 1) {
    viz.say(values[at] + " is smaller than " + target + ", so jump ahead " + m + " places.");
    prev = at + 1;
    cur = cur + m;
  } else {
    viz.say("Position " + at + " holds " + values[at] + ", which is not smaller than " + target + ". The target can only be in positions " + prev + " to " + at + ".");
    cur = at;
    jumping = false;
  }
}
let found = -1;
for (let i = prev; i <= cur && found < 0; i++) {
  viz.step();
  A.clearHighlight();
  A.highlight(i, BLUE);
  if (values[i] === target) {
    found = i;
    A.highlight(i, GREEN);
    viz.say("Position " + i + " holds " + values[i] + ". Found " + target + ". Done!");
  } else {
    viz.say(values[i] + " is not " + target + ", check the next one in the block.");
  }
}
if (found < 0) {
  viz.step();
  A.clearHighlight();
  viz.say("The block does not hold " + target + ", so it is not in the list.");
}
`,
  }),

  algo({
    slug: "interpolation-search", name: "Interpolation Search", cat: "searching", level: "intermediate",
    tags: ["searching", "sorted-input", "estimate"], time: ["O(1)", "O(log log n)", "O(n)"], space: "O(1)",
    desc: "Guesses where the target sits from its value, like looking up a name in a phone book.",
    js: `function interpolationSearch(arr, target) {
  let lo = 0, hi = arr.length - 1;
  while (lo <= hi && target >= arr[lo] && target <= arr[hi]) {
    let pos = lo;
    if (arr[hi] !== arr[lo]) {
      pos = lo + Math.floor(((target - arr[lo]) * (hi - lo)) / (arr[hi] - arr[lo]));
    }
    if (arr[pos] === target) return pos;
    if (arr[pos] < target) lo = pos + 1;
    else hi = pos - 1;
  }
  return -1;
}`,
    py: `def interpolation_search(arr, target):
    lo, hi = 0, len(arr) - 1
    while lo <= hi and arr[lo] <= target <= arr[hi]:
        pos = lo
        if arr[hi] != arr[lo]:
            pos = lo + (target - arr[lo]) * (hi - lo) // (arr[hi] - arr[lo])
        if arr[pos] == target:
            return pos
        if arr[pos] < target:
            lo = pos + 1
        else:
            hi = pos - 1
    return -1`,
    overview: "Interpolation search is binary search with a smarter guess. Instead of always probing the middle, it estimates the position from the target's value. On evenly spread numbers it needs very few probes.",
    how: `Keep lo and hi like binary search, but compute the probe position from the values:

pos = lo + (target - A[lo]) * (hi - lo) / (A[hi] - A[lo])

1. If the target is outside A[lo] to A[hi], it is not in the list.
2. Probe pos. If it holds the target, done.
3. If A[pos] is smaller, set lo = pos + 1. Otherwise set hi = pos - 1.

If the values are spread evenly, the first guess is already close.`,
    pseudo: `procedure interpolationSearch(A, target)
  lo <- 0; hi <- length(A) - 1
  while lo <= hi and A[lo] <= target <= A[hi]
    pos <- lo + (target - A[lo]) * (hi - lo) / (A[hi] - A[lo])
    if A[pos] = target then return pos
    if A[pos] < target then lo <- pos + 1
    else hi <- pos - 1
  return -1`,
    uses: ["Large sorted arrays of evenly spread numbers (ids, timestamps).", "Looking up a name or word the way a person uses a phone book."],
    pitfalls: ["If the values are heavily skewed, it can degrade to O(n).", "Guard against A[hi] equal to A[lo], or the formula divides by zero.", "Use integer arithmetic carefully: the product can overflow."],
    variants: [["Interpolation-sequential search", "Use the estimate to find a block, then scan it."]],
    pre: ["binary-search"], related: ["jump-search"],
    spec: [sortedArr([3, 10, 17, 25, 31, 44, 52, 60, 77, 90]), f.int("target", "Target", "The number to look for.", 0, 99, 52)],
    code: `
const values = inputs.arr.slice();
const target = inputs.target;
const n = values.length;
const A = viz.array("A", values);
A.createMark("lo", 0);
A.createMark("hi", n - 1);
viz.say("Interpolation search: instead of the middle, guess the position from the value of " + target + ", like opening a phone book near the right letter.");
const mv = (m, i) => { if (i >= 0 && i < n) A.moveMarkTo(i, m); };
let lo = 0;
let hi = n - 1;
let found = -1;
let shown = false;
while (lo <= hi && found < 0 && target >= values[lo] && target <= values[hi]) {
  let pos = lo;
  if (values[hi] !== values[lo]) {
    pos = lo + Math.floor(((target - values[lo]) * (hi - lo)) / (values[hi] - values[lo]));
  }
  viz.step();
  if (shown) A.clearHighlight();
  shown = true;
  mv("lo", lo);
  mv("hi", hi);
  A.highlight(pos, ORANGE);
  if (values[pos] === target) {
    found = pos;
    A.highlight(pos, GREEN);
    viz.say("The guess is position " + pos + " and it holds " + values[pos] + ". Found " + target + ". Done!");
  } else if (values[pos] < target) {
    viz.say("The guess is position " + pos + ", holding " + values[pos] + ", which is too small. Everything up to it can go.");
    lo = pos + 1;
  } else {
    viz.say("The guess is position " + pos + ", holding " + values[pos] + ", which is too big. Everything from it onward can go.");
    hi = pos - 1;
  }
}
if (found < 0) {
  viz.step();
  if (shown) A.clearHighlight();
  viz.say(target + " is outside the remaining range, so it is not in the list.");
}
`,
  }),
];
