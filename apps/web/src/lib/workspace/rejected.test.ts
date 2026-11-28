/* R3-MANAGED */
import { describe, expect, it } from "vitest";
import { countRejected, rejectedMessage } from "./rejected";

const beat = (ok: boolean) => ({ outcome: { ok } });

describe("rejected operations", () => {
    it("counts rejected beats over all frames", () => {
        const frames = [{ beats: [beat(true), beat(false)] }, { beats: [beat(false)] }, { beats: [] }];
        expect(countRejected({ frames } as never)).toBe(2);
    });
    it("words the message", () => {
        expect(rejectedMessage(0)).toBeNull();
        expect(rejectedMessage(1)).toMatch(/^1 operation was rejected/);
        expect(rejectedMessage(3)).toMatch(/^3 operations were rejected/);
    });
});
