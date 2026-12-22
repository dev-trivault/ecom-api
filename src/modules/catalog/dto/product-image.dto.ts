import { ArrayMaxSize, ArrayMinSize, IsArray, IsUUID } from 'class-validator';

export const MAX_PRODUCT_IMAGES = 8;
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export class ReorderProductImagesDto {
  /** Every photo of the product, in the new order. The first is the main photo. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_PRODUCT_IMAGES)
  @IsUUID(undefined, { each: true })
  imageIds: string[];
}
