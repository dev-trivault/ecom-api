-- AlterTable
ALTER TABLE "dispatch_items" ADD COLUMN     "entered_sku" TEXT;

-- AlterTable
ALTER TABLE "return_items" ADD COLUMN     "entered_sku" TEXT;

-- CreateTable
CREATE TABLE "other_skus" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "sku" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "other_skus_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "other_skus_business_id_sku_idx" ON "other_skus"("business_id", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "other_skus_variant_id_sku_key" ON "other_skus"("variant_id", "sku");

-- AddForeignKey
ALTER TABLE "other_skus" ADD CONSTRAINT "other_skus_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "other_skus" ADD CONSTRAINT "other_skus_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
