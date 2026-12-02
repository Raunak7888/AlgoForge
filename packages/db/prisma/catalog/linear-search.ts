import { CATALOG_SCRIPTS } from "@algoforge/visualizer-core/catalog-scripts";
import { defineAlgorithm } from "./types";

export default defineAlgorithm({
  slug: "linear-search",
  name: "Linear Search",
  description: "Checks every element in order until the target is found.",
  categoryId: "searching",
  difficulty: "beginner",
  tags: ["searching", "sequential"],
  complexity: { time: { best: "O(1)", average: "O(n)", worst: "O(n)" }, space: "O(1)" },
  javascript: `function linearSearch(arr, target) {
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] === target) return i;
  }
  return -1;
}`,
  python: `def linear_search(arr, target):
    for i, value in enumerate(arr):
        if value == target:
            return i
    return -1`,
  content: {
    overview:
      "Linear search looks at each element from left to right and stops at the first match. It needs no sorting and no setup, so it works on any list. The price is time: in the worst case it reads every element.",
    howItWorks: `Start at index 0. Compare the element with the target. If equal, return the index. If not, move to the next index. If you pass the last element, the target is not there: return -1.

Search for 15 in \`[4, 8, 15, 16]\`:

1. Index 0 holds 4. Not 15.
2. Index 1 holds 8. Not 15.
3. Index 2 holds 15. Found. Return 2.

If the target is first, one check is enough (best case). If it is last or missing, every element is checked (worst case).`,
    pseudocode: `procedure linearSearch(A, target)
  for i from 0 to length(A) - 1
    if A[i] = target then return i
  return -1`,
    useCases: [
      "Small lists, where setup cost would beat the search cost.",
      "Unsorted data that you search only once.",
      "Linked lists and streams, where you cannot jump to the middle.",
    ],
    pitfalls: [
      "It returns the first match only. Duplicates later in the list are not reported.",
      "Decide how to signal 'not found'. -1 is fine for indexes, but not if -1 is a valid result.",
      "For many searches on the same data, sort once and use binary search, or build a hash map.",
      "Comparing floating-point numbers with equality can miss near matches.",
    ],
    variants: [
      { name: "Sentinel search", note: "Put the target at the end first, so the loop needs no bounds check. Check afterwards whether the hit was the sentinel." },
      { name: "Find all matches", note: "Do not stop at the first hit. Collect every matching index." },
    ],
    prerequisites: [],
    relatedSlugs: ["binary-search"],
  },
  script: CATALOG_SCRIPTS["linear-search"],
});
