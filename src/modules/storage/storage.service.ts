import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AwsClient } from 'aws4fetch';
import type { Env } from '../../config/env.js';

// Keys look like products/<firm id>/<random id>.webp. Nothing else is accepted, so a key can never leave its folder.
const KEY_PATTERN = /^[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+\.(webp|jpg|png)$/;
const LOCAL_ROOT = resolve('uploads');
const LOCAL_URL_PREFIX = '/api/v1/files/';

// Every key is new, so a file never changes and browsers can keep it.
export const CACHE_FOREVER = 'public, max-age=31536000, immutable';

interface R2Bucket {
  client: AwsClient;
  apiUrl: string;
  publicUrl: string;
}

/**
 * Keeps uploaded files. With the R2_ settings they go to Cloudflare R2 and browsers load them from the bucket's public
 * address, so showing a photo never wakes the API or the database. Without them, local development keeps the files in
 * ecom-api/uploads and serves them through LocalFilesController.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly r2: R2Bucket | null;
  private readonly useLocalDisk: boolean;

  constructor(config: ConfigService<Env, true>) {
    const accountId = config.get('R2_ACCOUNT_ID', { infer: true });
    const accessKeyId = config.get('R2_ACCESS_KEY_ID', { infer: true });
    const secretAccessKey = config.get('R2_SECRET_ACCESS_KEY', { infer: true });
    const bucket = config.get('R2_BUCKET', { infer: true });
    const publicUrl = config.get('R2_PUBLIC_URL', { infer: true });
    this.r2 =
      accountId && accessKeyId && secretAccessKey && bucket && publicUrl
        ? {
            client: new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region: 'auto', retries: 3 }),
            apiUrl: `https://${accountId}.r2.cloudflarestorage.com/${encodeURIComponent(bucket)}`,
            publicUrl: publicUrl.replace(/\/+$/, ''),
          }
        : null;
    // Vercel's disk is read-only and does not last between requests, so files on disk are for development only.
    this.useLocalDisk = !this.r2 && config.get('NODE_ENV', { infer: true }) !== 'production';
  }

  get isConfigured(): boolean {
    return this.r2 !== null || this.useLocalDisk;
  }

  assertConfigured() {
    if (!this.isConfigured) {
      throw new ServiceUnavailableException(
        'Photo storage is not set up on the server yet. Ask the person who runs the server to add the Cloudflare R2 settings.',
      );
    }
  }

  /** Saves a file and returns the address browsers load it from. */
  async put(key: string, body: Buffer, contentType: string): Promise<string> {
    this.assertConfigured();
    if (!KEY_PATTERN.test(key)) throw new Error(`Invalid storage key: ${key}`);
    try {
      if (this.r2) {
        const res = await this.r2.client.fetch(`${this.r2.apiUrl}/${key}`, {
          method: 'PUT',
          body: new Uint8Array(body),
          headers: { 'Content-Type': contentType, 'Cache-Control': CACHE_FOREVER },
        });
        if (!res.ok) throw new Error(`R2 answered ${res.status}: ${await res.text()}`);
        return `${this.r2.publicUrl}/${key}`;
      }
      const file = join(LOCAL_ROOT, key);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, body);
      return LOCAL_URL_PREFIX + key;
    } catch (error) {
      this.logger.error(`Could not save ${key}`, error instanceof Error ? error.stack : String(error));
      throw new ServiceUnavailableException('The photo could not be saved. Please try again.');
    }
  }

  /** Removes files by the addresses `put` returned. A file left behind only takes space, so failures are logged. */
  async delete(urls: string[]): Promise<void> {
    await Promise.all(
      urls.map(async (url) => {
        const key = this.keyOf(url);
        if (!key) return;
        try {
          if (this.r2) {
            const res = await this.r2.client.fetch(`${this.r2.apiUrl}/${key}`, { method: 'DELETE' });
            if (!res.ok && res.status !== 404) throw new Error(`R2 answered ${res.status}`);
          } else if (this.useLocalDisk) {
            await rm(join(LOCAL_ROOT, key), { force: true });
          }
        } catch (error) {
          this.logger.warn(`Could not delete ${key}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }),
    );
  }

  /** Path of a file kept on disk in development, or null when there is no such file. */
  async localFile(key: string): Promise<string | null> {
    if (!this.useLocalDisk || !KEY_PATTERN.test(key)) return null;
    const file = join(LOCAL_ROOT, key);
    const info = await stat(file).catch(() => null);
    return info?.isFile() ? file : null;
  }

  private keyOf(url: string): string | null {
    const prefix = this.r2 ? `${this.r2.publicUrl}/` : LOCAL_URL_PREFIX;
    if (!url.startsWith(prefix)) return null;
    const key = url.slice(prefix.length);
    return KEY_PATTERN.test(key) ? key : null;
  }
}
