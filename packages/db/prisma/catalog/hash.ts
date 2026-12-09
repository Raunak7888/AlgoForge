import { algo, f } from "./build";

export const HASH = [
  algo({
    slug: "two-sum-hash-map", name: "Two Sum with Hash Map", cat: "hash", level: "beginner",
    tags: ["hash-map", "array", "lookup"], time: ["O(1)", "O(n)", "O(n)"], space: "O(n)",
    desc: "Finds two numbers that add up to a target in one pass by remembering seen numbers in a hash map.",
    js: `function twoSum(nums, target) {
  const seen = new Map(); // value -> index
  for (let i = 0; i < nums.length; i++) {
    const need = target - nums[i];
    if (seen.has(need)) return [seen.get(need), i];
    seen.set(nums[i], i);
  }
  return null;
}`,
    py: `def two_sum(nums, target):
    seen = {}  # value -> index
    for i, value in enumerate(nums):
        need = target - value
        if need in seen:
            return [seen[need], i]
        seen[value] = i
    return None`,
    overview: "To find two numbers that add up to a target, you do not need two loops. For each number, ask: has its partner (target minus the number) been seen already? A hash map answers that in O(1). One pass over the array is enough.",
    how: `1. Create an empty hash map from value to position.
2. For each number x, compute the partner = target - x.
3. Ask the map whether the partner is there. If yes, you found the pair.
4. If not, store x in the map and move on.

Checking all pairs would cost O(n^2). The hash map brings it down to O(n) at the price of O(n) memory.`,
    pseudo: `procedure twoSum(A, target)
  seen <- empty hash map
  for i from 0 to length(A) - 1
    need <- target - A[i]
    if need is in seen then return (seen[need], i)
    seen[A[i]] <- i
  return none`,
    uses: ["Matching pairs: price and budget, complement ids.", "A building block for three-sum and k-sum.", "Any 'have I seen the partner before?' question."],
    pitfalls: ["Look up the partner before storing the current number, or a number can pair with itself.", "Duplicates need care: the same value may appear twice.", "On sorted data, two pointers needs no extra memory."],
    variants: [["Two sum on sorted data", "Use two pointers with O(1) memory."]],
    related: ["hash-table-chaining", "two-pointers"],
    spec: [
      f.arr("arr", "Array", "The numbers to scan.", { minLength: 3, maxLength: 8, min: 0, max: 20, def: [2, 7, 11, 15, 3, 6] }),
      f.int("target", "Target sum", "The sum we want.", 0, 40, 9),
    ],
    code: `
const values = inputs.arr.slice();
const target = inputs.target;
const n = values.length;
const A = viz.array("A", values);
const M = viz.map("M");
viz.say("Two sum: for each number, ask the hash map whether its partner (" + target + " minus the number) was seen earlier. One pass, no nested loops.");
const keys = [];
const where = [];
let found = false;
for (let i = 0; i < n && !found; i++) {
  const need = target - values[i];
  const at = keys.indexOf(need);
  viz.step();
  if (i > 0) A.clearHighlight();
  A.highlight(i, ORANGE);
  M.has(need);
  if (at >= 0) {
    found = true;
    A.highlight(where[at], GREEN);
    A.highlight(i, GREEN);
    viz.say(values[i] + " needs the partner " + need + ", and the map has it (from position " + where[at] + "). " + need + " + " + values[i] + " = " + target + ". Done!");
  } else {
    viz.say(values[i] + " needs the partner " + need + ". The map does not have it yet.");
    viz.step();
    M.set(values[i], i);
    const old = keys.indexOf(values[i]);
    if (old >= 0) {
      where[old] = i;
    } else {
      keys.push(values[i]);
      where.push(i);
    }
    viz.say("Remember " + values[i] + " at position " + i + " in the map for later numbers.");
  }
}
if (!found) {
  viz.step();
  A.clearHighlight();
  viz.say("The end of the list: no two numbers add up to " + target + ".");
}
`,
  }),

  algo({
    slug: "hash-table-chaining", name: "Hash Table with Chaining", cat: "hash", level: "intermediate",
    tags: ["hash-table", "collision", "chaining"], time: ["O(1)", "O(1)", "O(n)"], space: "O(n)",
    desc: "Stores keys in buckets chosen by a hash, chaining keys that land in the same bucket.",
    js: `class HashTable {
  constructor(size = 8) {
    this.buckets = Array.from({ length: size }, () => []);
  }
  index(key) { return key % this.buckets.length; }
  set(key, value) {
    const chain = this.buckets[this.index(key)];
    const hit = chain.find((e) => e.key === key);
    if (hit) hit.value = value;
    else chain.push({ key, value });
  }
  has(key) {
    return this.buckets[this.index(key)].some((e) => e.key === key);
  }
  delete(key) {
    const chain = this.buckets[this.index(key)];
    const at = chain.findIndex((e) => e.key === key);
    if (at >= 0) chain.splice(at, 1);
  }
}`,
    py: `class HashTable:
    def __init__(self, size=8):
        self.buckets = [[] for _ in range(size)]

    def index(self, key):
        return key % len(self.buckets)

    def set(self, key, value):
        chain = self.buckets[self.index(key)]
        for entry in chain:
            if entry[0] == key:
                entry[1] = value
                return
        chain.append([key, value])

    def has(self, key):
        return any(e[0] == key for e in self.buckets[self.index(key)])

    def delete(self, key):
        chain = self.buckets[self.index(key)]
        chain[:] = [e for e in chain if e[0] != key]`,
    overview: "A hash table turns each key into a bucket number with a hash function, so a lookup jumps straight to the right bucket instead of searching everything. Two keys can land in the same bucket: a collision. With chaining, each bucket holds a small list (chain) of the keys that share it.",
    how: `1. Hash the key to get a number, then take it modulo the number of buckets. That is the bucket.
2. Insert: add the key to that bucket's chain (or update it if already there).
3. Lookup: go to the bucket and scan only its chain.
4. Delete: find the key in the chain and remove it.
5. When the table gets too full (high load factor), it grows and every key is placed again (rehash), which keeps chains short.

Watch the animation for the hash pipeline, collisions and resizes.`,
    pseudo: `procedure set(key, value)
  b <- hash(key) mod bucketCount
  if key is in chain[b] then update it
  else append (key, value) to chain[b]
  if loadFactor > limit then grow and rehash all keys

procedure has(key)
  return key is in chain[hash(key) mod bucketCount]`,
    uses: ["Dictionaries, sets and caches in almost every language.", "Counting and grouping items.", "Database indexes and symbol tables."],
    pitfalls: ["A poor hash function sends many keys to one bucket, making lookups O(n).", "Never resize? Chains grow long. Keep the load factor low.", "Keys must keep the same hash while they are stored."],
    variants: [["Open addressing", "Store entries in the table itself and probe for a free slot on collision."], ["Cuckoo hashing", "Two hash functions give each key two possible homes."]],
    related: ["two-sum-hash-map"],
    spec: [
      f.arr("keys", "Keys", "Keys to insert, in order (no repeats).", { minLength: 3, maxLength: 8, min: 1, max: 99, unique: true, def: [15, 11, 27, 8, 19, 23, 31] }),
      f.int("look", "Look up", "A key to look up after the inserts.", 1, 99, 27),
    ],
    code: `
const keys = inputs.keys.slice();
const look = inputs.look;
const M = viz.map("M");
viz.say("A hash table: each key is hashed to a bucket number. Keys that land in the same bucket are chained together. When the table gets too full, it grows and every key is placed again.");
for (let i = 0; i < keys.length; i++) {
  viz.step();
  M.set(keys[i], "v" + keys[i]);
  viz.say("Insert key " + keys[i] + ": hash it, find its bucket and add it to that bucket's chain.");
}
let present = false;
for (let i = 0; i < keys.length; i++) if (keys[i] === look) present = true;
viz.step();
M.has(look);
if (present) {
  viz.say("Look up " + look + ": hash it, go straight to its bucket and scan only that chain. Found it.");
  viz.step();
  M.delete(look);
  viz.say("Delete " + look + ": find it in its chain and remove it. Done!");
} else {
  viz.say("Look up " + look + ": hash it, go to its bucket and scan only that chain. It is not there. Done!");
}
`,
  }),

  algo({
    slug: "longest-substring-no-repeat", name: "Longest Substring No Repeat", cat: "hash", level: "intermediate",
    tags: ["hash-set", "string", "sliding-window"], time: ["O(n)", "O(n)", "O(n)"], space: "O(k)",
    desc: "Finds the longest stretch of a string with no repeated character, using a hash set and two pointers.",
    js: `function longestUnique(s) {
  const seen = new Set();
  let left = 0, best = 0;
  for (let right = 0; right < s.length; right++) {
    while (seen.has(s[right])) {
      seen.delete(s[left]);
      left++;
    }
    seen.add(s[right]);
    best = Math.max(best, right - left + 1);
  }
  return best;
}`,
    py: `def longest_unique(s):
    seen = set()
    left = best = 0
    for right, ch in enumerate(s):
        while ch in seen:
            seen.remove(s[left])
            left += 1
        seen.add(ch)
        best = max(best, right - left + 1)
    return best`,
    overview: "Find the longest part of a string where no character appears twice. Keep a stretch between two pointers L and R, and a hash set of the characters inside it. Move R right to add a character. If it is already in the set, move L right, removing characters, until the repeat is gone.",
    how: `1. L and R start at the first character. The set is empty.
2. For each new character at R: while it is already in the set, remove the character at L from the set and move L right.
3. Add the new character to the set. The current stretch is L to R.
4. Remember the longest stretch seen.

Each character enters and leaves the set at most once, so the whole pass is O(n).`,
    pseudo: `procedure longestUnique(s)
  seen <- empty set; L <- 0; best <- 0
  for R from 0 to length(s) - 1
    while s[R] is in seen
      remove s[L] from seen; L <- L + 1
    add s[R] to seen
    best <- max(best, R - L + 1)
  return best`,
    uses: ["Finding the longest stretch of distinct values in a stream.", "Plagiarism and pattern tools.", "A model for every variable-size sliding window problem."],
    pitfalls: ["Shrink with a while loop, not an if: more than one character may need to leave.", "Remember to count after adding the new character.", "Letters in uppercase and lowercase are different characters."],
    variants: [["Store the last index of each character", "Jump L straight past the previous copy instead of removing one by one."]],
    related: ["sliding-window", "hash-table-chaining"],
    spec: [f.str("text", "Text", "The text to scan.", 9, "abcabcbb")],
    code: `
const text = inputs.text.length > 0 ? inputs.text : "a";
const chars = text.split("");
const n = chars.length;
const A = viz.array("A", chars);
const S = viz.set("S");
A.createMark("L", 0);
A.createMark("R", 0);
viz.say("Longest stretch with no repeated character: R moves right adding characters to a set. If a character is already in the set, L moves right and removes characters until the repeat is gone.");
const inSet = [];
let l = 0;
let best = 0;
let bestL = 0;
for (let r = 0; r < n; r++) {
  while (inSet.indexOf(chars[r]) >= 0) {
    const gone = chars[l];
    viz.step();
    S.delete(gone);
    inSet.splice(inSet.indexOf(gone), 1);
    l++;
    A.moveMarkTo(l, "L");
    viz.say(chars[r] + " is already in the set, so remove " + gone + " from the left and move L right.");
  }
  viz.step();
  A.moveMarkTo(r, "R");
  S.add(chars[r]);
  inSet.push(chars[r]);
  if (r - l + 1 > best) {
    best = r - l + 1;
    bestL = l;
    viz.say("Add " + chars[r] + ". The stretch is now " + best + " long, a new best.");
  } else {
    viz.say("Add " + chars[r] + ". The stretch is " + (r - l + 1) + " long. The best stays " + best + ".");
  }
}
viz.step();
for (let k = bestL; k < bestL + best; k++) A.highlight(k, GREEN);
viz.say("Done! The longest stretch without a repeat has length " + best + " (green).");
`,
  }),
];
