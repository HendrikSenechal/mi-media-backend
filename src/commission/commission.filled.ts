// What the agent filled in on a commission and its jobs, as it was. A value
// is the agent's for as long as it stays the same: once someone changes it,
// it's theirs, without anything to keep up to date

/** Periods as one text, to compare them. */
export const periodsKey = (
  periods: { startAt: string; endAt: string }[],
): string =>
  periods
    .map((p) => `${p.startAt.slice(0, 16)}/${p.endAt.slice(0, 16)}`)
    .sort()
    .join(' ');

/** The fields that still hold what the agent filled in. */
export function stillFilled<T extends object>(
  filled: T | null,
  now: { [K in keyof T]-?: unknown },
): string[] {
  return Object.entries(filled ?? {})
    .filter(
      ([field, value]) =>
        value !== null &&
        value !== '' &&
        value === (now as Record<string, unknown>)[field],
    )
    .map(([field]) => field);
}
