import {
  addDays,
  daysBetween,
  deliveryDay,
  hourlyFee,
  owedPerPerson,
  requestedPeriod,
  type OwedJob,
} from './commission.rules';

describe('days', () => {
  it('counts the days between two days, negative when later', () => {
    expect(daysBetween('2027-07-08', '2027-07-10')).toBe(2);
    expect(daysBetween('2027-07-10', '2027-07-08')).toBe(-2);
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2); // over summer time
  });

  it('adds days across months and years', () => {
    expect(addDays('2027-12-30', 3)).toBe('2028-01-02');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });
});

describe('hourlyFee', () => {
  it('adds up the hours of every day, past midnight too', () => {
    expect(
      hourlyFee(45, [
        { startAt: '2027-06-12T14:00', endAt: '2027-06-12T18:30' },
        { startAt: '2027-06-13T22:00', endAt: '2027-06-14T01:00' },
      ]),
    ).toBe(337.5);
  });

  it('rounds to cents, and is none without hours', () => {
    const periods = [
      { startAt: '2027-06-12T14:00', endAt: '2027-06-12T14:20' },
    ];
    expect(hourlyFee(40, periods)).toBe(13.2);
    expect(hourlyFee(40, [])).toBeNull();
  });
});

describe('deliveryDay', () => {
  it('counts the term from the last day', () => {
    expect(deliveryDay('2027-06-12T18:00', 3)).toBe('2027-06-15');
    expect(deliveryDay('2027-12-20T18:00', 21)).toBe('2028-01-10');
    expect(deliveryDay('2027-06-12T18:00', 0)).toBe('2027-06-12');
  });

  it('takes the day before for a job ending at midnight', () => {
    expect(deliveryDay('2027-06-13T00:00', 3)).toBe('2027-06-15');
    expect(deliveryDay('2027-06-13T03:00', 3)).toBe('2027-06-16');
  });
});

describe('owedPerPerson', () => {
  const lotte = { id: 4, name: 'Lotte', lastname: 'Peeters' };
  const jasper = { id: 5, name: 'Jasper', lastname: 'Claes' };
  const job = (fields: Partial<OwedJob>): OwedJob => ({
    assignmentId: 1,
    assignmentTitle: 'Ceremony',
    commissionId: 1,
    commissionTitle: 'Wedding',
    status: 'planned',
    fee: 100,
    travelFee: 0,
    lastEnd: null,
    employee: lotte,
    ...fields,
  });
  const now = '2027-06-20T12:00';

  it('adds up the open fees per person, and what is due of them', () => {
    const result = owedPerPerson(
      [
        // Done: its last day is over
        job({ assignmentId: 1, fee: 250.1, lastEnd: '2027-06-12T23:30' }),
        // Still to come
        job({ assignmentId: 2, fee: 200.2, lastEnd: '2027-07-01T18:00' }),
        // Delivered early counts as done
        job({
          assignmentId: 3,
          fee: 45,
          status: 'delivered',
          lastEnd: '2027-07-02T18:00',
          employee: jasper,
        }),
      ],
      now,
    );

    expect(result.open).toBe(495.3);
    expect(result.due).toBe(295.1);
    // The most due first
    expect(result.items.map((p) => p.employee.id)).toEqual([4, 5]);
    expect(result.items[0]).toMatchObject({ open: 450.3, due: 250.1 });
    expect(result.items[0].jobs.map((j) => [j.assignmentId, j.due])).toEqual([
      [1, true],
      [2, false],
    ]);
    expect(result.items[1]).toMatchObject({ open: 45, due: 45 });
  });

  it('counts a job ending right now as done, one without days as not yet', () => {
    const result = owedPerPerson(
      [
        job({ assignmentId: 1, lastEnd: now }),
        job({ assignmentId: 2, lastEnd: null }),
      ],
      now,
    );
    expect(result.items[0].jobs.map((j) => [j.assignmentId, j.due])).toEqual([
      [1, true],
      [2, false],
    ]);
    expect(result.due).toBe(100);
  });

  it('owes nothing without jobs', () => {
    expect(owedPerPerson([], now)).toEqual({ items: [], open: 0, due: 0 });
  });
});

describe('requestedPeriod', () => {
  it('keeps a day with a start and an end', () => {
    expect(
      requestedPeriod({ start: '2027-06-12T14:00', end: '2027-06-12T23:30' }),
    ).toEqual({ startAt: '2027-06-12T14:00', endAt: '2027-06-12T23:30' });
  });

  it('runs into the next night when the end is before the start', () => {
    expect(
      requestedPeriod({ start: '2027-06-12T23:00', end: '2027-06-12T03:00' }),
    ).toEqual({ startAt: '2027-06-12T23:00', endAt: '2027-06-13T03:00' });
  });

  it('takes four hours without an end, across midnight too', () => {
    expect(requestedPeriod({ start: '2027-12-31T22:00' })).toEqual({
      startAt: '2027-12-31T22:00',
      endAt: '2028-01-01T02:00',
    });
  });

  it('skips a day without a time', () => {
    expect(requestedPeriod({ start: '2027-06-12' })).toBeNull();
    expect(requestedPeriod({ start: 'volgende zaterdag' })).toBeNull();
    expect(requestedPeriod({ start: '2027-02-31T14:00' })).toBeNull();
    expect(requestedPeriod({ start: '2027-99-99T99:99' })).toBeNull();
  });
});
