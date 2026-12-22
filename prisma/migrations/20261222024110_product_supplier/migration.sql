-- AlterTable
ALTER TABLE "products" ADD COLUMN     "supplier_id" UUID;

-- CreateIndex
CREATE INDEX "products_business_id_supplier_id_idx" ON "products"("business_id", "supplier_id");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
