import { type FeedPeriod } from './commission.service';

// The jobs' days as an iCalendar file (RFC 5545), in Belgian time like
// they're stored, for a calendar app (Google Calendar, Apple, Outlook) to
// subscribe to. In Dutch, like the webapp.

const TIME_ZONE = 'Europe/Brussels';

// Belgium's summer and winter time, so apps read the times right
const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${TIME_ZONE}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

const LABELS = {
  type: { photo: 'Foto’s', video: 'Video', clips: 'Short-form' },
  category: {
    corporate: 'Corporate',
    event: 'Event',
    wedding: 'Huwelijk',
    nightlife: 'Nightlife',
    other: 'Andere',
  },
  commissionStatus: {
    new: 'Aanvraag',
    offer: 'Offerte verstuurd',
    declined: 'Offerte afgewezen',
    confirmed: 'Bevestigd',
    delivered: 'Geleverd',
    invoiced: 'Gefactureerd',
    paid: 'Betaald',
    done: 'Afgerond',
    cancelled: 'Geannuleerd',
  },
  assignmentStatus: {
    planned: 'Gepland',
    shot: 'Opgenomen',
    selected: 'Geselecteerd',
    edited: 'Bewerkt',
    graded: 'Color grade',
    delivered: 'Geleverd',
    cancelled: 'Geannuleerd',
  },
} as const;

export interface FeedOptions {
  // The calendar's name in the app
  name: string;
  // Whose feed it is: their jobs are marked as theirs
  userId: number;
  // Everyone's jobs, each marked with who does it (and the amounts)
  everyone: boolean;
  // The webapp's address, for a link to each commission
  webappUrl?: string;
}

// "2027-06-12T14:00" -> "20270612T140000"
const local = (value: string) => `${value.replace(/[-:]/g, '')}00`;

// Commas, semicolons, backslashes and new lines escaped in a text value
const escape = (value: string) =>
  value.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');

// Lines of at most 75 bytes, the rest on lines starting with a space
function fold(line: string): string {
  const parts: string[] = [];
  let current = '';
  for (const char of line) {
    if (Buffer.byteLength(current + char) > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = '';
    }
    current += char;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

const money = (amount: number) =>
  new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR' }).format(
    amount,
  );

// The event's title: mine with a star, someone else's with their first
// name, a job without anyone marked as open
function summaryOf(item: FeedPeriod, options: FeedOptions): string {
  const { assignment, commission } = item;
  const name =
    assignment.title && assignment.title !== commission.title
      ? `${commission.title} · ${assignment.title}`
      : commission.title;
  const days = item.days > 1 ? ` (dag ${item.day}/${item.days})` : '';
  const cancelled =
    assignment.status === 'cancelled' || commission.status === 'cancelled'
      ? 'Geannuleerd: '
      : '';
  let who = '';
  if (options.everyone) {
    if (assignment.employeeId === options.userId) who = '★ ';
    else if (assignment.employee)
      who = `[${assignment.employee.split(' ')[0]}] `;
    else who = '[Open] ';
  }
  return `${who}${cancelled}${name} – ${LABELS.type[assignment.type]}${days}`;
}

function descriptionOf(
  item: FeedPeriod,
  options: FeedOptions,
  link: string | null,
): string {
  const { assignment, commission, client, location } = item;
  const mine = assignment.employeeId === options.userId;
  const lines: (string | null | undefined | false)[] = [
    `Opdracht: ${assignment.title} (${LABELS.type[assignment.type]})`,
    item.days > 1 && `Dag ${item.day} van ${item.days}`,
    `Wie: ${assignment.employee ? `${assignment.employee}${mine ? ' (jij)' : ''}` : 'nog niemand'}`,
    `Status opdracht: ${LABELS.assignmentStatus[assignment.status]}`,
    options.everyone &&
      assignment.amount !== null &&
      `Bedrag: ${money(assignment.amount)}`,
    assignment.description && `\n${assignment.description}`,
    '',
    `Commissie: ${commission.title} (${LABELS.category[commission.category]})`,
    `Status commissie: ${LABELS.commissionStatus[commission.status]}`,
    commission.description && `\n${commission.description}`,
    '',
    `Klant: ${client.name}`,
    client.contactName && `Contact: ${client.contactName}`,
    client.telephone && `Telefoon: ${client.telephone}`,
    // The client's e-mail and address only in the feed of everyone's jobs:
    // the one doing a job sees what "Mijn opdrachten" shows them
    options.everyone && client.email && `E-mail: ${client.email}`,
    options.everyone && client.address && `Adres: ${client.address}`,
    location && '',
    location && ownName(location) && `Locatie: ${location.name}`,
    location?.address && `Adres: ${location.address}`,
    location?.notes && `Info locatie: ${location.notes}`,
    link && '',
    link && `Openen in de webapp: ${link}`,
  ];
  return lines.filter((line) => typeof line === 'string').join('\n');
}

/** A location's name, or null when it's only its street ("Veldstraat 12"). */
function ownName(location: { name: string; address: string | null }) {
  const plain = (value: string) =>
    `${value.trim()} `.replace(/,/g, ' ').toLowerCase();
  return plain(location.address ?? '').startsWith(plain(location.name))
    ? null
    : location.name;
}

function event(item: FeedPeriod, options: FeedOptions, stamp: string) {
  const { assignment, commission, location } = item;
  const link = options.webappUrl
    ? `${options.webappUrl.replace(/\/$/, '')}/nl/commissies/${commission.id}`
    : null;
  const cancelled =
    assignment.status === 'cancelled' || commission.status === 'cancelled';
  const mine = assignment.employeeId === options.userId;
  const place = location
    ? [ownName(location), location.address].filter(Boolean).join(', ')
    : item.client.address;
  return [
    'BEGIN:VEVENT',
    `UID:period-${item.id}@mi-media`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=${TIME_ZONE}:${local(item.startAt)}`,
    `DTEND;TZID=${TIME_ZONE}:${local(item.endAt)}`,
    `SUMMARY:${escape(summaryOf(item, options))}`,
    `DESCRIPTION:${escape(descriptionOf(item, options, link))}`,
    place && `LOCATION:${escape(place)}`,
    location?.latitude != null &&
      location.longitude != null &&
      `GEO:${location.latitude};${location.longitude}`,
    link && `URL:${link}`,
    `CATEGORIES:${[
      LABELS.category[commission.category],
      LABELS.type[assignment.type],
      ...(options.everyone ? [mine ? 'Mijn opdracht' : 'Andere'] : []),
    ]
      .map(escape)
      .join(',')}`,
    // An offer is not certain yet; cancelled ones stay visible as such
    `STATUS:${cancelled ? 'CANCELLED' : commission.status === 'new' || commission.status === 'offer' ? 'TENTATIVE' : 'CONFIRMED'}`,
    // Someone else's job doesn't make you busy
    `TRANSP:${!options.everyone || mine ? 'OPAQUE' : 'TRANSPARENT'}`,
    'END:VEVENT',
  ].filter((line): line is string => Boolean(line));
}

export function toICalendar(items: FeedPeriod[], options: FeedOptions): string {
  const stamp = `${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Mi Media//Webapp//NL',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${escape(options.name)}`,
      `NAME:${escape(options.name)}`,
      `X-WR-TIMEZONE:${TIME_ZONE}`,
      // How often an app should fetch it again
      'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
      'X-PUBLISHED-TTL:PT1H',
      ...VTIMEZONE,
      ...items.flatMap((item) => event(item, options, stamp)),
      'END:VCALENDAR',
    ]
      .map(fold)
      .join('\r\n') + '\r\n'
  );
}
