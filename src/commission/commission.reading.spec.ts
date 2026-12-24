import {
  askHours,
  gapsIn,
  placeIn,
  readPeriods,
  withPlace,
} from './commission.reading';

describe('the days a model gives', () => {
  it('keeps complete ones, also past midnight on the wrong date', () => {
    expect(
      readPeriods([
        { startAt: '2027-05-12T09:00', endAt: '2027-05-12T17:00' },
        { startAt: '2027-11-19T18:30', endAt: '2027-11-19T00:30' },
        { startAt: '2027-11-19T18:30', endAt: '2027-11-19T24:00' },
      ]),
    ).toEqual({
      periods: [
        { startAt: '2027-05-12T09:00', endAt: '2027-05-12T17:00' },
        { startAt: '2027-11-19T18:30', endAt: '2027-11-20T00:30' },
        { startAt: '2027-11-19T18:30', endAt: '2027-11-20T00:00' },
      ],
      guessed: false,
    });
  });

  it('keeps a day without hours, and says they are guessed', () => {
    expect(readPeriods([{ startAt: '2027-08-28', endAt: null }])).toEqual({
      periods: [{ startAt: '2027-08-28T10:00', endAt: '2027-08-28T18:00' }],
      guessed: true,
    });
    expect(readPeriods([{ startAt: '2027-08-28T14:00' }])).toEqual({
      periods: [{ startAt: '2027-08-28T14:00', endAt: '2027-08-28T18:00' }],
      guessed: true,
    });
  });

  it('leaves out what is no date', () => {
    expect(
      readPeriods([{ startAt: 'zaterdag', endAt: '' }, null, 'x']),
    ).toEqual({ periods: [], guessed: false });
    expect(readPeriods(undefined).periods).toEqual([]);
  });
});

describe('what a reading left out', () => {
  const day = [{ startAt: '2027-11-19T18:30', endAt: '2027-11-20T00:30' }];
  it('names jobs without days when the message has a date', () => {
    const read = {
      description: 'Gala',
      jobs: [
        { type: 'photo', periods: [] },
        { type: 'video', periods: day },
      ],
    };
    expect(gapsIn('op 19 november 2027', read, false)).toHaveLength(1);
    expect(gapsIn('on November 19', read, false)).toHaveLength(1);
    expect(gapsIn('op 19/11/2027', read, false)).toHaveLength(1);
    expect(gapsIn('op 19 november 2027', read, true)).toEqual([]);
    expect(gapsIn('ergens in de lente, 80 man', read, false)).toEqual([]);
  });
  it('wants a description', () => {
    expect(
      gapsIn('Komen jullie ook?', { description: null, jobs: [] }, false),
    ).toHaveLength(1);
  });
});

describe('a saved place in a text', () => {
  const places = [
    { name: 'Ladeuzeplein', city: 'Leuven' },
    { name: 'Club Volta', city: 'Gent' },
    { name: 'Club Volta Café', city: 'Gent' },
    { name: 'Gent', city: 'Gent' },
  ];
  it('finds whole names, the longest first', () => {
    expect(placeIn('van 15u op het Ladeuzeplein.', places)?.name).toBe(
      'Ladeuzeplein',
    );
    expect(placeIn('in club volta cafe', places)?.name).toBe('Club Volta Café');
    expect(placeIn('in Club Voltaire', places)).toBeNull();
    expect(placeIn('een feest in Gent', places)).toBeNull();
  });
});

it('puts a place that is not saved in the description, once', () => {
  const place = { name: 'Zaal De Linde', address: 'Markt 1, Eeklo' };
  expect(withPlace('60 gasten', place)).toBe(
    '60 gasten\nLocatie: Zaal De Linde, Markt 1, Eeklo',
  );
  expect(withPlace('In zaal De Linde', { ...place, address: null })).toBe(
    'In zaal De Linde',
  );
  expect(withPlace('60 gasten', { name: null, address: null })).toBe(
    '60 gasten',
  );
});

it('asks for the hours, once', () => {
  expect(askHours(null)).toBe('De juiste uren zijn nog niet gekend.');
  expect(askHours('Zaal en uren nog te vragen')).toBe(
    'Zaal en uren nog te vragen',
  );
});
