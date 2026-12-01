/* R7-MANAGED: the schema and the migration say the same thing: nullable column, SET NULL, index, nothing destructive. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

function repoRoot(): string {
  let dir = process.cwd();
  for (;;) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    const up = dirname(dir);
    if (up === dir) throw new Error("repository root not found");
    dir = up;
  }
}
const prisma = join(repoRoot(), "packages", "db", "prisma");
const schema = readFileSync(join(prisma, "schema.prisma"), "utf8");
const migrationDir = readdirSync(join(prisma, "migrations")).find((n) => n.endsWith("_r7_visualization_analysis_link"));

describe("R7 visualization to analysis link", () => {
  it("schema: optional column, optional relation with onDelete SetNull, index", () => {
    expect(schema).toMatch(/analysisId\s+String\?\s+@map\("analysis_id"\)/);
    expect(schema).toMatch(/analysis\s+Analysis\?\s+@relation\(fields: \[analysisId\], references: \[id\], onDelete: SetNull\)/);
    expect(schema).toContain("@@index([analysisId])");
    expect(schema).toMatch(/visualizations\s+Visualization\[\]/);
  });
  it("migration: additive, nullable, ON DELETE SET NULL, indexed", () => {
    expect(migrationDir).toBeDefined();
    // The header comments quote the rollback statements. Only the real statements are checked.
    const sql = readFileSync(join(prisma, "migrations", migrationDir as string, "migration.sql"), "utf8")
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n");
    expect(sql).toContain('ADD COLUMN "analysis_id" TEXT');
    expect(sql).not.toMatch(/NOT NULL/);
    expect(sql).toContain('REFERENCES "analyses"("id") ON DELETE SET NULL');
    expect(sql).toContain('CREATE INDEX "visualizations_analysis_id_idx"');
    expect(sql).not.toMatch(/DROP|DELETE FROM|TRUNCATE/);
  });
});
