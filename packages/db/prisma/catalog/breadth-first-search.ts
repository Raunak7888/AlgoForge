import { CATALOG_SCRIPTS } from "@algoforge/visualizer-core/catalog-scripts";
import { defineAlgorithm } from "./types";

export default defineAlgorithm({
  slug: "breadth-first-search",
  name: "Breadth-First Search",
  description: "Visits a graph level by level using a queue.",
  categoryId: "graph-traversal",
  difficulty: "intermediate",
  tags: ["graph", "traversal", "queue"],
  complexity: { time: { best: "O(V + E)", average: "O(V + E)", worst: "O(V + E)" }, space: "O(V)" },
  javascript: `function bfs(graph, start) {
  const seen = new Set([start]);
  const queue = [start];
  const order = [];
  while (queue.length) {
    const node = queue.shift();
    order.push(node);
    for (const next of graph[node] ?? []) {
      if (!seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  return order;
}`,
  python: `from collections import deque

def bfs(graph, start):
    seen, queue, order = {start}, deque([start]), []
    while queue:
        node = queue.popleft()
        order.append(node)
        for nxt in graph.get(node, []):
            if nxt not in seen:
                seen.add(nxt)
                queue.append(nxt)
    return order`,
  content: {
    overview:
      "Breadth-first search explores a graph in rings. It visits the start vertex, then all its neighbours, then their neighbours, and so on. A queue keeps the order. In a graph with no weights, the first time BFS reaches a vertex is along a shortest path.",
    howItWorks: `Use a queue (first in, first out) and a set of seen vertices.

1. Mark the start vertex as seen and put it in the queue.
2. Take the front vertex out of the queue and visit it.
3. For each neighbour not yet seen: mark it seen and put it at the back of the queue.
4. Repeat from step 2 until the queue is empty.

Graph: A-B, A-C, B-D. Start at A.

- Queue \`[A]\`. Visit A. Add B and C: queue \`[B, C]\`.
- Visit B. Add D: queue \`[C, D]\`.
- Visit C. Its only neighbour A is seen. Queue \`[D]\`.
- Visit D. Queue empty. Order: A, B, C, D.

Mark vertices as seen when you **add** them to the queue, not when you take them out. That way no vertex enters the queue twice.`,
    pseudocode: `procedure BFS(G, start)
  mark start as seen
  queue <- [start]
  while queue is not empty
    v <- dequeue(queue)
    visit v
    for each neighbour w of v
      if w is not seen then
        mark w as seen
        enqueue(queue, w)`,
    useCases: [
      "Shortest path by number of edges in an unweighted graph.",
      "Finding everything within k steps: friends of friends, nearby pages.",
      "Level-order traversal of a tree.",
      "Flood fill and grid mazes.",
    ],
    pitfalls: [
      "Marking as seen only when dequeuing lets one vertex enter the queue many times.",
      "In JavaScript, queue.shift() costs O(n) per call. For large graphs, keep a head index instead.",
      "On a disconnected graph, one run reaches only one component. Start again from every unseen vertex to cover all.",
      "With edge weights, BFS does not find the cheapest path. Use Dijkstra.",
    ],
    variants: [
      { name: "Multi-source BFS", note: "Put several start vertices in the queue at once. Gives the distance to the nearest source." },
      { name: "Bidirectional BFS", note: "Search from both ends and stop when the two searches meet. Far fewer vertices are visited." },
    ],
    prerequisites: [],
    relatedSlugs: ["depth-first-search"],
  },
  script: CATALOG_SCRIPTS["breadth-first-search"],
});
