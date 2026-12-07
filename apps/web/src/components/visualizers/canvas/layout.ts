import type { Point, Size } from "./viewport";

/** One structure on the canvas, as measured. A hidden structure has size 0 x 0. */
export interface Lane {
    id: string;
    size: Size;
    /** A script may pin a structure; pinned ones sit where they are told and do not take part in the layout. */
    at?: Point;
}

export interface Placed extends Point, Size {}

export interface CanvasLayout {
    placed: Record<string, Placed>;
    /** Bounding box of everything visible. */
    size: Size;
}

export const LANE_GAP = 32;
export const MAX_GRID_COLUMNS = 4;

/**
 * Structures stack in script order, left-aligned (a centred stage would jump sideways whenever its
 * length changes). Structures that are not on screen yet take no room, so nothing leaves a gap.
 */
export function stackLanes(lanes: readonly Lane[], gap = LANE_GAP): CanvasLayout {
    const placed: Record<string, Placed> = {};
    let y = 0;
    let right = 0;
    let bottom = 0;
    for (const lane of lanes) {
        const { w, h } = lane.size;
        if (w <= 0 || h <= 0) {
            placed[lane.id] = { x: lane.at?.x ?? 0, y: lane.at?.y ?? y, w: 0, h: 0 };
            continue;
        }
        const p: Placed = lane.at ? { x: lane.at.x, y: lane.at.y, w, h } : { x: 0, y, w, h };
        placed[lane.id] = p;
        if (!lane.at) y += h + gap;
        right = Math.max(right, p.x + w);
        bottom = Math.max(bottom, p.y + h);
    }
    return { placed, size: { w: right, h: bottom } };
}

/** How many columns for `count` structures: about the square root, never more than `max`. */
export function gridColumns(count: number, max = MAX_GRID_COLUMNS): number {
    if (count <= 1) return 1;
    return Math.max(1, Math.min(max, Math.ceil(Math.sqrt(count))));
}

/**
 * Structures fill a grid, row by row, in script order. Each column is as wide as its widest
 * structure and each row as tall as its tallest. Structures not on screen yet take no room.
 * Pinned structures (`at`) sit where they are told and stay out of the grid.
 * The column count is based on all unpinned structures, so it does not jump while they appear.
 */
export function gridLanes(lanes: readonly Lane[], gap = LANE_GAP, columns?: number): CanvasLayout {
    const placed: Record<string, Placed> = {};
    const flow: Lane[] = [];
    let right = 0;
    let bottom = 0;

    for (const lane of lanes) {
        const { w, h } = lane.size;
        if (w <= 0 || h <= 0) {
            placed[lane.id] = { x: lane.at?.x ?? 0, y: lane.at?.y ?? 0, w: 0, h: 0 };
            continue;
        }
        if (lane.at) {
            const p: Placed = { x: lane.at.x, y: lane.at.y, w, h };
            placed[lane.id] = p;
            right = Math.max(right, p.x + w);
            bottom = Math.max(bottom, p.y + h);
            continue;
        }
        flow.push(lane);
    }

    const cols = Math.max(1, columns ?? gridColumns(lanes.filter((l) => !l.at).length));

    const colW: number[] = [];
    const rowH: number[] = [];
    flow.forEach((lane, i) => {
        const c = i % cols;
        const r = Math.floor(i / cols);
        colW[c] = Math.max(colW[c] ?? 0, lane.size.w);
        rowH[r] = Math.max(rowH[r] ?? 0, lane.size.h);
    });

    const colX: number[] = [];
    let x = 0;
    for (let c = 0; c < colW.length; c++) {
        colX[c] = x;
        x += colW[c] + gap;
    }
    const rowY: number[] = [];
    let y = 0;
    for (let r = 0; r < rowH.length; r++) {
        rowY[r] = y;
        y += rowH[r] + gap;
    }

    flow.forEach((lane, i) => {
        const c = i % cols;
        const r = Math.floor(i / cols);
        const p: Placed = { x: colX[c], y: rowY[r], w: lane.size.w, h: lane.size.h };
        placed[lane.id] = p;
        right = Math.max(right, p.x + p.w);
        bottom = Math.max(bottom, p.y + p.h);
    });

    return { placed, size: { w: right, h: bottom } };
}
