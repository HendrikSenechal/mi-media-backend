import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { pageText } from '../drizzle/schema';
import {
  TEXT_LANGUAGES,
  type TextLanguage,
  getTextDefinitions,
} from './page-text.definitions';
import {
  PageTextsResponseDto,
  UpdatePageTextsRequestDto,
} from './page-text.dto';

const MAX_TEXT_LENGTH = 2000;

@Injectable()
export class PageTextService {
  constructor(
    @InjectDrizzle()
    private readonly db: DatabaseProvider,
  ) {}

  /** Every edited text of the site, per language, for the public pages. */
  async getAllOverrides(): Promise<
    Record<TextLanguage, Record<string, string>>
  > {
    const rows = await this.db.select().from(pageText);
    const result = Object.fromEntries(
      TEXT_LANGUAGES.map((lang) => [lang, {}]),
    ) as Record<TextLanguage, Record<string, string>>;

    for (const row of rows) {
      const lang = row.lang as TextLanguage;
      if (result[lang]) result[lang][row.textKey] = row.value;
    }

    return result;
  }

  /** A page's editable texts with their edited values (null = default). */
  async getPage(page: string): Promise<PageTextsResponseDto> {
    const definitions = this.assertPage(page);
    const rows = await this.db
      .select()
      .from(pageText)
      .where(eq(pageText.page, page));

    const value = (key: string, lang: TextLanguage) =>
      rows.find((r) => r.textKey === key && r.lang === lang)?.value ?? null;

    return {
      page,
      fields: definitions.map((d) => ({
        key: d.key,
        group: d.group,
        field: d.field,
        multiline: d.multiline ?? false,
        shared: d.shared ?? false,
        toggle: d.toggle ?? false,
        nl: value(d.key, 'nl'),
        en: value(d.key, 'en'),
      })),
    };
  }

  /**
   * Saves edited texts. A filled-in text is stored (or replaced); an empty
   * one is removed, so the page shows its default again.
   */
  async update(
    page: string,
    { texts }: UpdatePageTextsRequestDto,
  ): Promise<PageTextsResponseDto> {
    const definitions = this.assertPage(page);
    const allowed = new Set(definitions.map((d) => d.key));
    const toggles = new Set(definitions.filter((d) => d.toggle).map((d) => d.key));

    const unknown = Object.keys(texts).filter((key) => !allowed.has(key));
    if (unknown.length) {
      throw new BadRequestException(
        `Not an editable text of this page: ${unknown.join(', ')}`,
      );
    }

    const upserts: { textKey: string; lang: TextLanguage; value: string }[] =
      [];
    const removals: { textKey: string; lang: TextLanguage }[] = [];

    for (const [textKey, values] of Object.entries(texts)) {
      if (!values || typeof values !== 'object') {
        throw new BadRequestException(`Invalid value for ${textKey}`);
      }
      for (const lang of TEXT_LANGUAGES) {
        const raw = values[lang];
        if (raw === undefined) continue;
        if (raw !== null && typeof raw !== 'string') {
          throw new BadRequestException(`Invalid ${lang} text for ${textKey}`);
        }
        const value = raw?.trim() ?? '';
        // A section's visibility is only ever "hidden" or empty (shown)
        if (toggles.has(textKey) && value && value !== 'hidden') {
          throw new BadRequestException(
            `${textKey} can only be "hidden" or empty`,
          );
        }
        if (value.length > MAX_TEXT_LENGTH) {
          throw new BadRequestException(
            `The ${lang} text for ${textKey} is longer than ${MAX_TEXT_LENGTH} characters`,
          );
        }
        if (value) upserts.push({ textKey, lang, value });
        else removals.push({ textKey, lang });
      }
    }

    await this.db.transaction(async (tx) => {
      for (const row of upserts) {
        await tx
          .insert(pageText)
          .values({ page, ...row })
          .onDuplicateKeyUpdate({ set: { value: row.value, page } });
      }
      for (const lang of TEXT_LANGUAGES) {
        const keys = removals
          .filter((r) => r.lang === lang)
          .map((r) => r.textKey);
        if (keys.length) {
          await tx
            .delete(pageText)
            .where(
              and(eq(pageText.lang, lang), inArray(pageText.textKey, keys)),
            );
        }
      }
    });

    return this.getPage(page);
  }

  private assertPage(page: string) {
    const definitions = getTextDefinitions(page);
    if (!definitions) {
      throw new NotFoundException('This page has no editable texts');
    }
    return definitions;
  }
}
