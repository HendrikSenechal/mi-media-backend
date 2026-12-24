import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import {
  APICallError,
  type LanguageModel,
  type ModelMessage,
  type ProviderMetadata,
  generateText,
} from 'ai';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { aiStyle, media, pageImage } from '../drizzle/schema';
import { StorageService } from '../storage/storage.service';
import { type AiConfig, type ServerConfig } from '../config/configuration';
import { PAGE_DEFINITIONS } from '../page/page.definitions';
import { type AltLanguage, keywordsFor } from './alt-text.keywords';
import { type AltStyle, DEFAULT_STYLES } from './alt-text.style';
import { generatePrompt, translatePrompt } from './alt-text.prompts';
import {
  AltStylesResponseDto,
  GenerateAltTextRequestDto,
  LANGUAGES,
  TranslateAltTextRequestDto,
  UpdateAltStyleRequestDto,
} from './ai.dto';
import {
  type LastUseDto,
  type ServiceState,
  type ServiceStatusDto,
} from '../status/status.dto';

// The database column holds 255 characters
const MAX_LENGTH = 255;
// What the model gets to see: enough to recognise the scene
const IMAGE_WIDTH = 768;
// Room for the answer plus a reasoning model's thinking
const MAX_OUTPUT_TOKENS = 1024;
// Per model: a busy free tier can keep a request waiting (or retrying) for
// minutes; better to move on to the next model
const TIMEOUT_MS = 10_000;

// Reading screenshots into a commission: a longer answer (JSON) and more
// time, since there's a lot to read
// How long reading a text waits for a model that's over its limit: the free
// ones allow little a minute, and say how many seconds to wait
const MAX_WAIT_MS = 20_000;

const READ_OPTIONS: CallOptions = {
  maxOutputTokens: 4096,
  timeoutMs: 30_000,
  raw: true,
};

// After the alt text models, for reading screenshots: lighter Flash models,
// less often too busy on the free tier
const READ_FALLBACK_MODELS = [
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
];

// How long an answer may be and take; `raw`: the answer as it is, not
// cleaned up to one line (an alt text)
interface CallOptions {
  maxOutputTokens: number;
  timeoutMs: number;
  raw?: boolean;
  // Think longer about it (gpt-oss)
  thorough?: boolean;
  // Over the limit for a moment: wait this long at most, then ask again
  waitMs?: number;
}
const ALT_OPTIONS: CallOptions = {
  maxOutputTokens: MAX_OUTPUT_TOKENS,
  timeoutMs: TIMEOUT_MS,
};

// A model with the settings it gets on every call
interface Model {
  name: string;
  model: LanguageModel;
  // Gemini 3 wants its default temperature; others are steadier lower
  temperature?: number;
  providerOptions: ProviderMetadata;
  // Room and time of its own, instead of the call's
  limits?: Pick<CallOptions, 'maxOutputTokens' | 'timeoutMs'>;
}

/**
 * The alt text helper of the webapp, on free tiers: Gemini writes an alt
 * text for a photo (it sees the photo, plus the editor's notes and the
 * keywords of the photo's page), Groq translates one between Dutch and
 * English. The Gemini models are tried in order (the newest is often too
 * busy on the free tier), then Groq writes from the notes alone, without the
 * photo. One key is enough. The results go back into the field; the editor
 * saves them.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly config: AiConfig;
  private readonly writers: Model[];
  private readonly translator: Model | null;
  // Reads the requests from the website when there's a key for it
  private readonly claude: Model | null;
  // The screenshot readers: the alt text models, then the fallbacks
  private readonly readers: Model[];
  // How each model did on its last real request, for the status page
  private readonly lastUse = new Map<string, LastUseDto>();

  constructor(
    configService: ConfigService<ServerConfig>,
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly storage: StorageService,
  ) {
    const config = configService.get<AiConfig>('ai')!;
    this.config = config;
    const google = config.geminiApiKey
      ? createGoogleGenerativeAI({ apiKey: config.geminiApiKey })
      : null;

    this.writers = google
      ? config.visionModels.map((name) => ({
          name,
          model: google(name),
          // A one-line answer: little thinking needed
          providerOptions: {
            google: { thinkingConfig: { thinkingLevel: 'low' } },
          },
        }))
      : [];

    this.readers = google
      ? [...new Set([...config.visionModels, ...READ_FALLBACK_MODELS])].map(
          (name) => ({
            name,
            model: google(name),
            providerOptions: {
              google: { thinkingConfig: { thinkingLevel: 'low' } },
            },
          }),
        )
      : [];

    this.translator = config.groqApiKey
      ? {
          name: config.textModel,
          model: createGroq({ apiKey: config.groqApiKey })(config.textModel),
          temperature: 0.4,
          providerOptions: { groq: reasoningOptions(config.textModel) },
        }
      : null;

    this.claude = config.anthropicApiKey
      ? {
          name: config.claudeModel,
          model: createAnthropic({ apiKey: config.anthropicApiKey })(
            config.claudeModel,
          ),
          providerOptions: { anthropic: { effort: 'medium' } },
          // Its thinking counts as output
          limits: { maxOutputTokens: 16_000, timeoutMs: 90_000 },
        }
      : null;
  }

  async generate(dto: GenerateAltTextRequestDto): Promise<string> {
    this.assertSetUp();

    const [row] = await this.db
      .select({ media, page: pageImage.page, section: pageImage.section })
      .from(media)
      .leftJoin(pageImage, eq(pageImage.mediaId, media.id))
      .where(eq(media.id, dto.mediaId))
      .limit(1);
    if (!row) throw new NotFoundException('Media not found');
    if (!row.media.contentType.startsWith('image/')) {
      throw new BadRequestException('Alt text is only for images');
    }

    const definition = row.page ? PAGE_DEFINITIONS[row.page] : undefined;
    const where = definition
      ? `${definition.label} page, section "${definition.sections[row.section!]?.label ?? row.section}"`
      : 'not on a page yet';
    const prompt = [
      `Where the photo is used: ${where}.`,
      `Search keywords (use at most one, only if it fits): ${keywordsFor(row.page, dto.language).join('; ')}`,
      `Editor's notes: ${dto.notes?.trim() || '(none)'}`,
      dto.otherText?.trim() &&
        `Alt text in the other language, for context: ${dto.otherText.trim()}`,
      'Write the alt text.',
    ]
      .filter(Boolean)
      .join('\n');
    const system = generatePrompt(
      dto.language,
      await this.getStyle(dto.language),
    );

    const attempts: [Model, ModelMessage[]][] = [];
    if (this.writers.length) {
      const image = await this.loadImage(row.media).catch((error) => {
        this.logger.warn(`No image for media ${row.media.id}: ${error}`);
        return null;
      });
      const content = image
        ? [
            { type: 'text' as const, text: prompt },
            { type: 'image' as const, image, mediaType: 'image/jpeg' },
          ]
        : withoutPhoto(prompt);
      for (const writer of this.writers) {
        attempts.push([writer, [{ role: 'user', content }]]);
      }
    }
    if (this.translator) {
      attempts.push([
        this.translator,
        [{ role: 'user', content: withoutPhoto(prompt) }],
      ]);
    }

    return this.firstAnswer(system, attempts);
  }

  async translate(dto: TranslateAltTextRequestDto): Promise<string> {
    this.assertSetUp();
    if (!dto.text.trim()) throw new BadRequestException('Nothing to translate');

    const messages: ModelMessage[] = [
      { role: 'user', content: dto.text.trim() },
    ];
    const models = this.translator ? [this.translator] : this.writers;

    return this.firstAnswer(
      translatePrompt(dto.language, await this.getStyle(dto.language)),
      models.map((model) => [model, messages]),
    );
  }

  /**
   * Images (screenshots of a chat or an email, as JPEG) read by the vision
   * models, in order; the first answer, as it is. For reading a commission
   * out of a conversation.
   */
  async readImages(
    system: string,
    prompt: string,
    images: Buffer[],
  ): Promise<string> {
    if (!this.readers.length) {
      throw new ServiceUnavailableException(
        'Reading screenshots needs GEMINI_API_KEY',
      );
    }
    const content = [
      { type: 'text' as const, text: prompt },
      ...images.map((image) => ({
        type: 'image' as const,
        image,
        mediaType: 'image/jpeg',
      })),
    ];
    return this.firstAnswer(
      system,
      this.readers.map((reader) => [reader, [{ role: 'user', content }]]),
      READ_OPTIONS,
    );
  }

  /**
   * A text (a request from the website) read the same way: by Claude when it
   * has a key, then by Groq and the Gemini models. The answer as it is.
   */
  async readText(
    system: string,
    prompt: string,
    { thorough = false } = {},
  ): Promise<string> {
    const models = [
      ...(this.claude ? [this.claude] : []),
      ...(this.translator ? [this.translator] : []),
      ...this.readers,
    ];
    if (!models.length) {
      throw new ServiceUnavailableException(
        'Reading a request needs ANTHROPIC_API_KEY, GROQ_API_KEY or GEMINI_API_KEY',
      );
    }
    const messages: ModelMessage[] = [{ role: 'user', content: prompt }];
    return this.firstAnswer(
      system,
      models.map((model) => [model, messages]),
      { ...READ_OPTIONS, thorough, waitMs: MAX_WAIT_MS },
    );
  }

  /**
   * A tiny test request to every model (the status page), plus how each did
   * on its last real request.
   */
  status(): Promise<ServiceStatusDto[]> {
    const models = [
      ...this.config.visionModels.map((name) => ({
        name,
        provider: 'Gemini',
        job: 'write' as const,
        model: this.writers.find((writer) => writer.name === name),
        key: 'GEMINI_API_KEY',
      })),
      {
        name: this.config.textModel,
        provider: 'Groq',
        job: 'translate' as const,
        model: this.translator ?? undefined,
        key: 'GROQ_API_KEY',
      },
    ];

    return Promise.all(
      models.map(
        async ({
          name,
          provider,
          job,
          model,
          key,
        }): Promise<ServiceStatusDto> => {
          const base = {
            key: `ai:${name}`,
            kind: 'ai' as const,
            name: provider,
            model: name,
            job,
            status: 'off' as const,
            lastUse: this.lastUse.get(name) ?? null,
          };
          if (!model) return { ...base, message: `${key} is not set` };

          const start = Date.now();
          try {
            // Only whether it answers matters, not what
            await generateText({
              model: model.model,
              prompt: 'Reply with: OK',
              maxOutputTokens: 64,
              providerOptions: model.providerOptions,
              maxRetries: 0,
              abortSignal: AbortSignal.timeout(TIMEOUT_MS),
            });
            return { ...base, status: 'ok' as const, ms: Date.now() - start };
          } catch (error) {
            return { ...base, ...classify(error), ms: Date.now() - start };
          }
        },
      ),
    );
  }

  /** Both languages' writing style, for the webapp (administrators). */
  async getStyles(): Promise<AltStylesResponseDto> {
    const rows = await this.db.select().from(aiStyle);
    const style = (language: AltLanguage) => {
      const row = rows.find((r) => r.language === language);
      return row
        ? { notes: row.notes, examples: row.examples, isDefault: false }
        : { ...DEFAULT_STYLES[language], isDefault: true };
    };
    return { nl: style('nl'), en: style('en') };
  }

  /** Saves a language's writing style (empty examples are dropped). */
  async saveStyle(
    language: string,
    dto: UpdateAltStyleRequestDto,
  ): Promise<AltStylesResponseDto> {
    const values = {
      language: assertLanguage(language),
      notes: dto.notes.trim(),
      examples: dto.examples.map((e) => e.trim()).filter(Boolean),
    };
    await this.db
      .insert(aiStyle)
      .values(values)
      .onDuplicateKeyUpdate({
        set: { notes: values.notes, examples: values.examples },
      });
    return this.getStyles();
  }

  /** Back to the built-in style for a language. */
  async resetStyle(language: string): Promise<AltStylesResponseDto> {
    await this.db
      .delete(aiStyle)
      .where(eq(aiStyle.language, assertLanguage(language)));
    return this.getStyles();
  }

  // The saved style, or the built-in one
  private async getStyle(language: AltLanguage): Promise<AltStyle> {
    const [row] = await this.db
      .select()
      .from(aiStyle)
      .where(eq(aiStyle.language, language))
      .limit(1);
    return row
      ? { notes: row.notes, examples: row.examples }
      : DEFAULT_STYLES[language];
  }

  private assertSetUp(): void {
    if (!this.writers.length && !this.translator) {
      throw new ServiceUnavailableException(
        'The AI helper is not set up (GEMINI_API_KEY, GROQ_API_KEY)',
      );
    }
  }

  // The 960 copy (or the original) as a small JPEG for the model
  private async loadImage(row: typeof media.$inferSelect): Promise<Buffer> {
    const variant = row.variants?.find((v) => v.width >= IMAGE_WIDTH);
    const file = await this.storage.download(
      variant?.storageKey ?? row.storageKey,
    );

    return sharp(file)
      .rotate()
      .resize({ width: IMAGE_WIDTH, withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
  }

  // Tries each model in turn; the first answer wins
  private async firstAnswer(
    system: string,
    attempts: [Model, ModelMessage[]][],
    options: CallOptions = ALT_OPTIONS,
  ): Promise<string> {
    let limited = false;

    for (const [model, messages] of attempts) {
      try {
        const text = await this.complete(
          model,
          system,
          messages,
          options,
        ).catch(async (error: unknown) => {
          const wait = waitFor(error);
          if (wait === null || wait > (options.waitMs ?? 0)) throw error;
          this.logger.log(`${model.name} is busy, again in ${wait} ms`);
          await new Promise((resolve) => setTimeout(resolve, wait));
          return this.complete(model, system, messages, options);
        });
        this.logger.log(`Answered by ${model.name}`);
        this.lastUse.set(model.name, {
          status: 'ok',
          at: new Date().toISOString(),
        });
        return text;
      } catch (error) {
        limited ||= isRateLimit(error);
        this.lastUse.set(model.name, {
          ...classify(error),
          at: new Date().toISOString(),
        });
        this.logger.warn(`${model.name} failed: ${describe(error)}`);
      }
    }

    if (limited) {
      throw new HttpException(
        'The AI helper has reached its free limit, try again in a minute',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    throw new ServiceUnavailableException(
      'The AI helper could not answer, try again in a moment',
    );
  }

  private async complete(
    { name, model, temperature, providerOptions, limits }: Model,
    system: string,
    messages: ModelMessage[],
    options: CallOptions,
  ): Promise<string> {
    const { maxOutputTokens, timeoutMs, raw, thorough } = {
      ...options,
      ...limits,
    };
    const { text, usage } = await generateText({
      model,
      system,
      messages,
      maxOutputTokens,
      temperature,
      providerOptions:
        thorough && name.startsWith('openai/gpt-oss')
          ? { groq: { reasoningEffort: 'medium' } }
          : providerOptions,
      // The next model is the retry
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(timeoutMs),
    });

    // Paid by the token: what it took
    if (name === this.claude?.name) {
      this.logger.log(
        `${name} used ${usage.inputTokens} in, ${usage.outputTokens} out`,
      );
    }

    const clean = raw ? text.trim() : cleanUp(text);
    if (!clean) throw new Error(`${name} gave an empty answer`);
    return clean;
  }
}

// How long a model over its limit asks to wait; null for another error
function waitFor(error: unknown): number | null {
  if (!APICallError.isInstance(error) || error.statusCode !== 429) return null;
  const seconds = Number(error.responseHeaders?.['retry-after']);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 + 500 : null;
}

function assertLanguage(language: string): AltLanguage {
  if (!LANGUAGES.includes(language as AltLanguage)) {
    throw new BadRequestException('Language must be nl or en');
  }
  return language as AltLanguage;
}

const withoutPhoto = (prompt: string) =>
  `${prompt}\nYou can't see the photo this time. Write only what the notes and the page tell you. Don't describe anything visual you can't know: no actions, clothing, lighting, mood or numbers of people. Without notes, keep it to the kind of photo the page section shows (e.g. "Sfeerbeeld van een festival").`;

// Reasoning models on Groq: keep the thinking short (gpt-oss) or off (Qwen),
// it's a one-line answer
function reasoningOptions(model: string): Record<string, string> {
  if (model.startsWith('openai/gpt-oss')) return { reasoningEffort: 'low' };
  if (model.startsWith('qwen/')) return { reasoningEffort: 'none' };
  return {};
}

// One line, without thinking, quotes or a "Alt text:" label, and with plain
// hyphens and spaces (models sometimes use non-breaking ones)
function cleanUp(text: string): string {
  const line =
    text
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .split('\n')
      .map((l) => l.trim())
      .find(Boolean) ?? '';

  return line
    .replace(/^(alt[- ]?te(xt|kst)|alt)\s*:\s*/i, '')
    .replace(/^["'“”‘’«»]+|["'“”‘’«»]+$/g, '')
    .replace(/[‐‑]/g, '-')
    .replace(/[  ]/g, ' ')
    .trim()
    .slice(0, MAX_LENGTH);
}

// What went wrong, in the status page's terms
function classify(error: unknown): { status: ServiceState; message: string } {
  const message = describe(error);
  if (APICallError.isInstance(error)) {
    const code = error.statusCode;
    if (code === 429 || code === 402) return { status: 'limit', message };
    if (code === 502 || code === 503 || code === 529) {
      return { status: 'overloaded', message };
    }
    if (
      code === 401 ||
      code === 403 ||
      (code === 400 && /api.?key/i.test(message))
    ) {
      return { status: 'key', message };
    }
    if (code === 404) return { status: 'model', message };
  }
  if (/abort|timeout|timed out/i.test(message)) {
    return {
      status: 'slow',
      message: `No answer within ${TIMEOUT_MS / 1000} s`,
    };
  }
  return { status: 'error', message };
}

const isRateLimit = (error: unknown) =>
  APICallError.isInstance(error) && error.statusCode === 429;

const describe = (error: unknown) =>
  APICallError.isInstance(error)
    ? `${error.statusCode} ${error.message}`
    : error instanceof Error
      ? error.message
      : String(error);
