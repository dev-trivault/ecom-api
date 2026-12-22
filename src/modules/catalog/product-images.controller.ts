import {
  Body,
  Controller,
  Delete,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MAX_IMAGE_BYTES, ReorderProductImagesDto } from './dto/product-image.dto.js';
import type { ProductImageUpload } from './product-images.service.js';
import { ProductImagesService } from './product-images.service.js';

@ApiTags('Products')
@ApiBearerAuth()
@Controller({ path: 'products/:productId/images', version: '1' })
export class ProductImagesController {
  constructor(private readonly images: ProductImagesService) {}

  @Post()
  @ApiOperation({ summary: 'Add a photo to a product (the web app shrinks it and makes the thumbnail before sending)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['image', 'thumbnail'],
      properties: {
        image: { type: 'string', format: 'binary', description: 'JPG, PNG or WebP, up to 3 MB' },
        thumbnail: { type: 'string', format: 'binary', description: 'The same photo about 400 px wide, for lists' },
      },
    },
  })
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'image', maxCount: 1 },
        { name: 'thumbnail', maxCount: 1 },
      ],
      { limits: { fileSize: MAX_IMAGE_BYTES, files: 2 } },
    ),
  )
  add(@Param('productId', ParseUUIDPipe) productId: string, @UploadedFiles() files: ProductImageUpload | undefined) {
    return this.images.add(productId, files ?? {});
  }

  @Put('order')
  @ApiOperation({ summary: 'Put the photos in a new order; the first is the main photo' })
  reorder(@Param('productId', ParseUUIDPipe) productId: string, @Body() dto: ReorderProductImagesDto) {
    return this.images.reorder(productId, dto.imageIds);
  }

  @Delete(':imageId')
  @ApiOperation({ summary: 'Remove a photo and delete its files' })
  remove(@Param('productId', ParseUUIDPipe) productId: string, @Param('imageId', ParseUUIDPipe) imageId: string) {
    return this.images.remove(productId, imageId);
  }
}
