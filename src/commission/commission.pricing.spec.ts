import {
  dayPercentage,
  type EarlierJob,
  historyPrice,
  hoursOf,
  rangeOf,
  rateFor,
  ratePrice,
} from './commission.pricing';

const job = (amount: number, hours: number, more: Partial<EarlierJob> = {}) =>
  ({
    amount,
    hours,
    outcome: 'accepted',
    sameClient: false,
    special: false,
    ...more,
  }) as EarlierJob;

describe('dayPercentage', () => {
  const christmas = { date: '2027-12-25', title: 'Kerstmis', percentage: 150 };
  const season = { date: '2027-12-25', title: 'Seizoen', percentage: 100 };

  it('is the holiday’s on a holiday, and nothing on other days', () => {
    const party = [{ startAt: '2027-12-25T14:00', endAt: '2027-12-25T20:00' }];
    expect(dayPercentage(party, [season, christmas])).toEqual({
      percentage: 150,
      holidays: [{ title: 'Kerstmis', percentage: 150 }],
    });
    const other = [{ startAt: '2027-12-27T14:00', endAt: '2027-12-27T20:00' }];
    expect(dayPercentage(other, [christmas]).percentage).toBe(100);
  });

  it('only counts the hours that are on it', () => {
    // Four hours on the 24th, two on Christmas Day
    const night = [{ startAt: '2027-12-24T20:00', endAt: '2027-12-25T02:00' }];
    expect(dayPercentage(night, [christmas]).percentage).toBe(117);
  });

  it('does not touch the next day when it ends at midnight', () => {
    const eve = [{ startAt: '2027-12-24T20:00', endAt: '2027-12-25T00:00' }];
    expect(dayPercentage(eve, [christmas])).toEqual({
      percentage: 100,
      holidays: [],
    });
  });
});

describe('prices from earlier jobs', () => {
  it('has no range without any', () => {
    expect(rangeOf([], 6)).toBeNull();
  });

  it('goes by what clients agreed to, not by what they declined', () => {
    const range = rangeOf(
      [job(500, 6), job(700, 6), job(2000, 6, { outcome: 'declined' })],
      6,
    )!;
    expect(range.lowest).toBe(500);
    expect(range.middle).toBe(600);
    expect(range.highest).toBeCloseTo(805);
    expect(range.jobs).toBe(2);
  });

  it('leaves out jobs on a holiday while there are others', () => {
    const range = rangeOf([job(500, 6), job(900, 6, { special: true })], 6)!;
    expect(range.jobs).toBe(1);
  });

  it('asks more for more hours, but not as much more', () => {
    const { middle } = rangeOf([job(500, 5)], 10)!;
    expect(middle).toBeGreaterThan(500);
    expect(middle).toBeLessThan(1000);
  });

  it('keeps the AI within the range, then adds the holiday', () => {
    const range = { lowest: 400, middle: 500, highest: 700, jobs: 3 };
    expect(historyPrice(range, 99999, 100, 0)).toBe(700);
    expect(historyPrice(range, 1, 100, 0)).toBe(400);
    expect(historyPrice(range, 600, 150, 0)).toBe(900);
    expect(historyPrice(range, null, 100, 0)).toBe(500);
  });

  it('never goes below what the photographer costs', () => {
    const range = { lowest: 200, middle: 250, highest: 300, jobs: 1 };
    expect(historyPrice(range, 250, 100, 412)).toBe(415);
  });
});

describe('standard rates', () => {
  it('adds the hours to the amount per job', () => {
    expect(ratePrice({ perJob: 150, maxHours: null, perHour: 90 }, 4)).toBe(
      510,
    );
    expect(ratePrice({ perJob: null, maxHours: null, perHour: 90 }, 4)).toBe(
      360,
    );
    expect(
      ratePrice({ perJob: null, maxHours: null, perHour: null }, 4),
    ).toBeNull();
    expect(
      ratePrice({ perJob: null, maxHours: null, perHour: 90 }, 0),
    ).toBeNull();
  });

  it('counts only the hours above the ones the amount per job covers', () => {
    const rate = { perJob: 500, maxHours: 4, perHour: 75 };
    expect(ratePrice(rate, 3)).toBe(500);
    expect(ratePrice(rate, 4)).toBe(500);
    expect(ratePrice(rate, 6.5)).toBe(687.5);
    expect(ratePrice({ ...rate, perHour: null }, 8)).toBe(500);
    // Nothing covers them without an amount per job
    expect(ratePrice({ ...rate, perJob: null }, 6)).toBe(450);
  });

  it("takes a category's own rate, and the general one when it has none", () => {
    const general = { perJob: 150, maxHours: null, perHour: 90 };
    const own = { perJob: 900, maxHours: null, perHour: null };
    const none = { perJob: null, maxHours: null, perHour: null };
    const rates = {
      photo: general,
      categories: { wedding: { photo: own }, event: { photo: none } },
    };
    expect(rateFor(rates, 'wedding', 'photo')).toBe(own);
    expect(rateFor(rates, 'event', 'photo')).toBe(general);
    expect(rateFor(rates, 'other', 'photo')).toBe(general);
  });
});

it('counts the hours over midnight', () => {
  expect(
    hoursOf([{ startAt: '2027-06-12T22:00', endAt: '2027-06-13T01:30' }]),
  ).toBe(3.5);
});
