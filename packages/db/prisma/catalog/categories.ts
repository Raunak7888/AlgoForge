/* R9-MANAGED: catalog categories. id equals slug. sortOrder is unique, so the order is deterministic. */
export interface CatalogCategory {
  id: string;
  label: string;
  description: string;
  iconName: string;
  sortOrder: number;
}

export const CATEGORIES: readonly CatalogCategory[] = [
  { id: "searching", label: "Searching", description: "Find an item in a collection.", iconName: "search", sortOrder: 1 },
  { id: "sorting", label: "Sorting", description: "Put items in order.", iconName: "sort", sortOrder: 2 },
  { id: "array-techniques", label: "Array Techniques", description: "Pointers, windows and running sums over arrays.", iconName: "pointers", sortOrder: 3 },
  { id: "linked-list", label: "Linked List", description: "Rewire and walk linked nodes.", iconName: "data-structure", sortOrder: 4 },
  { id: "stack-queue", label: "Stack and Queue", description: "Last-in-first-out and first-in-first-out problems.", iconName: "data-structure", sortOrder: 5 },
  { id: "tree-bst", label: "Tree and BST", description: "Binary search trees and tree traversals.", iconName: "tree", sortOrder: 6 },
  { id: "graph", label: "Graph", description: "Traversal, shortest paths, ordering and connectivity.", iconName: "graph", sortOrder: 7 },
  { id: "hash", label: "Hash", description: "Hash maps, hash sets and hash tables.", iconName: "hash", sortOrder: 8 },
  { id: "dynamic-programming", label: "Dynamic Programming", description: "Solve big problems from remembered small ones.", iconName: "table", sortOrder: 9 },
];
