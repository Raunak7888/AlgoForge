/* R5-MANAGED: the workspace remembers the ForgeCode behind the script on the canvas. */
import { beforeEach, describe, expect, it } from "vitest";
import { useWorkspace } from "./store";

const meta = { forgeCode: 'viz.array("A", inputs.arr);', inputSpec: [], inputs: {}, script: "[]" };

describe("workspace forge metadata", () => {
  beforeEach(() => useWorkspace.getState().reset());
  it("starts empty", () => {
    expect(useWorkspace.getState().forge).toBeNull();
    expect(useWorkspace.getState().visualizationMode).toBeNull();
  });
  it("setForge keeps the metadata and the mode; reset forgets them", () => {
    useWorkspace.getState().setForge(meta, "forge");
    expect(useWorkspace.getState().forge).toEqual(meta);
    expect(useWorkspace.getState().visualizationMode).toBe("forge");
    useWorkspace.getState().setForge(null, "simulated");
    expect(useWorkspace.getState().forge).toBeNull();
    expect(useWorkspace.getState().visualizationMode).toBe("simulated");
    useWorkspace.getState().reset();
    expect(useWorkspace.getState().visualizationMode).toBeNull();
  });
});
