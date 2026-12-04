-- R8-MANAGED
-- R8: conversation summary and context usage on explanation sessions.
-- ADDITIVE ONLY: three columns with safe defaults. Existing sessions and messages are untouched (no summary, baseline 0, 0 tokens).
-- Rollback: ALTER TABLE "explanation_sessions" DROP CONSTRAINT "explanation_sessions_context_check";
--           ALTER TABLE "explanation_sessions" DROP COLUMN "summary", DROP COLUMN "summary_upto_seq", DROP COLUMN "context_tokens";

ALTER TABLE "explanation_sessions"
  ADD COLUMN "summary" TEXT,
  ADD COLUMN "summary_upto_seq" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "context_tokens" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "explanation_sessions"
  ADD CONSTRAINT "explanation_sessions_context_check" CHECK ("summary_upto_seq" >= 0 AND "context_tokens" >= 0);
