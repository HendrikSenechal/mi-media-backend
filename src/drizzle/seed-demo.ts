// Demo clients, website requests, locations, commissions and a team of
// accounts for the webapp (Klanten, Aanvragen, Commissies, Gebruikers):
// pnpm db:seed:demo:dev
//
// Only for a development database (its name must end in -dev). Run it again
// any time: it first removes the demo rows it made before (clients and
// locations whose notes start with DEMO_MARK, with their commissions;
// requests from @example.com addresses). The demo accounts are kept and
// reset, so their ids stay the same.
// The people and companies are made up; the addresses are real streets.
import 'reflect-metadata';
import * as argon2 from 'argon2';
import { and, eq, inArray, isNull, like, notInArray, or } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/mysql2';
import * as mysql from 'mysql2/promise';
import {
  assignment,
  assignmentPeriod,
  assignmentStep,
  client,
  commission,
  location,
  request,
  socialPost,
  user,
  type AssignmentStatus,
  type CommissionStatus,
  type RequestEventDay,
} from './schema';
import { Role } from '../common/enums';
import { ASSIGNMENT_STEPS } from '../commission/commission.dto';

const DEMO_MARK = 'Testdata.';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
const database = new URL(url).pathname.slice(1);
if (!database.endsWith('-dev')) {
  throw new Error(
    `Refusing to add demo data to "${database}": only a -dev database`,
  );
}

// A valid Belgian enterprise number from its first 8 digits
const enterprise = (first8: string) =>
  `${first8}${String(97 - (Number(first8) % 97)).padStart(2, '0')}`;

// "2026-10-31 14:05:00" in UTC, `days` ago at `hour`
const daysAgo = (days: number, hour = 10, minute = 0) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  date.setUTCHours(hour, minute, 0, 0);
  return date.toISOString().slice(0, 19).replace('T', ' ');
};

// "2027-05-14T15:00" as the form sends it, `days` from now
const inDays = (days: number, time: string) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.toISOString().slice(0, 10)}T${time}`;
};

// The team besides you: a manager, an employee and a client, so assigning
// jobs and who may do what can be tried out. All sign in with DEMO_PASSWORD (SEED_DEMO_PASSWORD in
// the env file overrides it). `types`: the kinds of work an employee does;
// staffed demo jobs go round the ones who do that kind.
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Demo-Snap-2026!';

type TeamSeed = {
  name: string;
  lastname: string;
  role: Role;
  active?: boolean;
  types?: ('photo' | 'video' | 'clips')[];
  // Their colour in the calendars, a hex code (none: one given automatically)
  colour?: string;
};

// Where the ones who do jobs leave from, and what they get per hour and per
// kilometre: for the route on a commission and the suggested fee
const HOMES: Record<
  string,
  [
    address: string,
    latitude: number,
    longitude: number,
    hourly: number,
    km: number,
  ]
> = {
  Mirco: [
    'Kortrijksesteenweg 300, 9830 Sint-Martens-Latem',
    51.017,
    3.64,
    50,
    0.44,
  ],
  Arjen: ['Vlaanderenstraat 12, 9000 Gent', 51.0517, 3.729, 40, 0.44],
  Julie: ['Coupure Links 120, 9000 Gent', 51.0489, 3.7134, 40, 0.44],
  // You, when your own account has no address yet
  me: ['Sint-Pietersnieuwstraat 33, 9000 Gent', 51.0447, 3.7266, 45, 0.44],
};

const TEAM: TeamSeed[] = [
  {
    name: 'Mirco',
    lastname: 'Buyls',
    role: Role.MANAGER,
    colour: '#0b8043',
    types: ['photo', 'video'],
  },
  {
    name: 'Arjen',
    lastname: 'Deforche',
    role: Role.EMPLOYEE,
    colour: '#039be5',
    types: ['photo', 'video', 'clips'],
  },
  {
    name: 'Julie',
    lastname: 'Pierens',
    role: Role.EMPLOYEE,
    colour: '#d81b60',
    types: ['photo'],
  },
  { name: 'Maarten', lastname: 'Boucquez', role: Role.CLIENT },
];

// "Van Damme" -> "vandamme": charlotte.peeters@example.com
const teamEmail = (person: TeamSeed) =>
  `${person.name}.${person.lastname}@example.com`
    .toLowerCase()
    .replace(/\s+/g, '');

type ClientSeed = typeof client.$inferInsert & { key: string };

const CLIENTS: ClientSeed[] = [
  {
    key: 'kaai',
    type: 'company',
    name: 'Brouwerij De Kaai',
    contactName: 'Pieter Verbeke',
    email: 'events@brouwerijdekaai.example.com',
    telephone: '+3292251234',
    street: 'Graslei',
    houseNumber: '7',
    postalCode: '9000',
    city: 'Gent',
    latitude: 51.054394,
    longitude: 3.720648,
    website: 'https://brouwerijdekaai.example.com',
    enterpriseNumber: enterprise('07123456'),
    notes: 'Jaarlijks personeelsfeest in december en een zomerevent in juni.',
  },
  {
    key: 'leiezicht',
    type: 'company',
    name: 'Congrescentrum Leiezicht',
    contactName: 'An De Smet',
    email: 'an.desmet@leiezicht.example.com',
    telephone: '+3256203040',
    street: 'Groeningekaai',
    houseNumber: '12',
    postalCode: '8500',
    city: 'Kortrijk',
    latitude: 50.830512,
    longitude: 3.266842,
    website: 'https://leiezicht.example.com',
    enterpriseNumber: enterprise('08234567'),
    notes:
      'Vaste partner voor congressen. Facturatie via de boekhouding (finance@...).',
  },
  {
    key: 'noord',
    type: 'company',
    name: 'Studio Noord Events',
    contactName: 'Jonas Peeters',
    email: 'jonas@studionoord.example.com',
    telephone: '+3232345678',
    street: 'Londenstraat',
    houseNumber: '35',
    postalCode: '2000',
    city: 'Antwerpen',
    latitude: 51.229714,
    longitude: 4.409238,
    website: 'https://studionoord.example.com',
    enterpriseNumber: enterprise('06345678'),
    notes: null,
  },
  {
    key: 'arkadia',
    type: 'company',
    name: 'Hotel Arkadia',
    contactName: 'Marie Vandamme',
    email: 'sales@hotelarkadia.example.com',
    telephone: '+3250441122',
    street: 'Langestraat',
    houseNumber: '90',
    postalCode: '8000',
    city: 'Brugge',
    latitude: 51.209872,
    longitude: 3.236912,
    website: null,
    enterpriseNumber: enterprise('04456789'),
    notes: null,
  },
  {
    key: 'techwave',
    type: 'company',
    name: 'Techwave',
    contactName: 'Sofie Janssens',
    email: 'sofie.janssens@techwave.example.com',
    telephone: '+32478112233',
    street: 'Bondgenotenlaan',
    houseNumber: '120',
    postalCode: '3000',
    city: 'Leuven',
    latitude: 50.881132,
    longitude: 4.708105,
    website: 'https://techwave.example.com',
    enterpriseNumber: enterprise('07567890'),
    notes: 'Productlancering voorjaar, vraagt ook een aftermovie.',
  },
  {
    key: 'maes',
    type: 'private',
    name: 'Lotte & Pieter Maes',
    email: 'lotte.maes@example.com',
    telephone: '+32476554433',
    street: 'Kerkstraat',
    houseNumber: '14',
    postalCode: '9300',
    city: 'Aalst',
    latitude: 50.935902,
    longitude: 4.039601,
    notes: 'Huwelijk volgend jaar, ceremonie en trouwfeest.',
  },
  {
    key: 'claes',
    type: 'private',
    name: 'Sara Claes',
    email: 'sara.claes@example.com',
    telephone: '+32495667788',
    street: 'Brusselsestraat',
    houseNumber: '3',
    postalCode: '9200',
    city: 'Dendermonde',
    latitude: 51.027342,
    longitude: 4.101583,
    isActive: 0,
    notes: 'Fotoshoot in 2025, geen nieuwe opdrachten gepland.',
  },
  {
    key: 'volta',
    type: 'company',
    name: 'Club Volta',
    contactName: 'Milan Dewulf',
    email: 'booking@clubvolta.example.com',
    // No address chosen from the lookup yet: no map
    city: 'Gent',
    enterpriseNumber: enterprise('08678901'),
    notes: 'Nightlife: maandelijkse clubnachten.',
  },
];

type RequestSeed = Omit<typeof request.$inferInsert, 'clientId'> & {
  client?: string;
  // Named, to convert it into a commission below
  key?: string;
};

const vat = (number: string) => `BE${number}`;
const ofClient = (key: string) => CLIENTS.find((c) => c.key === key)!;

const day = (offset: number, start: string, end: string): RequestEventDay => ({
  start: inDays(offset, start),
  end: inDays(offset, end),
});

const REQUESTS: RequestSeed[] = [
  {
    client: 'kaai',
    linkedBy: 'vat',
    type: 'booking',
    status: 'new',
    firstName: 'Pieter',
    surname: 'Verbeke',
    email: 'pieter@example.com',
    phone: '+32 9 225 12 34',
    message:
      'Dag Mirco, ons personeelsfeest valt dit jaar op een vrijdag. Kan je de hele avond fotograferen, met een paar groepsfoto’s aan het begin?',
    companyName: 'Brouwerij De Kaai',
    vatNumber: `BE ${ofClient('kaai').enterpriseNumber!.replace(/(\d{4})(\d{3})(\d{3})/, '$1.$2.$3')}`,
    vatNormalized: vat(ofClient('kaai').enterpriseNumber!),
    billingAddress: 'Graslei 7, 9000 Gent',
    location: 'Graslei 7, Gent',
    eventDays: [day(40, '19:00', '01:00')],
    page: '/nl/foto/event',
    language: 'nl',
    createdAt: daysAgo(1, 8, 42),
  },
  {
    client: 'kaai',
    linkedBy: 'vat',
    type: 'question',
    status: 'handled',
    firstName: 'Pieter',
    surname: 'Verbeke',
    email: 'pieter@example.com',
    message: 'Hebben jullie ook een fotobooth die we kunnen huren?',
    companyName: 'Brouwerij De Kaai',
    vatNumber: vat(ofClient('kaai').enterpriseNumber!),
    vatNormalized: vat(ofClient('kaai').enterpriseNumber!),
    page: '/nl/contact',
    language: 'nl',
    createdAt: daysAgo(48, 13, 5),
  },
  {
    key: 'leiezicht-congres',
    client: 'leiezicht',
    linkedBy: 'vat',
    type: 'booking',
    status: 'new',
    firstName: 'An',
    surname: 'De Smet',
    email: 'an.desmet@example.com',
    phone: '+32 56 20 30 40',
    message:
      'Voor ons tweedaags congres zoeken we een fotograaf voor sprekers, zalen en netwerkmomenten. Graag een offerte voor beide dagen.',
    companyName: 'Congrescentrum Leiezicht',
    vatNumber: vat(ofClient('leiezicht').enterpriseNumber!),
    vatNormalized: vat(ofClient('leiezicht').enterpriseNumber!),
    billingAddress: 'Groeningekaai 12, 8500 Kortrijk',
    location: 'Groeningekaai 12, Kortrijk',
    eventDays: [day(55, '08:30', '17:30'), day(56, '08:30', '16:00')],
    page: '/nl/foto/event',
    language: 'nl',
    createdAt: daysAgo(2, 15, 18),
  },
  {
    client: 'noord',
    linkedBy: 'email',
    type: 'booking',
    status: 'handled',
    firstName: 'Jonas',
    surname: 'Peeters',
    email: 'jonas@studionoord.example.com',
    message:
      'We organiseren een productlancering voor een klant in Antwerpen. Foto en een korte aftermovie, is dat mogelijk?',
    location: 'Londenstraat 35, Antwerpen',
    eventDays: [day(21, '18:00', '23:00')],
    page: '/en/foto/event',
    language: 'en',
    createdAt: daysAgo(12, 9, 30),
  },
  {
    client: 'arkadia',
    linkedBy: 'manual',
    type: 'question',
    status: 'handled',
    firstName: 'Marie',
    surname: 'Vandamme',
    email: 'marie.vandamme@example.com',
    message:
      'Wij zoeken een fotograaf voor nieuwe sfeerbeelden van ons hotel en restaurant. Werken jullie ook in Brugge?',
    page: '/nl/contact',
    language: 'nl',
    createdAt: daysAgo(30, 11, 0),
  },
  {
    client: 'techwave',
    linkedBy: 'vat',
    type: 'booking',
    status: 'new',
    firstName: 'Sofie',
    surname: 'Janssens',
    email: 'sofie@example.com',
    phone: '+32 478 11 22 33',
    message:
      'Lancering van ons nieuwe platform met 150 gasten. Graag foto’s van de keynote, de demo’s en de receptie.',
    companyName: 'Techwave',
    vatNumber: vat(ofClient('techwave').enterpriseNumber!),
    vatNormalized: vat(ofClient('techwave').enterpriseNumber!),
    billingAddress: 'Bondgenotenlaan 120, 3000 Leuven',
    location: 'Ladeuzeplein, Leuven',
    eventDays: [day(70, '14:00', '22:00')],
    page: '/nl/foto/event',
    language: 'nl',
    createdAt: daysAgo(0, 7, 55),
  },
  {
    key: 'maes-huwelijk',
    client: 'maes',
    linkedBy: 'email',
    type: 'booking',
    status: 'new',
    firstName: 'Lotte',
    surname: 'Maes',
    email: 'lotte.maes@example.com',
    phone: '+32 476 55 44 33',
    message:
      'Wij trouwen volgend jaar en zoeken een fotograaf voor de ceremonie en het feest. Hebben jullie nog plaats op deze datum?',
    location: 'Kasteel van Laarne',
    eventDays: [day(240, '13:00', '23:59')],
    page: '/nl/foto/wedding',
    language: 'nl',
    createdAt: daysAgo(3, 20, 12),
  },
  {
    client: 'maes',
    linkedBy: 'email',
    type: 'question',
    status: 'handled',
    firstName: 'Lotte',
    surname: 'Maes',
    email: 'lotte.maes@example.com',
    message:
      'Kunnen we ook een kennismakingsgesprek plannen voor we vastleggen?',
    page: '/nl/foto/wedding',
    language: 'nl',
    createdAt: daysAgo(20, 19, 40),
  },
  {
    client: 'volta',
    linkedBy: 'vat',
    type: 'booking',
    status: 'new',
    firstName: 'Milan',
    surname: 'Dewulf',
    email: 'milan@example.com',
    message:
      'Clubnacht met een internationale dj. Foto’s van de dansvloer en de line-up, van 23u tot 3u.',
    companyName: 'Club Volta',
    vatNumber: vat(ofClient('volta').enterpriseNumber!),
    vatNormalized: vat(ofClient('volta').enterpriseNumber!),
    location: 'Gent',
    eventDays: [day(9, '23:00', '03:00')],
    page: '/nl/foto/nightlife',
    language: 'nl',
    createdAt: daysAgo(5, 16, 25),
  },
  // No client yet: "Klant aanmaken" or link one by hand
  {
    type: 'booking',
    status: 'new',
    firstName: 'Ruben',
    surname: 'Vermeulen',
    email: 'ruben.vermeulen@example.com',
    phone: '+32 470 98 76 54',
    message:
      'Ons bedrijf viert 25 jaar en we zoeken een fotograaf voor de jubileumavond. Ongeveer 200 gasten.',
    companyName: 'Vermeulen Bouw',
    vatNumber: `BE ${enterprise('04789012').replace(/(\d{4})(\d{3})(\d{3})/, '$1.$2.$3')}`,
    vatNormalized: vat(enterprise('04789012')),
    billingAddress: 'Industrieweg 25, 9032 Gent',
    location: 'Gent',
    eventDays: [day(90, '18:30', '00:30')],
    page: '/nl/foto/event',
    language: 'nl',
    createdAt: daysAgo(0, 9, 10),
  },
  {
    type: 'question',
    status: 'new',
    firstName: 'Emma',
    surname: 'Wouters',
    email: 'emma.wouters@example.com',
    message:
      'Wat kost een fotoshoot van een uur voor een portret van ons gezin?',
    page: '/nl/contact',
    language: 'nl',
    createdAt: daysAgo(1, 18, 2),
  },
  {
    type: 'booking',
    status: 'new',
    firstName: 'Liam',
    surname: 'Jacobs',
    email: 'liam.jacobs@example.com',
    phone: '+32 499 12 12 12',
    message:
      'We are getting married in Ghent next summer and would love to have you as our photographer.',
    location: 'Sint-Pietersabdij, Gent',
    eventDays: [day(280, '11:00', '23:00')],
    page: '/en/foto/wedding',
    language: 'en',
    createdAt: daysAgo(4, 21, 33),
  },
  {
    type: 'question',
    status: 'handled',
    firstName: 'Nina',
    surname: 'Aerts',
    email: 'nina.aerts@example.com',
    message: 'Kunnen jullie ook bij een festival de backstage fotograferen?',
    page: '/nl/foto/nightlife',
    language: 'nl',
    createdAt: daysAgo(35, 10, 15),
  },
];

const LOCATIONS = [
  {
    key: 'laarne',
    name: 'Kasteel van Laarne',
    street: 'Eekhoekstraat',
    houseNumber: '7',
    postalCode: '9270',
    city: 'Laarne',
    latitude: 51.029862,
    longitude: 3.854118,
    notes: 'Parking achter het kasteel. Laadkade via de zij-ingang.',
  },
  {
    key: 'stadhuis',
    name: 'Stadhuis Aalst',
    street: 'Grote Markt',
    houseNumber: '3',
    postalCode: '9300',
    city: 'Aalst',
    latitude: 50.938051,
    longitude: 4.038912,
    notes: 'Trouwzaal op de eerste verdieping.',
  },
  {
    key: 'leiezicht',
    name: 'Congrescentrum Leiezicht',
    street: 'Groeningekaai',
    houseNumber: '12',
    postalCode: '8500',
    city: 'Kortrijk',
    latitude: 50.830512,
    longitude: 3.266842,
    notes: 'Badges ophalen aan het onthaal.',
  },
  {
    key: 'volta',
    name: 'Club Volta',
    street: 'Overpoortstraat',
    houseNumber: '40',
    postalCode: '9000',
    city: 'Gent',
    latitude: 51.042372,
    longitude: 3.726418,
    notes: 'Binnen via de artiesteningang, achterkant.',
  },
  {
    key: 'ladeuze',
    name: 'Ladeuzeplein',
    postalCode: '3000',
    city: 'Leuven',
    latitude: 50.878832,
    longitude: 4.704071,
    notes: null,
  },
];

// A local date and time `days` from now: "2027-06-12 14:00:00"
const at = (days: number, time: string) =>
  `${inDays(days, time).replace('T', ' ')}:00`;

// An assignment's track and trace: planned before the shoot, shot when it was
// over, and each later step a day further (yesterday at the latest)
const stepsUpTo = (a: AssignmentSeed) => {
  const [startDay] = a.periods[0].start;
  const end = a.periods[a.periods.length - 1].end;
  const planned = {
    step: 'planned' as AssignmentStatus,
    reachedAt: at(Math.min(-1, startDay - 10), '09:00'),
  };
  if (a.status === 'cancelled') {
    return [planned, { step: a.status, reachedAt: at(-1, '15:00') }];
  }
  const steps = ASSIGNMENT_STEPS[a.type];
  return steps.slice(0, steps.indexOf(a.status) + 1).map((step, i) => {
    if (i === 0) return planned;
    if (step === 'shot') return { step, reachedAt: at(...end) };
    return {
      step,
      reachedAt: at(Math.min(end[0] + i - 1, -1), `${11 + i}:00`),
    };
  });
};

type PeriodSeed = {
  start: [number, string];
  end: [number, string];
};
type AssignmentSeed = {
  type: 'photo' | 'video' | 'clips';
  title: string;
  description?: string;
  status: AssignmentStatus;
  // Done by the next one in line for this kind of work, or nobody yet
  staffed?: boolean;
  // Or by this team member (first name), e.g. for a double booking; 'me'
  // for you (the administrator)
  employee?: string;
  amount?: number;
  // What they get for it, and its delivery: `days` from now
  fee?: number;
  // Mileage allowance, apart from the fee
  travelFee?: number;
  deliveryDue?: number;
  periods: PeriodSeed[];
};
type CommissionSeed = {
  client: string;
  request?: string;
  location?: string;
  title: string;
  description?: string;
  category: 'corporate' | 'event' | 'wedding' | 'nightlife' | 'other';
  status: CommissionStatus;
  assignments: AssignmentSeed[];
};

const COMMISSIONS: CommissionSeed[] = [
  {
    client: 'leiezicht',
    location: 'leiezicht',
    request: 'leiezicht-congres',
    title: 'Tweedaags congres Leiezicht',
    description:
      'Sprekers, zalen en netwerkmomenten op beide dagen. Foto’s binnen 48 uur na elke dag.',
    category: 'event',
    status: 'confirmed',
    assignments: [
      {
        type: 'photo',
        title: 'Foto’s congres',
        description:
          'Sprekers op het podium, de zalen en de netwerkmomenten tijdens de pauzes, op beide dagen. Sponsorstanden en het logo op de achterwand mee in beeld. Selectie van 150 foto’s per dag, binnen 48 uur.',
        status: 'planned',
        staffed: true,
        amount: 1950,
        periods: [
          {
            start: [55, '08:30'],
            end: [55, '17:30'],
          },
          {
            start: [56, '08:30'],
            end: [56, '16:00'],
          },
        ],
      },
      {
        type: 'video',
        title: 'Aftermovie',
        description:
          'Aftermovie van twee minuten met sfeer, publiek en korte interviews met drie sprekers (afgesproken via de organisatie). Ook een verticale versie van 30 seconden voor sociale media.',
        status: 'planned',
        amount: 900,
        periods: [{ start: [55, '08:30'], end: [55, '17:30'] }],
      },
    ],
  },
  {
    client: 'maes',
    location: 'laarne',
    request: 'maes-huwelijk',
    title: 'Huwelijk Lotte & Pieter',
    description:
      'Verlovingsshoot in het voorjaar, daarna de volledige trouwdag.',
    category: 'wedding',
    status: 'offer',
    assignments: [
      {
        type: 'photo',
        title: 'Verlovingsshoot',
        description:
          'Ontspannen shoot van een uur in de kasteeltuin, tijdens het gouden uur. Outfits en een paar plekken overlopen we vooraf met het koppel. Een twintigtal bewerkte foto’s.',
        status: 'planned',
        staffed: true,
        amount: 450,
        periods: [
          {
            start: [150, '16:00'],
            end: [150, '18:00'],
          },
        ],
      },
      {
        type: 'photo',
        title: 'Trouwdag',
        description:
          'Van de voorbereiding bij de bruid tot de openingsdans: ceremonie, groepsfoto’s, receptie en diner. De groepslijst krijgen we een week vooraf. Volledige reportage binnen vier weken.',
        status: 'planned',
        staffed: true,
        amount: 2200,
        periods: [
          {
            start: [240, '10:30'],
            end: [240, '11:30'],
          },
          {
            start: [240, '13:00'],
            end: [241, '00:30'],
          },
        ],
      },
      {
        type: 'clips',
        title: 'Clips voor sociale media',
        description:
          'Drie korte verticale clips (15 tot 30 seconden) van de trouwdag voor Instagram en TikTok: de ceremonie, de receptie en het feest. Muziek kiezen we samen met het koppel.',
        status: 'planned',
        amount: 550,
        periods: [{ start: [240, '13:00'], end: [240, '19:00'] }],
      },
    ],
  },
  {
    client: 'volta',
    location: 'volta',
    title: 'Clubnachten Volta',
    description:
      'Maandelijkse clubnacht: sfeer, line-up en dansvloer. Selectie van 40 foto’s de dag erna.',
    category: 'nightlife',
    status: 'confirmed',
    assignments: [
      {
        type: 'photo',
        title: 'Clubnacht oktober',
        description:
          'Sfeer op de dansvloer, de dj’s en het publiek, van de deuren open tot de piek van de avond. Selectie van 40 foto’s, de dag erna geleverd voor de socials van de club.',
        status: 'delivered',
        staffed: true,
        amount: 350,
        periods: [{ start: [-25, '23:00'], end: [-24, '03:00'] }],
      },
      {
        type: 'photo',
        title: 'Clubnacht november',
        description:
          'Clubnacht van november: zelfde aanpak als oktober, met extra aandacht voor de nieuwe lichtshow. Selectie van 40 foto’s de dag erna.',
        status: 'planned',
        staffed: true,
        amount: 350,
        periods: [{ start: [9, '23:00'], end: [10, '03:00'] }],
      },
      {
        type: 'video',
        title: 'Clubnacht met internationale dj',
        description:
          'Langere set met een internationale dj: foto’s van de set en het publiek, plus een aftermovie van een minuut. Toegang tot de dj-booth afgesproken met de promotor.',
        status: 'planned',
        amount: 550,
        periods: [{ start: [37, '22:00'], end: [38, '04:00'] }],
      },
    ],
  },
  {
    client: 'techwave',
    location: 'ladeuze',
    title: 'Lancering Techwave',
    description:
      'Keynote, demo’s en receptie. Offerte verstuurd, nog geen antwoord.',
    category: 'corporate',
    status: 'offer',
    assignments: [
      {
        type: 'photo',
        title: 'Productlancering',
        description:
          'Onthulling van het nieuwe product: de presentatie, de demo’s aan de stands en de gasten. Foto’s ook bruikbaar voor het persbericht, dus een paar strakke productbeelden in de zaal.',
        status: 'planned',
        amount: 1450,
        periods: [{ start: [70, '14:00'], end: [70, '22:00'] }],
      },
    ],
  },
];

// Around this month, for the calendar: one of each kind of commission, over
// a few photographers. Arjen is booked twice on day 4 (a double booking)
// and the De Kaai party is late with its delivery.
COMMISSIONS.push(
  {
    client: 'kaai',
    title: 'Kerstfeest personeel Brouwerij De Kaai',
    category: 'corporate',
    status: 'confirmed',
    assignments: [
      {
        type: 'photo',
        title: 'Foto’s personeelsfeest',
        description:
          'Personeelsfeest in de brouwzaal: aankomst, toespraak van de zaakvoerder, diner en feest. Spontane beelden en groepjes collega’s, geen poses. Online galerij voor het personeel.',
        status: 'edited',
        employee: 'Arjen',
        amount: 640,
        fee: 220,
        deliveryDue: -1,
        periods: [{ start: [-4, '19:00'], end: [-3, '01:00'] }],
      },
    ],
  },
  {
    client: 'noord',
    title: 'Kerstmarkt Studio Noord',
    category: 'event',
    status: 'confirmed',
    assignments: [
      {
        type: 'photo',
        title: 'Sfeerbeelden kerstmarkt',
        description:
          'Sfeerbeelden van de kerstmarkt: kraampjes, verlichting, bezoekers en details. Liefst bij valavond voor de lichtjes. Selectie voor de website en de nieuwsbrief.',
        status: 'planned',
        employee: 'Arjen',
        amount: 560,
        fee: 180,
        deliveryDue: 7,
        periods: [{ start: [4, '16:00'], end: [4, '22:00'] }],
      },
      {
        type: 'clips',
        title: 'Reels voor sociale media',
        description:
          'Vier korte verticale reels van de kerstmarkt voor Instagram, met de kraampjes en de sfeer bij valavond. Ondertitels en het logo van Studio Noord erop.',
        status: 'planned',
        employee: 'Arjen',
        amount: 480,
        fee: 140,
        periods: [{ start: [4, '17:00'], end: [4, '20:00'] }],
      },
    ],
  },
  {
    client: 'arkadia',
    title: 'Huwelijk Emma & Louis in Hotel Arkadia',
    category: 'wedding',
    status: 'confirmed',
    assignments: [
      {
        type: 'photo',
        title: 'Trouwdag',
        description:
          'Volledige trouwdag in Hotel Arkadia: voorbereiding, ceremonie in de tuin, groepsfoto’s, diner en feest tot na de openingsdans. Groepslijst en timing volgen van de weddingplanner.',
        status: 'planned',
        employee: 'Mirco',
        amount: 1100,
        fee: 450,
        deliveryDue: 34,
        periods: [{ start: [6, '11:00'], end: [6, '23:30'] }],
      },
    ],
  },
  {
    client: 'volta',
    location: 'volta',
    title: 'Oudejaarsnacht Club Volta',
    category: 'nightlife',
    status: 'confirmed',
    assignments: [
      {
        type: 'photo',
        title: 'Aftellen en dansvloer',
        description:
          'Oudejaarsnacht in Club Volta: het aftellen, de confetti om middernacht en de dansvloer erna. Snelle selectie van 30 foto’s op nieuwjaarsdag voor de socials.',
        status: 'planned',
        employee: 'Arjen',
        amount: 720,
        fee: 260,
        periods: [{ start: [13, '22:00'], end: [14, '04:00'] }],
      },
    ],
  },
  {
    client: 'leiezicht',
    title: 'Bedrijfsportretten Leiezicht',
    category: 'other',
    status: 'confirmed',
    assignments: [
      {
        type: 'photo',
        title: 'Portretten directie',
        description:
          'Portretten van de vier directieleden voor de website en het jaarverslag: in hun kantoor en tegen een neutrale achtergrond. Kleding en achtergrond vooraf afgestemd.',
        status: 'planned',
        employee: 'Arjen',
        amount: 500,
        fee: 150,
        periods: [{ start: [4, '14:00'], end: [4, '18:00'] }],
      },
    ],
  },
);

// Commissions in every state the calendar shows apart: new (no offer sent
// yet), an offer that was declined, and one that was cancelled
COMMISSIONS.push(
  {
    client: 'claes',
    title: 'Babyborrel familie Claes',
    description: 'Testdata. Nog geen offerte verstuurd.',
    category: 'event',
    status: 'new',
    assignments: [
      {
        type: 'photo',
        title: 'Sfeerbeelden babyborrel',
        description:
          'Sfeerbeelden van de babyborrel thuis: de baby, de familie, de versiering en de cadeautjes. Rustig en zonder flits. Online galerij voor de familie.',
        status: 'planned',
        amount: 380,
        periods: [{ start: [9, '14:00'], end: [9, '18:00'] }],
      },
    ],
  },
  {
    client: 'techwave',
    title: 'Teamfoto’s Techwave',
    description: 'Testdata. Nog geen offerte verstuurd.',
    category: 'corporate',
    status: 'new',
    assignments: [
      {
        type: 'photo',
        title: 'Teamfoto’s op kantoor',
        description:
          'Teamfoto’s op kantoor: één groepsfoto van het hele team en per afdeling, plus losse portretten in dezelfde stijl. Iedereen in de huisstijlkleuren.',
        status: 'planned',
        employee: 'Arjen',
        amount: 650,
        fee: 220,
        periods: [{ start: [11, '09:30'], end: [11, '12:30'] }],
      },
    ],
  },
  {
    client: 'maes',
    title: 'Verjaardagsfeest Maes',
    description: 'Testdata. De klant koos een andere fotograaf.',
    category: 'event',
    status: 'declined',
    assignments: [
      {
        type: 'photo',
        title: 'Feestavond',
        description:
          'Feestavond voor de vijftigste verjaardag: aankomst van de gasten, de speeches, de taart en het feest. Spontane beelden, geen geposeerde reportage.',
        status: 'planned',
        amount: 450,
        periods: [{ start: [5, '19:00'], end: [5, '23:30'] }],
      },
    ],
  },
  {
    client: 'kaai',
    title: 'Nieuwjaarsreceptie Brouwerij De Kaai',
    description: 'Testdata. Geannuleerd door de klant.',
    category: 'corporate',
    status: 'cancelled',
    assignments: [
      {
        type: 'photo',
        title: 'Receptie',
        description:
          'Nieuwjaarsreceptie in de brouwerij: de toespraak, het klinken en de gasten. Selectie voor LinkedIn en de nieuwsbrief, binnen twee dagen.',
        status: 'cancelled',
        employee: 'Mirco',
        amount: 520,
        fee: 180,
        periods: [{ start: [8, '18:00'], end: [8, '21:00'] }],
      },
    ],
  },
);

// Your own work as a photographer: one done, one in production, coming
// ones (one still an offer), for Mijn opdrachten and the calendars
COMMISSIONS.push(
  {
    client: 'techwave',
    title: 'Productfoto’s Techwave',
    description: 'Testdata. Nieuwe lijn hardware voor de webshop.',
    category: 'corporate',
    status: 'delivered',
    assignments: [
      {
        type: 'photo',
        title: 'Packshots in de studio',
        description:
          'Packshots in de studio van de nieuwe hardwarelijn: vrijstaand op wit voor de webshop en een paar sfeerbeelden met attributen. Twaalf producten, telkens vier hoeken.',
        status: 'delivered',
        employee: 'me',
        amount: 690,
        periods: [{ start: [-24, '09:00'], end: [-24, '15:00'] }],
      },
    ],
  },
  {
    client: 'kaai',
    title: 'Concertavond Brouwerij De Kaai',
    description: 'Testdata. Live band in de brouwzaal.',
    category: 'nightlife',
    status: 'confirmed',
    assignments: [
      {
        type: 'photo',
        title: 'Concert en publiek',
        description:
          'Live band in de brouwzaal: de muzikanten op het podium en het publiek. Weinig licht, dus zonder flits en met lichtsterke lenzen. Selectie van 50 foto’s.',
        status: 'edited',
        employee: 'me',
        amount: 480,
        deliveryDue: 4,
        periods: [{ start: [-5, '20:00'], end: [-4, '00:30'] }],
      },
    ],
  },
  {
    client: 'leiezicht',
    location: 'leiezicht',
    title: 'Nieuwjaarsdrink Leiezicht',
    description: 'Testdata.',
    category: 'event',
    status: 'confirmed',
    assignments: [
      {
        type: 'photo',
        title: 'Sfeerbeelden receptie',
        description:
          'Sfeerbeelden van de nieuwjaarsdrink: de gasten, de toespraak en de details van de receptie. Selectie voor de website en de nieuwsbrief.',
        status: 'planned',
        employee: 'me',
        amount: 520,
        deliveryDue: 22,
        periods: [{ start: [18, '17:30'], end: [18, '21:30'] }],
      },
      {
        type: 'clips',
        title: 'Korte clips voor LinkedIn',
        description:
          'Drie korte clips voor LinkedIn: de toespraak van de CEO, de sfeer en een paar korte reacties van gasten. Liggend formaat met ondertitels.',
        status: 'planned',
        employee: 'Arjen',
        amount: 300,
        fee: 120,
        periods: [{ start: [18, '17:30'], end: [18, '20:00'] }],
      },
    ],
  },
  {
    client: 'techwave',
    location: 'volta',
    title: 'Productlancering Techwave',
    description: 'Testdata. Het hele team op één avond: foto, video en clips.',
    category: 'event',
    status: 'confirmed',
    assignments: [
      {
        type: 'photo',
        title: "Foto's van de presentatie",
        description:
          'De presentatie op het podium, de demo’s en de gasten. Ook een paar beelden van het product zelf voor het persbericht.',
        status: 'planned',
        employee: 'me',
        amount: 640,
        deliveryDue: 7,
        periods: [{ start: [25, '18:00'], end: [25, '22:00'] }],
      },
      {
        type: 'video',
        title: 'Aftermovie',
        description:
          'Aftermovie van twee minuten van de hele avond: de presentatie, de demo’s en de sfeer, met korte quotes van de sprekers. Ook een versie van 30 seconden.',
        status: 'planned',
        employee: 'Mirco',
        amount: 950,
        fee: 380,
        travelFee: 7.3,
        deliveryDue: 14,
        periods: [{ start: [25, '17:30'], end: [25, '22:30'] }],
      },
      {
        type: 'clips',
        title: 'Clips voor sociale media',
        description:
          'Vier verticale clips voor Instagram en LinkedIn: de onthulling, een demo, de sfeer en een korte quote van de CEO. Binnen drie dagen.',
        status: 'planned',
        employee: 'Arjen',
        amount: 360,
        fee: 140,
        travelFee: 3.43,
        periods: [{ start: [25, '18:30'], end: [25, '21:00'] }],
      },
      {
        type: 'photo',
        title: 'Portretten van de sprekers',
        description:
          'Portretten van de sprekers voor of na hun sessie, tegen de achterwand met het logo. Elk een paar varianten voor de website en de nieuwsbrief.',
        status: 'planned',
        employee: 'Julie',
        amount: 280,
        fee: 160,
        travelFee: 3.61,
        periods: [{ start: [25, '17:00'], end: [25, '19:00'] }],
      },
    ],
  },
  // Julie's own work: one delivered, one coming, one still an offer
  {
    client: 'noord',
    title: 'Teamportretten Studio Noord',
    description: 'Testdata. Nieuwe portretten voor de website en LinkedIn.',
    category: 'corporate',
    status: 'delivered',
    assignments: [
      {
        type: 'photo',
        title: 'Portretten op kantoor',
        description:
          'Nieuwe portretten van het team op kantoor voor de website en LinkedIn: per persoon een paar varianten, in dezelfde stijl en lichtsetting.',
        status: 'delivered',
        employee: 'Julie',
        amount: 420,
        fee: 240,
        travelFee: 4.2,
        periods: [{ start: [-9, '09:30'], end: [-9, '12:30'] }],
      },
    ],
  },
  {
    client: 'maes',
    location: 'stadhuis',
    title: 'Burgerlijk huwelijk Maes',
    description: 'Testdata. Ceremonie op het stadhuis en groepsfoto’s.',
    category: 'wedding',
    status: 'confirmed',
    assignments: [
      {
        type: 'photo',
        title: 'Ceremonie en groepsfoto’s',
        description:
          'Burgerlijk huwelijk op het stadhuis: de ceremonie, het ja-woord, de handtekeningen en de groepsfoto’s op de trappen erna. Groepslijst vooraf van het koppel.',
        status: 'planned',
        employee: 'Julie',
        amount: 650,
        fee: 320,
        deliveryDue: 30,
        periods: [{ start: [33, '10:30'], end: [33, '13:30'] }],
      },
    ],
  },
  {
    client: 'kaai',
    location: 'leiezicht',
    title: 'Zomerevent Brouwerij De Kaai',
    description: 'Testdata. Sfeerbeelden van het zomerfeest.',
    category: 'event',
    status: 'offer',
    assignments: [
      {
        type: 'photo',
        title: 'Sfeerbeelden',
        description:
          'Sfeerbeelden van het zomerevent op het terras van de brouwerij: gasten, eten, drank en de band. Selectie voor sociale media en de website.',
        status: 'planned',
        employee: 'Julie',
        amount: 480,
        fee: 260,
        periods: [{ start: [45, '16:00'], end: [45, '21:00'] }],
      },
    ],
  },
  {
    client: 'arkadia',
    location: 'laarne',
    title: 'Huwelijk Sarah & Tom',
    description: 'Testdata. Ceremonie en feest op het kasteel.',
    category: 'wedding',
    status: 'confirmed',
    assignments: [
      {
        type: 'photo',
        title: 'Trouwdag',
        description:
          'Volledige trouwdag op het kasteel: voorbereiding, ceremonie in de kapel, groepsfoto’s in de tuin, diner en feest. Timing en groepslijst volgen nog.',
        status: 'planned',
        employee: 'me',
        amount: 1450,
        deliveryDue: 60,
        periods: [{ start: [27, '10:00'], end: [27, '23:59'] }],
      },
    ],
  },
  {
    client: 'noord',
    title: 'Lookbook voorjaar Studio Noord',
    description: 'Testdata. Offerte verstuurd, nog geen antwoord.',
    category: 'corporate',
    status: 'offer',
    assignments: [
      {
        type: 'photo',
        title: 'Shoot nieuwe collectie',
        description:
          'Shoot van de voorjaarscollectie in de studio en buiten: losse looks op een effen achtergrond en een paar sfeerbeelden op locatie. Modellen en styling via Studio Noord.',
        status: 'planned',
        employee: 'me',
        amount: 850,
        periods: [{ start: [33, '10:00'], end: [33, '16:00'] }],
      },
    ],
  },
);

// New booking requests around this month, one per kind of page, no
// commission yet: on the calendar as requests
REQUESTS.push(
  {
    type: 'booking',
    status: 'new',
    firstName: 'Hanne',
    surname: 'Dubois',
    email: 'hanne.dubois@example.com',
    message: 'Jubileumfeest voor 120 gasten in onze zaak.',
    companyName: 'Bakkerij Dubois',
    eventDays: [day(3, '18:00', '23:00')],
    page: '/nl/foto/event',
    language: 'nl',
    createdAt: daysAgo(0, 9, 15),
  },
  {
    type: 'booking',
    status: 'new',
    firstName: 'Lisa',
    surname: 'Mertens',
    email: 'lisa.mertens@example.com',
    message: 'Wij trouwen in een kleine kring en zoeken een fotograaf.',
    eventDays: [day(10, '12:00', '23:00')],
    page: '/nl/foto/wedding',
    language: 'nl',
    createdAt: daysAgo(1, 11, 15),
  },
  {
    type: 'booking',
    status: 'new',
    firstName: 'Ines',
    surname: 'Aerts',
    email: 'ines.aerts@example.com',
    message: 'Openingsnacht van onze club, foto’s van de dansvloer.',
    companyName: 'Club Nova',
    eventDays: [day(15, '22:00', '03:00')],
    page: '/nl/foto/nightlife',
    language: 'nl',
    createdAt: daysAgo(2, 13, 15),
  },
);

// A few planned posts for the social media planner: every kind, status
// and channel, two of them already past
type PostSeed = {
  title: string;
  caption: string | null;
  platforms: string[];
  contentType: 'photo' | 'carousel' | 'video' | 'story' | 'text';
  status: 'suggested' | 'draft' | 'confirmed';
  at: [number, string];
  // The suggestions: as the content planner would give them (its photos as
  // references, without thumbnails: there's no NAS here)
  reason?: string;
  photos?: { ref: string; category: string; score: number }[];
};

const POSTS: PostSeed[] = [
  {
    title: 'Sfeerbeelden Kaai party',
    caption:
      'Wat een avond in Brouwerij De Kaai! 🍻 Alle foto’s staan online. #gent #eventfotografie',
    platforms: ['instagram', 'facebook'],
    contentType: 'carousel',
    status: 'confirmed',
    at: [-3, '19:00'],
  },
  {
    title: 'Achter de schermen: bedrijfsportretten',
    caption: null,
    platforms: ['instagram'],
    contentType: 'story',
    status: 'confirmed',
    at: [-1, '12:30'],
  },
  {
    title: 'Case: bedrijfsportretten Leiezicht',
    caption:
      'Een frisse reeks teamportretten voor Leiezicht, op locatie in hun kantoor. Benieuwd wat we voor jouw team kunnen doen?',
    platforms: ['linkedin'],
    contentType: 'photo',
    status: 'draft',
    at: [2, '08:30'],
  },
  {
    title: 'Aftermovie Oudejaarsnacht Club Volta',
    caption: 'Het jaar uitgeluid in Club Volta 🎆',
    platforms: ['instagram', 'tiktok', 'youtube'],
    contentType: 'video',
    status: 'draft',
    at: [15, '18:00'],
  },
  {
    title: '5 tips voor je huwelijksfotograaf',
    caption: null,
    platforms: ['pinterest', 'facebook'],
    contentType: 'carousel',
    status: 'suggested',
    at: [6, '20:00'],
    reason:
      'Koppels kiezen in de winter hun fotograaf voor de zomer; Pinterest is waar ze inspiratie zoeken.',
  },
  {
    title: 'Kerstmarkt Studio Noord: highlights',
    caption: null,
    platforms: ['instagram', 'facebook'],
    contentType: 'photo',
    status: 'suggested',
    at: [5, '17:00'],
    reason:
      'Kerstsfeer scoort nu; de drie best gescoorde sfeerbeelden van het album.',
    photos: [
      {
        ref: 'demo/kerstmarkt-studio-noord/IMG_0412',
        category: 'sfeer',
        score: 1.82,
      },
      {
        ref: 'demo/kerstmarkt-studio-noord/IMG_0388',
        category: 'publiek',
        score: 1.47,
      },
      {
        ref: 'demo/kerstmarkt-studio-noord/IMG_0501',
        category: 'detail',
        score: 1.21,
      },
    ],
  },
  {
    title: 'Nieuw: boek je shoot online',
    caption:
      'Je kan nu rechtstreeks een shoot aanvragen via onze website. Datum, locatie en je wensen: klaar in twee minuten.',
    platforms: ['google', 'linkedin', 'facebook'],
    contentType: 'text',
    status: 'confirmed',
    at: [9, '10:00'],
  },
  {
    title: 'Terugblik op het jaar',
    caption: null,
    platforms: ['instagram', 'linkedin'],
    contentType: 'video',
    status: 'suggested',
    at: [12, '19:30'],
    reason:
      'Rond Nieuwjaar doen terugblikken het goed op Instagram en LinkedIn.',
  },
];

function homeOf(name: string) {
  const home = HOMES[name];
  if (!home) {
    return {
      address: null,
      latitude: null,
      longitude: null,
      hourlyRate: null,
      kmRate: null,
    };
  }
  const [address, latitude, longitude, hourlyRate, kmRate] = home;
  return { address, latitude, longitude, hourlyRate, kmRate };
}

async function main() {
  const connection = await mysql.createConnection({ uri: url, timezone: 'Z' });
  await connection.query("SET time_zone = '+00:00'");
  const db = drizzle({ client: connection });

  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  const [admin] = adminEmail
    ? await db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.email, adminEmail))
    : [];

  // Earlier demo data out first: commissions of demo clients (their
  // assignments go with them), then requests, clients and locations
  const oldClients = await db
    .select({ id: client.id })
    .from(client)
    .where(like(client.notes, `${DEMO_MARK}%`));
  if (oldClients.length) {
    await db.delete(commission).where(
      inArray(
        commission.clientId,
        oldClients.map((c) => c.id),
      ),
    );
  }
  await db
    .delete(request)
    .where(
      or(
        like(request.email, '%@example.com'),
        like(request.email, '%.example.com'),
      ),
    );
  await db.delete(client).where(like(client.notes, `${DEMO_MARK}%`));
  await db.delete(location).where(like(location.notes, `${DEMO_MARK}%`));
  await db.delete(socialPost).where(like(socialPost.notes, `${DEMO_MARK}%`));

  // Demo accounts that aren't in the team any more go (what they did
  // stays, without their name)
  await db
    .delete(user)
    .where(
      and(
        like(user.email, '%@example.com'),
        notInArray(user.email, TEAM.map(teamEmail)),
      ),
    );

  // The demo team: made, or reset when it's there from an earlier run
  const password = await argon2.hash(DEMO_PASSWORD, { type: argon2.argon2id });
  const doers: Record<string, number[]> = { photo: [], video: [], clips: [] };
  // Each demo member by first name, for jobs given to someone in particular
  const teamIds: Record<string, number> = {};
  for (const person of TEAM) {
    const email = teamEmail(person);
    const values = {
      name: person.name,
      lastname: person.lastname,
      role: person.role,
      active: person.active === false ? 0 : 1,
      calendarColour: person.colour ?? null,
      password,
      ...homeOf(person.name),
    };
    const [found] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email));
    let id = found?.id;
    if (id) {
      await db.update(user).set(values).where(eq(user.id, id));
    } else {
      [{ id }] = await db
        .insert(user)
        .values({ email, ...values })
        .$returningId();
    }
    teamIds[person.name] = id;
    if (person.active !== false) {
      for (const type of person.types ?? []) doers[type].push(id);
    }
  }
  // You're a photographer too: a place to leave from and rates for the route
  // and the fee suggestion, unless you set your own already
  if (admin) {
    await db
      .update(user)
      .set(homeOf('me'))
      .where(and(eq(user.id, admin.id), isNull(user.address)));
  }
  // You do photos too, so not every job is someone else's
  if (admin) doers.photo.unshift(admin.id);
  const turns: Record<string, number> = { photo: 0, video: 0, clips: 0 };
  // The next one in line for this kind of work
  const doerOf = (type: 'photo' | 'video' | 'clips') => {
    const list = doers[type];
    return list.length ? list[turns[type]++ % list.length] : null;
  };

  const ids: Record<string, number> = {};
  for (const { key, notes, ...values } of CLIENTS) {
    const [{ id }] = await db
      .insert(client)
      .values({
        ...values,
        notes: notes ? `${DEMO_MARK} ${notes}` : DEMO_MARK,
        createdBy: admin?.id ?? null,
      })
      .$returningId();
    ids[key] = id;
  }

  const requestIds: Record<string, number> = {};
  for (const { client: key, key: requestKey, ...values } of REQUESTS) {
    const [{ id }] = await db
      .insert(request)
      .values({
        ...values,
        clientId: key ? ids[key] : null,
        linkedBy: key ? values.linkedBy : null,
        updatedAt: values.createdAt,
      })
      .$returningId();
    if (requestKey) requestIds[requestKey] = id;
  }

  const locationIds: Record<string, number> = {};
  for (const { key, notes, ...values } of LOCATIONS) {
    const [{ id }] = await db
      .insert(location)
      .values({ ...values, notes: notes ? `${DEMO_MARK} ${notes}` : DEMO_MARK })
      .$returningId();
    locationIds[key] = id;
  }

  let staffed = 0;
  for (const seed of COMMISSIONS) {
    const requestId = seed.request ? requestIds[seed.request] : null;
    const [{ id: commissionId }] = await db
      .insert(commission)
      .values({
        clientId: ids[seed.client],
        requestId,
        title: seed.title,
        description: seed.description ?? null,
        category: seed.category,
        status: seed.status,
        locationId: seed.location ? locationIds[seed.location] : null,
        createdBy: admin?.id ?? null,
      })
      .$returningId();
    if (requestId) {
      await db
        .update(request)
        .set({ status: 'converted' })
        .where(eq(request.id, requestId));
    }

    for (const a of seed.assignments) {
      const employeeId = a.employee
        ? a.employee === 'me'
          ? (admin?.id ?? null)
          : teamIds[a.employee]
        : a.staffed
          ? doerOf(a.type)
          : null;
      // Assigned by you; one in four planned jobs still waits for an answer
      staffed += employeeId ? 1 : 0;
      const waiting =
        employeeId !== null &&
        employeeId !== admin?.id &&
        a.status === 'planned' &&
        staffed % 4 === 0;
      const [{ id: assignmentId }] = await db
        .insert(assignment)
        .values({
          commissionId,
          type: a.type,
          title: a.title,
          description: a.description ?? null,
          status: a.status,
          employeeId,
          response: employeeId ? (waiting ? 'pending' : 'accepted') : null,
          respondedAt: employeeId && !waiting ? daysAgo(2) : null,
          assignedBy: employeeId ? (admin?.id ?? null) : null,
          amount: a.amount ?? null,
          fee: a.fee ?? null,
          travelFee: a.travelFee ?? null,
          deliveryDue:
            a.deliveryDue === undefined
              ? null
              : inDays(a.deliveryDue, '00:00').slice(0, 10),
        })
        .$returningId();
      await db.insert(assignmentPeriod).values(
        a.periods.map((p, index) => ({
          assignmentId,
          startAt: at(...p.start),
          endAt: at(...p.end),
          position: index + 1,
        })),
      );
      await db
        .insert(assignmentStep)
        .values(stepsUpTo(a).map((step) => ({ assignmentId, ...step })));
    }
  }

  await db.insert(socialPost).values(
    POSTS.map((post) => ({
      title: post.title,
      caption: post.caption,
      platforms: post.platforms,
      contentType: post.contentType,
      status: post.status,
      plannedAt: at(...post.at),
      notes: DEMO_MARK,
      createdBy: post.status === 'suggested' ? null : (admin?.id ?? null),
      origin: post.status === 'suggested' ? 'planner' : 'manual',
      reason: post.reason ?? null,
      photos: (post.photos ?? []).map((photo) => ({
        ...photo,
        thumbnailUrl: null,
      })),
      modelVersion: post.status === 'suggested' ? 'demo' : null,
    })),
  );

  console.log(
    `Demo data in ${database}: ${TEAM.length} accounts, ${CLIENTS.length} clients, ${REQUESTS.length} requests (${REQUESTS.filter((r) => !r.client).length} without a client), ${LOCATIONS.length} locations, ${COMMISSIONS.length} commissions, ${POSTS.length} social posts`,
  );
  await connection.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
