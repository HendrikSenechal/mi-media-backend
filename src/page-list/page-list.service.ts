import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { pageImage, pageList } from '../drizzle/schema';
import { PageService } from '../page/page.service';
import { MAX_OPEN_SECTION_SIZE } from '../page/page.definitions';
import { TEXT_LANGUAGES } from '../page-text/page-text.definitions';
import {
  type ListDefinition,
  getListDefinitions,
} from './page-list.definitions';
import {
  PageListItemDto,
  PageListResponseDto,
  PageListsResponseDto,
  UpdatePageListRequestDto,
} from './page-list.dto';

const MAX_TEXT_LENGTH = 2000;
const ID_PATTERN = /^[a-z0-9-]{1,40}$/i;

@Injectable()
export class PageListService {
  constructor(
    @InjectDrizzle()
    private readonly db: DatabaseProvider,
    private readonly pageService: PageService,
  ) {}

  /** Every saved list of the site, for the public pages: { page: { list: items } }. */
  async getAll(): Promise<Record<string, Record<string, PageListItemDto[]>>> {
    const rows = await this.db.select().from(pageList);
    const result: Record<string, Record<string, PageListItemDto[]>> = {};

    for (const row of rows) {
      // Only lists that are still defined
      if (!getListDefinitions(row.page)?.[row.listKey]) continue;
      result[row.page] ??= {};
      result[row.page][row.listKey] = row.items as PageListItemDto[];
    }

    return result;
  }

  /** A page's lists: their fields and saved items (null = never saved). */
  async getPage(page: string): Promise<PageListsResponseDto> {
    const definitions = this.assertPage(page);
    const rows = await this.db
      .select()
      .from(pageList)
      .where(eq(pageList.page, page));

    return {
      page,
      lists: Object.entries(definitions).map(([list, definition]) =>
        this.toResponse(
          list,
          definition,
          (rows.find((r) => r.listKey === list)?.items as PageListItemDto[]) ??
            null,
        ),
      ),
    };
  }

  /**
   * Saves a list: its items replace the saved ones, in the given order. For
   * a list with photos, the photos of items that are gone are deleted.
   */
  async update(
    page: string,
    list: string,
    { items }: UpdatePageListRequestDto,
  ): Promise<PageListResponseDto> {
    const definition = this.assertPage(page)[list];
    if (!definition) {
      throw new NotFoundException('This page has no list with this name');
    }

    const clean = this.validate(definition, items);

    await this.db
      .insert(pageList)
      .values({ page, listKey: list, items: clean })
      .onDuplicateKeyUpdate({ set: { items: clean } });

    if (definition.photoSection) {
      await this.removeUnusedPhotos(page, definition.photoSection, clean);
    }

    return this.toResponse(list, definition, clean);
  }

  private validate(
    definition: ListDefinition,
    items: unknown,
  ): PageListItemDto[] {
    if (!Array.isArray(items)) {
      throw new BadRequestException('items must be a list');
    }
    if (items.length > definition.max) {
      throw new BadRequestException(
        `This list holds at most ${definition.max} items`,
      );
    }

    const fields = definition.fields.map((f) => f.field);
    const ids = new Set<string>();
    const photos = new Set<number>();

    return items.map((item: Partial<PageListItemDto>, index) => {
      const at = `Item ${index + 1}`;
      if (!item || typeof item !== 'object') {
        throw new BadRequestException(`${at} is not valid`);
      }

      const id = item.id;
      if (typeof id !== 'string' || !ID_PATTERN.test(id) || ids.has(id)) {
        throw new BadRequestException(`${at} needs its own id`);
      }
      ids.add(id);

      let photo: number | null = null;
      if (definition.photoSection && item.photo != null) {
        photo = item.photo;
        if (
          !Number.isInteger(photo) ||
          photo < 1 ||
          photo > MAX_OPEN_SECTION_SIZE ||
          photos.has(photo)
        ) {
          throw new BadRequestException(`${at} has an invalid photo slot`);
        }
        photos.add(photo);
      }

      const texts = Object.fromEntries(
        TEXT_LANGUAGES.map((lang) => {
          const values = item[lang] ?? {};
          if (typeof values !== 'object') {
            throw new BadRequestException(`${at} has invalid ${lang} texts`);
          }
          return [
            lang,
            Object.fromEntries(
              fields.map((field) => {
                const raw: unknown = (values as Record<string, unknown>)[
                  field
                ];
                if (raw != null && typeof raw !== 'string') {
                  throw new BadRequestException(
                    `${at}: the ${lang} ${field} must be text`,
                  );
                }
                const value = (raw ?? '').trim();
                if (value.length > MAX_TEXT_LENGTH) {
                  throw new BadRequestException(
                    `${at}: the ${lang} ${field} is longer than ${MAX_TEXT_LENGTH} characters`,
                  );
                }
                return [field, value];
              }),
            ),
          ];
        }),
      ) as Pick<PageListItemDto, 'nl' | 'en'>;

      return {
        id,
        ...(definition.photoSection ? { photo } : {}),
        ...texts,
      };
    });
  }

  // Deletes the section's photos that no item uses any more (the photo of a
  // removed item, or one uploaded for an item that was never saved)
  private async removeUnusedPhotos(
    page: string,
    section: string,
    items: PageListItemDto[],
  ) {
    const used = new Set(items.map((item) => item.photo).filter(Boolean));
    const slots = await this.db
      .select({ position: pageImage.position })
      .from(pageImage)
      .where(and(eq(pageImage.page, page), eq(pageImage.section, section)));

    for (const { position } of slots) {
      if (!used.has(position)) {
        await this.pageService.removeImage(page, section, position);
      }
    }
  }

  private toResponse(
    list: string,
    definition: ListDefinition,
    items: PageListItemDto[] | null,
  ): PageListResponseDto {
    return {
      list,
      fields: definition.fields.map((f) => ({
        field: f.field,
        multiline: f.multiline ?? false,
      })),
      max: definition.max,
      photoSection: definition.photoSection ?? null,
      items,
    };
  }

  private assertPage(page: string) {
    const definitions = getListDefinitions(page);
    if (!definitions) {
      throw new NotFoundException('This page has no editable lists');
    }
    return definitions;
  }
}
