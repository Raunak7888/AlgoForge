import { CATALOG_SCRIPTS } from "@algoforge/visualizer-core/catalog-scripts";
import { defineAlgorithm } from "./types";

export default defineAlgorithm({
  slug: "bubble-sort",
  name: "Bubble Sort",
  description: "Repeatedly swaps adjacent elements that are out of order until the array is sorted.",
  categoryId: "sorting",
  difficulty: "beginner",
  tags: ["sorting", "comparison", "in-place"],
  complexity: { time: { best: "O(n)", average: "O(n^2)", worst: "O(n^2)" }, space: "O(1)" },
  javascript: `function bubbleSort(arr) {
  const a = [...arr];
  for (let i = 0; i < a.length - 1; i++) {
    let swapped = false;
    for (let j = 0; j < a.length - 1 - i; j++) {
      if (a[j] > a[j + 1]) {
        [a[j], a[j + 1]] = [a[j + 1], a[j]];
        swapped = true;
      }
    }
    if (!swapped) break;
  }
  return a;
}`,
  python: `def bubble_sort(arr):
    a = list(arr)
    for i in range(len(a) - 1):
        swapped = False
        for j in range(len(a) - 1 - i):
            if a[j] > a[j + 1]:
                a[j], a[j + 1] = a[j + 1], a[j]
                swapped = True
        if not swapped:
            break
    return a`,
  content: {
    overview:
      "Bubble sort walks over the array again and again. Each walk compares neighbours and swaps them when they are in the wrong order. After pass k, the k largest values sit at the end, in their final places. Simple to write and easy to see, but slow on big inputs.",
    howItWorks: `One **pass** compares every neighbouring pair from the left. If the left value is bigger, swap the two. The biggest value in the unsorted part "bubbles" to the right end.

Take \`[5, 3, 8, 1]\`:

1. **Pass 1.** 5 > 3, swap: \`[3, 5, 8, 1]\`. 5 < 8, keep. 8 > 1, swap: \`[3, 5, 1, 8]\`. The 8 is now final. (This is the pass the animation shows.)
2. **Pass 2.** 3 < 5, keep. 5 > 1, swap: \`[3, 1, 5, 8]\`. The 5 is final.
3. **Pass 3.** 3 > 1, swap: \`[1, 3, 5, 8]\`. Sorted.

Each pass can stop one place earlier, because the tail is already final. A \`swapped\` flag lets the loop stop the moment a full pass makes no swap. That flag is what gives the O(n) best case.`,
    pseudocode: `procedure bubbleSort(A)
  n <- length(A)
  for i from 0 to n - 2
    swapped <- false
    for j from 0 to n - 2 - i
      if A[j] > A[j + 1] then
        swap A[j] and A[j + 1]
        swapped <- true
    if swapped is false then stop
  return A`,
    useCases: [
      "Teaching how sorting works and what a loop invariant is.",
      "Tiny arrays, where the simple code matters more than speed.",
      "Checking whether data is already sorted: one pass with no swap proves it, in O(n).",
    ],
    pitfalls: [
      "Without the swapped flag, the best case is O(n^2), not O(n).",
      "The inner loop must stop at n - 2 - i. Scanning the sorted tail again wastes work.",
      "Compare a[j] with a[j + 1] only while j + 1 is inside the array.",
      "Too slow for large inputs. Use merge sort or the built-in sort instead.",
    ],
    variants: [
      { name: "Cocktail shaker sort", note: "Bubbles forward, then backward, in each round. Helps when a small value sits at the far end." },
      { name: "Odd-even sort", note: "Compares odd pairs, then even pairs. The pairs are independent, so it fits parallel hardware." },
    ],
    prerequisites: [],
    relatedSlugs: ["merge-sort"],
  },
  script: CATALOG_SCRIPTS["bubble-sort"],
});
