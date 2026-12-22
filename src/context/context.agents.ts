import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import {
  APICallError,
  type LanguageModel,
  type ToolSet,
  generateText,
} from 'ai';
import {
  type AiConfig,
  type ContextConfig,
  type ServerConfig,
} from '../config/configuration';
import {
  type AgentSource,
  NICHES,
  type Niche,
  PLATFORMS,
} from './context.constants';
import { BUSINESS } from './context.profile';

// Searching the web takes a while; scoring is quicker
const SEARCH_TIMEOUT_MS = 180_000;
const REVIEW_TIMEOUT_MS = 120_000;
const MAX_OUTPUT_TOKENS = 8000;

/** What a search agent found: still unscored. */
export interface ContextCandidate {
  title: string;
  summary: string;
  url: string | null;
  sourceName: string | null;
  eventDate: string | null;
  platforms: string[];
}

/** The reviewing agent's verdict on one candidate. */
export interface ContextVerdict {
  candidate: ContextCandidate;
  relevance: number;
  reason: string;
  niches: Niche[];
  platforms: string[];
  relevantUntil: string | null;
}

const ITEM_SHAPE = `Answer with only a JSON array, no other text. Each item:
{"title": "short Dutch title", "summary": "2-3 Dutch sentences: what it is and why it matters", "url": "the source's URL", "sourceName": "the site or medium", "eventDate": "YYYY-MM-DD or null", "platforms": []}`;

// What each search agent looks for
const BRIEFS: Record<AgentSource, (today: string) => string> = {
  news: (
    today,
  ) => `Today is ${today}. Search the web for news from Belgium, Flanders and especially Gent and East Flanders from the last 7 days, and what's announced for the coming 6 weeks, that a photographer like us could respond to on social media: big local events and their news, the nightlife and festival scene, the wedding sector, company events and business news in the region, weather or seasonal moments, viral local topics.
Leave out politics, crime and accidents unless they directly affect events. Give 6 to 10 items, each with a real source URL.
${ITEM_SHAPE}`,
  events: (
    today,
  ) => `Today is ${today}. Search the web for events in Flanders, especially in and around Gent, from today to 3 months ahead: festivals, big parties and club nights, city festivities, wedding fairs, business fairs, conferences and networking events, sports events with a big crowd.
Only events with a known date. Give 8 to 15 items, each with its date (eventDate: the first day) and a real source URL.
${ITEM_SHAPE}`,
  platforms: (
    today,
  ) => `Today is ${today}. Search the web for what changed in the last 3 months, and what works now, in the algorithms and features of Instagram, Facebook, LinkedIn, TikTok, YouTube, Pinterest and Google Business Profile: favoured formats (reels, carousels, stories, video length), what gets reach, posting frequency and times, new features, changes to hashtags, captions or links.
Prefer official sources (the platforms' own blogs, help pages, Meta for Business, LinkedIn's blog) and reliable marketing sites. Give 6 to 12 items; put the platforms each item is about in "platforms", as ${PLATFORMS.join(', ')}.
${ITEM_SHAPE}`,
};

const REVIEW_PROMPT = (
  today: string,
) => `You review context for the social media planning of this business:
${BUSINESS}

Today is ${today}. You get new finds (numbered) and the titles of what we already have. For every find decide how much it matters for our social media in the coming weeks:
- relevance 0-100: 80+ we should certainly do something with it, 50-79 useful, 20-49 background, below 20 hardly relevant. Score high what fits our niches, our region (Gent, Flanders) and our customers; score low what is far away, generic or only loosely related.
- reason: one Dutch sentence on why, and what we could post with it.
- niches: from ${NICHES.join(', ')}.
- platforms: where it works best, from ${PLATFORMS.join(', ')}.
- relevantUntil: the last day it's worth using (YYYY-MM-DD): the day after an event, a few weeks for news, about 3 months for an algorithm tip.
- duplicate: true when it is the same as one we already have, or as an earlier find in this list.
Answer with only a JSON array, one object per find, no other text:
{"index": 1, "relevance": 75, "reason": "...", "niches": ["event"], "platforms": ["instagram"], "relevantUntil": "YYYY-MM-DD", "duplicate": false}`;

interface Agent {
  name: string;
  model: LanguageModel;
  tools?: ToolSet;
  providerOptions?: Record<string, Record<string, string>>;
}

/**
 * The context agents: three that search the web (news, events, the
 * platforms' algorithms) and one that reviews what they found. Each tries
 * its models in order, on the free tiers: Groq first (its model can search
 * the web), then Gemini.
 */
@Injectable()
export class ContextAgents {
  private readonly logger = new Logger(ContextAgents.name);
  private readonly searchers: Agent[] = [];
  private readonly reviewers: Agent[] = [];

  constructor(configService: ConfigService<ServerConfig>) {
    const ai = configService.get<AiConfig>('ai')!;
    const context = configService.get<ContextConfig>('context')!;
    const groq = ai.groqApiKey ? createGroq({ apiKey: ai.groqApiKey }) : null;
    const google = ai.geminiApiKey
      ? createGoogleGenerativeAI({ apiKey: ai.geminiApiKey })
      : null;

    if (groq) {
      for (const name of context.groqSearchModels) {
        this.searchers.push({
          name: `${name} + browser search`,
          model: groq(name),
          tools: { browser_search: groq.tools.browserSearch({}) },
          providerOptions: { groq: { reasoningEffort: 'medium' } },
        });
      }
    }
    // Scoring needs no search: Gemini first, so Groq's daily tokens (a search
    // reads whole pages: ~100k a run) go to searching
    if (google) {
      for (const name of context.reviewModels) {
        this.reviewers.push({ name, model: google(name) });
      }
    }
    if (groq) {
      this.reviewers.push({
        name: ai.textModel,
        model: groq(ai.textModel),
        providerOptions: { groq: { reasoningEffort: 'medium' } },
      });
    }
    if (google) {
      for (const name of context.searchModels) {
        this.searchers.push({
          name: `${name} + Google Search`,
          model: google(name),
          tools: { google_search: google.tools.googleSearch({}) },
        });
      }
    }
  }

  get ready(): boolean {
    return this.searchers.length > 0 && this.reviewers.length > 0;
  }

  /** What one search agent finds on the web today. */
  async search(
    source: AgentSource,
    today: string,
  ): Promise<{ candidates: ContextCandidate[]; model: string }> {
    const { text, model } = await this.firstAnswer(
      this.searchers,
      BRIEFS[source](today),
      SEARCH_TIMEOUT_MS,
      (answer) => parseArray(answer).length > 0,
    );
    const candidates = parseArray(text)
      .map(toCandidate)
      .filter((c): c is ContextCandidate => c !== null);
    return { candidates, model };
  }

  /** The reviewing agent's scores for `candidates`, without the duplicates. */
  async review(
    candidates: ContextCandidate[],
    existing: string[],
    today: string,
  ): Promise<{ verdicts: ContextVerdict[]; model: string }> {
    if (!candidates.length) return { verdicts: [], model: '' };
    const input = [
      'New finds:',
      ...candidates.map(
        (c, i) =>
          `${i + 1}. ${c.title}${c.eventDate ? ` (${c.eventDate})` : ''}: ${c.summary}${c.platforms.length ? ` [${c.platforms.join(', ')}]` : ''}`,
      ),
      '',
      'Already have:',
      ...(existing.length
        ? existing.map((title) => `- ${title}`)
        : ['(nothing yet)']),
    ].join('\n');
    const { text, model } = await this.firstAnswer(
      this.reviewers,
      `${REVIEW_PROMPT(today)}\n\n${input}`,
      REVIEW_TIMEOUT_MS,
      (answer) => parseArray(answer).length > 0,
    );

    const verdicts: ContextVerdict[] = [];
    for (const raw of parseArray(text)) {
      const index = Number(raw.index) - 1;
      const candidate = candidates[index];
      if (!candidate || raw.duplicate === true) continue;
      verdicts.push({
        candidate,
        relevance: clamp(Number(raw.relevance)),
        reason: str(raw.reason) ?? '',
        niches: list(raw.niches, NICHES) as Niche[],
        platforms: list(raw.platforms, PLATFORMS).length
          ? list(raw.platforms, PLATFORMS)
          : candidate.platforms,
        relevantUntil: day(raw.relevantUntil),
      });
    }
    return { verdicts, model };
  }

  // The first model that gives a usable answer
  private async firstAnswer(
    agents: Agent[],
    prompt: string,
    timeout: number,
    usable: (text: string) => boolean,
  ): Promise<{ text: string; model: string }> {
    const failures: string[] = [];
    for (const agent of agents) {
      try {
        const result = await generateText({
          model: agent.model,
          prompt,
          tools: agent.tools,
          providerOptions: agent.providerOptions,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          // The next model is the retry (a limit is often for the whole day)
          maxRetries: 0,
          abortSignal: AbortSignal.timeout(timeout),
        });
        // gpt-oss with browser search at times ends with an empty answer and
        // leaves the list in its reasoning: take it from there
        const text = [result.text, result.reasoningText ?? ''].find(usable);
        if (text) return { text, model: agent.name };
        failures.push(
          `${agent.name}: ${result.text.trim() ? `no list in its answer ("${result.text.replace(/\s+/g, ' ').slice(0, 80)}")` : 'empty answer'}`,
        );
      } catch (error) {
        failures.push(`${agent.name}: ${describe(error)}`);
      }
      this.logger.warn(failures.at(-1));
    }
    throw new Error(failures.join(' | ') || 'No AI model is set up');
  }
}

// The first JSON array in an answer (in a code block or not), as objects
function parseArray(text: string): Record<string, unknown>[] {
  const clean = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
  const start = clean.indexOf('[');
  const end = clean.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  try {
    const value: unknown = JSON.parse(clean.slice(start, end + 1));
    return Array.isArray(value)
      ? value.filter(
          (item): item is Record<string, unknown> =>
            typeof item === 'object' && item !== null,
        )
      : [];
  } catch {
    return [];
  }
}

// Text without the search tool's citation marks (【2†L16-L17】)
const str = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const text = value
    .replace(/【[^】]*】/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text || null;
};
const day = (value: unknown): string | null => {
  const text = str(value);
  return text && /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
};
const url = (value: unknown): string | null => {
  const text = str(value);
  return text && /^https?:\/\/\S+$/.test(text) ? text.slice(0, 1000) : null;
};
const list = (value: unknown, allowed: readonly string[]): string[] =>
  Array.isArray(value)
    ? [...new Set(value.map((v) => String(v).toLowerCase()))].filter((v) =>
        allowed.includes(v),
      )
    : [];
const clamp = (value: number) =>
  Number.isFinite(value) ? Math.round(Math.min(100, Math.max(0, value))) : 50;

function toCandidate(raw: Record<string, unknown>): ContextCandidate | null {
  const title = str(raw.title);
  if (!title) return null;
  return {
    title: title.slice(0, 255),
    summary: str(raw.summary) ?? '',
    url: url(raw.url),
    sourceName: str(raw.sourceName)?.slice(0, 255) ?? null,
    eventDate: day(raw.eventDate),
    platforms: list(raw.platforms, PLATFORMS),
  };
}

// A failure in a few words: the provider's own message is long
const describe = (error: unknown): string => {
  if (APICallError.isInstance(error)) {
    const { statusCode, message } = error;
    if (statusCode === 429) {
      return /per day|TPD|quota/i.test(message)
        ? '429 daily limit or quota reached'
        : '429 too many requests';
    }
    if (statusCode && [502, 503, 504, 524].includes(statusCode)) {
      return `${statusCode} the provider timed out or is busy`;
    }
    return `${statusCode ?? ''} ${message.slice(0, 160)}`.trim();
  }
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError')
      return 'no answer in time';
    // A retry wrapper hides the real error
    const cause = (error as { lastError?: unknown }).lastError;
    return cause ? describe(cause) : error.message.slice(0, 160);
  }
  return String(error);
};
