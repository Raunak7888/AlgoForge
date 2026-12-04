import { CATALOG_SCRIPTS } from "@algoforge/visualizer-core/catalog-scripts";
import { defineAlgorithm } from "./types";

export default defineAlgorithm({
  slug: "binary-search",
  name: "Binary Search",
  description: "Halves a sorted array on every step to locate the target.",
  categoryId: "searching",
  difficulty: "beginner",
  tags: ["searching", "divide-and-conquer", "sorted-input"],
  complexity: { time: { best: "O(1)", average: "O(log n)", worst: "O(log n)" }, space: "O(1)" },
  javascript: `function binarySearch(arr, target) {
  let lo = 0, hi = arr.length - 1;
  while (lo <= hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (arr[mid] === target) return mid;
    if (arr[mid] < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}`,
  python: `def binary_search(arr, target):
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
  content: {
    overview:
      "Binary search finds a value in a sorted array by cutting the search area in half each step. Look at the middle. If it is the target, done. If the target is bigger, discard the left half. If smaller, discard the right half. Doubling the data adds only one more step.",
    howItWorks: `Keep two bounds, \`lo\` and \`hi\`, around the part that may still hold the target.

1. Pick \`mid\` between them.
2. If \`arr[mid]\` equals the target, return \`mid\`.
3. If \`arr[mid]\` is smaller, the target must be to the right: set \`lo = mid + 1\`.
4. If larger, set \`hi = mid - 1\`.
5. If \`lo\` passes \`hi\`, the search area is empty: return -1.

Search for 9 in \`[1, 3, 5, 7, 9, 11]\`:

- lo = 0, hi = 5, mid = 2 holds 5. 5 < 9, so lo = 3.
- lo = 3, hi = 5, mid = 4 holds 9. Found.

The sorted order is what makes discarding a half safe.`,
    pseudocode: `procedure binarySearch(A, target)   // A is sorted
  lo <- 0; hi <- length(A) - 1
  while lo <= hi
    mid <- lo + floor((hi - lo) / 2)
    if A[mid] = target then return mid
    if A[mid] < target then lo <- mid + 1
    else hi <- mid - 1
  return -1`,
    useCases: [
      "Looking up a value in a large sorted array or sorted file.",
      "Finding where to insert a value so the array stays sorted.",
      "Searching an answer range: the smallest x for which a yes/no test turns true.",
    ],
    pitfalls: [
      "The input must be sorted. On unsorted data the result is wrong, with no error.",
      "Write mid as lo + (hi - lo) / 2. The form (lo + hi) / 2 can overflow in languages with fixed-size integers.",
      "Update with mid + 1 and mid - 1. Using mid can loop forever.",
      "With duplicates, it returns some match, not necessarily the first or last.",
    ],
    variants: [
      { name: "Lower bound", note: "Returns the first position whose value is not smaller than the target. Handles duplicates and insert positions." },
      { name: "Recursive binary search", note: "Same idea with the bounds passed as arguments. Uses O(log n) stack." },
    ],
    prerequisites: ["linear-search"],
    relatedSlugs: ["linear-search"],
  },
  script: CATALOG_SCRIPTS["binary-search"],
});
