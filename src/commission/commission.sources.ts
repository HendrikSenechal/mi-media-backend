import { type RequestSource } from '../drizzle/schema';

export const SOURCE_KINDS: RequestSource['about'][] = [
  'occasion',
  'work',
  'date',
  'place',
  'budget',
  'details',
];

// Longer than this it's no longer a passage but most of the message
const LONGEST = 250;

// The passage as a pattern: a model straightens quotes and dashes, and
// changes the spaces and line breaks it copies
const pattern = (text: string) =>
  text
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/['‘’`´]/g, "['‘’`´]")
    .replace(/["“”„]/g, '["“”„]')
    .replace(/[-‐‑–—]/g, '[-‐‑–—]')
    .replace(/\s+/g, '\\s+');

// Every place of a passage in the message, as whole words: "foto" isn't the
// start of "fotograaf" or "foto's"
const places = (message: string, passage: string) =>
  [
    ...message.matchAll(
      new RegExp(
        `(?<![\\p{L}\\p{N}])${pattern(passage)}(?![\\p{L}\\p{N}]|['’]\\p{L})`,
        'giu',
      ),
    ),
  ].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));

/**
 * Where in the message the quoted passages are, first to last. What isn't
 * literally in there is left out, as is what overlaps an earlier passage. Of
 * one shortened with "..." each part is looked up, closest to its longest.
 */
export function sourcesIn(
  message: string,
  quotes: { about: string; text: string }[],
): RequestSource[] {
  const found: RequestSource[] = [];
  for (const quote of quotes) {
    const about = SOURCE_KINDS.find((one) => one === quote.about) ?? 'details';
    const parts = quote.text
      .split(/\s*(?:\.{3}|…)\s*/)
      .map((part) => part.trim())
      .filter((part) => part.length >= 2 && part.length <= LONGEST)
      .sort((a, b) => b.length - a.length);
    let anchor: number | null = null;
    for (const part of parts) {
      const near = anchor ?? 0;
      const [place] = places(message, part).sort(
        (a, b) => Math.abs(a.start - near) - Math.abs(b.start - near),
      );
      if (!place) continue;
      anchor ??= place.start;
      if (found.some((one) => place.start < one.end && place.end > one.start))
        continue;
      found.push({ about, ...place });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

const DATE_WORDS =
  /\b(?:(?:maan|dins|woens|donder|vrij|zater|zon)dag|januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december|van|tot|en|met|op|om|vanaf|uur|u|datum)\b|[\d\s.,:/‐‑–—-]|(?<=\d)u/giu;

/** The description without lines that only repeat the date and its hours. */
export const withoutDates = (description: string | null): string | null =>
  description
    ?.split('\n')
    .map((line) => line.trim())
    .filter((line) => line && line.replace(DATE_WORDS, '') !== '')
    .join('\n') || null;
