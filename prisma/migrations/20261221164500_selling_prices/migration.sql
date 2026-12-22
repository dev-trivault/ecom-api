-- CreateTable
CREATE TABLE "price_items" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "price_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "price_item_parts" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "price_item_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "price_item_parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_prices" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "variant_id" UUID,
    "price_item_id" UUID,
    "channel_id" UUID NOT NULL,
    "price" DECIMAL(12,2),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "settlement_prices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "price_items_business_id_name_idx" ON "price_items"("business_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "price_items_business_id_sku_key" ON "price_items"("business_id", "sku");

-- CreateIndex
CREATE INDEX "price_item_parts_variant_id_idx" ON "price_item_parts"("variant_id");

-- CreateIndex
CREATE INDEX "price_item_parts_business_id_idx" ON "price_item_parts"("business_id");

-- CreateIndex
CREATE UNIQUE INDEX "price_item_parts_price_item_id_variant_id_key" ON "price_item_parts"("price_item_id", "variant_id");

-- CreateIndex
CREATE INDEX "settlement_prices_variant_id_channel_id_created_at_idx" ON "settlement_prices"("variant_id", "channel_id", "created_at");

-- CreateIndex
CREATE INDEX "settlement_prices_price_item_id_channel_id_created_at_idx" ON "settlement_prices"("price_item_id", "channel_id", "created_at");

-- CreateIndex
CREATE INDEX "settlement_prices_business_id_idx" ON "settlement_prices"("business_id");

-- CreateIndex
CREATE INDEX "settlement_prices_channel_id_idx" ON "settlement_prices"("channel_id");

-- AddForeignKey
ALTER TABLE "price_items" ADD CONSTRAINT "price_items_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_item_parts" ADD CONSTRAINT "price_item_parts_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_item_parts" ADD CONSTRAINT "price_item_parts_price_item_id_fkey" FOREIGN KEY ("price_item_id") REFERENCES "price_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_item_parts" ADD CONSTRAINT "price_item_parts_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_prices" ADD CONSTRAINT "settlement_prices_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_prices" ADD CONSTRAINT "settlement_prices_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_prices" ADD CONSTRAINT "settlement_prices_price_item_id_fkey" FOREIGN KEY ("price_item_id") REFERENCES "price_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_prices" ADD CONSTRAINT "settlement_prices_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "sales_channels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_prices" ADD CONSTRAINT "settlement_prices_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A price belongs to a SKU or to a price item, never both. Prisma's schema cannot express this.
ALTER TABLE "settlement_prices" ADD CONSTRAINT "settlement_prices_one_target_check" CHECK (num_nonnulls("variant_id", "price_item_id") = 1);
