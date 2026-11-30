-- R5: ForgeCode metadata on saved visualizations.
-- ADDITIVE ONLY: three nullable columns. Existing rows keep NULL and keep working as plain scripts.
-- forge_code is the AI-generated ForgeCode, input_spec its input fields, inputs the values last used.
-- They are written together or all NULL (enforced by the API, not here, so a partial manual fix never blocks a deploy).
-- Rollback: ALTER TABLE "visualizations" DROP CONSTRAINT "visualizations_forge_code_length_check";
--           ALTER TABLE "visualizations" DROP COLUMN "forge_code", DROP COLUMN "input_spec", DROP COLUMN "inputs";

ALTER TABLE "visualizations"
  ADD COLUMN "forge_code" TEXT,
  ADD COLUMN "input_spec" JSONB,
  ADD COLUMN "inputs" JSONB;

ALTER TABLE "visualizations"
  ADD CONSTRAINT "visualizations_forge_code_length_check" CHECK ("forge_code" IS NULL OR char_length("forge_code") <= 8000);
