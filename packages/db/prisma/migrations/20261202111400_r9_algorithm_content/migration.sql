-- R9: lesson content, ForgeCode and inputs on algorithms.
-- ADDITIVE ONLY: four nullable columns. Existing algorithms keep NULL and keep working.
-- Rollback: ALTER TABLE "algorithms" DROP CONSTRAINT "algorithms_forge_code_length_check";
--           ALTER TABLE "algorithms" DROP COLUMN "content", DROP COLUMN "forge_code",
--                                     DROP COLUMN "input_spec", DROP COLUMN "default_inputs";

ALTER TABLE "algorithms"
  ADD COLUMN "content" JSONB,
  ADD COLUMN "forge_code" TEXT,
  ADD COLUMN "input_spec" JSONB,
  ADD COLUMN "default_inputs" JSONB;

ALTER TABLE "algorithms"
  ADD CONSTRAINT "algorithms_forge_code_length_check" CHECK ("forge_code" IS NULL OR char_length("forge_code") <= 8000);
