-- Simpan akar masalah bahan terbuang secara permanen (sebelumnya hanya di memori server).
-- Aditif dan idempoten: kolom nullable tanpa default, aman dijalankan berulang.
-- Terapkan: npx prisma db execute --schema prisma/schema.prisma --file prisma/sql/20261229_batch_waste_reason.sql
ALTER TABLE "ingredient_batches" ADD COLUMN IF NOT EXISTS "waste_logged_at" TIMESTAMP(3);
ALTER TABLE "ingredient_batches" ADD COLUMN IF NOT EXISTS "waste_note" TEXT;
ALTER TABLE "ingredient_batches" ADD COLUMN IF NOT EXISTS "waste_reason" TEXT;
