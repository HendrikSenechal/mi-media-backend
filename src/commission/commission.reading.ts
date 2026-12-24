import { requestedPeriod } from './commission.rules';

export interface Period {
  startAt: string;
  endAt: string;
}

// A day without hours is kept, on these; the hours are still to be asked
const DAY_START = '10:00';
const DAY_END = '18:00';
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const field = (value: unknown, key: string): string => {
  const found =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)[key]
      : null;
  return typeof found === 'string' ? found.trim() : '';
};

/**
 * The days a model gave a job. An end that isn't after the start is past
 * midnight, and a day without hours gets the usual ones; `guessed` when
 * hours were filled in like that. What isn't a date is left out.
 */
export function readPeriods(value: unknown): {
  periods: Period[];
  guessed: boolean;
} {
  const periods: Period[] = [];
  let guessed = false;
  for (const one of Array.isArray(value) ? value : []) {
    let start = field(one, 'startAt');
    // Midnight at the end of the day
    let end = field(one, 'endAt').replace(/T24:00.*$/, 'T00:00');
    let open = false;
    if (DATE.test(start)) {
      end = `${DATE.test(end) ? end : start}T${DAY_END}`;
      start = `${start}T${DAY_START}`;
      open = true;
    } else if (!end || DATE.test(end)) {
      end = '';
      open = true;
    }
    const period = requestedPeriod({ start, end });
    if (!period || period.endAt <= period.startAt) continue;
    periods.push(period);
    guessed ||= open;
  }
  return { periods, guessed };
}

const MONTHS =
  'jan|feb|maa|mrt|mar|apr|mei|may|jun|jul|aug|sep|okt|oct|nov|dec';
const HAS_DATE = new RegExp(
  `\\b\\d{1,2}(?:st|nd|rd|th|ste|de)?\\s+(?:of\\s+)?(?:${MONTHS})|\\b(?:${MONTHS})[a-z]*\\s+\\d{1,2}\\b|\\b\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}\\b`,
  'i',
);

/** What a reading of this message left out, told to the model to try again. */
export function gapsIn(
  message: string,
  read: {
    description: string | null;
    jobs: { type: string; periods: Period[] }[];
  },
  // The form gave the days already
  hasDays: boolean,
): string[] {
  const gaps: string[] = [];
  if (!read.description) {
    gaps.push(
      '"description" is empty: write it, for a question the question itself in one line',
    );
  }
  if (!hasDays && HAS_DATE.test(message)) {
    for (const job of read.jobs) {
      if (job.periods.length) continue;
      gaps.push(
        `the ${job.type} job has no valid "periods", but the message has a date: give its days and hours`,
      );
    }
  }
  return gaps;
}

const plain = (text: string) =>
  ` ${text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `;

/**
 * The saved place that's named in a text, as whole words; the longest name
 * when there are several. Not one that's called after its city: a city in a
 * message isn't that place.
 */
export function placeIn<T extends { name: string; city: string | null }>(
  text: string,
  places: T[],
): T | null {
  const words = plain(text);
  return (
    places
      .filter((place) => {
        const name = plain(place.name);
        return (
          name.trim().length >= 4 &&
          name !== plain(place.city ?? '') &&
          words.includes(name)
        );
      })
      .sort((a, b) => b.name.length - a.name.length)[0] ?? null
  );
}

/** A place that isn't saved, as a line of the description: else it's lost. */
export function withPlace(
  description: string | null,
  place: { name: string | null; address: string | null },
): string | null {
  const { name, address } = place;
  const where =
    name && address
      ? plain(address).includes(plain(name))
        ? address
        : `${name}, ${address}`
      : (name ?? address);
  if (!description || !where) return description;
  if (plain(description).includes(plain(where))) return description;
  return `${description}\nLocatie: ${where}`;
}

const ASKS_HOURS = /\b(uur|uren|einduur|tijdstip|tijden)\b/i;

/** The notes, asking for the hours when they were filled in without. */
export const askHours = (notes: string | null): string =>
  notes && ASKS_HOURS.test(notes)
    ? notes
    : [notes, 'De juiste uren zijn nog niet gekend.'].filter(Boolean).join(' ');
