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
import { eq, inArray, like, or } from 'drizzle-orm';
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

// The team besides you: every role, so assigning jobs and who may do what
// can be tried out. All sign in with DEMO_PASSWORD (SEED_DEMO_PASSWORD in
// the env file overrides it). `types`: the kinds of work an employee does;
// staffed demo jobs go round the ones who do that kind.
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Demo-Snap-2026!';

type TeamSeed = {
  name: string;
  lastname: string;
  role: Role;
  active?: boolean;
  types?: ('photo' | 'video' | 'clips')[];
};

// Where the ones who do jobs leave from, and what they get per hour and per
// kilometre: for the route on a commission and the suggested fee. Noor has
// no address yet, to show a job without a route.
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
  Charlotte: ['Markt 1, 9800 Deinze', 50.984, 3.527, 50, 0.44],
  Lars: ['Vlaanderenstraat 12, 9000 Gent', 51.0517, 3.729, 40, 0.44],
  Jens: ['Nederkouter 30, 9000 Gent', 51.049, 3.7225, 38, 0.44],
  Fien: [
    'Kortrijksesteenweg 300, 9830 Sint-Martens-Latem',
    51.017,
    3.64,
    42,
    0.44,
  ],
  Robbe: ['Stationsstraat 20, 9300 Aalst', 50.942, 4.0393, 45, 0.44],
  Mila: ['Brugsesteenweg 50, 9940 Evergem', 51.11, 3.702, 35, 0.44],
};

const TEAM: TeamSeed[] = [
  {
    name: 'Charlotte',
    lastname: 'Peeters',
    role: Role.MANAGER,
    types: ['photo'],
  },
  { name: 'Thomas', lastname: 'Verstraete', role: Role.MANAGER },
  { name: 'Elise', lastname: 'Vermeersch', role: Role.EDITOR },
  { name: 'Arne', lastname: 'De Smet', role: Role.EDITOR, types: ['clips'] },
  { name: 'Lars', lastname: 'Willems', role: Role.EMPLOYEE, types: ['photo'] },
  {
    name: 'Noor',
    lastname: 'Claes',
    role: Role.EMPLOYEE,
    types: ['video', 'clips'],
  },
  { name: 'Jens', lastname: 'Maes', role: Role.EMPLOYEE, types: ['photo'] },
  { name: 'Fien', lastname: 'Goossens', role: Role.EMPLOYEE, types: ['video'] },
  {
    name: 'Robbe',
    lastname: 'Dewulf',
    role: Role.EMPLOYEE,
    types: ['photo', 'video'],
  },
  {
    name: 'Mila',
    lastname: 'Van Damme',
    role: Role.EMPLOYEE,
    types: ['clips', 'photo'],
  },
  // Left: can't sign in, isn't offered for jobs
  {
    name: 'Kobe',
    lastname: 'Lemaire',
    role: Role.EMPLOYEE,
    active: false,
    types: ['photo'],
  },
  { name: 'Pieter', lastname: 'Hendrickx', role: Role.CLIENT },
  { name: 'Sofie', lastname: 'Janssens', role: Role.CLIENT },
  { name: 'Ruben', lastname: 'Vermeulen', role: Role.CLIENT },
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
  // Or by this team member (first name), e.g. for a double booking
  employee?: string;
  amount?: number;
  // What they get for it, and its delivery: `days` from now
  fee?: number;
  deliveryDue?: number;
  deliverables?: number;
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
        description: 'Twee minuten, met interviews van drie sprekers.',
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
        description: 'Drie korte verticale clips van de trouwdag.',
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
        status: 'delivered',
        staffed: true,
        amount: 350,
        periods: [{ start: [-25, '23:00'], end: [-24, '03:00'] }],
      },
      {
        type: 'photo',
        title: 'Clubnacht november',
        status: 'planned',
        staffed: true,
        amount: 350,
        periods: [{ start: [9, '23:00'], end: [10, '03:00'] }],
      },
      {
        type: 'video',
        title: 'Clubnacht met internationale dj',
        description: 'Langere set: aftermovie erbij.',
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
        status: 'planned',
        amount: 1450,
        periods: [{ start: [70, '14:00'], end: [70, '22:00'] }],
      },
    ],
  },
];

// Around this month, for the calendar: one of each kind of commission, over
// a few photographers. Robbe is booked twice on day 4 (a double booking)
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
        status: 'edited',
        employee: 'Lars',
        amount: 640,
        fee: 220,
        deliveryDue: -1,
        deliverables: 120,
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
        status: 'planned',
        employee: 'Robbe',
        amount: 560,
        fee: 180,
        deliveryDue: 7,
        deliverables: 80,
        periods: [{ start: [4, '16:00'], end: [4, '22:00'] }],
      },
      {
        type: 'clips',
        title: 'Reels voor sociale media',
        status: 'planned',
        employee: 'Mila',
        amount: 480,
        fee: 140,
        deliverables: 4,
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
        status: 'planned',
        employee: 'Charlotte',
        amount: 1100,
        fee: 450,
        deliveryDue: 34,
        deliverables: 500,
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
        status: 'planned',
        employee: 'Lars',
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
        status: 'planned',
        employee: 'Robbe',
        amount: 500,
        fee: 150,
        periods: [{ start: [4, '14:00'], end: [4, '18:00'] }],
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
        ? teamIds[a.employee]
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
          deliveryDue:
            a.deliveryDue === undefined
              ? null
              : inDays(a.deliveryDue, '00:00').slice(0, 10),
          deliverables: a.deliverables ?? null,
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
      // Its track and trace: planned yesterday, a later step after the shoot
      await db.insert(assignmentStep).values({
        assignmentId,
        step: a.status,
        reachedAt:
          a.status === 'planned' ? at(-1, '09:00') : at(...a.periods[0].end),
      });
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
