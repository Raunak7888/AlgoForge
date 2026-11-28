/* R3-MANAGED: tiny scripts for tests. Graph operations are used because their rules are fully known. */
const init = { step: 1, id: "G", ds: "graph", op: "initialize", data: { vertices: ["A", "B"], edges: [[0, 1]] } };

/** Compiles with no error and no rejected operation. */
export const CLEAN_SCRIPT = JSON.stringify([init, { step: 2, id: "G", op: "readVertex", vertexId: "v1" }], null, 2);

/** Compiles (warnings only) but has `rejections` rejected operations: edges to vertices that do not exist. */
export const dirtyScript = (rejections: number): string =>
  JSON.stringify([init, ...Array.from({ length: rejections }, (_, i) => ({ step: i + 2, id: "G", op: "addEdge", sourceId: "v1", targetId: `v${i + 9}` }))], null, 2);

export const DIRTY_SCRIPT = dirtyScript(1);
