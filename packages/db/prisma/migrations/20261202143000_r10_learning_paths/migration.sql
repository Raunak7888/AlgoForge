-- R10: learning paths.
-- ADDITIVE ONLY: two new tables. No existing table or row is touched.
-- Rollback: DROP TABLE "learning_path_items"; DROP TABLE "learning_paths";

CREATE TABLE "learning_paths" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "learning_paths_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "learning_path_items" (
    "id" TEXT NOT NULL,
    "path_id" TEXT NOT NULL,
    "algorithm_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "note" TEXT,

    CONSTRAINT "learning_path_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "learning_paths_slug_key" ON "learning_paths"("slug");
CREATE INDEX "learning_paths_is_published_sort_order_idx" ON "learning_paths"("is_published", "sort_order");
CREATE UNIQUE INDEX "learning_path_items_path_id_position_key" ON "learning_path_items"("path_id", "position");
CREATE UNIQUE INDEX "learning_path_items_path_id_algorithm_id_key" ON "learning_path_items"("path_id", "algorithm_id");
CREATE INDEX "learning_path_items_algorithm_id_idx" ON "learning_path_items"("algorithm_id");

ALTER TABLE "learning_path_items" ADD CONSTRAINT "learning_path_items_path_id_fkey" FOREIGN KEY ("path_id") REFERENCES "learning_paths"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "learning_path_items" ADD CONSTRAINT "learning_path_items_algorithm_id_fkey" FOREIGN KEY ("algorithm_id") REFERENCES "algorithms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "learning_path_items" ADD CONSTRAINT "learning_path_items_position_check" CHECK ("position" >= 1);
