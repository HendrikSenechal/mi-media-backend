import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { media, pageImage } from '../drizzle/schema';
import { StorageService } from '../storage/storage.service';
import { MediaRow, MediaService } from '../media/media.service';
import { PAGE_DEFINITIONS, getSectionSize } from './page.definitions';
import {
  PageImageResponseDto,
  PageResponseDto,
  SetPageImageRequestDto,
} from './page.dto';

@Injectable()
export class PageService {
  private readonly logger = new Logger(PageService.name);

  constructor(
    @InjectDrizzle()
    private readonly db: DatabaseProvider,
    private readonly storage: StorageService,
    private readonly mediaService: MediaService,
  ) {}

  async getPage(page: string): Promise<PageResponseDto> {
    const sections = PAGE_DEFINITIONS[page];

    if (!sections) {
      throw new NotFoundException('No page with this name exists');
    }

    const rows = await this.db
      .select({ slot: pageImage, media })
      .from(pageImage)
      .innerJoin(media, eq(media.id, pageImage.mediaId))
      .where(eq(pageImage.page, page))
      .orderBy(asc(pageImage.section), asc(pageImage.position));

    // Every defined section is present, also when it has no images yet
    const result: Record<string, PageImageResponseDto[]> = Object.fromEntries(
      Object.keys(sections).map((section) => [section, []]),
    );

    for (const row of rows) {
      result[row.slot.section]?.push(
        await this.toResponse(row.slot.section, row.slot.position, row.media),
      );
    }

    return { page, sections: result };
  }

  /**
   * Puts an image in a slot. An empty slot gets the new image; a filled slot
   * gets the new image and its previous image is deleted (database row and
   * file), so storage only ever holds the images that are on the site.
   */
  async setImage(
    page: string,
    section: string,
    position: number,
    file: Express.Multer.File,
    dto: SetPageImageRequestDto,
  ): Promise<PageImageResponseDto> {
    this.assertSlot(page, section, position);

    // Upload first: if anything below fails, the current image stays visible
    const storageKey = await this.storage.upload(
      `pages/${page}/${section}`,
      file,
    );

    let previous: MediaRow | undefined;

    try {
      await this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select({ slotId: pageImage.id, media })
          .from(pageImage)
          .innerJoin(media, eq(media.id, pageImage.mediaId))
          .where(this.slotWhere(page, section, position))
          .for('update');

        const [{ id: mediaId }] = await tx
          .insert(media)
          .values({
            storageKey,
            originalName: file.originalname,
            contentType: file.mimetype,
            sizeBytes: file.size,
            // Keep the previous alt text unless a new one is given
            alt: dto.alt ?? existing?.media.alt ?? null,
            category: page,
          })
          .$returningId();

        if (existing) {
          await tx
            .update(pageImage)
            .set({ mediaId })
            .where(eq(pageImage.id, existing.slotId));
          await tx.delete(media).where(eq(media.id, existing.media.id));
          previous = existing.media;
        } else {
          await tx
            .insert(pageImage)
            .values({ page, section, position, mediaId });
        }
      });
    } catch (error) {
      // Nothing points to the new file: remove it again
      await this.deleteFile(storageKey);
      throw error;
    }

    if (previous) {
      await this.deleteFile(previous.storageKey);
    }

    return this.getSlot(page, section, position);
  }

  /** Empties a slot and deletes its image (database row and file). */
  async removeImage(
    page: string,
    section: string,
    position: number,
  ): Promise<void> {
    this.assertSlot(page, section, position);

    const removed = await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ slotId: pageImage.id, media })
        .from(pageImage)
        .innerJoin(media, eq(media.id, pageImage.mediaId))
        .where(this.slotWhere(page, section, position))
        .for('update');

      if (!existing) {
        throw new NotFoundException('There is no image in this slot');
      }

      await tx.delete(pageImage).where(eq(pageImage.id, existing.slotId));
      await tx.delete(media).where(eq(media.id, existing.media.id));

      return existing.media;
    });

    await this.deleteFile(removed.storageKey);
  }

  private async getSlot(
    page: string,
    section: string,
    position: number,
  ): Promise<PageImageResponseDto> {
    const [row] = await this.db
      .select({ media })
      .from(pageImage)
      .innerJoin(media, eq(media.id, pageImage.mediaId))
      .where(this.slotWhere(page, section, position));

    return this.toResponse(section, position, row.media);
  }

  private assertSlot(page: string, section: string, position: number) {
    const size = getSectionSize(page, section);

    if (size === undefined) {
      throw new NotFoundException('No page section with this name exists');
    }

    if (position < 1 || position > size) {
      throw new BadRequestException(
        `Position must be between 1 and ${size} for this section`,
      );
    }
  }

  private slotWhere(page: string, section: string, position: number) {
    return and(
      eq(pageImage.page, page),
      eq(pageImage.section, section),
      eq(pageImage.position, position),
    );
  }

  // The database is already correct at this point; a failed delete only
  // leaves an unused file behind, so log it instead of failing the request.
  private async deleteFile(key: string) {
    try {
      await this.storage.delete(key);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Could not delete ${key} from storage: ${reason}`);
    }
  }

  private async toResponse(
    section: string,
    position: number,
    row: MediaRow,
  ): Promise<PageImageResponseDto> {
    return {
      section,
      position,
      media: await this.mediaService.toResponse(row),
    };
  }
}
