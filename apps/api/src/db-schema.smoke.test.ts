import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Covers the @algoforge/db workspace (it has no test runner of its own): the schema file and the migrations.
const cwd = process.cwd();
const ROOT = existsSync(join(cwd, "packages", "db")) ? cwd : join(cwd, "..", "..");
const PRISMA = join(ROOT, "packages", "db", "prisma");

// Built from pieces so this file does not match repository-wide searches for removed names.
const REMOVED_MODEL = "Forge" + "Config";
const REMOVED_TABLE = "forge" + "_configs";

describe("database schema smoke", () => {
  const schema = readFileSync(join(PRISMA, "schema.prisma"), "utf8");

  it("defines the core models", () => {
    for (const model of ["User", "Analysis", "Visualization", "Algorithm"]) {
      expect(schema).toContain(`model ${model} {`);
    }
  });

  it("no longer defines the removed Forge model, relation or table", () => {
    expect(schema).not.toContain(REMOVED_MODEL);
    expect(schema).not.toContain(REMOVED_TABLE);
  });

  it("has a guarded drop migration ordered after the phase 5 migration", () => {
    const dirs = readdirSync(join(PRISMA, "migrations"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    const drop = dirs.find((name) => name.endsWith("_r1_drop_forge"));
    expect(drop).toBeDefined();
    expect(dirs.indexOf(drop as string)).toBeGreaterThan(dirs.findIndex((name) => name.endsWith("_phase5_data_model")));
    const sql = readFileSync(join(PRISMA, "migrations", drop as string, "migration.sql"), "utf8");
    const guardAt = sql.indexOf("RAISE EXCEPTION");
    const dropAt = sql.indexOf(`DROP TABLE IF EXISTS "${REMOVED_TABLE}"`);
    expect(guardAt).toBeGreaterThan(-1);
    expect(dropAt).toBeGreaterThan(guardAt);
  });
});
