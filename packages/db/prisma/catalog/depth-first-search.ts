import { CATALOG_SCRIPTS } from "@algoforge/visualizer-core/catalog-scripts";
import { defineAlgorithm } from "./types";

export default defineAlgorithm({
  slug: "depth-first-search",
  name: "Depth-First Search",
  description: "Explores as far as possible along each branch before backtracking.",
  categoryId: "graph-traversal",
  difficulty: "intermediate",
  tags: ["graph", "traversal", "recursion"],
  complexity: { time: { best: "O(V + E)", average: "O(V + E)", worst: "O(V + E)" }, space: "O(V)" },
  javascript: `function dfs(graph, start, seen = new Set()) {
  seen.add(start);
  const order = [start];
  for (const next of graph[start] ?? []) {
    if (!seen.has(next)) order.push(...dfs(graph, next, seen));
  }
  return order;
}`,
  python: `def dfs(graph, start, seen=None):
    seen = seen if seen is not None else set()
    seen.add(start)
    order = [start]
    for nxt in graph.get(start, []):
        if nxt not in seen:
            order.extend(dfs(graph, nxt, seen))
    return order`,
  content: {
    overview:
      "Depth-first search follows one path as deep as it can go. When it hits a dead end, it backs up to the last vertex with an unvisited neighbour and tries another way. A stack drives it, either your own or the call stack of recursion.",
    howItWorks: `Visit a vertex, then try each neighbour in turn. For each unseen neighbour, repeat the same steps on it. When a vertex has no unseen neighbours left, return to the vertex you came from. That return is **backtracking**.

Graph: A-B, A-C, B-D. Start at A.

1. Visit A. Go to B (first neighbour).
2. Visit B. Go to D.
3. Visit D. No unseen neighbours: back up to B, then to A.
4. From A, go to C. Visit C. Done.

Order: A, B, D, C. The order depends on the order of each neighbour list. The animation shows the stack: push when going deeper, pop when backtracking.`,
    pseudocode: `procedure DFS(G, v, seen)
  mark v as seen
  visit v
  for each neighbour w of v
    if w is not seen then
      DFS(G, w, seen)`,
    useCases: [
      "Detecting cycles in a graph.",
      "Topological ordering of tasks that depend on each other.",
      "Finding connected components.",
      "Solving mazes and puzzles that need backtracking.",
    ],
    pitfalls: [
      "Without a seen set, a cycle makes the search run forever.",
      "Recursion depth can reach V. A long chain overflows the call stack. Use an explicit stack for large graphs.",
      "The visit order changes with the neighbour order. Do not rely on one fixed order.",
      "DFS does not find shortest paths. The first path it finds can be very long.",
    ],
    variants: [
      { name: "Iterative DFS", note: "Replace recursion with your own stack. Safe for deep graphs." },
      { name: "Pre-order and post-order", note: "Act when you enter a vertex, or when you leave it. Post-order is the base of topological sort." },
    ],
    prerequisites: [],
    relatedSlugs: ["breadth-first-search"],
  },
  script: CATALOG_SCRIPTS["depth-first-search"],
});
