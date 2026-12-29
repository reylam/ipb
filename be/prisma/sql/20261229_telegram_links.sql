-- Tautan chat Telegram per toko untuk notifikasi saran agen dan keputusan HITL lewat tombol.
-- Aditif dan idempoten: hanya membuat tabel baru, tidak mengubah tabel yang sudah ada.
-- Terapkan: npx prisma db execute --schema prisma/schema.prisma --file prisma/sql/20261229_telegram_links.sql
CREATE TABLE IF NOT EXISTS "telegram_links" (
    "store_id" TEXT NOT NULL,
    "chat_id" TEXT,
    "username" TEXT,
    "link_token_hash" TEXT,
    "link_expires_at" TIMESTAMP(3),
    "linked_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "telegram_links_pkey" PRIMARY KEY ("store_id"),
    CONSTRAINT "telegram_links_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "telegram_links_chat_id_key" ON "telegram_links"("chat_id");
CREATE UNIQUE INDEX IF NOT EXISTS "telegram_links_link_token_hash_key" ON "telegram_links"("link_token_hash");
