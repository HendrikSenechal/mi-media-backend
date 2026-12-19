import { type Niche } from './context.constants';

/**
 * The fixed calendar: Belgian and Flemish holidays, days and seasons that a
 * photographer's social media can use. Worked out per year, so it never
 * needs updating (Easter and the days that hang on it included).
 */
export interface CalendarDay {
  key: string;
  date: string;
  title: string;
  summary: string;
  relevance: number;
  niches: Niche[];
  kind: 'holiday' | 'day' | 'season';
}

type DayRule = Omit<CalendarDay, 'date' | 'key'> & {
  key: string;
  on: (year: number) => Date;
};

const day = (year: number, month: number, date: number) =>
  new Date(Date.UTC(year, month - 1, date));
const addDays = (date: Date, days: number) =>
  new Date(date.getTime() + days * 86_400_000);
const iso = (date: Date) => date.toISOString().slice(0, 10);

// Easter Sunday (Gregorian, the anonymous algorithm)
function easter(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const date = ((h + l - 7 * m + 114) % 31) + 1;
  return day(year, month, date);
}

// The nth weekday (0 Sunday ... 6 Saturday) of a month
function nthWeekday(year: number, month: number, weekday: number, n: number) {
  const first = day(year, month, 1);
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  return addDays(first, offset + (n - 1) * 7);
}

const RULES: DayRule[] = [
  {
    key: 'new-year',
    on: (y) => day(y, 1, 1),
    title: 'Nieuwjaar',
    summary:
      'Nieuwjaarswensen en een terugblik op het voorbije jaar met de mooiste beelden.',
    relevance: 85,
    niches: ['general'],
    kind: 'holiday',
  },
  {
    key: 'valentine',
    on: (y) => day(y, 2, 14),
    title: 'Valentijn',
    summary:
      'Verliefde koppels: verlovings- en huwelijksbeelden, een actie voor koppelshoots.',
    relevance: 70,
    niches: ['wedding'],
    kind: 'day',
  },
  {
    key: 'carnival',
    on: (y) => addDays(easter(y), -49),
    title: 'Carnaval (Aalst en elders)',
    summary: 'Carnavalsweekend: sfeer, kostuums en feest in Vlaanderen.',
    relevance: 45,
    niches: ['event', 'nightlife'],
    kind: 'day',
  },
  {
    key: 'easter',
    on: (y) => easter(y),
    title: 'Pasen',
    summary:
      'Paasweekend en paasmaandag (feestdag): rustige week voor bedrijven, familiefeesten.',
    relevance: 35,
    niches: ['general'],
    kind: 'holiday',
  },
  {
    key: 'wedding-season',
    on: (y) => day(y, 5, 1),
    title: 'Start van het trouwseizoen',
    summary:
      'Mei tot september is het drukst voor huwelijken: koppels zoeken nu nog een fotograaf.',
    relevance: 65,
    niches: ['wedding'],
    kind: 'season',
  },
  {
    key: 'labour-day',
    on: (y) => day(y, 5, 1),
    title: 'Dag van de Arbeid',
    summary: 'Feestdag.',
    relevance: 15,
    niches: ['general'],
    kind: 'holiday',
  },
  {
    key: 'mothers-day',
    on: (y) => nthWeekday(y, 5, 0, 2),
    title: 'Moederdag',
    summary:
      'Tweede zondag van mei (Antwerpen: 15 augustus): familieportretten, bonnen.',
    relevance: 50,
    niches: ['general'],
    kind: 'day',
  },
  {
    key: 'ascension',
    on: (y) => addDays(easter(y), 39),
    title: 'Hemelvaart',
    summary: 'Feestdag en vaak een brugdag: lang weekend.',
    relevance: 20,
    niches: ['general'],
    kind: 'holiday',
  },
  {
    key: 'pentecost',
    on: (y) => addDays(easter(y), 49),
    title: 'Pinksteren',
    summary:
      'Pinksterweekend met pinkstermaandag (feestdag): vaak festivals en feesten.',
    relevance: 30,
    niches: ['event'],
    kind: 'holiday',
  },
  {
    key: 'festival-season',
    on: (y) => day(y, 6, 1),
    title: 'Start van het festivalseizoen',
    summary:
      'De zomer vol festivals en openluchtevents: aftermovies en sfeerbeelden.',
    relevance: 60,
    niches: ['nightlife', 'event'],
    kind: 'season',
  },
  {
    key: 'fathers-day',
    on: (y) => nthWeekday(y, 6, 0, 2),
    title: 'Vaderdag',
    summary: 'Tweede zondag van juni: familieportretten, bonnen.',
    relevance: 45,
    niches: ['general'],
    kind: 'day',
  },
  {
    key: 'flemish-day',
    on: (y) => day(y, 7, 11),
    title: 'Feest van de Vlaamse Gemeenschap',
    summary: '11 juli: Vlaamse feestdag, veel lokale feesten.',
    relevance: 50,
    niches: ['event'],
    kind: 'holiday',
  },
  // Ten days, ending on the fourth Sunday of July
  {
    key: 'gentse-feesten',
    on: (y) => addDays(nthWeekday(y, 7, 0, 4), -9),
    title: 'Gentse Feesten',
    summary:
      'Tien dagen feest in onze eigen stad: concerten, pleinen en nachtleven. Topmoment voor Gentse content.',
    relevance: 90,
    niches: ['event', 'nightlife'],
    kind: 'season',
  },
  {
    key: 'national-day',
    on: (y) => day(y, 7, 21),
    title: 'Nationale feestdag',
    summary: '21 juli: feestdag, vieringen en vuurwerk.',
    relevance: 45,
    niches: ['event'],
    kind: 'holiday',
  },
  {
    key: 'assumption',
    on: (y) => day(y, 8, 15),
    title: 'O.-L.-V.-Hemelvaart',
    summary: 'Feestdag (en Moederdag in Antwerpen).',
    relevance: 15,
    niches: ['general'],
    kind: 'holiday',
  },
  {
    key: 'photography-day',
    on: (y) => day(y, 8, 19),
    title: 'Wereldfotografiedag',
    summary:
      'De dag van de fotografie: achter de schermen, favoriete beelden, ons verhaal.',
    relevance: 75,
    niches: ['general'],
    kind: 'day',
  },
  {
    key: 'back-to-work',
    on: (y) => day(y, 9, 1),
    title: 'Start van het werkjaar',
    summary:
      'Scholen en bedrijven starten weer: teamfoto’s, bedrijfsportretten, events plannen.',
    relevance: 40,
    niches: ['corporate'],
    kind: 'season',
  },
  {
    key: 'halloween',
    on: (y) => day(y, 10, 31),
    title: 'Halloween',
    summary: 'Halloweenfeesten in clubs en bars.',
    relevance: 55,
    niches: ['nightlife'],
    kind: 'day',
  },
  {
    key: 'all-saints',
    on: (y) => day(y, 11, 1),
    title: 'Allerheiligen',
    summary: 'Feestdag (en herfstvakantie).',
    relevance: 15,
    niches: ['general'],
    kind: 'holiday',
  },
  {
    key: 'armistice',
    on: (y) => day(y, 11, 11),
    title: 'Wapenstilstand',
    summary: 'Feestdag.',
    relevance: 10,
    niches: ['general'],
    kind: 'holiday',
  },
  // The Friday after the fourth Thursday of November
  {
    key: 'black-friday',
    on: (y) => addDays(nthWeekday(y, 11, 4, 4), 1),
    title: 'Black Friday',
    summary:
      'Acties: een cadeaubon voor een shoot of een korting op een huwelijksreportage.',
    relevance: 45,
    niches: ['wedding', 'general'],
    kind: 'day',
  },
  {
    key: 'year-end-parties',
    on: (y) => day(y, 12, 1),
    title: 'Eindejaarsfeesten van bedrijven',
    summary:
      'December: personeels- en eindejaarsfeesten. Bedrijven boeken nu een fotograaf.',
    relevance: 70,
    niches: ['corporate', 'event'],
    kind: 'season',
  },
  {
    key: 'saint-nicholas',
    on: (y) => day(y, 12, 6),
    title: 'Sinterklaas',
    summary: 'Sinterklaasfeesten, ook op het werk.',
    relevance: 30,
    niches: ['corporate'],
    kind: 'day',
  },
  {
    key: 'christmas',
    on: (y) => day(y, 12, 25),
    title: 'Kerstmis',
    summary: 'Kerstwensen en sfeervolle eindejaarsbeelden.',
    relevance: 70,
    niches: ['general'],
    kind: 'holiday',
  },
  {
    key: 'new-years-eve',
    on: (y) => day(y, 12, 31),
    title: 'Oudejaarsavond',
    summary:
      'De grootste feestnacht van het jaar: clubs, feesten en aftermovies.',
    relevance: 85,
    niches: ['nightlife', 'event'],
    kind: 'day',
  },
];

/** The fixed calendar's days from `from` to `to` (both included, 2027-06-01). */
export function calendarDays(from: string, to: string): CalendarDay[] {
  const first = Number(from.slice(0, 4));
  const last = Number(to.slice(0, 4));
  const days: CalendarDay[] = [];
  for (let year = first; year <= last; year++) {
    for (const { on, key, ...rule } of RULES) {
      const date = iso(on(year));
      if (date >= from && date <= to) {
        days.push({ ...rule, key: `${key}-${year}`, date });
      }
    }
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}
