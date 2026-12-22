import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { requireBusinessId } from '../../common/auth/request-context.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { MAX_PRODUCT_IMAGES } from './dto/product-image.dto.js';
import { ProductsService } from './products.service.js';

/** The part of an uploaded file this service reads. */
export interface UploadedImage {
  buffer: Buffer;
  size: number;
}

export interface ProductImageUpload {
  image?: UploadedImage[];
  thumbnail?: UploadedImage[];
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Decided from the file's first bytes, not from what the browser claims, because the files are served publicly with
// this type. Anything that is not really a JPG, PNG or WebP image is refused.
function imageType(buffer: Buffer): { ext: 'jpg' | 'png' | 'webp'; mime: string } | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return { ext: 'png', mime: 'image/png' };
  if (
    buffer.length >= 12 &&
    buffer.toString('latin1', 0, 4) === 'RIFF' &&
    buffer.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

@Injectable()
export class ProductImagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly products: ProductsService,
  ) {}

  async add(productId: string, files: ProductImageUpload) {
    this.storage.assertConfigured();
    const image = files.image?.[0];
    const thumbnail = files.thumbnail?.[0];
    if (!image || !thumbnail) throw new BadRequestException('Send the photo and its thumbnail');
    const imageKind = imageType(image.buffer);
    const thumbnailKind = imageType(thumbnail.buffer);
    if (!imageKind || !thumbnailKind) throw new BadRequestException('Only JPG, PNG or WebP photos can be added');

    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { _count: { select: { images: true } } },
    });
    if (!product) throw new NotFoundException('Product not found');
    if (product._count.images >= MAX_PRODUCT_IMAGES) {
      throw new BadRequestException(
        `A product can have up to ${MAX_PRODUCT_IMAGES} photos. Remove one to add another.`,
      );
    }

    const businessId = requireBusinessId();
    const name = randomUUID();
    const saved = await Promise.allSettled([
      this.storage.put(`products/${businessId}/${name}.${imageKind.ext}`, image.buffer, imageKind.mime),
      this.storage.put(
        `products/${businessId}/${name}-thumb.${thumbnailKind.ext}`,
        thumbnail.buffer,
        thumbnailKind.mime,
      ),
    ]);
    const urls = saved.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    const failure = saved.find((r) => r.status === 'rejected');
    if (failure) {
      await this.storage.delete(urls);
      throw failure.reason;
    }
    const [url, thumbUrl] = urls as [string, string];

    try {
      const last = await this.prisma.productImage.aggregate({ where: { productId }, _max: { sortOrder: true } });
      await this.prisma.productImage.create({
        data: {
          businessId,
          productId,
          url,
          thumbUrl,
          sizeBytes: image.size + thumbnail.size,
          sortOrder: (last._max.sortOrder ?? -1) + 1,
        },
      });
    } catch (error) {
      await this.storage.delete(urls);
      throw error;
    }
    return this.products.get(productId);
  }

  async reorder(productId: string, imageIds: string[]) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { images: { select: { id: true } } },
    });
    if (!product) throw new NotFoundException('Product not found');
    const current = new Set(product.images.map((i) => i.id));
    const sameSet =
      imageIds.length === current.size &&
      new Set(imageIds).size === imageIds.length &&
      imageIds.every((id) => current.has(id));
    if (!sameSet)
      throw new BadRequestException('The photos have changed since this page opened. Reload it and try again.');

    await this.prisma.$transaction(async (tx) => {
      for (const [sortOrder, id] of imageIds.entries()) {
        await tx.productImage.update({ where: { id }, data: { sortOrder } });
      }
    });
    return this.products.get(productId);
  }

  async remove(productId: string, imageId: string) {
    const image = await this.prisma.productImage.findFirst({ where: { id: imageId, productId } });
    if (!image) throw new NotFoundException('Photo not found');
    await this.prisma.productImage.delete({ where: { id: image.id } });
    await this.storage.delete([image.url, image.thumbUrl]);
    return this.products.get(productId);
  }
}
