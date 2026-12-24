import { and, eq, sql } from 'drizzle-orm';
import { type DatabaseProvider } from '../drizzle/drizzle.provider';
import {
  assignment,
  assignmentPeriod,
  assignmentStep,
  client,
  commission,
  location,
  request,
  type AgentStatus,
  type WorkCategory,
} from '../drizzle/schema';
import {
  enterpriseNumberFromVat,
  normalizeEnterpriseNumber,
  normalizeTelephone,
  normalizeVat,
  text,
} from '../client/client.format';
import {
  localNow,
  requestedPeriod,
  toDb,
} from '../commission/commission.rules';
import { type CreateRequestDto, type RequestPlaceDto } from './request.dto';

type Tx = Parameters<Parameters<DatabaseProvider['transaction']>[0]>[0];

// What a visitor typed that we can't store in its strict form is left out:
// it's still in the request itself, and never a reason to lose it
function orNull<T>(read: () => T): T | null {
  try {
    return read();
  } catch {
    return null;
  }
}

/** The category a website page suggests (/nl/foto/wedding -> wedding). */
export function categoryFromPage(page?: string | null): WorkCategory {
  const found = /wedding|nightlife|event/.exec(page ?? '');
  return found ? (found[0] as WorkCategory) : 'other';
}

const KIND: Partial<Record<WorkCategory, string>> = {
  wedding: 'Huwelijk',
  nightlife: 'Nightlife',
  event: 'Event',
};

/** "Huwelijk Lotte Maes", "Event Club Nova"; a question is "Vraag van Emma". */
export function commissionTitle(
  who: string,
  category: WorkCategory,
  booking: boolean,
): string {
  const title = booking
    ? [KIND[category], who].filter(Boolean).join(' ')
    : `Vraag van ${who}`;
  return title.slice(0, 255);
}

/**
 * A request from the website, stored as sent and made a commission straight
 * away (status new): of its client, a known one or a new one, with the
 * message as description and the days it asks for in a first job. A question
 * has no days, so no job either.
 */
export async function storeRequest(
  tx: Tx,
  dto: CreateRequestDto,
  // Sent with this client's own form link
  ownerId?: number,
  // Pending: the agent works it out next
  agentStatus?: AgentStatus,
): Promise<{ requestId: number; commissionId: number; clientId: number }> {
  const person = [dto.firstName, dto.surname]
    .map((name) => name?.trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 255);
  const companyName = text(dto.companyName);
  const eventDays = (dto.eventDays ?? []).filter((day) => day.start?.trim());
  const periods = eventDays
    .map((day) => requestedPeriod(day))
    .filter((period) => period !== null);
  const booking = Boolean(text(dto.location)) || eventDays.length > 0;
  const category = categoryFromPage(dto.page);

  const clientId = ownerId ?? (await clientOf(tx, dto, person));
  const [{ id: requestId }] = await tx
    .insert(request)
    .values({
      type: booking ? 'booking' : 'question',
      status: 'converted',
      firstName: dto.firstName.trim(),
      surname: text(dto.surname),
      email: dto.email.trim().toLowerCase(),
      phone: text(dto.phone),
      message: dto.message.trim(),
      companyName,
      vatNumber: text(dto.vatNumber),
      vatNormalized: normalizeVat(dto.vatNumber),
      billingAddress: text(dto.billingAddress),
      location: text(dto.location),
      eventDays: eventDays.length ? eventDays : null,
      page: text(dto.page),
      language: dto.lang ?? null,
      clientId,
    })
    .$returningId();

  const [{ id: commissionId }] = await tx
    .insert(commission)
    .values({
      clientId,
      requestId,
      title: commissionTitle(companyName ?? person, category, booking),
      description: dto.message.trim(),
      category,
      status: 'new',
      agentStatus: agentStatus ?? null,
      locationId: await locationOf(tx, dto),
    })
    .$returningId();

  if (periods.length) {
    const [{ id: assignmentId }] = await tx
      .insert(assignment)
      .values({ commissionId, type: 'photo', title: 'Foto’s' })
      .$returningId();
    await tx.insert(assignmentPeriod).values(
      periods.map((period, index) => ({
        assignmentId,
        startAt: toDb(period.startAt),
        endAt: toDb(period.endAt),
        position: index + 1,
      })),
    );
    await tx
      .insert(assignmentStep)
      .values({ assignmentId, step: 'planned', reachedAt: localNow() });
  }
  return { requestId, commissionId, clientId };
}

// Who it's from: the company with that VAT number, else the only client of
// that kind with that email, else a new client from what the form says
async function clientOf(
  tx: Tx,
  dto: CreateRequestDto,
  person: string,
): Promise<number> {
  const companyName = text(dto.companyName);
  const email = dto.email.trim().toLowerCase();
  const enterpriseNumber = orNull(() =>
    normalizeEnterpriseNumber(
      enterpriseNumberFromVat(normalizeVat(dto.vatNumber)),
    ),
  );
  const type = companyName ? 'company' : 'private';

  if (enterpriseNumber) {
    const [found] = await tx
      .select({ id: client.id })
      .from(client)
      .where(eq(client.enterpriseNumber, enterpriseNumber));
    if (found) return found.id;
  }
  const sameEmail = await tx
    .select({ id: client.id, enterpriseNumber: client.enterpriseNumber })
    .from(client)
    .where(and(eq(client.type, type), eq(sql`lower(${client.email})`, email)))
    .limit(2);
  // Another VAT number is another company, whoever mails for it
  if (
    sameEmail.length === 1 &&
    !(enterpriseNumber && sameEmail[0].enterpriseNumber)
  ) {
    return sameEmail[0].id;
  }

  const [{ id }] = await tx
    .insert(client)
    .values({
      type,
      name: companyName ?? person,
      contactName: companyName ? person : null,
      email,
      telephone: orNull(() => normalizeTelephone(dto.phone)),
      enterpriseNumber: companyName ? enterpriseNumber : null,
      ...(companyName && dto.billingPlace && addressOf(dto.billingPlace)),
    })
    .$returningId();
  return id;
}

const addressOf = (place: RequestPlaceDto) => ({
  street: text(place.street),
  houseNumber: text(place.houseNumber),
  postalCode: text(place.postalCode),
  city: text(place.city),
  country: place.country?.toUpperCase() ?? 'BE',
  latitude: place.latitude ?? null,
  longitude: place.longitude ?? null,
});

// Where it is: the saved location with that place or name, else the place
// they picked as a new one. Not for just a city: that's no place to go to yet
async function locationOf(
  tx: Tx,
  dto: CreateRequestDto,
): Promise<number | null> {
  const typed = text(dto.location);
  if (!typed) return null;
  const place = dto.locationPlace;
  const placeId = text(place?.googlePlaceId);
  const [saved] = placeId
    ? await tx
        .select({ id: location.id })
        .from(location)
        .where(eq(location.googlePlaceId, placeId))
    : await tx
        .select({ id: location.id })
        .from(location)
        .where(and(eq(location.name, typed), eq(location.isActive, 1)))
        .limit(1);
  if (saved) return saved.id;
  if (!place || (!text(place.street) && place.name === place.city)) return null;
  const [{ id }] = await tx
    .insert(location)
    .values({
      ...addressOf(place),
      name: place.name.trim(),
      googlePlaceId: placeId,
    })
    .$returningId();
  return id;
}
