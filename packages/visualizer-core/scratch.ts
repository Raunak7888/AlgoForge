import { runLocal } from "./src/forge/run-local";

const code = `
const values = inputs.arr.slice();
const target = inputs.target;
const arr = viz.array("A", values);
arr.createMark("i", 0);
viz.say("Linear search: check each number from left to right until the target is found.");
let foundIndex = -1;
for (let i = 0; i < values.length; i++) {
  viz.step();
  arr.clearHighlight();
  arr.highlight(i, "#FF430F");
  arr.moveMarkTo(i, "i");
  viz.say("Check position " + i + ": is " + values[i] + " equal to target " + target + "?");
  if (values[i] === target) {
    viz.step();
    arr.highlight(i, "#4CAF50");
    viz.say("Found! " + values[i] + " matches the target at position " + i + ".");
    foundIndex = i;
    break;
  } else {
    viz.step();
    arr.highlight(i, "#9C27B0");
    viz.say(values[i] + " does not match, move to the next position.");
  }
}
if (foundIndex === -1) {
  viz.step();
  arr.clearHighlight();
  arr.removeMark("i");
  viz.say("Target " + target + " was not found in the array.");
} else {
  viz.step();
  arr.removeMark("i");
  viz.say("Done! Target found at index " + foundIndex + ".");
}
`;

for (const inputs of [
  { arr: [4, 2, 7, 1, 9], target: 7 },
  { arr: [4, 2, 7, 1, 9], target: 5 },
]) {
  try {
    const res = runLocal(code, inputs);
    console.log("INPUT", JSON.stringify(inputs));
    console.log(JSON.stringify(res, null, 2));
  } catch (e) {
    console.log("THREW", e);
  }
}