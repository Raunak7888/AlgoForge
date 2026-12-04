-- R1: remove the legacy ForgeConfig table.
-- GUARDED: refuses to run while forge_configs still holds rows, so no data is destroyed silently.
-- The table is dropped only when it is absent or empty.
-- Rollback: recreate the table from 20260501175040_init (id, algorithm_id, forge_code,
-- input_schema, guard_ranges, version). Dropped rows cannot be restored from this migration.

DO $guard$
DECLARE
  forge_rows bigint;
BEGIN
  IF to_regclass('forge_configs') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM "forge_configs"' INTO forge_rows;
    IF forge_rows > 0 THEN
      RAISE EXCEPTION 'R1: forge_configs contains % row(s). Export or delete them deliberately, then re-apply this migration.', forge_rows;
    END IF;
  END IF;
END
$guard$;

DROP TABLE IF EXISTS "forge_configs";
