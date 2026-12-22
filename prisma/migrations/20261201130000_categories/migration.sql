-- Categories become their own table, managed on the Categories screen, and products point to one.
-- Hand-written so existing data is kept: each firm's free-text categories become rows before the old column goes.

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categories_business_id_name_key" ON "categories"("business_id", "name");

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "products" ADD COLUMN "category_id" UUID;

-- Backfill: one category per distinct name in each firm. Spellings that differ only in case or outer spaces
-- ("Kurta", "kurta ") become one, named as the oldest product spelled it. The app makes uuid v7 ids; Postgres 17
-- has no uuidv7(), so these rows get v4 ids, which is fine because nothing orders categories by id.
INSERT INTO "categories" ("id", "business_id", "name", "created_at", "updated_at")
SELECT gen_random_uuid(), "business_id", "name", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (
    SELECT DISTINCT ON ("business_id", lower(btrim("category"))) "business_id", btrim("category") AS "name"
    FROM "products"
    WHERE btrim(coalesce("category", '')) <> ''
    ORDER BY "business_id", lower(btrim("category")), "created_at"
) AS "names";

UPDATE "products" AS p
SET "category_id" = c."id"
FROM "categories" AS c
WHERE c."business_id" = p."business_id"
  AND lower(c."name") = lower(btrim(p."category"));

-- DropIndex
DROP INDEX "products_business_id_category_idx";

-- AlterTable
ALTER TABLE "products" DROP COLUMN "category";

-- CreateIndex
CREATE INDEX "products_business_id_category_id_idx" ON "products"("business_id", "category_id");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
