// Demo clients and website requests for the webapp (Klanten, Aanvragen):
// pnpm db:seed:demo:dev
//
// Only for a development database (its name must end in -dev). Run it again
// any time: it first removes the demo rows it made before (clients whose
// notes start with DEMO_MARK, requests from @example.com addresses).
// The people and companies are made up; the addresses are real streets.
import 'reflect-metadata';
import { eq, like, or } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/mysql2';
import * as mysql from 'mysql2/promise';
import { client, request, user, type RequestEventDay } from './schema';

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

  // Earlier demo data out first
  await db
    .delete(request)
    .where(
      or(
        like(request.email, '%@example.com'),
        like(request.email, '%.example.com'),
      ),
    );
  await db.delete(client).where(like(client.notes, `${DEMO_MARK}%`));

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

  for (const { client: key, ...values } of REQUESTS) {
    await db.insert(request).values({
      ...values,
      clientId: key ? ids[key] : null,
      linkedBy: key ? values.linkedBy : null,
      updatedAt: values.createdAt,
    });
  }

  console.log(
    `Demo data in ${database}: ${CLIENTS.length} clients, ${REQUESTS.length} requests (${REQUESTS.filter((r) => !r.client).length} without a client)`,
  );
  await connection.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
