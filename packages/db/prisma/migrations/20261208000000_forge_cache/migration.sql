-- Durable store of generated ForgeCode, keyed by (language, SHA-256 of the normalized code).
-- ADDITIVE ONLY: one new table. Nothing existing is touched.
-- Rollback: DROP TABLE "forge_cache";

CREATE TABLE "forge_cache" (
  "id" TEXT NOT NULL,
  "language" TEXT NOT NULL,
  "code_hash" TEXT NOT NULL,
  "forge_code" TEXT NOT NULL,
  "input_spec" JSONB NOT NULL,
  "inputs" JSONB NOT NULL,
  "prompt_version" TEXT NOT NULL,
  "hits" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "forge_cache_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "forge_cache_forge_code_length_check" CHECK (char_length("forge_code") <= 8000)
);

CREATE UNIQUE INDEX "forge_cache_language_code_hash_key" ON "forge_cache"("language", "code_hash");
