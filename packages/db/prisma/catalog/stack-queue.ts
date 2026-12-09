import { algo, f } from "./build";

export const STACK_QUEUE = [
  algo({
    slug: "balanced-parentheses", name: "Balanced Parentheses", cat: "stack-queue", level: "beginner",
    tags: ["stack", "string", "matching"], time: ["O(n)", "O(n)", "O(n)"], space: "O(n)",
    desc: "Checks that every opening bracket has a matching closing bracket in the right order, using a stack.",
    js: `function isBalanced(text) {
  const stack = [];
  const pairs = { ")": "(", "]": "[", "}": "{" };
  for (const ch of text) {
    if (ch === "(" || ch === "[" || ch === "{") stack.push(ch);
    else if (pairs[ch]) {
      if (stack.pop() !== pairs[ch]) return false;
    }
  }
  return stack.length === 0;
}`,
    py: `def is_balanced(text):
    stack = []
    pairs = {")": "(", "]": "[", "}": "{"}
    for ch in text:
        if ch in "([{":
            stack.append(ch)
        elif ch in pairs:
            if not stack or stack.pop() != pairs[ch]:
                return False
    return not stack`,
    overview: "Brackets must close in the reverse order they opened: the last opened is the first to close. That is exactly how a stack behaves. Push every opening bracket; on a closing bracket, the newest opening bracket on the stack must be its partner.",
    how: `1. Read the text from left to right.
2. Opening bracket: push it on the stack.
3. Closing bracket: if the stack is empty, or its newest bracket is not the matching opener, the text is not balanced. Otherwise pop it.
4. At the end the stack must be empty. Leftover openers mean not balanced.

Other characters are ignored.`,
    pseudo: `procedure isBalanced(text)
  stack <- empty
  for each ch in text
    if ch is an opener then push ch
    else if ch is a closer then
      if stack is empty or pop() does not match ch then return false
  return stack is empty`,
    uses: ["Checking code, math expressions and JSON for matching brackets.", "Parsers and compilers.", "Undo history and nested structures."],
    pitfalls: ["Check for an empty stack before popping.", "Matching the kind matters: (] is not balanced.", "Leftover openers at the end also mean not balanced."],
    variants: [["Longest valid parentheses", "Track positions on the stack to measure the longest valid stretch."]],
    related: ["next-greater-element"],
    spec: [f.str("text", "Brackets", "Text with ( ) [ ] { } brackets.", 10, "{[()]}(")],
    code: `
const text = inputs.text.length > 0 ? inputs.text : "()";
const chars = text.split("");
const A = viz.array("A", chars);
const S = viz.stack("S");
viz.say("Balanced brackets: push each opening bracket on the stack; each closing bracket must match the newest opening bracket on the stack.");
const stack = [];
let ok = true;
let shown = false;
for (let i = 0; i < chars.length && ok; i++) {
  const c = chars[i];
  viz.step();
  if (shown) A.clearHighlight();
  shown = true;
  A.highlight(i, ORANGE);
  if (c === "(" || c === "[" || c === "{") {
    S.push(c);
    stack.push(c);
    viz.say("Opening bracket " + c + ": push it on the stack to wait for its partner.");
  } else if (c === ")" || c === "]" || c === "}") {
    const need = c === ")" ? "(" : c === "]" ? "[" : "{";
    if (stack.length === 0) {
      ok = false;
      A.highlight(i, RED);
      viz.say("Closing bracket " + c + " but the stack is empty: there is nothing to match. Not balanced.");
    } else if (stack[stack.length - 1] !== need) {
      ok = false;
      A.highlight(i, RED);
      viz.say("Closing bracket " + c + " needs " + need + " but the newest bracket on the stack is " + stack[stack.length - 1] + ". Not balanced.");
    } else {
      S.pop();
      stack.pop();
      A.highlight(i, GREEN);
      viz.say("Closing bracket " + c + " matches the newest opening bracket " + need + ", so pop it.");
    }
  } else {
    viz.say(c + " is not a bracket, so skip it.");
  }
}
if (ok) {
  viz.step();
  A.clearHighlight();
  if (stack.length === 0) {
    viz.say("Done! Every bracket found its partner and the stack is empty: balanced.");
  } else {
    viz.say("The text ended but " + stack.length + " opening bracket(s) are still waiting on the stack. Not balanced.");
  }
}
`,
  }),

  algo({
    slug: "next-greater-element", name: "Next Greater Element", cat: "stack-queue", level: "intermediate",
    tags: ["stack", "monotonic-stack", "array"], time: ["O(n)", "O(n)", "O(n)"], space: "O(n)",
    desc: "For each number, finds the first bigger number to its right using a monotonic stack.",
    js: `function nextGreater(arr) {
  const result = new Array(arr.length).fill(-1);
  const stack = []; // indexes still waiting for an answer
  for (let i = 0; i < arr.length; i++) {
    while (stack.length && arr[stack[stack.length - 1]] < arr[i]) {
      result[stack.pop()] = arr[i];
    }
    stack.push(i);
  }
  return result;
}`,
    py: `def next_greater(arr):
    result = [-1] * len(arr)
    stack = []  # indexes still waiting for an answer
    for i, value in enumerate(arr):
        while stack and arr[stack[-1]] < value:
            result[stack.pop()] = value
        stack.append(i)
    return result`,
    overview: "For every number, find the first number to its right that is bigger. Checking each pair costs O(n^2). A stack does it in one pass: it holds the numbers still waiting for a bigger one, and a new number answers every smaller waiting number at once.",
    how: `1. The result R starts as -1 for every number.
2. For each number x, from left to right: while the stack's newest waiting number is smaller than x, pop it and set its answer to x.
3. Then push x: it now waits for its own bigger number.
4. Numbers left on the stack at the end have no bigger number to the right and keep -1.

Every number is pushed once and popped once, so the whole pass is O(n). The waiting numbers on the stack always decrease: that is why it is called a monotonic stack.`,
    pseudo: `procedure nextGreater(A)
  R <- array of -1; stack <- empty
  for i from 0 to length(A) - 1
    while stack not empty and A[last(stack)] < A[i]
      R[pop(stack)] <- A[i]
    push i on stack
  return R`,
    uses: ["Stock span and 'days until a warmer day' problems.", "Largest rectangle in a histogram.", "Finding the next higher value in a stream."],
    pitfalls: ["Store indexes on the stack, not values, so you can fill the answer slot.", "Use < for 'strictly greater'. Use <= if equal values count.", "Do not forget the numbers left on the stack: they have no answer."],
    variants: [["Next smaller element", "Flip the comparison."], ["Circular array version", "Loop over the array twice."]],
    related: ["balanced-parentheses"],
    spec: [f.arr("arr", "Array", "The numbers to scan.", { minLength: 3, maxLength: 7, min: 1, max: 20, def: [4, 5, 2, 10, 8, 3] })],
    code: `
const values = inputs.arr.slice();
const n = values.length;
const A = viz.array("A", values);
const R = viz.array("R", values.map(() => -1));
const S = viz.stack("S");
viz.say("Next greater element: for each number, find the first bigger number to its right. The stack holds the numbers still waiting for an answer.");
const waiting = [];
for (let i = 0; i < n; i++) {
  viz.step();
  if (i > 0) A.clearHighlight();
  A.highlight(i, ORANGE);
  viz.say("Look at " + values[i] + ". Any waiting number smaller than it has found its answer.");
  while (waiting.length > 0 && values[waiting[waiting.length - 1]] < values[i]) {
    const idx = waiting.pop();
    viz.step();
    S.pop();
    R.update(idx, values[i]);
    viz.say(values[idx] + " was waiting and " + values[i] + " is bigger, so the answer for " + values[idx] + " is " + values[i] + ". Pop it.");
  }
  viz.step();
  S.push(values[i]);
  waiting.push(i);
  viz.say("Push " + values[i] + ": it now waits for a bigger number on its right.");
}
viz.step();
A.clearHighlight();
viz.say("Done! The numbers left on the stack have no bigger number to their right, so their answer stays -1.");
`,
  }),

  algo({
    slug: "queue-via-two-stacks", name: "Queue via Two Stacks", cat: "stack-queue", level: "intermediate",
    tags: ["queue", "stack", "amortized"], time: ["O(1)", "O(1)", "O(n)"], space: "O(n)",
    desc: "Builds a first-in-first-out queue out of two last-in-first-out stacks.",
    js: `class Queue {
  constructor() { this.inStack = []; this.outStack = []; }
  enqueue(x) { this.inStack.push(x); }
  dequeue() {
    if (this.outStack.length === 0) {
      while (this.inStack.length) this.outStack.push(this.inStack.pop());
    }
    return this.outStack.pop();
  }
}`,
    py: `class Queue:
    def __init__(self):
        self.in_stack = []
        self.out_stack = []

    def enqueue(self, x):
        self.in_stack.append(x)

    def dequeue(self):
        if not self.out_stack:
            while self.in_stack:
                self.out_stack.append(self.in_stack.pop())
        return self.out_stack.pop()`,
    overview: "A queue gives out the oldest item first, a stack the newest. Two stacks can fake a queue: new items go onto the IN stack. To dequeue, take from the OUT stack. When OUT is empty, pour all of IN into OUT. Pouring reverses the order, so the oldest item ends up on the newest end of OUT.",
    how: `1. Enqueue: push the item on IN.
2. Dequeue: if OUT is empty, pop every item from IN and push it onto OUT (this reverses them).
3. Then pop from OUT. That is the oldest item.

Each item moves from IN to OUT at most once, so dequeue is O(1) on average (amortized), even though one dequeue can cost O(n).`,
    pseudo: `procedure enqueue(x): push x on IN

procedure dequeue()
  if OUT is empty
    while IN is not empty: push pop(IN) on OUT
  return pop(OUT)`,
    uses: ["Implementing a queue when only stacks are available.", "A classic interview question about amortized cost.", "Undo/redo style structures."],
    pitfalls: ["Only pour when OUT is empty, or the order breaks.", "Dequeue on an empty queue must be handled.", "A single dequeue can be slow, but the average is fast."],
    variants: [["Stack with two queues", "The mirror problem, usually with O(n) push or pop."]],
    related: ["balanced-parentheses"],
    spec: [
      f.arr("arr", "Items to enqueue", "Numbers added to the queue, oldest first.", { minLength: 2, maxLength: 6, min: 1, max: 99, def: [10, 20, 30, 40] }),
      f.int("k", "Dequeues", "How many items to dequeue afterwards.", 1, 6, 3),
    ],
    code: `
const values = inputs.arr.slice();
const n = values.length;
const k = Math.min(inputs.k, n);
const IN = viz.stack("IN");
const OUT = viz.stack("OUT");
viz.say("Queue from two stacks: enqueue pushes onto IN. Dequeue pops from OUT. When OUT is empty, pour everything from IN into OUT, which reverses the order.");
const inS = [];
const outS = [];
for (let i = 0; i < n; i++) {
  viz.step();
  IN.push(values[i]);
  inS.push(values[i]);
  viz.say("Enqueue " + values[i] + ": push it onto IN.");
}
for (let d = 0; d < k; d++) {
  let first = true;
  while (outS.length === 0 && inS.length > 0) {
    const v = inS.pop();
    viz.step();
    IN.pop();
    OUT.push(v);
    outS.push(v);
    viz.say((first ? "OUT is empty, so pour IN into OUT. " : "") + "Move " + v + " from IN to OUT.");
    first = false;
  }
  const front = outS.pop();
  viz.step();
  OUT.pop();
  viz.say("Dequeue: pop " + front + " from OUT. It is the oldest number in the queue.");
}
`,
  }),
];
