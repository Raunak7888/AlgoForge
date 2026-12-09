import { algo, f } from "./build";

export const LINKED_LIST = [
  algo({
    slug: "reverse-a-list", name: "Reverse a List", cat: "linked-list", level: "beginner",
    tags: ["linked-list", "pointers", "in-place"], time: ["O(n)", "O(n)", "O(n)"], space: "O(1)",
    desc: "Reverses a singly linked list by pointing every node back at the one before it.",
    js: `function reverse(head) {
  let prev = null, cur = head;
  while (cur) {
    const next = cur.next;
    cur.next = prev;
    prev = cur;
    cur = next;
  }
  return prev;
}`,
    py: `def reverse(head):
    prev, cur = None, head
    while cur:
        nxt = cur.next
        cur.next = prev
        prev = cur
        cur = nxt
    return prev`,
    overview: "To reverse a linked list, make every node point backward instead of forward. Walk along the list with three references: the node before, the current node and the node after. The animation shows the same result as two lists: nodes leave the front of the original and are placed at the front of a new reversed list.",
    how: `The code keeps prev (the reversed part so far) and cur (the next node to handle).

1. Remember cur.next, so the rest of the list is not lost.
2. Point cur.next at prev. That flips one link.
3. Move prev to cur, and cur to the remembered next.
4. When cur is empty, prev is the new head.

In the animation, "cut the first node off the original, make it the first node of the reversed list" does exactly the same thing to the data.`,
    pseudo: `procedure reverse(head)
  prev <- null; cur <- head
  while cur is not null
    next <- cur.next
    cur.next <- prev
    prev <- cur; cur <- next
  return prev`,
    uses: ["Reading a list backward without extra memory.", "A step inside palindrome checks and in-place list rearrangement.", "A very common interview warm-up."],
    pitfalls: ["Save cur.next before overwriting it, or the rest of the list is lost.", "Return prev, not cur (cur is null at the end).", "Empty and one-node lists must work."],
    variants: [["Recursive reverse", "Reverse the rest, then attach the first node at the end. Uses O(n) stack."], ["Reverse in groups of k", "Reverse each block of k nodes."]],
    related: ["detect-cycle", "find-middle"],
    spec: [f.arr("arr", "List values", "The values of the list, front to back.", { minLength: 2, maxLength: 7, min: 1, max: 99, def: [1, 2, 3, 4, 5] })],
    code: `
const values = inputs.arr.slice();
const n = values.length;
const A = viz.list("A", values);
const B = viz.list("B");
viz.say("Reverse a list: take nodes from the front of the original list and put each one at the front of a new list. The order flips.");
for (let i = 0; i < n; i++) {
  viz.step();
  A.highlight(ORANGE, 0);
  viz.say("Look at the first node of the original list: " + values[i] + ".");
  viz.step();
  A.deleteHead();
  B.prepend(values[i]);
  viz.say("Cut " + values[i] + " off and make it the new first node of the reversed list.");
}
viz.step();
B.highlight(GREEN, 0);
viz.say("Done! The original list is empty and the reversed list reads the other way round.");
`,
  }),

  algo({
    slug: "detect-cycle", name: "Detect Cycle", cat: "linked-list", level: "intermediate",
    tags: ["linked-list", "two-pointers", "floyd"], time: ["O(1)", "O(n)", "O(n)"], space: "O(1)",
    desc: "Uses a slow and a fast pointer to find out whether a linked list loops back on itself.",
    js: `function hasCycle(head) {
  let slow = head, fast = head;
  while (fast && fast.next) {
    slow = slow.next;
    fast = fast.next.next;
    if (slow === fast) return true;
  }
  return false;
}`,
    py: `def has_cycle(head):
    slow = fast = head
    while fast and fast.next:
        slow = slow.next
        fast = fast.next.next
        if slow is fast:
            return True
    return False`,
    overview: "A linked list has a cycle if following next pointers never ends. Floyd's tortoise and hare uses two pointers: slow moves one node at a time, fast moves two. If there is a loop, the fast pointer eventually catches the slow one inside it. If there is none, fast reaches the end.",
    how: `1. Start slow and fast at the first node.
2. Move slow by 1 and fast by 2.
3. If fast (or the node after it) is empty, the list ends: no cycle.
4. If slow and fast are on the same node, they met inside a loop: cycle.

Why they must meet: inside the loop fast gains one node per round on slow, so the gap closes to zero.

In the animation the list is drawn in a line. The input "loop back to position" says which node the last node points to (-1 means nothing).`,
    pseudo: `procedure hasCycle(head)
  slow <- head; fast <- head
  while fast is not null and fast.next is not null
    slow <- slow.next
    fast <- fast.next.next
    if slow = fast then return true
  return false`,
    uses: ["Detecting corrupted or circular lists.", "Detecting loops in a repeating sequence (for example in number puzzles).", "Finding where a cycle starts (extension)."],
    pitfalls: ["Check fast and fast.next before moving fast two steps.", "Comparing values is wrong: compare the nodes themselves.", "A hash set also works but uses O(n) memory."],
    variants: [["Find the cycle start", "After they meet, restart one pointer at the head and move both by 1."], ["Brent's algorithm", "A similar method with fewer pointer moves."]],
    related: ["find-middle", "cycle-detection"],
    spec: [
      f.arr("values", "List values", "The values of the list, front to back.", { minLength: 3, maxLength: 8, min: 1, max: 99, def: [3, 7, 1, 9, 4, 6] }),
      f.int("pos", "Loop back to position", "The last node points to this position. Use -1 for no loop.", -1, 7, 2),
    ],
    code: `
const values = inputs.values.slice();
const n = values.length;
const pos = inputs.pos >= 0 && inputs.pos < n ? inputs.pos : -1;
const L = viz.list("L", values);
const next = (i) => {
  if (i < 0) return -1;
  return i + 1 < n ? i + 1 : pos;
};
if (pos >= 0) {
  viz.say("Floyd's tortoise and hare. The last node links back to position " + pos + ", so the list has a loop (the picture shows the nodes in a line).");
} else {
  viz.say("Floyd's tortoise and hare. The last node points to nothing, so the list has no loop.");
}
let slow = 0;
let fast = 0;
let guard = 0;
let finished = false;
viz.step();
L.highlight(PURPLE, 0);
viz.say("Both pointers start at the first node. Slow (blue) moves 1 node, fast (orange) moves 2.");
while (!finished && guard < 40) {
  guard++;
  const f1 = next(fast);
  const f2 = next(f1);
  viz.step();
  L.clearHighlights();
  if (f1 < 0 || f2 < 0) {
    finished = true;
    viz.say("The fast pointer reached the end of the list, so there is no loop.");
  } else {
    slow = next(slow);
    fast = f2;
    if (slow === fast) {
      finished = true;
      L.highlight(RED, slow);
      viz.say("Slow and fast are on the same node, position " + slow + ". They met inside a loop, so the list has a cycle!");
    } else {
      L.highlight(BLUE, slow);
      L.highlight(ORANGE, fast);
      viz.say("Slow moves to position " + slow + " and fast moves to position " + fast + ".");
    }
  }
}
`,
  }),

  algo({
    slug: "find-middle", name: "Find Middle", cat: "linked-list", level: "beginner",
    tags: ["linked-list", "two-pointers"], time: ["O(n)", "O(n)", "O(n)"], space: "O(1)",
    desc: "Finds the middle node of a linked list in one pass with a slow and a fast pointer.",
    js: `function middle(head) {
  let slow = head, fast = head;
  while (fast && fast.next) {
    slow = slow.next;
    fast = fast.next.next;
  }
  return slow;
}`,
    py: `def middle(head):
    slow = fast = head
    while fast and fast.next:
        slow = slow.next
        fast = fast.next.next
    return slow`,
    overview: "A linked list does not know its length, and you cannot jump to the middle. The trick: move one pointer by 1 and another by 2. When the fast one reaches the end, the slow one has covered half the distance, so it is at the middle.",
    how: `1. Start slow and fast at the first node.
2. While fast has a node after it: slow moves 1 node, fast moves 2.
3. When fast cannot move any more, slow is the middle.

For an even number of nodes this finds the second of the two middle nodes. It needs only one pass and no counting.`,
    pseudo: `procedure middle(head)
  slow <- head; fast <- head
  while fast is not null and fast.next is not null
    slow <- slow.next
    fast <- fast.next.next
  return slow`,
    uses: ["Splitting a list in halves (merge sort on linked lists).", "Palindrome check: find the middle, reverse the second half.", "Median of a sorted linked list."],
    pitfalls: ["Check fast.next before moving fast two nodes.", "For an even length decide which middle you want (first or second).", "An empty list has no middle."],
    variants: [["First middle", "Stop one step earlier: loop while fast.next.next exists."]],
    related: ["detect-cycle"],
    spec: [f.arr("arr", "List values", "The values of the list, front to back.", { minLength: 2, maxLength: 8, min: 1, max: 99, def: [4, 8, 15, 16, 23, 42, 7] })],
    code: `
const values = inputs.arr.slice();
const n = values.length;
const L = viz.list("L", values);
viz.say("Find the middle: slow moves 1 node and fast moves 2. When fast reaches the end, slow is at the middle.");
let slow = 0;
let fast = 0;
viz.step();
L.highlight(PURPLE, 0);
viz.say("Both pointers start at the first node.");
while (fast + 1 < n) {
  slow++;
  fast += 2;
  viz.step();
  L.clearHighlights();
  L.highlight(BLUE, slow);
  if (fast < n) {
    L.highlight(ORANGE, fast);
    viz.say("Slow moves to position " + slow + " and fast moves to position " + fast + ".");
  } else {
    viz.say("Slow moves to position " + slow + " and fast jumps past the last node.");
  }
}
viz.step();
L.clearHighlights();
L.highlight(GREEN, slow);
viz.say("Done! Fast cannot move any more, so slow is at the middle: position " + slow + " holds " + values[slow] + ".");
`,
  }),

  algo({
    slug: "merge-two-sorted-lists", name: "Merge Two Sorted Lists", cat: "linked-list", level: "beginner",
    tags: ["linked-list", "merge", "sorted"], time: ["O(n + m)", "O(n + m)", "O(n + m)"], space: "O(1)",
    desc: "Joins two sorted linked lists into one sorted list by always taking the smaller front node.",
    js: `function mergeLists(a, b) {
  const dummy = { next: null };
  let tail = dummy;
  while (a && b) {
    if (a.val <= b.val) { tail.next = a; a = a.next; }
    else { tail.next = b; b = b.next; }
    tail = tail.next;
  }
  tail.next = a || b;
  return dummy.next;
}`,
    py: `def merge_lists(a, b):
    dummy = Node(0)
    tail = dummy
    while a and b:
        if a.val <= b.val:
            tail.next, a = a, a.next
        else:
            tail.next, b = b, b.next
        tail = tail.next
    tail.next = a or b
    return dummy.next`,
    overview: "Two lists are already sorted. To merge them, compare their first nodes, move the smaller one to the end of the result, and repeat. When one list runs out, attach the rest of the other. No numbers are copied: only links change.",
    how: `1. Compare the first node of A with the first node of B.
2. Move the smaller one to the end of the merged list M. If they are equal, take A's (keeps it stable).
3. Repeat until A or B is empty.
4. Attach whatever is left of the other list.

This is the merge step of merge sort, done on linked lists.`,
    pseudo: `procedure merge(A, B)
  M <- empty list
  while A is not empty and B is not empty
    if first(A) <= first(B) then move first(A) to the end of M
    else move first(B) to the end of M
  move all remaining nodes of A or B to the end of M
  return M`,
    uses: ["The merge step of merge sort on linked lists.", "Combining two sorted streams or sorted logs.", "Merging k lists (repeat or use a heap)."],
    pitfalls: ["A dummy head node avoids special cases for the first node.", "Do not forget to attach the leftover list.", "Use <= to keep equal values in their original order."],
    variants: [["Merge k sorted lists", "Use a min-heap of the k front nodes."]],
    related: ["merge-sort"],
    spec: [
      f.arr("a", "List A", "Sorted values of the first list.", { minLength: 1, maxLength: 5, min: 1, max: 99, sorted: true, def: [1, 4, 7, 10] }),
      f.arr("b", "List B", "Sorted values of the second list.", { minLength: 1, maxLength: 5, min: 1, max: 99, sorted: true, def: [2, 3, 8, 12] }),
    ],
    code: `
const a = inputs.a.slice();
const b = inputs.b.slice();
const A = viz.list("A", a);
const B = viz.list("B", b);
const M = viz.list("M");
viz.say("Merge two sorted lists: compare the first nodes, move the smaller one to the end of the merged list M, and repeat.");
while (a.length > 0 && b.length > 0) {
  viz.step();
  A.highlight(ORANGE, 0);
  B.highlight(ORANGE, 0);
  viz.say("Compare the first nodes: " + a[0] + " (list A) and " + b[0] + " (list B).");
  viz.step();
  if (a[0] <= b[0]) {
    M.append(a[0]);
    A.deleteHead();
    viz.say(a[0] + " is not bigger than " + b[0] + ", so it moves to the end of M.");
    a.shift();
  } else {
    M.append(b[0]);
    B.deleteHead();
    viz.say(b[0] + " is smaller than " + a[0] + ", so it moves to the end of M.");
    b.shift();
  }
}
while (a.length > 0) {
  viz.step();
  M.append(a[0]);
  A.deleteHead();
  viz.say("List B is empty, so the rest of A is attached: " + a[0] + ".");
  a.shift();
}
while (b.length > 0) {
  viz.step();
  M.append(b[0]);
  B.deleteHead();
  viz.say("List A is empty, so the rest of B is attached: " + b[0] + ".");
  b.shift();
}
viz.step();
M.highlight(GREEN, 0);
viz.say("Done! M holds every node of both lists, in sorted order.");
`,
  }),
];
