import { algo, f } from "./build";

const BST_PREAMBLE = `
const values = inputs.arr.slice();
const n = values.length;
const nodes = [];
const addNode = (v) => {
  nodes.push({ v: v, l: -1, r: -1 });
  const idx = nodes.length - 1;
  let cur = 0;
  let placed = idx === 0;
  while (!placed) {
    if (v < nodes[cur].v) {
      if (nodes[cur].l < 0) { nodes[cur].l = idx; placed = true; } else cur = nodes[cur].l;
    } else {
      if (nodes[cur].r < 0) { nodes[cur].r = idx; placed = true; } else cur = nodes[cur].r;
    }
  }
};
for (let i = 0; i < n; i++) addNode(values[i]);
const nid = (i) => "n" + (i + 1);
`;

const treeArr = (def: number[]) =>
  f.arr("arr", "Tree values", "Numbers inserted into the tree in this order (no repeats).", { minLength: 3, maxLength: 7, min: 1, max: 99, unique: true, def });

export const TREE_BST = [
  algo({
    slug: "bst-insert-and-search", name: "BST Insert and Search", cat: "tree-bst", level: "beginner",
    tags: ["tree", "bst", "search", "insert"], time: ["O(1)", "O(log n)", "O(n)"], space: "O(1)",
    desc: "Searches a binary search tree for a value, then inserts a new value in the right place.",
    js: `function search(node, target) {
  while (node) {
    if (target === node.val) return node;
    node = target < node.val ? node.left : node.right;
  }
  return null;
}

function insert(node, val) {
  if (!node) return { val, left: null, right: null };
  if (val < node.val) node.left = insert(node.left, val);
  else if (val > node.val) node.right = insert(node.right, val);
  return node;
}`,
    py: `def search(node, target):
    while node:
        if target == node.val:
            return node
        node = node.left if target < node.val else node.right
    return None

def insert(node, val):
    if node is None:
        return Node(val)
    if val < node.val:
        node.left = insert(node.left, val)
    elif val > node.val:
        node.right = insert(node.right, val)
    return node`,
    overview: "In a binary search tree every node has smaller values on its left and bigger values on its right. To search or insert, start at the root and at each node go left or right by comparing. Each comparison throws away a whole side of the tree.",
    how: `Search for a target:
1. Start at the root.
2. If the target equals the node, found.
3. If smaller, go left. If bigger, go right.
4. If there is nothing to go to, the target is not in the tree.

Insert a value:
1. Walk down exactly like a search.
2. The empty place where the search ends is where the new node goes.

On a balanced tree the walk is O(log n). On a stretched-out tree it can be O(n).`,
    pseudo: `procedure search(node, x)
  while node is not null
    if x = node.value then return node
    node <- (x < node.value) ? node.left : node.right
  return not found

procedure insert(node, x)
  if node is null then return new node(x)
  if x < node.value then node.left <- insert(node.left, x)
  else if x > node.value then node.right <- insert(node.right, x)
  return node`,
    uses: ["Ordered dictionaries and sets.", "Keeping data sorted while it changes.", "Range queries (all values between a and b)."],
    pitfalls: ["Inserting already sorted data builds a long chain, which is O(n) per search. Use a self-balancing tree.", "Decide what to do with duplicates (here they are not stored).", "Deleting a node with two children needs extra care."],
    variants: [["AVL and red-black trees", "Rebalance after each insert to keep O(log n)."]],
    pre: ["binary-search"], related: ["inorder-preorder-postorder"],
    spec: [treeArr([50, 30, 70, 20, 40, 60, 80]), f.int("target", "Search for", "The value to look up.", 1, 99, 60), f.int("value", "Insert", "A new value to insert after the search.", 1, 99, 45)],
    code: BST_PREAMBLE + `
const T = viz.bst("T", values);
viz.say("A binary search tree keeps smaller numbers on the left and bigger numbers on the right, so every comparison throws away a whole side.");
const target = inputs.target;
const value = inputs.value;
let cur = 0;
let walking = true;
let first = true;
while (walking) {
  const v = nodes[cur].v;
  viz.step();
  if (!first) T.clearHighlights();
  first = false;
  T.highlight(ORANGE, nid(cur));
  if (v === target) {
    T.highlight(GREEN, nid(cur));
    viz.say("Search for " + target + ": the node holds " + v + ". Found it!");
    walking = false;
  } else {
    const goLeft = target < v;
    const nx = goLeft ? nodes[cur].l : nodes[cur].r;
    if (nx < 0) {
      viz.say(target + (goLeft ? " is smaller than " : " is bigger than ") + v + " and there is nothing on that side, so " + target + " is not in the tree.");
      walking = false;
    } else {
      viz.say("Search for " + target + ": " + target + (goLeft ? " is smaller than " : " is bigger than ") + v + ", so go " + (goLeft ? "left." : "right."));
      cur = nx;
    }
  }
}
let exists = false;
for (let i = 0; i < n; i++) if (values[i] === value) exists = true;
if (exists) {
  viz.step();
  T.clearHighlights();
  viz.say("Insert " + value + ": it is already in the tree, and a search tree stores each value once, so nothing changes.");
} else {
  cur = 0;
  walking = true;
  while (walking) {
    const v = nodes[cur].v;
    const goLeft = value < v;
    const nx = goLeft ? nodes[cur].l : nodes[cur].r;
    viz.step();
    T.clearHighlights();
    if (nx < 0) {
      T.insert(value);
      viz.say("Insert " + value + ": it is " + (goLeft ? "smaller" : "bigger") + " than " + v + " and that side is empty. That is where the new node goes. Done!");
      walking = false;
    } else {
      T.highlight(ORANGE, nid(cur));
      viz.say("Insert " + value + ": " + value + (goLeft ? " is smaller than " : " is bigger than ") + v + ", so go " + (goLeft ? "left." : "right."));
      cur = nx;
    }
  }
}
`,
  }),

  algo({
    slug: "inorder-preorder-postorder", name: "Inorder, Preorder, Postorder", cat: "tree-bst", level: "beginner",
    tags: ["tree", "traversal", "depth-first", "recursion"], time: ["O(n)", "O(n)", "O(n)"], space: "O(n)",
    desc: "Visits every node of a binary tree three ways: node-left-right, left-node-right and left-right-node.",
    js: `function preorder(node, out = []) {
  if (!node) return out;
  out.push(node.val);
  preorder(node.left, out);
  preorder(node.right, out);
  return out;
}

function inorder(node, out = []) {
  if (!node) return out;
  inorder(node.left, out);
  out.push(node.val);
  inorder(node.right, out);
  return out;
}

function postorder(node, out = []) {
  if (!node) return out;
  postorder(node.left, out);
  postorder(node.right, out);
  out.push(node.val);
  return out;
}`,
    py: `def preorder(node, out=None):
    out = [] if out is None else out
    if node:
        out.append(node.val)
        preorder(node.left, out)
        preorder(node.right, out)
    return out

def inorder(node, out=None):
    out = [] if out is None else out
    if node:
        inorder(node.left, out)
        out.append(node.val)
        inorder(node.right, out)
    return out

def postorder(node, out=None):
    out = [] if out is None else out
    if node:
        postorder(node.left, out)
        postorder(node.right, out)
        out.append(node.val)
    return out`,
    overview: "A depth-first traversal goes all the way down one side before the other. The three classic orders differ only in when the current node is visited: before its children (preorder), between them (inorder) or after them (postorder).",
    how: `For every node, do three things in some order: visit the node, go into the left child, go into the right child.

1. Preorder: node, left, right. Copies a tree; the root comes first.
2. Inorder: left, node, right. On a search tree this gives the values in sorted order.
3. Postorder: left, right, node. Children before parents; used to delete a tree.

The animation runs all three orders on the same tree. Green nodes are visited; the array O collects the visit order.`,
    pseudo: `procedure preorder(n):  if n: visit n; preorder(n.left); preorder(n.right)
procedure inorder(n):   if n: inorder(n.left); visit n; inorder(n.right)
procedure postorder(n): if n: postorder(n.left); postorder(n.right); visit n`,
    uses: ["Inorder on a BST: all values in sorted order.", "Preorder: saving or copying a tree.", "Postorder: deleting a tree or evaluating an expression tree."],
    pitfalls: ["Check for an empty node first, or the recursion never stops.", "Very deep trees can overflow the call stack. Use an explicit stack.", "Inorder is only sorted for a search tree."],
    variants: [["Iterative traversal", "Use your own stack instead of recursion."], ["Morris traversal", "Inorder in O(1) extra space by temporarily rewiring links."]],
    pre: ["bst-insert-and-search"], related: ["level-order-traversal", "depth-first-search"],
    spec: [treeArr([50, 30, 70, 20, 40, 60, 80])],
    code: BST_PREAMBLE + `
const T = viz.bst("T", values);
const O = viz.array("O", []);
viz.say("Three ways to walk the same tree. They differ only in when a node is visited: before its children, between them, or after them.");
let out = [];
let firstRun = true;
const visit = (i) => {
  viz.step();
  T.highlight(GREEN, nid(i));
  O.append(nodes[i].v);
  out.push(nodes[i].v);
  viz.say("Visit " + nodes[i].v + ". Order so far: " + out.join(" ") + ".");
};
const walk = (i, order) => {
  if (i < 0) return;
  if (order === 1) visit(i);
  walk(nodes[i].l, order);
  if (order === 2) visit(i);
  walk(nodes[i].r, order);
  if (order === 3) visit(i);
};
const titles = ["", "Preorder: visit the node first, then its left side, then its right side.", "Inorder: left side first, then the node, then the right side. On a search tree this is sorted order.", "Postorder: left side, right side, and the node last."];
for (let order = 1; order <= 3; order++) {
  viz.step();
  if (!firstRun) {
    T.clearHighlights();
    O.initialize([]);
  }
  firstRun = false;
  out = [];
  viz.say(titles[order]);
  walk(0, order);
}
viz.step();
T.clearHighlights();
viz.say("Done! Same tree, three different visiting orders.");
`,
  }),

  algo({
    slug: "level-order-traversal", name: "Level Order Traversal", cat: "tree-bst", level: "beginner",
    tags: ["tree", "traversal", "breadth-first", "queue"], time: ["O(n)", "O(n)", "O(n)"], space: "O(n)",
    desc: "Visits a tree one level at a time, left to right, using a queue.",
    js: `function levelOrder(root) {
  const out = [];
  const queue = root ? [root] : [];
  while (queue.length) {
    const node = queue.shift();
    out.push(node.val);
    if (node.left) queue.push(node.left);
    if (node.right) queue.push(node.right);
  }
  return out;
}`,
    py: `from collections import deque

def level_order(root):
    out = []
    queue = deque([root] if root else [])
    while queue:
        node = queue.popleft()
        out.append(node.val)
        if node.left:
            queue.append(node.left)
        if node.right:
            queue.append(node.right)
    return out`,
    overview: "Level order traversal (breadth-first search on a tree) visits the root, then all nodes one step below, then all nodes two steps below, and so on. A queue keeps the order: take a node from the front, visit it, and add its children to the back.",
    how: `1. Put the root in the queue.
2. Take the node at the front and visit it.
3. Add its left child and then its right child to the back of the queue.
4. Repeat until the queue is empty.

Because children join the back, all nodes of one level are handled before any node of the next level.`,
    pseudo: `procedure levelOrder(root)
  queue <- [root]
  while queue is not empty
    node <- dequeue(queue)
    visit node
    if node.left then enqueue(node.left)
    if node.right then enqueue(node.right)`,
    uses: ["Printing a tree level by level.", "Finding the shortest path in a tree or the depth of a node.", "Serializing a tree."],
    pitfalls: ["Use a queue (first in, first out). A stack would give a depth-first order.", "To know where a level ends, count the queue size at the start of each level.", "The queue can hold a whole level, so memory can reach O(n)."],
    variants: [["Zigzag level order", "Reverse every second level."], ["Right-side view", "Keep only the last node of each level."]],
    pre: ["bst-insert-and-search"], related: ["breadth-first-search", "inorder-preorder-postorder"],
    spec: [treeArr([50, 30, 70, 20, 40, 60, 80])],
    code: BST_PREAMBLE + `
const T = viz.bst("T", values);
const Q = viz.queue("Q");
const O = viz.array("O", []);
viz.say("Level order: visit the tree one level at a time. A queue keeps the order: take a node from the front, then add its children to the back.");
const queue = [0];
viz.step();
Q.enqueue(nodes[0].v);
T.highlight(BLUE, nid(0));
viz.say("Start with the root, " + nodes[0].v + ", in the queue.");
while (queue.length > 0) {
  const i = queue.shift();
  viz.step();
  Q.dequeue();
  T.highlight(GREEN, nid(i));
  O.append(nodes[i].v);
  viz.say("Take " + nodes[i].v + " from the front of the queue and visit it.");
  const kids = [];
  if (nodes[i].l >= 0) kids.push(nodes[i].l);
  if (nodes[i].r >= 0) kids.push(nodes[i].r);
  if (kids.length > 0) {
    viz.step();
    for (let k = 0; k < kids.length; k++) {
      Q.enqueue(nodes[kids[k]].v);
      T.highlight(BLUE, nid(kids[k]));
      queue.push(kids[k]);
    }
    viz.say("Its children join the back of the queue.");
  }
}
viz.step();
for (let k = 0; k < n; k++) O.highlight(k, GREEN);
viz.say("Done! The queue is empty. The output lists the tree level by level, left to right.");
`,
  }),

  algo({
    slug: "lowest-common-ancestor", name: "Lowest Common Ancestor", cat: "tree-bst", level: "intermediate",
    tags: ["tree", "bst", "ancestor"], time: ["O(1)", "O(log n)", "O(n)"], space: "O(1)",
    desc: "Finds the deepest node that has both given nodes below it, using the search tree order.",
    js: `function lca(root, p, q) {
  let node = root;
  while (node) {
    if (p < node.val && q < node.val) node = node.left;
    else if (p > node.val && q > node.val) node = node.right;
    else return node;
  }
  return null;
}`,
    py: `def lca(root, p, q):
    node = root
    while node:
        if p < node.val and q < node.val:
            node = node.left
        elif p > node.val and q > node.val:
            node = node.right
        else:
            return node
    return None`,
    overview: "The lowest common ancestor (LCA) of two nodes is the deepest node that has both of them in its subtree. In a binary search tree there is a shortcut: walk down from the root. While both values are smaller, go left. While both are bigger, go right. The first node where they split apart is the LCA.",
    how: `1. Start at the root.
2. If both p and q are smaller than the node, the LCA is in the left subtree: go left.
3. If both are bigger, go right.
4. Otherwise p and q are on different sides, or one of them is this node: this node is the LCA.

A node counts as its own ancestor, so if p is an ancestor of q, the answer is p.`,
    pseudo: `procedure lca(root, p, q)
  node <- root
  while node is not null
    if p < node.value and q < node.value then node <- node.left
    else if p > node.value and q > node.value then node <- node.right
    else return node`,
    uses: ["Distance between two nodes in a tree.", "Finding the closest shared category or folder.", "Version-control style merge bases (on general trees and graphs)."],
    pitfalls: ["This shortcut needs a search tree. For a general tree, search both sides and combine.", "Both values must exist in the tree.", "A node can be its own ancestor."],
    variants: [["LCA in a general binary tree", "Recurse into both children and return the node where both sides report a hit."]],
    pre: ["bst-insert-and-search"],
    spec: [treeArr([50, 30, 70, 20, 40, 60, 80]), f.int("pi", "First node position", "Position (0-based) in the tree values list of the first node.", 0, 6, 3), f.int("qi", "Second node position", "Position (0-based) in the tree values list of the second node.", 0, 6, 5)],
    code: BST_PREAMBLE + `
const pIdx = inputs.pi % n;
const qIdx = inputs.qi % n;
const p = values[pIdx];
const q = values[qIdx];
const T = viz.bst("T", values);
viz.say("Lowest common ancestor of " + p + " and " + q + " (purple). Walk down from the root: while both are on the same side, follow that side. The first node where they split is the answer.");
let cur = 0;
let walking = true;
let first = true;
while (walking) {
  const v = nodes[cur].v;
  viz.step();
  if (!first) T.clearHighlights();
  first = false;
  T.highlight(PURPLE, nid(pIdx));
  T.highlight(PURPLE, nid(qIdx));
  T.highlight(ORANGE, nid(cur));
  if (p < v && q < v) {
    viz.say("Both " + p + " and " + q + " are smaller than " + v + ", so they are both in the left subtree. Go left.");
    cur = nodes[cur].l;
  } else if (p > v && q > v) {
    viz.say("Both " + p + " and " + q + " are bigger than " + v + ", so they are both in the right subtree. Go right.");
    cur = nodes[cur].r;
  } else {
    T.highlight(GREEN, nid(cur));
    viz.say("Done! At " + v + " the two values split apart (or one of them is " + v + "), so " + v + " is the lowest common ancestor.");
    walking = false;
  }
}
`,
  }),
];
