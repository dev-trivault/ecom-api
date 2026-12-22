import { createReadStream } from 'node:fs';
import { extname } from 'node:path';
import { Controller, Get, NotFoundException, Param, Res, StreamableFile } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../common/auth/decorators.js';
import { CACHE_FOREVER, StorageService } from './storage.service.js';

const CONTENT_TYPES: Record<string, string> = { '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' };

// Serves files kept on disk during local development; with R2, browsers load them from the bucket instead.
// Public like the R2 addresses: an <img> cannot refresh an expired login, and the random file names cannot be guessed.
@ApiExcludeController()
@Public()
@Controller({ path: 'files', version: '1' })
export class LocalFilesController {
  constructor(private readonly storage: StorageService) {}

  @Get(':folder/:firm/:name')
  async get(
    @Param('folder') folder: string,
    @Param('firm') firm: string,
    @Param('name') name: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.storage.localFile(`${folder}/${firm}/${name}`);
    if (!file) throw new NotFoundException('File not found');
    res.set('Cache-Control', CACHE_FOREVER);
    return new StreamableFile(createReadStream(file), { type: CONTENT_TYPES[extname(file)] });
  }
}
