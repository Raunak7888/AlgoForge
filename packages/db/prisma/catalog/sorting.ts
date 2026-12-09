import { algo, f } from "./build";

const nums = (maxLength: number, def: number[]) =>
  f.arr("arr", "Array", "The numbers to sort.", { minLength: 2, maxLength, min: -99, max: 99, def });

export const SORTING = [
  algo({
    slug: "bubble-sort", name: "Bubble Sort", cat: "sorting", level: "beginner",
    tags: ["sorting", "comparison", "in-place"], time: ["O(n)", "O(n^2)", "O(n^2)"], space: "O(1)",
    desc: "Repeatedly swaps adjacent elements that are out of order until the array is sorted.",
    js: `function bubbleSort(arr) {
  const a = [...arr];
  for (let i = 0; i < a.length - 1; i++) {
    let swapped = false;
    for (let j = 0; j < a.length - 1 - i; j++) {
      if (a[j] > a[j + 1]) {
        [a[j], a[j + 1]] = [a[j + 1], a[j]];
        swapped = true;
      }
    }
    if (!swapped) break;
  }
  return a;
}`,
    py: `def bubble_sort(arr):
    a = list(arr)
    for i in range(len(a) - 1):
        swapped = False
        for j in range(len(a) - 1 - i):
            if a[j] > a[j + 1]:
                a[j], a[j + 1] = a[j + 1], a[j]
                swapped = True
        if not swapped:
            break
    return a`,
    overview: "Bubble sort walks over the array again and again. Each walk compares neighbours and swaps them when they are in the wrong order. After pass k, the k largest values sit at the end, in their final places. Simple and easy to see, but slow on big inputs.",
    how: `One pass compares every neighbouring pair from the left. If the left value is bigger, swap the two. The biggest value in the unsorted part bubbles to the right end.

1. Pass 1 carries the biggest number to the last place.
2. Pass 2 carries the next biggest to the second to last place.
3. Each pass can stop one place earlier.
4. If a whole pass makes no swap, the list is sorted and we stop (the O(n) best case).`,
    pseudo: `procedure bubbleSort(A)
  n <- length(A)
  for i from 0 to n - 2
    swapped <- false
    for j from 0 to n - 2 - i
      if A[j] > A[j + 1] then
        swap A[j] and A[j + 1]
        swapped <- true
    if swapped is false then stop`,
    uses: ["Teaching how sorting and loop invariants work.", "Tiny arrays where simple code matters more than speed.", "Checking whether data is already sorted: one pass with no swap proves it."],
    pitfalls: ["Without the swapped flag the best case is O(n^2).", "The inner loop must stop at n - 2 - i. Scanning the sorted tail again wastes work.", "Too slow for large inputs. Use merge sort or the built-in sort."],
    variants: [["Cocktail shaker sort", "Bubbles forward, then backward, in each round."], ["Odd-even sort", "Compares odd pairs, then even pairs. The pairs are independent, so it fits parallel hardware."]],
    related: ["insertion-sort", "selection-sort"],
    spec: [nums(8, [5, 3, 8, 1, 2, 7])],
    code: `
const values = inputs.arr.slice();
const n = values.length;
const A = viz.array("A", values);
viz.say("Bubble sort: compare neighbours and swap them when they are in the wrong order. After each pass the biggest number settles at the end.");
const done = [];
let lit = false;
const paint = (cmp) => {
  if (lit) A.clearHighlight();
  lit = true;
  for (let k = 0; k < done.length; k++) A.highlight(done[k], GREEN);
  for (let k = 0; k < cmp.length; k++) A.highlight(cmp[k], ORANGE);
};
for (let i = 0; i < n - 1; i++) {
  let swapped = false;
  for (let j = 0; j < n - 1 - i; j++) {
    viz.step();
    paint([j, j + 1]);
    viz.say("Compare " + values[j] + " and " + values[j + 1] + ".");
    if (values[j] > values[j + 1]) {
      viz.step();
      const t = values[j];
      values[j] = values[j + 1];
      values[j + 1] = t;
      A.swap(j, j + 1);
      viz.say(values[j + 1] + " is bigger than " + values[j] + ", so they swap places.");
      swapped = true;
    }
  }
  done.push(n - 1 - i);
  if (!swapped) {
    for (let k = 0; k < n - 1 - i; k++) done.push(k);
    break;
  }
}
viz.step();
A.clearHighlight();
for (let k = 0; k < n; k++) A.highlight(k, GREEN);
viz.say("Done! No pair is out of order any more, so the list is sorted.");
`,
  }),

  algo({
    slug: "selection-sort", name: "Selection Sort", cat: "sorting", level: "beginner",
    tags: ["sorting", "comparison", "in-place"], time: ["O(n^2)", "O(n^2)", "O(n^2)"], space: "O(1)",
    desc: "Repeatedly selects the smallest remaining element and moves it to the front.",
    js: `function selectionSort(arr) {
  const a = [...arr];
  for (let i = 0; i < a.length - 1; i++) {
    let min = i;
    for (let j = i + 1; j < a.length; j++) {
      if (a[j] < a[min]) min = j;
    }
    if (min !== i) [a[i], a[min]] = [a[min], a[i]];
  }
  return a;
}`,
    py: `def selection_sort(arr):
    a = list(arr)
    for i in range(len(a) - 1):
        smallest = i
        for j in range(i + 1, len(a)):
            if a[j] < a[smallest]:
                smallest = j
        if smallest != i:
            a[i], a[smallest] = a[smallest], a[i]
    return a`,
    overview: "Selection sort splits the list into a sorted front and an unsorted rest. Each pass scans the unsorted part for its smallest number and swaps it into the next place of the sorted front. It does at most n - 1 swaps.",
    how: `1. Assume the first unsorted number is the smallest.
2. Scan the rest. Whenever you meet a smaller number, remember it instead.
3. After the scan, swap the smallest into the first unsorted place.
4. That place is now final. Repeat for the next place.

The scan always reads the whole unsorted part, so the work is the same for every input.`,
    pseudo: `procedure selectionSort(A)
  for i from 0 to length(A) - 2
    min <- i
    for j from i + 1 to length(A) - 1
      if A[j] < A[min] then min <- j
    swap A[i] and A[min]`,
    uses: ["When writes are expensive: it makes at most n - 1 swaps.", "Teaching, and tiny arrays."],
    pitfalls: ["It is O(n^2) even on sorted input.", "It is not stable: the swap can jump an equal element over another.", "Skip the swap when min equals i."],
    variants: [["Double selection sort", "Find the smallest and the biggest in one scan and place both."]],
    related: ["bubble-sort", "heap-sort"],
    spec: [nums(8, [29, 10, 14, 37, 13, 5])],
    code: `
const values = inputs.arr.slice();
const n = values.length;
const A = viz.array("A", values);
viz.say("Selection sort: find the smallest number in the unsorted part and swap it to the front. Green numbers are finished.");
const done = [];
let lit = false;
const paint = (extra) => {
  if (lit) A.clearHighlight();
  lit = true;
  for (let k = 0; k < done.length; k++) A.highlight(done[k], GREEN);
  for (let k = 0; k < extra.length; k++) A.highlight(extra[k][0], extra[k][1]);
};
for (let i = 0; i < n - 1; i++) {
  let min = i;
  viz.step();
  paint([[i, PURPLE]]);
  viz.say("Pass " + (i + 1) + ": assume " + values[i] + " at position " + i + " is the smallest so far.");
  for (let j = i + 1; j < n; j++) {
    viz.step();
    paint([[min, PURPLE], [j, ORANGE]]);
    if (values[j] < values[min]) {
      viz.say(values[j] + " is smaller than " + values[min] + ", so it becomes the new smallest.");
      min = j;
    } else {
      viz.say(values[j] + " is not smaller than " + values[min] + ".");
    }
  }
  if (min !== i) {
    viz.step();
    const t = values[i];
    values[i] = values[min];
    values[min] = t;
    A.swap(i, min);
    viz.say("Swap the smallest, " + values[i] + ", into position " + i + ".");
  }
  done.push(i);
}
viz.step();
A.clearHighlight();
for (let k = 0; k < n; k++) A.highlight(k, GREEN);
viz.say("Done! Every place holds the smallest of what was left, so the list is sorted.");
`,
  }),

  algo({
    slug: "insertion-sort", name: "Insertion Sort", cat: "sorting", level: "beginner",
    tags: ["sorting", "comparison", "stable", "in-place"], time: ["O(n)", "O(n^2)", "O(n^2)"], space: "O(1)",
    desc: "Grows a sorted front by sliding each new element left into its place.",
    js: `function insertionSort(arr) {
  const a = [...arr];
  for (let i = 1; i < a.length; i++) {
    const key = a[i];
    let j = i - 1;
    while (j >= 0 && a[j] > key) {
      a[j + 1] = a[j];
      j--;
    }
    a[j + 1] = key;
  }
  return a;
}`,
    py: `def insertion_sort(arr):
    a = list(arr)
    for i in range(1, len(a)):
        key = a[i]
        j = i - 1
        while j >= 0 and a[j] > key:
            a[j + 1] = a[j]
            j -= 1
        a[j + 1] = key
    return a`,
    overview: "Insertion sort works like sorting playing cards in your hand. The left part is always sorted. Take the next number and slide it left past every bigger number until it fits. It is fast on short or nearly sorted lists.",
    how: `1. The first number alone is already sorted.
2. Take the next number (the key).
3. Compare it with its left neighbour. While that neighbour is bigger, move the key one place left.
4. Stop when the neighbour is not bigger. The sorted part grew by one.

The animation moves the key left by swaps. The classic code shifts the bigger numbers right and drops the key in at the end. The result is the same.`,
    pseudo: `procedure insertionSort(A)
  for i from 1 to length(A) - 1
    j <- i
    while j > 0 and A[j - 1] > A[j]
      swap A[j - 1] and A[j]
      j <- j - 1`,
    uses: ["Short lists and nearly sorted data.", "Online sorting: numbers arrive one at a time.", "The finishing step inside faster hybrid sorts."],
    pitfalls: ["Use A[j - 1] > A[j], not >=, to keep it stable.", "Check j > 0 before reading A[j - 1].", "On reversed input it does about n^2 / 2 moves."],
    variants: [["Binary insertion sort", "Find the place with binary search. Fewer comparisons, same number of moves."]],
    related: ["bubble-sort", "shell-sort"],
    spec: [nums(8, [12, 11, 13, 5, 6, 7])],
    code: `
const values = inputs.arr.slice();
const n = values.length;
const A = viz.array("A", values);
viz.say("Insertion sort: the left part (blue) is always sorted. Take the next number and slide it left until it fits.");
for (let i = 1; i < n; i++) {
  viz.step();
  if (i > 1) A.clearHighlight();
  for (let k = 0; k < i; k++) A.highlight(k, BLUE);
  A.highlight(i, ORANGE);
  const ok = values[i - 1] <= values[i];
  viz.say("Take " + values[i] + " and slide it left into the sorted part." + (ok ? " The number on its left is not bigger, so it is already in place." : ""));
  let j = i;
  while (j > 0 && values[j - 1] > values[j]) {
    viz.step();
    const t = values[j - 1];
    values[j - 1] = values[j];
    values[j] = t;
    A.swap(j - 1, j);
    viz.say(t + " is bigger than " + values[j - 1] + ", so they swap and the new number moves one place left.");
    j--;
  }
}
viz.step();
A.clearHighlight();
for (let k = 0; k < n; k++) A.highlight(k, GREEN);
viz.say("Done! Every number found its place, so the list is sorted.");
`,
  }),

  algo({
    slug: "merge-sort", name: "Merge Sort", cat: "sorting", level: "intermediate",
    tags: ["sorting", "divide-and-conquer", "stable"], time: ["O(n log n)", "O(n log n)", "O(n log n)"], space: "O(n)",
    desc: "Splits the array in halves, sorts each half recursively and merges them.",
    js: `function mergeSort(arr) {
  if (arr.length <= 1) return arr;
  const mid = Math.floor(arr.length / 2);
  const left = mergeSort(arr.slice(0, mid));
  const right = mergeSort(arr.slice(mid));
  const out = [];
  let i = 0, j = 0;
  while (i < left.length && j < right.length) {
    out.push(left[i] <= right[j] ? left[i++] : right[j++]);
  }
  return out.concat(left.slice(i), right.slice(j));
}`,
    py: `def merge_sort(arr):
    if len(arr) <= 1:
        return list(arr)
    mid = len(arr) // 2
    left, right = merge_sort(arr[:mid]), merge_sort(arr[mid:])
    out, i, j = [], 0, 0
    while i < len(left) and j < len(right):
        if left[i] <= right[j]:
            out.append(left[i]); i += 1
        else:
            out.append(right[j]); j += 1
    return out + left[i:] + right[j:]`,
    overview: "Merge sort cuts the array in half, sorts each half, and merges the two sorted halves into one. A one-item array is already sorted, so the cutting always ends. The work is the same on every input, which makes it dependable.",
    how: `Two ideas carry the whole algorithm.

1. Split. Cut the array in the middle. Repeat on each half until every piece holds one item.
2. Merge. Join two sorted pieces. Keep a pointer at the front of each piece. Take the smaller front item. Repeat until one piece is empty, then copy the rest of the other.

The tree in the animation shows the splits. The small arrays L, R and O show each merge: left piece, right piece and output.`,
    pseudo: `procedure mergeSort(A)
  if length(A) <= 1 then return A
  mid <- floor(length(A) / 2)
  left <- mergeSort(A[0 .. mid - 1])
  right <- mergeSort(A[mid .. end])
  return merge(left, right)

procedure merge(L, R)
  out <- empty list; i <- 0; j <- 0
  while i < length(L) and j < length(R)
    if L[i] <= R[j] then append L[i] to out; i <- i + 1
    else append R[j] to out; j <- j + 1
  append the rest of L, then the rest of R, to out
  return out`,
    uses: ["Sorting large arrays when you need a guaranteed O(n log n) time.", "Stable sorting: equal items keep their original order.", "Sorting linked lists, and external sorting of files too big for memory."],
    pitfalls: ["Use <= when comparing the fronts. Using < breaks stability.", "It needs O(n) extra space. If memory is tight, consider heap sort.", "The O(n log n) bound holds for every input. It does not get faster on sorted data."],
    variants: [["Bottom-up merge sort", "Start with pieces of size 1 and merge pairs, doubling the size. No recursion."], ["Natural merge sort", "Start from runs that are already sorted, so nearly sorted data costs less."]],
    related: ["quick-sort"],
    spec: [nums(8, [5, 3, 8, 1, 2, 7])],
    code: `
const values = inputs.arr.slice();
const n = values.length;
const A = viz.array('A', values);
const T = viz.tree('T');
const L = viz.array('L', []);
const R = viz.array('R', []);
const O = viz.array('O', []);
T.createRoot(values.join(' '));
A.createMark('lo', 0);
A.createMark('hi', n - 1);
let nodeCount = 1;
let started = false;
viz.say('Merge sort: keep halving the list until single numbers remain, then merge the pieces back in order.');
const sortPart = (arr, lo, id) => {
  if (arr.length <= 1) return arr;
  const hi = lo + arr.length - 1;
  const mid = Math.floor(arr.length / 2);
  const leftArr = arr.slice(0, mid);
  const rightArr = arr.slice(mid);
  const leftId = 'n' + (nodeCount + 1);
  const rightId = 'n' + (nodeCount + 2);
  nodeCount += 2;
  viz.step();
  if (started) A.clearHighlight();
  A.highlight(lo, '#2196F3');
  A.highlight(lo + mid - 1, '#2196F3');
  A.highlight(lo + mid, '#9C27B0');
  A.highlight(hi, '#9C27B0');
  A.moveMarkTo(lo, 'lo');
  A.moveMarkTo(hi, 'hi');
  T.insertNode(id, 'left', leftArr.join(' '));
  T.insertNode(id, 'right', rightArr.join(' '));
  if (started) T.clearHighlights();
  started = true;
  T.highlight('#2196F3', id);
  viz.say('Split [' + arr.join(' ') + '] into [' + leftArr.join(' ') + '] and [' + rightArr.join(' ') + '].');
  const left = sortPart(leftArr, lo, leftId);
  const right = sortPart(rightArr, lo + mid, rightId);
  const out = [];
  let i = 0;
  let j = 0;
  viz.step();
  L.initialize(left);
  R.initialize(right);
  O.initialize([]);
  T.clearHighlights();
  T.highlight('#FF9800', id);
  viz.say('Both halves are sorted. Merge [' + left.join(' ') + '] and [' + right.join(' ') + ']: always take the smaller front number.');
  let firstCmp = true;
  while (i < left.length && j < right.length) {
    viz.step();
    if (!firstCmp) {
      L.clearHighlight();
      R.clearHighlight();
      L.clearArrows();
      R.clearArrows();
    }
    firstCmp = false;
    L.highlight(i, '#FF9800');
    R.highlight(j, '#FF9800');
    L.pointArrow(i, '#FF430F');
    R.pointArrow(j, '#FF430F');
    viz.say('Compare ' + left[i] + ' (left) with ' + right[j] + ' (right). The smaller one goes first.');
    viz.step();
    if (left[i] <= right[j]) {
      out.push(left[i]);
      O.append(left[i]);
      L.highlight(i, '#4CAF50');
      viz.say(left[i] + ' is not bigger than ' + right[j] + ', so it moves to the output.');
      i++;
    } else {
      out.push(right[j]);
      O.append(right[j]);
      R.highlight(j, '#4CAF50');
      viz.say(right[j] + ' is smaller than ' + left[i] + ', so it moves to the output.');
      j++;
    }
  }
  viz.step();
  L.clearArrows();
  R.clearArrows();
  viz.say(i < left.length ? 'The right side is finished, so the rest of the left side is copied as it is.' : 'The left side is finished, so the rest of the right side is copied as it is.');
  while (i < left.length) { out.push(left[i]); O.append(left[i]); i++; }
  while (j < right.length) { out.push(right[j]); O.append(right[j]); j++; }
  viz.step();
  for (let k = 0; k < out.length; k++) A.update(lo + k, out[k]);
  T.update(id, out.join(' '));
  T.highlight('#4CAF50', id);
  viz.say('The merged result [' + out.join(' ') + '] is written back into A at positions ' + lo + ' to ' + hi + '.');
  return out;
};
sortPart(values.slice(), 0, 'n1');
viz.step();
L.initialize([]);
R.initialize([]);
O.initialize([]);
A.clearHighlight();
for (let k = 0; k < n; k++) A.highlight(k, '#4CAF50');
viz.say('Done! Every merge produced a sorted piece, so the whole array is sorted.');
`,
  }),

  algo({
    slug: "quick-sort", name: "Quick Sort", cat: "sorting", level: "intermediate",
    tags: ["sorting", "divide-and-conquer", "in-place", "partition"], time: ["O(n log n)", "O(n log n)", "O(n^2)"], space: "O(log n)",
    desc: "Picks a pivot, moves smaller numbers left and bigger numbers right, then sorts each side.",
    js: `function quickSort(a, lo = 0, hi = a.length - 1) {
  if (lo >= hi) return a;
  const pivot = a[hi];
  let i = lo;
  for (let j = lo; j < hi; j++) {
    if (a[j] < pivot) {
      [a[i], a[j]] = [a[j], a[i]];
      i++;
    }
  }
  [a[i], a[hi]] = [a[hi], a[i]];
  quickSort(a, lo, i - 1);
  quickSort(a, i + 1, hi);
  return a;
}`,
    py: `def quick_sort(a, lo=0, hi=None):
    if hi is None:
        hi = len(a) - 1
    if lo >= hi:
        return a
    pivot = a[hi]
    i = lo
    for j in range(lo, hi):
        if a[j] < pivot:
            a[i], a[j] = a[j], a[i]
            i += 1
    a[i], a[hi] = a[hi], a[i]
    quick_sort(a, lo, i - 1)
    quick_sort(a, i + 1, hi)
    return a`,
    overview: "Quick sort picks one number as the pivot and rearranges the others so that smaller numbers sit left of it and bigger numbers sit right of it. The pivot is then in its final place. The same idea is applied to the left and right parts.",
    how: `This is the Lomuto partition, with the last number as pivot.

1. Keep a boundary i. Everything before i is smaller than the pivot.
2. Scan j from left to right. If a[j] is smaller than the pivot, swap it to position i and move i on.
3. At the end swap the pivot into position i. It is now final.
4. Sort the part left of the pivot and the part right of it.

Green numbers are in their final place. Purple is the pivot, blue the boundary, orange the number being checked.`,
    pseudo: `procedure quickSort(A, lo, hi)
  if lo >= hi then return
  pivot <- A[hi]; i <- lo
  for j from lo to hi - 1
    if A[j] < pivot then swap A[i] and A[j]; i <- i + 1
  swap A[i] and A[hi]
  quickSort(A, lo, i - 1)
  quickSort(A, i + 1, hi)`,
    uses: ["General purpose in-memory sorting: very fast in practice.", "When memory is tight: it sorts in place.", "Selecting the k-th smallest (quickselect)."],
    pitfalls: ["A bad pivot (always the smallest or biggest) makes it O(n^2). Choose the pivot randomly or by median of three.", "It is not stable.", "Deep recursion on bad input can overflow the stack. Recurse into the smaller side first."],
    variants: [["Randomized quick sort", "Pick a random pivot to make the worst case very unlikely."], ["Three-way quick sort", "Group equal numbers together. Fast when there are many duplicates."]],
    related: ["merge-sort", "heap-sort"],
    spec: [nums(7, [8, 3, 7, 1, 5, 9, 2])],
    code: `
const values = inputs.arr.slice();
const n = values.length;
const A = viz.array("A", values);
viz.say("Quick sort: pick a pivot, move smaller numbers to its left and bigger ones to its right, then do the same on each side.");
const fin = [];
let lit = false;
const paint = (extra) => {
  if (lit) A.clearHighlight();
  lit = true;
  for (let k = 0; k < fin.length; k++) A.highlight(fin[k], GREEN);
  for (let k = 0; k < extra.length; k++) A.highlight(extra[k][0], extra[k][1]);
};
const sortRange = (lo, hi) => {
  if (lo > hi) return;
  if (lo === hi) {
    fin.push(lo);
    return;
  }
  const pivot = values[hi];
  let i = lo;
  viz.step();
  paint([[hi, PURPLE]]);
  viz.say("Sort positions " + lo + " to " + hi + ". The pivot is the last number, " + pivot + ".");
  for (let j = lo; j < hi; j++) {
    viz.step();
    paint([[hi, PURPLE], [i, BLUE], [j, ORANGE]]);
    if (values[j] < pivot) {
      viz.say(values[j] + " is smaller than the pivot, so it belongs on the left side.");
      if (i !== j) {
        viz.step();
        const t = values[i];
        values[i] = values[j];
        values[j] = t;
        A.swap(i, j);
        viz.say("Swap it next to the other small numbers.");
      }
      i++;
    } else {
      viz.say(values[j] + " is not smaller than the pivot, so it stays on the right side.");
    }
  }
  viz.step();
  if (i !== hi) {
    const t = values[i];
    values[i] = values[hi];
    values[hi] = t;
    A.swap(i, hi);
  }
  fin.push(i);
  paint([]);
  viz.say("Put the pivot " + pivot + " at position " + i + ". It is now in its final place.");
  sortRange(lo, i - 1);
  sortRange(i + 1, hi);
};
sortRange(0, n - 1);
viz.step();
A.clearHighlight();
for (let k = 0; k < n; k++) A.highlight(k, GREEN);
viz.say("Done! Every number is in its final place.");
`,
  }),

  algo({
    slug: "heap-sort", name: "Heap Sort", cat: "sorting", level: "advanced",
    tags: ["sorting", "heap", "in-place"], time: ["O(n log n)", "O(n log n)", "O(n log n)"], space: "O(1)",
    desc: "Builds a max-heap, then repeatedly moves the biggest number to the end.",
    js: `function heapSort(a) {
  const n = a.length;
  const sift = (root, end) => {
    while (2 * root + 1 < end) {
      let big = 2 * root + 1;
      if (big + 1 < end && a[big + 1] > a[big]) big++;
      if (a[root] >= a[big]) return;
      [a[root], a[big]] = [a[big], a[root]];
      root = big;
    }
  };
  for (let s = Math.floor(n / 2) - 1; s >= 0; s--) sift(s, n);
  for (let end = n - 1; end > 0; end--) {
    [a[0], a[end]] = [a[end], a[0]];
    sift(0, end);
  }
  return a;
}`,
    py: `def heap_sort(a):
    n = len(a)

    def sift(root, end):
        while 2 * root + 1 < end:
            big = 2 * root + 1
            if big + 1 < end and a[big + 1] > a[big]:
                big += 1
            if a[root] >= a[big]:
                return
            a[root], a[big] = a[big], a[root]
            root = big

    for s in range(n // 2 - 1, -1, -1):
        sift(s, n)
    for end in range(n - 1, 0, -1):
        a[0], a[end] = a[end], a[0]
        sift(0, end)
    return a`,
    overview: "Heap sort views the array as a binary tree stored level by level. It first rearranges the tree into a max-heap, where every number is at least as big as its two children. Then it swaps the root (the biggest) to the end and repairs the heap, again and again.",
    how: `The array is a heap: the children of position p are at 2p + 1 and 2p + 2.

1. Build the heap. From the last parent down to the root, sift each number down: swap it with its bigger child until it is at least as big as both children.
2. Swap the root with the last unsorted number. The biggest is now in its final place.
3. Shrink the heap by one and sift the new root down.
4. Repeat until the heap is empty.

The animation shows the heap as the array. Orange is the number being sifted, blue are its children, green is finished.`,
    pseudo: `procedure heapSort(A)
  for s from floor(n / 2) - 1 down to 0
    siftDown(A, s, n)
  for end from n - 1 down to 1
    swap A[0] and A[end]
    siftDown(A, 0, end)`,
    uses: ["When you need O(n log n) worst case and O(1) extra space.", "Priority queues use the same heap.", "Embedded systems where memory is tight."],
    pitfalls: ["It is not stable.", "It jumps around in memory, so it is often slower than quick sort in practice.", "Get the child indexes right: 2p + 1 and 2p + 2 for a zero-based array."],
    variants: [["Bottom-up heap sort", "Sift down to a leaf first, then back up. Fewer comparisons."], ["Min-heap sort", "Use a min-heap to produce ascending order into a second array."]],
    related: ["quick-sort", "selection-sort"],
    spec: [nums(7, [4, 10, 3, 5, 1, 8, 6])],
    code: `
const values = inputs.arr.slice();
const n = values.length;
const A = viz.array("A", values);
viz.say("Heap sort: first turn the list into a max-heap, where each number is at least as big as its two children (the children of position p sit at 2p+1 and 2p+2). Then move the biggest to the end again and again. The heap is drawn as the array.");
const done = [];
let lit = false;
const paint = (extra) => {
  if (lit) A.clearHighlight();
  lit = true;
  for (let k = 0; k < done.length; k++) A.highlight(done[k], GREEN);
  for (let k = 0; k < extra.length; k++) A.highlight(extra[k][0], extra[k][1]);
};
const siftDown = (start, end) => {
  let root = start;
  let going = true;
  while (going && 2 * root + 1 < end) {
    const left = 2 * root + 1;
    const right = left + 1;
    let big = root;
    if (values[left] > values[big]) big = left;
    if (right < end && values[right] > values[big]) big = right;
    viz.step();
    const extra = [[root, ORANGE], [left, BLUE]];
    if (right < end) extra.push([right, BLUE]);
    paint(extra);
    if (big === root) {
      viz.say(values[root] + " is at least as big as its children, so it stays.");
      going = false;
    } else {
      viz.say(values[big] + " is the biggest of the three, so it swaps with " + values[root] + " and moves up.");
      const t = values[root];
      values[root] = values[big];
      values[big] = t;
      A.swap(root, big);
      root = big;
    }
  }
};
for (let s = Math.floor(n / 2) - 1; s >= 0; s--) siftDown(s, n);
for (let i = n - 1; i > 0; i--) {
  viz.step();
  const t = values[0];
  values[0] = values[i];
  values[i] = t;
  A.swap(0, i);
  done.push(i);
  paint([]);
  viz.say("The biggest number, " + values[i] + ", moves to position " + i + ", its final place. Now repair the heap for the rest.");
  siftDown(0, i);
}
viz.step();
A.clearHighlight();
for (let k = 0; k < n; k++) A.highlight(k, GREEN);
viz.say("Done! The list is sorted.");
`,
  }),

  algo({
    slug: "counting-sort", name: "Counting Sort", cat: "sorting", level: "intermediate",
    tags: ["sorting", "non-comparison", "integers"], time: ["O(n + k)", "O(n + k)", "O(n + k)"], space: "O(k)",
    desc: "Counts how often each small whole number occurs, then writes the numbers out in order.",
    js: `function countingSort(arr, max) {
  const counts = new Array(max + 1).fill(0);
  for (const v of arr) counts[v]++;
  const out = [];
  for (let v = 0; v <= max; v++) {
    for (let c = 0; c < counts[v]; c++) out.push(v);
  }
  return out;
}`,
    py: `def counting_sort(arr, max_value):
    counts = [0] * (max_value + 1)
    for v in arr:
        counts[v] += 1
    out = []
    for v in range(max_value + 1):
        out.extend([v] * counts[v])
    return out`,
    overview: "Counting sort never compares two numbers. It makes a tally table with one box for every possible value, counts each number into its box, and then reads the boxes in order. It is very fast when the values come from a small range.",
    how: `1. Make a count table C with one slot for each value from 0 to the biggest value k.
2. Go through the input. For each number v, add 1 to C[v].
3. Walk through C from 0 upward. For each value v, write v into the output C[v] times.

The animation counts into C first (orange), then fills the output O. The classic stable version uses prefix sums of C to place whole records.`,
    pseudo: `procedure countingSort(A, k)
  C <- array of k + 1 zeros
  for each v in A: C[v] <- C[v] + 1
  out <- empty list
  for v from 0 to k
    repeat C[v] times: append v to out
  return out`,
    uses: ["Sorting small whole numbers such as ages, grades or digits.", "As the inner step of radix sort."],
    pitfalls: ["It needs the value range k to be small. A huge range wastes memory and time.", "It works only for whole numbers (or things mapped to them).", "Negative numbers need an offset."],
    variants: [["Stable counting sort", "Use running totals to place each record, keeping equal keys in order."], ["Radix sort", "Sort by one digit at a time with counting sort."]],
    related: ["merge-sort"],
    spec: [f.arr("arr", "Array", "Whole numbers from 0 to 5.", { minLength: 2, maxLength: 8, min: 0, max: 5, def: [3, 1, 4, 1, 5, 2, 4, 3] })],
    code: `
const values = inputs.arr.slice();
const n = values.length;
let mx = 0;
for (let i = 0; i < n; i++) if (values[i] > mx) mx = values[i];
const counts = [];
for (let v = 0; v <= mx; v++) counts.push(0);
const A = viz.array("A", values);
const C = viz.array("C", counts.slice());
const O = viz.array("O", []);
viz.say("Counting sort: count how many times each value appears in C, then write the values out in order into O. No comparisons needed.");
for (let i = 0; i < n; i++) {
  const v = values[i];
  counts[v] = counts[v] + 1;
  viz.step();
  if (i > 0) {
    A.clearHighlight();
    C.clearHighlight();
  }
  A.highlight(i, ORANGE);
  C.update(v, counts[v]);
  C.highlight(v, ORANGE);
  viz.say("Count another " + v + ": the tally for " + v + " is now " + counts[v] + ".");
}
for (let v = 0; v <= mx; v++) {
  for (let c = 0; c < counts[v]; c++) {
    viz.step();
    C.clearHighlight();
    C.highlight(v, ORANGE);
    O.append(v);
    viz.say("The tally for " + v + " says it appears " + counts[v] + " time(s). Write " + v + " into the output.");
  }
}
viz.step();
A.clearHighlight();
C.clearHighlight();
for (let k = 0; k < n; k++) O.highlight(k, GREEN);
viz.say("Done! Reading the tallies from small to big gave the sorted list.");
`,
  }),

  algo({
    slug: "shell-sort", name: "Shell Sort", cat: "sorting", level: "intermediate",
    tags: ["sorting", "comparison", "in-place", "gap"], time: ["O(n log n)", "O(n^2)", "O(n^2)"], space: "O(1)",
    desc: "Insertion sort on numbers that are far apart first, then on closer and closer numbers.",
    js: `function shellSort(a) {
  for (let gap = Math.floor(a.length / 2); gap > 0; gap = Math.floor(gap / 2)) {
    for (let i = gap; i < a.length; i++) {
      for (let j = i; j >= gap && a[j - gap] > a[j]; j -= gap) {
        [a[j - gap], a[j]] = [a[j], a[j - gap]];
      }
    }
  }
  return a;
}`,
    py: `def shell_sort(a):
    gap = len(a) // 2
    while gap > 0:
        for i in range(gap, len(a)):
            j = i
            while j >= gap and a[j - gap] > a[j]:
                a[j - gap], a[j] = a[j], a[j - gap]
                j -= gap
        gap //= 2
    return a`,
    overview: "Shell sort improves insertion sort. Plain insertion sort moves a number only one place at a time, which is slow when a small number sits far to the right. Shell sort first sorts numbers that are a big gap apart, so numbers travel far quickly, and then shrinks the gap down to 1.",
    how: `1. Start with a gap of n / 2.
2. Do an insertion sort where neighbours are gap places apart: compare a[j - gap] with a[j] and swap while they are out of order.
3. Halve the gap and repeat.
4. When the gap is 1 it is an ordinary insertion sort, but the list is already nearly sorted, so it is fast.`,
    pseudo: `procedure shellSort(A)
  gap <- floor(length(A) / 2)
  while gap > 0
    for i from gap to length(A) - 1
      j <- i
      while j >= gap and A[j - gap] > A[j]
        swap A[j - gap] and A[j]; j <- j - gap
    gap <- floor(gap / 2)`,
    uses: ["Medium-size arrays where a simple in-place sort is wanted.", "Embedded code: small and needs no recursion."],
    pitfalls: ["The result is the same for any gap sequence, but the speed is not. n / 2, n / 4 ... is simple but not the fastest.", "It is not stable.", "The last gap must be 1."],
    variants: [["Knuth gaps", "Gaps 1, 4, 13, 40 ... give about O(n^1.5) time."]],
    pre: ["insertion-sort"], related: ["insertion-sort"],
    spec: [nums(8, [9, 5, 7, 1, 8, 3, 6, 2])],
    code: `
const values = inputs.arr.slice();
const n = values.length;
const A = viz.array("A", values);
viz.say("Shell sort: insertion sort on numbers that are a big gap apart first, then on closer ones, ending with a gap of 1.");
let gap = Math.floor(n / 2);
let lit = false;
while (gap > 0) {
  viz.step();
  viz.say("Gap " + gap + ": compare numbers that are " + gap + " places apart.");
  for (let i = gap; i < n; i++) {
    let j = i;
    let moving = true;
    while (moving && j >= gap) {
      viz.step();
      if (lit) A.clearHighlight();
      lit = true;
      A.highlight(j - gap, ORANGE);
      A.highlight(j, ORANGE);
      if (values[j - gap] > values[j]) {
        const t = values[j - gap];
        values[j - gap] = values[j];
        values[j] = t;
        A.swap(j - gap, j);
        viz.say(t + " is bigger than " + values[j - gap] + ", so they swap and the smaller one jumps " + gap + " places left.");
        j = j - gap;
      } else {
        viz.say(values[j - gap] + " and " + values[j] + " are already in order, so that number stays.");
        moving = false;
      }
    }
  }
  gap = Math.floor(gap / 2);
}
viz.step();
A.clearHighlight();
for (let k = 0; k < n; k++) A.highlight(k, GREEN);
viz.say("Done! The last pass with gap 1 found nothing left to fix.");
`,
  }),
];
