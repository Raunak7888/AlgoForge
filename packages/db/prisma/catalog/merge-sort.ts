import { CATALOG_SCRIPTS } from "@algoforge/visualizer-core/catalog-scripts";
import { defineAlgorithm } from "./types";

export default defineAlgorithm({
  slug: "merge-sort",
  name: "Merge Sort",
  description: "Splits the array in halves, sorts each half recursively and merges them.",
  categoryId: "sorting",
  difficulty: "intermediate",
  tags: ["sorting", "divide-and-conquer", "stable"],
  complexity: { time: { best: "O(n log n)", average: "O(n log n)", worst: "O(n log n)" }, space: "O(n)" },
  javascript: `function mergeSort(arr) {
  if (arr.length <= 1) return arr;
  const mid = Math.floor(arr.length / 2);
  const left = mergeSort(arr.slice(0, mid));
  const right = mergeSort(arr.slice(mid));
  const out = [];
  let i = 0, j = 0;
  while (i < left.length && j < right.length) {
    out.push(left[i] <= right[j] ? left[i++] : right[j++]);
  }
  return out.concat(left.slice(i), right.slice(j));
}`,
  python: `def merge_sort(arr):
    if len(arr) <= 1:
        return list(arr)
    mid = len(arr) // 2
    left, right = merge_sort(arr[:mid]), merge_sort(arr[mid:])
    out, i, j = [], 0, 0
    while i < len(left) and j < len(right):
        if left[i] <= right[j]:
            out.append(left[i]); i += 1
        else:
            out.append(right[j]); j += 1
    return out + left[i:] + right[j:]`,
  content: {
    overview:
      "Merge sort cuts the array in half, sorts each half, and merges the two sorted halves into one. A one-item array is already sorted, so the cutting always ends. The work is the same on every input, which makes it dependable.",
    howItWorks: `Two ideas carry the whole algorithm.

1. **Split.** Cut the array in the middle. Repeat on each half until every piece holds one item.
2. **Merge.** Join two sorted pieces. Keep a pointer at the front of each piece. Take the smaller front item. Repeat until one piece is empty, then copy the rest of the other.

Take \`[5, 2, 4, 1]\`:

- Split into \`[5, 2]\` and \`[4, 1]\`, then into \`[5] [2] [4] [1]\`.
- Merge \`[5]\` and \`[2]\` into \`[2, 5]\`. Merge \`[4]\` and \`[1]\` into \`[1, 4]\`.
- Merge \`[2, 5]\` and \`[1, 4]\`: take 1, take 2, take 4, then copy 5. Result \`[1, 2, 4, 5]\`.

**About the animation.** It shows each merge result on one array, using swap and update. A real merge writes into a second array. That second array is why the space cost is O(n).`,
    pseudocode: `procedure mergeSort(A)
  if length(A) <= 1 then return A
  mid <- floor(length(A) / 2)
  left <- mergeSort(A[0 .. mid - 1])
  right <- mergeSort(A[mid .. end])
  return merge(left, right)

procedure merge(L, R)
  out <- empty list; i <- 0; j <- 0
  while i < length(L) and j < length(R)
    if L[i] <= R[j] then append L[i] to out; i <- i + 1
    else append R[j] to out; j <- j + 1
  append the rest of L, then the rest of R, to out
  return out`,
    useCases: [
      "Sorting large arrays when you need a guaranteed O(n log n) time.",
      "Stable sorting: equal items keep their original order.",
      "Sorting linked lists, where merging needs no extra array.",
      "External sorting: files too big for memory are sorted in chunks, then merged.",
    ],
    pitfalls: [
      "Use <= when comparing the fronts. Using < breaks stability.",
      "Slicing copies data. Copying inside every call raises the constant cost. Pass index ranges for large inputs.",
      "It needs O(n) extra space. If memory is tight, consider heap sort.",
      "The O(n log n) bound holds for every input. It does not get faster on sorted data.",
    ],
    variants: [
      { name: "Bottom-up merge sort", note: "Starts with pieces of size 1 and merges pairs, doubling the size. No recursion." },
      { name: "Natural merge sort", note: "Starts from runs that are already sorted, so nearly sorted data costs less." },
    ],
    prerequisites: [],
    relatedSlugs: ["bubble-sort"],
  },
  script: CATALOG_SCRIPTS["merge-sort"],
});
