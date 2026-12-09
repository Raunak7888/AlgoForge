import { algo, f } from "./build";

/** Undirected adjacency lists (no repeats, sorted), plus vertex id and label helpers. */
const UNDIRECTED = `
const g = inputs.graph;
const n = g.vertices.length;
const adj = [];
for (let i = 0; i < n; i++) adj.push([]);
for (let e = 0; e < g.edges.length; e++) {
  const a = g.edges[e][0];
  const b = g.edges[e][1];
  if (adj[a].indexOf(b) < 0) adj[a].push(b);
  if (adj[b].indexOf(a) < 0) adj[b].push(a);
}
for (let i = 0; i < n; i++) adj[i].sort((x, y) => x - y);
const vid = (i) => "v" + (i + 1);
const label = (i) => g.vertices[i];
`;

const V6 = ["A", "B", "C", "D", "E", "F"];
const startField = f.int("start", "Start vertex", "Position of the start vertex (0 = first).", 0, 5, 0);

export const GRAPH = [
  algo({
    slug: "breadth-first-search", name: "Breadth-First Search", cat: "graph", level: "intermediate",
    tags: ["graph", "traversal", "queue", "shortest-path"], time: ["O(V + E)", "O(V + E)", "O(V + E)"], space: "O(V)",
    desc: "Visits a graph level by level using a queue.",
    js: `function bfs(graph, start) {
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
    py: `from collections import deque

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
    overview: "Breadth-first search explores a graph in rings. It visits the start vertex, then all its neighbours, then their neighbours, and so on. A queue keeps the order. In a graph with no weights, the first time BFS reaches a vertex is along a shortest path.",
    how: `Use a queue (first in, first out) and a set of discovered vertices.

1. Mark the start vertex as discovered and put it in the queue.
2. Take the front vertex out of the queue and visit it.
3. For each neighbour not yet discovered: mark it discovered and put it at the back of the queue.
4. Repeat from step 2 until the queue is empty.

Mark vertices when you add them to the queue, not when you take them out. That way no vertex enters the queue twice.`,
    pseudo: `procedure BFS(G, start)
  mark start as discovered
  queue <- [start]
  while queue is not empty
    v <- dequeue(queue)
    visit v
    for each neighbour w of v
      if w is not discovered then
        mark w as discovered
        enqueue(queue, w)`,
    uses: ["Shortest path by number of edges in an unweighted graph.", "Finding everything within k steps: friends of friends, nearby pages.", "Flood fill and grid mazes."],
    pitfalls: ["Marking only when dequeuing lets one vertex enter the queue many times.", "On a disconnected graph one run reaches only one component.", "With edge weights BFS does not find the cheapest path. Use Dijkstra."],
    variants: [["Multi-source BFS", "Put several start vertices in the queue at once."], ["Bidirectional BFS", "Search from both ends and stop when the searches meet."]],
    related: ["depth-first-search", "level-order-traversal", "dijkstra"],
    spec: [f.graph("graph", "Graph", "An undirected graph (up to 6 vertices).", { vertices: V6, edges: [[0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 5]] }), startField],
    code: UNDIRECTED + `
const s = Math.min(inputs.start, n - 1);
const G = viz.graph("G", { vertices: g.vertices, edges: g.edges });
const Q = viz.queue("Q");
const O = viz.array("O", []);
viz.say("Breadth-first search: visit the start vertex, then everything one step away, then two steps away, and so on. A queue keeps the order.");
const seen = [];
for (let i = 0; i < n; i++) seen.push(false);
seen[s] = true;
const queue = [s];
let visited = 0;
viz.step();
G.highlight(BLUE, vid(s));
Q.enqueue(label(s));
viz.say("Start at " + label(s) + ": mark it as discovered and put it in the queue.");
while (queue.length > 0) {
  const u = queue.shift();
  viz.step();
  Q.dequeue();
  G.highlight(GREEN, vid(u));
  O.append(label(u));
  visited++;
  viz.say("Take " + label(u) + " from the front of the queue and visit it.");
  const fresh = [];
  for (let k = 0; k < adj[u].length; k++) if (!seen[adj[u][k]]) fresh.push(adj[u][k]);
  if (fresh.length > 0) {
    viz.step();
    for (let k = 0; k < fresh.length; k++) {
      seen[fresh[k]] = true;
      queue.push(fresh[k]);
      Q.enqueue(label(fresh[k]));
      G.highlight(BLUE, vid(fresh[k]));
    }
    viz.say("Its undiscovered neighbours join the back of the queue: " + fresh.map(label).join(", ") + ".");
  }
}
viz.step();
for (let k = 0; k < visited; k++) O.highlight(k, GREEN);
viz.say("Done! The queue is empty. The output shows the order in which the vertices were visited.");
`,
  }),

  algo({
    slug: "depth-first-search", name: "Depth-First Search", cat: "graph", level: "intermediate",
    tags: ["graph", "traversal", "recursion", "stack"], time: ["O(V + E)", "O(V + E)", "O(V + E)"], space: "O(V)",
    desc: "Explores as far as possible along each branch before backtracking.",
    js: `function dfs(graph, start, seen = new Set()) {
  seen.add(start);
  const order = [start];
  for (const next of graph[start] ?? []) {
    if (!seen.has(next)) order.push(...dfs(graph, next, seen));
  }
  return order;
}`,
    py: `def dfs(graph, start, seen=None):
    seen = seen if seen is not None else set()
    seen.add(start)
    order = [start]
    for nxt in graph.get(start, []):
        if nxt not in seen:
            order.extend(dfs(graph, nxt, seen))
    return order`,
    overview: "Depth-first search follows one path as deep as it can go. When it hits a dead end, it backs up to the last vertex with an unvisited neighbour and tries another way. A stack drives it, either your own or the call stack of recursion.",
    how: `Visit a vertex, then try each neighbour in turn. For each unvisited neighbour, repeat the same steps on it. When a vertex has no unvisited neighbours left, return to the vertex you came from. That return is backtracking.

1. Visit the start vertex and push it on the stack.
2. Go to the first unvisited neighbour and repeat.
3. At a dead end, pop the vertex and go back.

The order depends on the order of each neighbour list. Green vertices are on the current path, purple ones are finished.`,
    pseudo: `procedure DFS(G, v, seen)
  mark v as seen
  visit v
  for each neighbour w of v
    if w is not seen then
      DFS(G, w, seen)`,
    uses: ["Detecting cycles in a graph.", "Topological ordering of tasks that depend on each other.", "Finding connected components, and solving mazes by backtracking."],
    pitfalls: ["Without a seen set, a cycle makes the search run forever.", "Recursion depth can reach V. Use an explicit stack for huge graphs.", "DFS does not find shortest paths."],
    variants: [["Iterative DFS", "Replace recursion with your own stack."], ["Pre-order and post-order", "Act when you enter a vertex or when you leave it. Post-order is the base of topological sort."]],
    related: ["breadth-first-search", "topological-sort", "cycle-detection"],
    spec: [f.graph("graph", "Graph", "An undirected graph (up to 6 vertices).", { vertices: V6, edges: [[0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 5]] }), startField],
    code: UNDIRECTED + `
const s = Math.min(inputs.start, n - 1);
const G = viz.graph("G", { vertices: g.vertices, edges: g.edges });
const S = viz.stack("S");
const O = viz.array("O", []);
viz.say("Depth-first search: go as deep as possible along one path, and back up only at a dead end. The stack remembers the way back.");
const seen = [];
for (let i = 0; i < n; i++) seen.push(false);
let visited = 0;
const dfs = (u) => {
  seen[u] = true;
  visited++;
  viz.step();
  G.highlight(GREEN, vid(u));
  S.push(label(u));
  O.append(label(u));
  viz.say("Visit " + label(u) + ": push it on the stack and go deeper.");
  for (let k = 0; k < adj[u].length; k++) {
    if (!seen[adj[u][k]]) dfs(adj[u][k]);
  }
  viz.step();
  S.pop();
  G.highlight(PURPLE, vid(u));
  viz.say("Nothing new is reachable from " + label(u) + ", so backtrack: pop it.");
};
dfs(s);
viz.step();
for (let k = 0; k < visited; k++) O.highlight(k, GREEN);
viz.say("Done! Every vertex reachable from " + label(s) + " was visited, in the order shown in the output.");
`,
  }),

  algo({
    slug: "dijkstra", name: "Dijkstra", cat: "graph", level: "advanced",
    tags: ["graph", "shortest-path", "weighted", "greedy"], time: ["O(V^2)", "O(V^2)", "O(V^2)"], space: "O(V)",
    desc: "Finds the shortest distance from one vertex to all others in a graph with non-negative weights.",
    js: `function dijkstra(graph, start) {
  // graph[u] = [[v, weight], ...]
  const dist = {}, done = new Set();
  for (const u in graph) dist[u] = Infinity;
  dist[start] = 0;
  while (done.size < Object.keys(graph).length) {
    let u = null;
    for (const v in graph) {
      if (!done.has(v) && (u === null || dist[v] < dist[u])) u = v;
    }
    if (u === null || dist[u] === Infinity) break;
    done.add(u);
    for (const [v, w] of graph[u]) {
      if (dist[u] + w < dist[v]) dist[v] = dist[u] + w;
    }
  }
  return dist;
}`,
    py: `def dijkstra(graph, start):
    # graph[u] = [(v, weight), ...]
    dist = {u: float("inf") for u in graph}
    dist[start] = 0
    done = set()
    while len(done) < len(graph):
        u = min((v for v in graph if v not in done), key=lambda v: dist[v], default=None)
        if u is None or dist[u] == float("inf"):
            break
        done.add(u)
        for v, w in graph[u]:
            if dist[u] + w < dist[v]:
                dist[v] = dist[u] + w
    return dist`,
    overview: "Dijkstra's algorithm finds the cheapest route from a start vertex to every other vertex when all edge weights are zero or positive. It keeps a best-known distance for each vertex and always finishes the closest unfinished vertex next, because no later route can beat it.",
    how: `1. Set the distance of the start to 0 and every other distance to infinity.
2. Pick the unfinished vertex with the smallest distance. Its distance is now final.
3. Relax its edges: for each neighbour, if (distance of this vertex + edge weight) is smaller than the neighbour's distance, update it.
4. Repeat until every reachable vertex is finished.

This version scans an array for the smallest distance, so it costs O(V^2). With a priority queue it becomes O((V + E) log V).`,
    pseudo: `procedure dijkstra(G, s)
  dist[all] <- infinity; dist[s] <- 0
  while there are unfinished vertices with finite distance
    u <- unfinished vertex with smallest dist
    mark u as finished
    for each edge (u, v, w)
      if dist[u] + w < dist[v] then dist[v] <- dist[u] + w`,
    uses: ["Route planning and maps.", "Network routing (OSPF).", "Cheapest-path problems in games and logistics."],
    pitfalls: ["It breaks with negative edge weights. Use Bellman-Ford.", "Finishing a vertex too early (before its distance is final) gives wrong answers.", "Unreachable vertices keep an infinite distance."],
    variants: [["Priority-queue Dijkstra", "O((V + E) log V) using a min-heap."], ["A* search", "Dijkstra guided by a goal estimate."]],
    pre: ["breadth-first-search"],
    spec: [
      f.graph("graph", "Weighted graph", "An undirected graph with edge weights [from, to, weight].", { vertices: V6, edges: [[0, 1, 4], [0, 2, 2], [1, 2, 1], [1, 3, 5], [2, 3, 8], [3, 4, 3], [4, 5, 1]], weighted: true }),
      startField,
    ],
    code: `
const g = inputs.graph;
const n = g.vertices.length;
const adj = [];
for (let i = 0; i < n; i++) adj.push([]);
for (let e = 0; e < g.edges.length; e++) {
  adj[g.edges[e][0]].push([g.edges[e][1], g.edges[e][2]]);
  adj[g.edges[e][1]].push([g.edges[e][0], g.edges[e][2]]);
}
const vid = (i) => "v" + (i + 1);
const label = (i) => g.vertices[i];
const s = Math.min(inputs.start, n - 1);
const G = viz.graph("G", { vertices: g.vertices, edges: g.edges, weighted: true });
const dist = [];
const done = [];
for (let i = 0; i < n; i++) {
  dist.push(Infinity);
  done.push(false);
}
dist[s] = 0;
const show = (d) => (d === Infinity ? "inf" : d);
const D = viz.array("D", dist.map(show));
viz.say("Dijkstra: D holds the best distance found so far from " + label(s) + " to each vertex (inf = not reached yet). Always finish the closest unfinished vertex next.");
viz.step();
G.highlight(BLUE, vid(s));
D.highlight(s, BLUE);
viz.say("Start at " + label(s) + ": its distance is 0.");
for (let round = 0; round < n; round++) {
  let u = -1;
  for (let i = 0; i < n; i++) {
    if (!done[i] && dist[i] !== Infinity && (u < 0 || dist[i] < dist[u])) u = i;
  }
  if (u < 0) break;
  viz.step();
  D.clearHighlight();
  D.highlight(u, ORANGE);
  G.highlight(ORANGE, vid(u));
  viz.say("Pick the closest unfinished vertex: " + label(u) + " at distance " + dist[u] + ". That distance is final.");
  const moved = [];
  for (let k = 0; k < adj[u].length; k++) {
    const x = adj[u][k][0];
    const w = adj[u][k][1];
    if (!done[x] && dist[u] + w < dist[x]) {
      dist[x] = dist[u] + w;
      moved.push(x);
    }
  }
  done[u] = true;
  viz.step();
  G.highlight(GREEN, vid(u));
  for (let k = 0; k < moved.length; k++) {
    D.update(moved[k], dist[moved[k]]);
    G.highlight(BLUE, vid(moved[k]));
  }
  if (moved.length > 0) {
    viz.say("Check the roads out of " + label(u) + ": shorter routes found to " + moved.map(label).join(", ") + ". Their distances are updated.");
  } else {
    viz.say("No shorter routes through " + label(u) + ". It is finished.");
  }
}
const parts = [];
for (let i = 0; i < n; i++) parts.push(label(i) + " = " + show(dist[i]));
viz.step();
D.clearHighlight();
viz.say("Done! Shortest distances from " + label(s) + ": " + parts.join(", ") + ".");
`,
  }),

  algo({
    slug: "topological-sort", name: "Topological Sort", cat: "graph", level: "advanced",
    tags: ["graph", "directed", "ordering", "queue"], time: ["O(V + E)", "O(V + E)", "O(V + E)"], space: "O(V)",
    desc: "Orders the vertices of a directed graph so every edge points forward (Kahn's algorithm).",
    js: `function topoSort(n, edges) {
  const out = Array.from({ length: n }, () => []);
  const indeg = new Array(n).fill(0);
  for (const [a, b] of edges) { out[a].push(b); indeg[b]++; }
  const queue = [];
  for (let i = 0; i < n; i++) if (indeg[i] === 0) queue.push(i);
  const order = [];
  while (queue.length) {
    const u = queue.shift();
    order.push(u);
    for (const v of out[u]) if (--indeg[v] === 0) queue.push(v);
  }
  return order.length === n ? order : null; // null: there is a cycle
}`,
    py: `from collections import deque

def topo_sort(n, edges):
    out = [[] for _ in range(n)]
    indeg = [0] * n
    for a, b in edges:
        out[a].append(b)
        indeg[b] += 1
    queue = deque(i for i in range(n) if indeg[i] == 0)
    order = []
    while queue:
        u = queue.popleft()
        order.append(u)
        for v in out[u]:
            indeg[v] -= 1
            if indeg[v] == 0:
                queue.append(v)
    return order if len(order) == n else None  # None: there is a cycle`,
    overview: "A topological order lists the vertices of a directed graph so that every edge goes from an earlier vertex to a later one. It exists only if the graph has no cycle. Kahn's algorithm builds it by repeatedly taking a vertex that nothing points to any more.",
    how: `The in-degree of a vertex is the number of edges pointing at it. Array I shows the in-degrees.

1. Put every vertex with in-degree 0 in the queue.
2. Take one from the queue and write it to the output.
3. Remove its outgoing edges: lower the in-degree of each target by 1. A target that reaches 0 joins the queue.
4. Repeat. If the output ends with fewer than V vertices, the rest sit on a cycle and no order exists.`,
    pseudo: `procedure topoSort(G)
  compute indegree of every vertex
  queue <- all vertices with indegree 0
  while queue is not empty
    u <- dequeue(queue); append u to order
    for each edge (u, v)
      indegree[v] <- indegree[v] - 1
      if indegree[v] = 0 then enqueue(v)
  if length(order) < V then there is a cycle`,
    uses: ["Build systems and task schedulers (do A before B).", "Course prerequisites and package install order.", "Spreadsheet formula evaluation order."],
    pitfalls: ["A cycle means there is no valid order: always check the output length.", "There can be several valid orders. Any one is fine.", "Edges must be directed."],
    variants: [["DFS-based topological sort", "Output vertices in reverse finishing order of a DFS."]],
    pre: ["depth-first-search"], related: ["cycle-detection"],
    spec: [f.graph("graph", "Directed graph", "A directed graph (edges go from the first to the second vertex).", { vertices: V6, edges: [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [2, 5]], directed: true })],
    code: `
const g = inputs.graph;
const n = g.vertices.length;
const out = [];
const indeg = [];
for (let i = 0; i < n; i++) {
  out.push([]);
  indeg.push(0);
}
for (let e = 0; e < g.edges.length; e++) {
  const a = g.edges[e][0];
  const b = g.edges[e][1];
  if (out[a].indexOf(b) < 0) {
    out[a].push(b);
    indeg[b]++;
  }
}
for (let i = 0; i < n; i++) out[i].sort((x, y) => x - y);
const vid = (i) => "v" + (i + 1);
const label = (i) => g.vertices[i];
const G = viz.graph("G", { vertices: g.vertices, edges: g.edges, directed: true });
const I = viz.array("I", indeg.slice());
const O = viz.array("O", []);
viz.say("Topological sort: array I counts the edges pointing at each vertex. Repeatedly take a vertex nobody points to, output it, and remove its outgoing edges.");
const ready = [];
for (let i = 0; i < n; i++) if (indeg[i] === 0) ready.push(i);
viz.step();
const Q = ready.length > 0 ? viz.queue("Q", ready.map(label)) : viz.queue("Q");
for (let k = 0; k < ready.length; k++) G.highlight(BLUE, vid(ready[k]));
if (ready.length > 0) {
  viz.say("Vertices with in-degree 0 can go first: " + ready.map(label).join(", ") + ". They wait in the queue.");
} else {
  viz.say("No vertex has in-degree 0: every vertex waits for another one, so there is a cycle.");
}
let outCount = 0;
while (ready.length > 0) {
  const u = ready.shift();
  outCount++;
  viz.step();
  Q.dequeue();
  G.highlight(GREEN, vid(u));
  O.append(label(u));
  viz.say("Take " + label(u) + " from the queue and put it in the output.");
  for (let k = 0; k < out[u].length; k++) {
    const x = out[u][k];
    indeg[x]--;
    viz.step();
    G.removeEdge(vid(u), vid(x));
    I.update(x, indeg[x]);
    if (indeg[x] === 0) {
      ready.push(x);
      Q.enqueue(label(x));
      G.highlight(BLUE, vid(x));
      viz.say("Remove the edge " + label(u) + " to " + label(x) + ". " + label(x) + " now has in-degree 0 and joins the queue.");
    } else {
      viz.say("Remove the edge " + label(u) + " to " + label(x) + ". " + label(x) + " still has in-degree " + indeg[x] + ".");
    }
  }
}
viz.step();
if (outCount < n) {
  for (let i = 0; i < n; i++) if (indeg[i] > 0) I.highlight(i, RED);
  viz.say("The queue is empty but " + (n - outCount) + " vertex(es) were never ready: they sit on a cycle, so no topological order exists.");
} else {
  for (let k = 0; k < n; k++) O.highlight(k, GREEN);
  viz.say("Done! The output is a valid order: every edge points from an earlier vertex to a later one.");
}
`,
  }),

  algo({
    slug: "union-find", name: "Union-Find", cat: "graph", level: "advanced",
    tags: ["graph", "disjoint-set", "connectivity"], time: ["O(1)", "O(log n)", "O(log n)"], space: "O(n)",
    desc: "Keeps track of groups of connected vertices and merges them edge by edge.",
    js: `class UnionFind {
  constructor(n) {
    this.link = Array.from({ length: n }, (_, i) => i);
    this.size = new Array(n).fill(1);
  }
  find(x) {
    while (this.link[x] !== x) {
      this.link[x] = this.link[this.link[x]]; // path compression
      x = this.link[x];
    }
    return x;
  }
  union(a, b) {
    let ra = this.find(a), rb = this.find(b);
    if (ra === rb) return false;
    if (this.size[ra] < this.size[rb]) [ra, rb] = [rb, ra];
    this.link[rb] = ra;
    this.size[ra] += this.size[rb];
    return true;
  }
}`,
    py: `class UnionFind:
    def __init__(self, n):
        self.link = list(range(n))
        self.size = [1] * n

    def find(self, x):
        while self.link[x] != x:
            self.link[x] = self.link[self.link[x]]  # path compression
            x = self.link[x]
        return x

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra == rb:
            return False
        if self.size[ra] < self.size[rb]:
            ra, rb = rb, ra
        self.link[rb] = ra
        self.size[ra] += self.size[rb]
        return True`,
    overview: "Union-Find (disjoint set union) tracks which elements belong to the same group. Every group has one leader. find(x) follows links from x up to its leader; union(a, b) joins two groups by linking one leader to the other. Together they answer 'are these two connected?' almost instantly.",
    how: `Array P holds, for every vertex, the next step toward its leader. A leader points to itself.

1. For each edge, find the leader of both ends by following the links.
2. If the leaders are equal, the two vertices are already in the same group (the edge would close a loop).
3. Otherwise union: link the smaller group's leader under the bigger group's leader (union by size).
4. In the end, vertices with the same leader form one connected group.

Path compression (re-linking visited nodes straight to the leader) makes later finds even faster. It is shown in the code but skipped in the animation to keep the picture simple.`,
    pseudo: `procedure find(x)
  while link[x] != x: x <- link[x]
  return x

procedure union(a, b)
  ra <- find(a); rb <- find(b)
  if ra = rb then return false
  attach the smaller group's leader under the bigger one's
  return true`,
    uses: ["Kruskal's minimum spanning tree.", "Counting connected components as edges arrive.", "Detecting whether adding an edge creates a cycle."],
    pitfalls: ["Without union by size or rank, trees can become long chains.", "Union the leaders, not the vertices themselves.", "It handles merging only: you cannot cheaply split a group."],
    variants: [["Union by rank", "Link by tree height instead of size."], ["Weighted union-find", "Store extra data such as distance to the leader."]],
    related: ["cycle-detection"],
    spec: [f.graph("graph", "Graph", "Every edge asks: join the groups of these two vertices.", { vertices: V6, edges: [[0, 1], [2, 3], [1, 3], [0, 3], [4, 5]] })],
    code: `
const g = inputs.graph;
const n = g.vertices.length;
const lead = [];
const size = [];
for (let i = 0; i < n; i++) {
  lead.push(i);
  size.push(1);
}
const vid = (i) => "v" + (i + 1);
const label = (i) => g.vertices[i];
const G = viz.graph("G", { vertices: g.vertices, edges: g.edges });
const P = viz.array("P", lead.slice());
viz.say("Union-Find: P[x] is the next step from x toward its group leader (a leader points to itself). Each edge asks to join the groups of its two ends.");
const pathOf = (x) => {
  const path = [x];
  let c = x;
  while (lead[c] !== c) {
    c = lead[c];
    path.push(c);
  }
  return path;
};
for (let e = 0; e < g.edges.length; e++) {
  const a = g.edges[e][0];
  const b = g.edges[e][1];
  const pa = pathOf(a);
  const pb = pathOf(b);
  const ra = pa[pa.length - 1];
  const rb = pb[pb.length - 1];
  viz.step();
  if (e > 0) G.clearHighlights();
  G.highlight(ORANGE, vid(a));
  G.highlight(ORANGE, vid(b));
  viz.say("Edge " + label(a) + " - " + label(b) + ": are they already in the same group? Follow the links from each end to its leader.");
  viz.step();
  if (e > 0) P.clearHighlight();
  for (let k = 0; k < pa.length; k++) P.highlight(pa[k], ORANGE);
  for (let k = 0; k < pb.length; k++) P.highlight(pb[k], BLUE);
  if (ra === rb) {
    viz.say("Both ends lead to " + label(ra) + ", so they are already connected. This edge would close a loop, so nothing changes.");
  } else {
    viz.say("The leaders differ: " + label(ra) + " and " + label(rb) + ". Join the two groups.");
    const big = size[ra] >= size[rb] ? ra : rb;
    const small = big === ra ? rb : ra;
    lead[small] = big;
    size[big] = size[big] + size[small];
    viz.step();
    P.update(small, big);
    G.highlight(GREEN, vid(a));
    G.highlight(GREEN, vid(b));
    viz.say("Link the leader of the smaller group, " + label(small) + ", under " + label(big) + ". The two groups are now one.");
  }
}
const palette = [BLUE, ORANGE, PURPLE, GREEN, RED, "#FFC107"];
const roots = [];
viz.step();
if (g.edges.length > 0) G.clearHighlights();
for (let i = 0; i < n; i++) {
  const path = pathOf(i);
  const r = path[path.length - 1];
  if (roots.indexOf(r) < 0) roots.push(r);
  G.highlight(palette[roots.indexOf(r) % palette.length], vid(i));
}
viz.say("Done! Vertices with the same color share a leader and are connected. There are " + roots.length + " group(s).");
`,
  }),

  algo({
    slug: "cycle-detection", name: "Cycle Detection", cat: "graph", level: "intermediate",
    tags: ["graph", "cycle", "depth-first", "undirected"], time: ["O(V + E)", "O(V + E)", "O(V + E)"], space: "O(V)",
    desc: "Finds out whether an undirected graph contains a cycle, using depth-first search.",
    js: `function hasCycle(graph) {
  const seen = new Set();
  const dfs = (u, from) => {
    seen.add(u);
    for (const v of graph[u]) {
      if (v === from) continue;
      if (seen.has(v) || dfs(v, u)) return true;
    }
    return false;
  };
  for (const u in graph) {
    if (!seen.has(u) && dfs(u, null)) return true;
  }
  return false;
}`,
    py: `def has_cycle(graph):
    seen = set()

    def dfs(u, came_from):
        seen.add(u)
        for v in graph[u]:
            if v == came_from:
                continue
            if v in seen or dfs(v, u):
                return True
        return False

    return any(u not in seen and dfs(u, None) for u in graph)`,
    overview: "A cycle is a path that returns to where it started. To find one in an undirected graph, walk it depth-first. If you reach a vertex you have already visited, and it is not the vertex you just came from, you have found a loop.",
    how: `1. Visit a vertex, push it on the stack and mark it visited.
2. Look at its neighbours. Skip the one you just came from (that edge is how you arrived).
3. If a neighbour was already visited, there is a second way to reach it: a cycle!
4. If it is new, go there and repeat.
5. When a vertex has no more neighbours to try, pop it.
6. If the walk ends with no repeat, the graph has no cycle (it is a forest).

For graphs with several separate parts, start a new walk from every unvisited vertex.`,
    pseudo: `procedure hasCycle(G)
  for each vertex s not yet visited
    if dfs(s, none) then return true
  return false

procedure dfs(u, from)
  mark u visited
  for each neighbour v of u
    if v = from then continue
    if v visited or dfs(v, u) then return true
  return false`,
    uses: ["Checking that a network or road map is a tree.", "Detecting redundant links.", "Checking dependencies before scheduling (use the directed version for dependencies)."],
    pitfalls: ["In an undirected graph, the edge back to where you came from is not a cycle.", "Directed graphs need a different test (a vertex still on the current path).", "Repeated edges between the same two vertices are a cycle of length 2 in a multigraph."],
    variants: [["Union-find method", "Add edges one by one. An edge joining two vertices already in one group makes a cycle."], ["Directed cycle detection", "Track vertices on the current recursion path."]],
    pre: ["depth-first-search"], related: ["union-find", "topological-sort"],
    spec: [f.graph("graph", "Graph", "An undirected graph (up to 6 vertices).", { vertices: V6, edges: [[0, 1], [1, 2], [2, 0], [2, 3], [3, 4]] })],
    code: UNDIRECTED + `
const G = viz.graph("G", { vertices: g.vertices, edges: g.edges });
const S = viz.stack("S");
viz.say("Cycle detection: walk the graph depth-first. If we reach a vertex that is already visited (and is not the one we just came from), the walk has found a loop.");
const seen = [];
for (let i = 0; i < n; i++) seen.push(false);
let cycle = false;
const dfs = (u, came) => {
  seen[u] = true;
  viz.step();
  G.highlight(ORANGE, vid(u));
  S.push(label(u));
  viz.say("Visit " + label(u) + " and push it on the stack.");
  for (let k = 0; k < adj[u].length; k++) {
    const x = adj[u][k];
    if (cycle) return;
    if (x === came) continue;
    if (seen[x]) {
      cycle = true;
      viz.step();
      G.highlight(RED, vid(u));
      G.highlight(RED, vid(x));
      viz.say(label(u) + " is linked to " + label(x) + ", which is already visited and is not where we came from. That is a cycle!");
      return;
    }
    dfs(x, u);
  }
  if (cycle) return;
  viz.step();
  S.pop();
  G.highlight(PURPLE, vid(u));
  viz.say("All neighbours of " + label(u) + " are checked and nothing repeated, so pop it.");
};
for (let s = 0; s < n && !cycle; s++) {
  if (!seen[s]) dfs(s, -1);
}
if (!cycle) {
  viz.step();
  for (let i = 0; i < n; i++) G.highlight(GREEN, vid(i));
  viz.say("Done! Every vertex was visited without meeting a visited vertex again: the graph has no cycle.");
}
`,
  }),
];
