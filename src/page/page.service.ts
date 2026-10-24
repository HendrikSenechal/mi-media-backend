import {
  BadRequestException,
  FileTypeValidator,
  Injectable,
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
import { ImageVariantsService, allKeys } from '../media/image-variants.service';
import {
  ALLOWED_TYPES,
  ALLOWED_VIDEO_TYPES,
  MAX_FILE_SIZE,
  MAX_VIDEO_SIZE,
} from '../media/media.constants';
import {
  MAX_OPEN_SECTION_SIZE,
  PAGE_DEFINITIONS,
  SectionKind,
  getSection,
} from './page.definitions';
import {
  PageDefinitionResponseDto,
  PageImageResponseDto,
  PageResponseDto,
  SetPageImageRequestDto,
  UpdatePageImageAltRequestDto,
} from './page.dto';

// What a slot accepts, per section kind. The type is checked on the file's
// content (magic numbers), not only on the name/mimetype the browser sends.
const FILE_RULES: Record<
  SectionKind,
  { types: RegExp; maxSize: number; label: string }
> = {
  image: {
    types: ALLOWED_TYPES,
    maxSize: MAX_FILE_SIZE,
    label: 'an image (jpeg, png, webp, avif or gif)',
  },
  video: {
    types: ALLOWED_VIDEO_TYPES,
    maxSize: MAX_VIDEO_SIZE,
    label: 'a video (mp4 or webm)',
  },
};

@Injectable()
export class PageService {
  constructor(
    @InjectDrizzle()
    private readonly db: DatabaseProvider,
    private readonly storage: StorageService,
    private readonly mediaService: MediaService,
    private readonly imageVariants: ImageVariantsService,
  ) {}

  /** Every page with its sections, for the admin's page editor. */
  getDefinitions(): PageDefinitionResponseDto[] {
    return Object.entries(PAGE_DEFINITIONS).map(([page, definition]) => ({
      page,
      label: definition.label,
      sections: Object.entries(definition.sections).map(([section, s]) => ({
        section,
        label: s.label,
        size: s.size,
        kind: s.kind ?? 'image',
        description: s.description ?? null,
      })),
    }));
  }

  async getPage(page: string): Promise<PageResponseDto> {
    const sections = PAGE_DEFINITIONS[page]?.sections;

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
    const definition = this.assertSlot(page, section, position);
    await this.assertFile(definition.kind ?? 'image', file);

    // Upload first: if anything below fails, the current image stays visible
    const storageKey = await this.storage.upload(
      `pages/${page}/${section}`,
      file,
    );
    // Smaller WebP copies for srcset (images only)
    const info = await this.imageVariants.create(
      storageKey,
      file.buffer,
      file.mimetype,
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
            // A new photo needs its own description: the previous alt text
            // described the old one, so it isn't carried over
            alt: dto.alt || null,
            altEn: dto.altEn || null,
            category: page,
            ...info,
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
      // Nothing points to the new files: remove them again
      await this.imageVariants.deleteKeys(
        allKeys({ storageKey, variants: info.variants }),
      );
      throw error;
    }

    if (previous) {
      await this.imageVariants.deleteKeys(allKeys(previous));
    }

    return this.getSlot(page, section, position);
  }

  /** Sets the alt text (Dutch and/or English) of the image in a slot. */
  async updateAlt(
    page: string,
    section: string,
    position: number,
    { alt, altEn }: UpdatePageImageAltRequestDto,
  ): Promise<PageImageResponseDto> {
    this.assertSlot(page, section, position);

    const [row] = await this.db
      .select({ mediaId: pageImage.mediaId })
      .from(pageImage)
      .where(this.slotWhere(page, section, position));

    if (!row) {
      throw new NotFoundException('There is no image in this slot');
    }

    // An empty field clears the text
    const clean = (value?: string | null) =>
      value === undefined ? undefined : value?.trim() || null;

    if (alt !== undefined || altEn !== undefined) {
      await this.db
        .update(media)
        .set({ alt: clean(alt), altEn: clean(altEn) })
        .where(eq(media.id, row.mediaId));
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

    await this.imageVariants.deleteKeys(allKeys(removed));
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
    const definition = getSection(page, section);

    if (!definition) {
      throw new NotFoundException('No page section with this name exists');
    }

    const size = definition.size ?? MAX_OPEN_SECTION_SIZE;

    if (position < 1 || position > size) {
      throw new BadRequestException(
        `Position must be between 1 and ${size} for this section`,
      );
    }

    return definition;
  }

  private async assertFile(kind: SectionKind, file: Express.Multer.File) {
    const rules = FILE_RULES[kind];

    if (file.size > rules.maxSize) {
      throw new BadRequestException(
        `This file is larger than ${rules.maxSize / 1024 / 1024} MB`,
      );
    }

    const typeOk = await new FileTypeValidator({
      fileType: rules.types,
    }).isValid(file);

    if (!typeOk) {
      throw new BadRequestException(`This section only accepts ${rules.label}`);
    }
  }

  private slotWhere(page: string, section: string, position: number) {
    return and(
      eq(pageImage.page, page),
      eq(pageImage.section, section),
      eq(pageImage.position, position),
    );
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
