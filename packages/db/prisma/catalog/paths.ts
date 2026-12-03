/* R10-MANAGED: learning paths over catalog algorithms. Only algorithms that exist in the catalog may be listed.
 * "Data Structures Fundamentals" and "Dynamic Programming Foundations" are not here yet: the catalog has no algorithm for them. */
export interface CatalogPathItem {
  slug: string;
  note?: string;
}
export interface CatalogPath {
  /** Stable id, so every machine seeds the same row. */
  id: string;
  slug: string;
  title: string;
  description: string;
  sortOrder: number;
  items: readonly CatalogPathItem[];
}

export const PATHS: readonly CatalogPath[] = [
  {
    id: "path_sorting-and-searching",
    slug: "sorting-and-searching",
    title: "Sorting and Searching",
    description: "Put items in order and find them again: two sorts, then two ways to search.",
    sortOrder: 1,
    items: [
      { slug: "bubble-sort", note: "The simplest sort: swap neighbours that are out of order." },
      { slug: "merge-sort", note: "Divide and conquer: split, sort the halves, merge them." },
      { slug: "linear-search", note: "Check every element one by one." },
      { slug: "binary-search", note: "Halve a sorted array at every step." },
    ],
  },
  {
    id: "path_graph-traversal",
    slug: "graph-traversal",
    title: "Graph Traversal",
    description: "Two ways to visit every vertex of a graph.",
    sortOrder: 2,
    items: [
      { slug: "breadth-first-search", note: "Visit the nearest vertices first, using a queue." },
      { slug: "depth-first-search", note: "Go as deep as possible first, using a stack." },
    ],
  },
];
