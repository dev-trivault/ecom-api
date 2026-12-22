-- Firms (tenants): every table that holds a firm's data gets business_id, logins belong to one firm,
-- and names, codes and document numbers become unique within a firm instead of across the whole app.
-- Hand-written so existing data is kept: rows that exist already belong to the first business.

-- AddColumn (nullable first, so existing rows can be filled in)
ALTER TABLE "users" ADD COLUMN "business_id" UUID;
ALTER TABLE "products" ADD COLUMN "business_id" UUID;
ALTER TABLE "product_variants" ADD COLUMN "business_id" UUID;
ALTER TABLE "warehouses" ADD COLUMN "business_id" UUID;
ALTER TABLE "stock_levels" ADD COLUMN "business_id" UUID;
ALTER TABLE "stock_movements" ADD COLUMN "business_id" UUID;
ALTER TABLE "document_sequences" ADD COLUMN "business_id" UUID;
ALTER TABLE "suppliers" ADD COLUMN "business_id" UUID;
ALTER TABLE "purchases" ADD COLUMN "business_id" UUID;
ALTER TABLE "purchase_items" ADD COLUMN "business_id" UUID;
ALTER TABLE "sales_channels" ADD COLUMN "business_id" UUID;
ALTER TABLE "dispatches" ADD COLUMN "business_id" UUID;
ALTER TABLE "dispatch_items" ADD COLUMN "business_id" UUID;
ALTER TABLE "sales_returns" ADD COLUMN "business_id" UUID;
ALTER TABLE "return_items" ADD COLUMN "business_id" UUID;

-- Backfill: everything that exists today belongs to the first business
UPDATE "users" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);
UPDATE "products" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);
UPDATE "product_variants" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);
UPDATE "warehouses" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);
UPDATE "stock_levels" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);
UPDATE "stock_movements" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);
UPDATE "document_sequences" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);
UPDATE "suppliers" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);
UPDATE "purchases" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);
UPDATE "purchase_items" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);
UPDATE "sales_channels" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);
UPDATE "dispatches" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);
UPDATE "dispatch_items" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);
UPDATE "sales_returns" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);
UPDATE "return_items" SET "business_id" = (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1);

-- AlterTable (fails here if rows exist but no business does, which the seed rules out)
ALTER TABLE "users" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "products" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "product_variants" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "warehouses" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "stock_levels" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "stock_movements" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "document_sequences" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "suppliers" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "purchases" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "purchase_items" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "sales_channels" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "dispatches" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "dispatch_items" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "sales_returns" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "return_items" ALTER COLUMN "business_id" SET NOT NULL;

-- Document numbers count per firm
ALTER TABLE "document_sequences" DROP CONSTRAINT "document_sequences_pkey",
ADD CONSTRAINT "document_sequences_pkey" PRIMARY KEY ("business_id", "key");

-- DropIndex
DROP INDEX "dispatches_dispatch_date_idx";
DROP INDEX "dispatches_number_key";
DROP INDEX "dispatches_order_number_idx";
DROP INDEX "product_variants_barcode_idx";
DROP INDEX "product_variants_sku_key";
DROP INDEX "products_category_idx";
DROP INDEX "products_name_idx";
DROP INDEX "purchases_number_key";
DROP INDEX "purchases_purchase_date_idx";
DROP INDEX "sales_channels_code_key";
DROP INDEX "sales_returns_number_key";
DROP INDEX "sales_returns_order_number_idx";
DROP INDEX "sales_returns_return_date_idx";
DROP INDEX "stock_movements_created_at_idx";
DROP INDEX "suppliers_name_key";
DROP INDEX "warehouses_name_key";

-- CreateIndex
CREATE INDEX "dispatch_items_business_id_idx" ON "dispatch_items"("business_id");
CREATE INDEX "dispatches_business_id_dispatch_date_idx" ON "dispatches"("business_id", "dispatch_date");
CREATE INDEX "dispatches_business_id_order_number_idx" ON "dispatches"("business_id", "order_number");
CREATE UNIQUE INDEX "dispatches_business_id_number_key" ON "dispatches"("business_id", "number");
CREATE INDEX "product_variants_business_id_barcode_idx" ON "product_variants"("business_id", "barcode");
CREATE UNIQUE INDEX "product_variants_business_id_sku_key" ON "product_variants"("business_id", "sku");
CREATE INDEX "products_business_id_name_idx" ON "products"("business_id", "name");
CREATE INDEX "products_business_id_category_idx" ON "products"("business_id", "category");
CREATE INDEX "purchase_items_business_id_idx" ON "purchase_items"("business_id");
CREATE INDEX "purchases_business_id_purchase_date_idx" ON "purchases"("business_id", "purchase_date");
CREATE UNIQUE INDEX "purchases_business_id_number_key" ON "purchases"("business_id", "number");
CREATE INDEX "return_items_business_id_idx" ON "return_items"("business_id");
CREATE UNIQUE INDEX "sales_channels_business_id_code_key" ON "sales_channels"("business_id", "code");
CREATE INDEX "sales_returns_business_id_return_date_idx" ON "sales_returns"("business_id", "return_date");
CREATE INDEX "sales_returns_business_id_order_number_idx" ON "sales_returns"("business_id", "order_number");
CREATE UNIQUE INDEX "sales_returns_business_id_number_key" ON "sales_returns"("business_id", "number");
CREATE INDEX "stock_levels_business_id_idx" ON "stock_levels"("business_id");
CREATE INDEX "stock_movements_business_id_created_at_idx" ON "stock_movements"("business_id", "created_at");
CREATE UNIQUE INDEX "suppliers_business_id_name_key" ON "suppliers"("business_id", "name");
CREATE INDEX "users_business_id_idx" ON "users"("business_id");
CREATE UNIQUE INDEX "warehouses_business_id_name_key" ON "warehouses"("business_id", "name");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "products" ADD CONSTRAINT "products_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "document_sequences" ADD CONSTRAINT "document_sequences_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sales_channels" ADD CONSTRAINT "sales_channels_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dispatch_items" ADD CONSTRAINT "dispatch_items_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sales_returns" ADD CONSTRAINT "sales_returns_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
