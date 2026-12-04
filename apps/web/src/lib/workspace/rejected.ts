import type { Compiled } from "@algoforge/visualizer-core";

/** Operations an engine refused, counted over all frames of a compiled script. */
export function countRejected(compiled: Pick<Compiled, "frames">): number {
    let n = 0;
    for (const frame of compiled.frames) for (const beat of frame.beats) if (!beat.outcome.ok) n++;
    return n;
}

/** The message shown when a generated script plays with rejected operations. Null when there are none. */
export function rejectedMessage(count: number): string | null {
    if (!Number.isFinite(count) || count <= 0) return null;
    return count === 1
        ? "1 operation was rejected. The Script panel lists it under Problems."
        : `${count} operations were rejected. The Script panel lists them under Problems.`;
}
