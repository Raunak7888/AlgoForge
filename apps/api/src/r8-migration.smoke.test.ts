/* R8-MANAGED: the migration and the Prisma schema agree. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const cwd = process.cwd();
const ROOT = existsSync(join(cwd, "packages", "db")) ? cwd : join(cwd, "..", "..");
const PRISMA = join(ROOT, "packages", "db", "prisma");

describe("R8 migration", () => {
  const dirs = readdirSync(join(PRISMA, "migrations"), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  const r8 = dirs.find((n) => n.endsWith("_r8_explain_context"));

  it("exists and is ordered after the R7 migration", () => {
    expect(r8).toBeDefined();
    expect(dirs.indexOf(r8 as string)).toBeGreaterThan(dirs.findIndex((n) => n.endsWith("_r7_visualization_analysis_link")));
  });
  it("adds the three columns to explanation_sessions, additively", () => {
    const sql = readFileSync(join(PRISMA, "migrations", r8 as string, "migration.sql"), "utf8");
    expect(sql).toMatch(/ALTER TABLE "explanation_sessions"/);
    expect(sql).toMatch(/ADD COLUMN "summary" TEXT,/);
    expect(sql).toMatch(/ADD COLUMN "summary_upto_seq" INTEGER NOT NULL DEFAULT 0/);
    expect(sql).toMatch(/ADD COLUMN "context_tokens" INTEGER NOT NULL DEFAULT 0/);
    expect(sql).not.toMatch(/DROP TABLE/);
  });
  it("the schema maps the fields to those columns", () => {
    const schema = readFileSync(join(PRISMA, "schema.prisma"), "utf8");
    expect(schema).toMatch(/summaryUptoSeq\s+Int\s+@default\(0\)\s+@map\("summary_upto_seq"\)/);
    expect(schema).toMatch(/contextTokens\s+Int\s+@default\(0\)\s+@map\("context_tokens"\)/);
    expect(schema).toMatch(/summary\s+String\?/);
  });
});
