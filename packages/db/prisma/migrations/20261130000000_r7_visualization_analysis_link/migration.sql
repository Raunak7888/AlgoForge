-- R7: link a saved visualization to the analysis its code came from.
-- ADDITIVE ONLY: one nullable column, one foreign key, one index. Existing rows keep NULL and keep working.
-- Deleting an analysis sets the link to NULL; the visualization stays.
-- Rollback: DROP INDEX "visualizations_analysis_id_idx";
--           ALTER TABLE "visualizations" DROP CONSTRAINT "visualizations_analysis_id_fkey";
--           ALTER TABLE "visualizations" DROP COLUMN "analysis_id";

ALTER TABLE "visualizations" ADD COLUMN "analysis_id" TEXT;

ALTER TABLE "visualizations"
  ADD CONSTRAINT "visualizations_analysis_id_fkey"
  FOREIGN KEY ("analysis_id") REFERENCES "analyses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "visualizations_analysis_id_idx" ON "visualizations"("analysis_id");
