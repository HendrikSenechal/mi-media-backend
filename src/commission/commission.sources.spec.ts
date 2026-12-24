import { sourcesIn, withoutDates } from './commission.sources';

const message =
  'Dag! We trouwen op 12 juni\nin Gent, met zo’n 80 gasten. Foto (geen fotograaf-fan) graag.';
const texts = (quotes: { about: string; text: string }[]) =>
  sourcesIn(message, quotes).map((s) => [
    s.about,
    message.slice(s.start, s.end),
  ]);

describe('the passages a request was read from', () => {
  it('finds them despite other quotes, spaces and capitals', () => {
    expect(
      texts([
        { about: 'details', text: "met zo'n 80 gasten" },
        { about: 'date', text: 'op 12 juni in gent' },
      ]),
    ).toEqual([
      ['date', 'op 12 juni\nin Gent'],
      ['details', 'met zo’n 80 gasten'],
    ]);
  });

  it('looks up the parts of a shortened one near each other', () => {
    const long =
      'Jullie foto was mooi. Vanaf 18u receptie en 22u dj. Ik wil een foto van de speech, om 22u.';
    expect(
      sourcesIn(long, [
        { about: 'work', text: 'foto ... van de speech' },
        { about: 'date', text: 'Vanaf 18u … 22u' },
      ]).map((s) => [s.start, long.slice(s.start, s.end)]),
    ).toEqual([
      [22, 'Vanaf 18u'],
      [44, '22u'],
      [63, 'foto'],
      [68, 'van de speech'],
    ]);
  });

  it('leaves out what is not in there, overlaps or is part of a word', () => {
    expect(texts([{ about: 'budget', text: '500 euro' }])).toEqual([]);
    expect(texts([{ about: 'work', text: 'fotogr' }])).toEqual([]);
    expect(
      texts([
        { about: 'date', text: '12 juni' },
        { about: 'date', text: 'trouwen op 12 juni' },
        { about: 'odd', text: 'Foto (geen' },
      ]),
    ).toEqual([
      ['date', '12 juni'],
      ['details', 'Foto (geen'],
    ]);
  });
});

it('drops lines with only the date from the description', () => {
  expect(
    withoutDates(
      '25 jaar zaak\n17 april 2027 18u tot 23u\nzaterdag 17/04/2027 van 18:00 tot 23:00\n18u receptie, 22u dj',
    ),
  ).toBe('25 jaar zaak\n18u receptie, 22u dj');
  expect(withoutDates(null)).toBeNull();
});
