import { Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import { StorageService } from '../storage/storage.service';
import { type MediaVariant } from '../drizzle/schema';

// Widths of the WebP copies; only those smaller than the original are made
export const VARIANT_WIDTHS = [480, 960, 1440, 1920];
const WEBP_QUALITY = 78;

// Animated GIFs would lose their animation, so they only get their size read
const CONVERTIBLE = /^image\/(jpeg|png|webp|avif)$/;

export interface ImageInfo {
  width: number | null;
  height: number | null;
  variants: MediaVariant[] | null;
}

/** Turns an uploaded image into smaller WebP copies for srcset. */
@Injectable()
export class ImageVariantsService {
  private readonly logger = new Logger(ImageVariantsService.name);

  constructor(private readonly storage: StorageService) {}

  /**
   * Reads the image's size and stores a WebP copy per width next to the
   * original (`<key>-w960.webp`). The copies follow the EXIF rotation and
   * carry no metadata (no GPS). Anything that isn't a convertible image
   * gets nulls; a failure is logged and the original is used on its own.
   */
  async create(
    storageKey: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<ImageInfo> {
    if (!contentType.startsWith('image/')) {
      return { width: null, height: null, variants: null };
    }

    const created: MediaVariant[] = [];

    try {
      const meta = await sharp(buffer).metadata();
      // Width and height as shown, after the EXIF rotation
      const rotated = (meta.orientation ?? 1) >= 5;
      const width = (rotated ? meta.height : meta.width) ?? null;
      const height = (rotated ? meta.width : meta.height) ?? null;

      if (!CONVERTIBLE.test(contentType) || !width) {
        return { width, height, variants: null };
      }

      const base = storageKey.replace(/\.[^./]+$/, '');

      for (const target of VARIANT_WIDTHS.filter((w) => w < width)) {
        const output = await sharp(buffer)
          .rotate()
          .resize({ width: target })
          .webp({ quality: WEBP_QUALITY })
          .toBuffer();
        const key = `${base}-w${target}.webp`;

        await this.storage.put(key, output, 'image/webp');
        created.push({
          width: target,
          storageKey: key,
          sizeBytes: output.length,
        });
      }

      return { width, height, variants: created };
    } catch (error) {
      // Don't leave half a set behind
      await this.deleteKeys(created.map((v) => v.storageKey));
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`No variants for ${storageKey}: ${reason}`);

      return { width: null, height: null, variants: null };
    }
  }

  /** Deletes files, logging (not throwing) the ones that fail. */
  async deleteKeys(keys: string[]): Promise<void> {
    for (const key of keys) {
      try {
        await this.storage.delete(key);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Could not delete ${key} from storage: ${reason}`);
      }
    }
  }
}

/** The original and every variant of a media row. */
export function allKeys(row: {
  storageKey: string;
  variants: MediaVariant[] | null;
}): string[] {
  return [row.storageKey, ...(row.variants ?? []).map((v) => v.storageKey)];
}
