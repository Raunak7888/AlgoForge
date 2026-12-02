/* R9-MANAGED: the draft route is POST, needs a signed-in ADMIN and a CSRF token, and runs those before the controller. */
import { describe, expect, it, vi } from "vitest";

vi.mock("@algoforge/db", () => ({ Role: { USER: "USER", ADMIN: "ADMIN" } }));
vi.mock("../middleware/auth", () => ({
  requireAuth: Object.assign(() => undefined, { tag: "requireAuth" }),
  requireRoles: (...roles: string[]) => Object.assign(() => undefined, { tag: "requireRoles", roles }),
}));
vi.mock("../middleware/csrf", () => ({ requireCsrf: Object.assign(() => undefined, { tag: "requireCsrf" }) }));
vi.mock("../controllers/admin.controller", () => ({
  adminController: { listUsers: () => undefined, upgradeUser: () => undefined, downgradeUser: () => undefined },
}));
vi.mock("../controllers/algorithm-draft.controller", () => ({
  algorithmDraftController: { create: Object.assign(() => undefined, { tag: "controller" }) },
}));

import router from "./admin";

interface Layer {
  route?: { path: string; methods: Record<string, boolean>; stack: { handle: { tag?: string; roles?: string[] } }[] };
}

describe("POST /api/admin/algorithms/draft", () => {
  const layer = ((router as unknown as { stack: Layer[] }).stack).find((l) => l.route?.path === "/algorithms/draft");
  it("exists and is POST only", () => {
    expect(layer).toBeDefined();
    expect(layer?.route?.methods).toEqual({ post: true });
  });
  it("runs auth, the ADMIN role check and CSRF before the controller", () => {
    const handlers = layer!.route!.stack.map((s) => s.handle);
    expect(handlers.map((h) => h.tag)).toEqual(["requireAuth", "requireRoles", "requireCsrf", "controller"]);
    expect(handlers[1].roles).toEqual(["ADMIN"]);
  });
});
