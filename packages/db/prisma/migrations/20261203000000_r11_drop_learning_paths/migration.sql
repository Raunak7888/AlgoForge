-- R11: remove learning paths (the /learn feature).
-- Drops the two tables added by 20261202143000_r10_learning_paths. Items first (foreign key).
-- Learning path rows are seed data only; nothing user-owned is touched.
DROP TABLE IF EXISTS "learning_path_items";
DROP TABLE IF EXISTS "learning_paths";
