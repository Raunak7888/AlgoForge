/* R9-MANAGED: catalog categories. id equals slug. sortOrder is unique, so the order is deterministic. */
export interface CatalogCategory {
  id: string;
  label: string;
  description: string;
  iconName: string;
  sortOrder: number;
}

export const CATEGORIES: readonly CatalogCategory[] = [
  { id: "sorting", label: "Sorting", description: "Put items in order.", iconName: "sort", sortOrder: 1 },
  { id: "searching", label: "Searching", description: "Find items in a collection.", iconName: "search", sortOrder: 2 },
  { id: "graph-traversal", label: "Graph traversal", description: "Visit the vertices of a graph.", iconName: "graph", sortOrder: 3 },
  { id: "data-structures", label: "Data structures", description: "Stacks, queues and linked lists in action.", iconName: "data-structure", sortOrder: 4 },
  { id: "hashing", label: "Hashing", description: "Hash tables, collisions and resizing.", iconName: "hash", sortOrder: 5 },
  { id: "trees", label: "Trees", description: "Binary search trees and their operations.", iconName: "tree", sortOrder: 6 },
  { id: "dynamic-programming", label: "Dynamic programming", description: "Solve big problems from remembered small ones.", iconName: "table", sortOrder: 7 },
  { id: "two-pointers", label: "Two pointers", description: "Two pointers and sliding windows over arrays.", iconName: "pointers", sortOrder: 8 },
];
