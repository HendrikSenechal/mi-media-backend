import {
  type AnyMySqlColumn,
  mysqlTable,
  varchar,
  int,
  bigint,
  date,
  datetime,
  decimal,
  timestamp,
  index,
  json,
  text,
  tinyint,
  unique,
} from 'drizzle-orm/mysql-core';
import { ColorMode, Role, Theme } from '../common/enums';

export interface MediaVariant {
  width: number;
  storageKey: string;
  sizeBytes: number;
}

// A colour in the calendars, as a hex code (#rrggbb): the webapp offers
// Google Calendar's colours
export const CALENDAR_COLOUR = /^#[0-9a-f]{6}$/;

// Too close to grey to tell from a job nobody is on yet (grey in the
// calendar): the channels lie less than 40 apart
export function isGreyish(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(r, g, b) - Math.min(r, g, b) < 40;
}

export const user = mysqlTable('user', {
  id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
  active: tinyint('ACTIVE').default(1).notNull(),
  email: varchar('EMAIL', { length: 255 })
    .notNull()
    .unique('idx_user_email_unique'),
  name: varchar('NAME', { length: 255 }).notNull(),
  lastname: varchar('LASTNAME', { length: 255 }).notNull(),
  password: varchar('PASSWORD', { length: 255 }).notNull(),
  role: varchar('ROLE', { length: 20 }).$type<Role>().notNull(),
  theme: varchar('THEME', { length: 20 })
    .$type<Theme>()
    .default(Theme.MIMEDIA)
    .notNull(),
  colorMode: varchar('COLOR_MODE', { length: 10 })
    .$type<ColorMode>()
    .default(ColorMode.LIGHT)
    .notNull(),
  // Profile picture, already cropped to a square in the webapp. The user owns
  // the media row: replacing or removing the picture deletes it.
  avatarMediaId: bigint('AVATAR_MEDIA_ID', { mode: 'number' }).references(
    (): AnyMySqlColumn => media.id,
    { onDelete: 'set null', onUpdate: 'restrict' },
  ),
  // The secret in the address of the user's calendar feed (Google Calendar
  // and the like fetch it without signing in); a new one ends the old address
  calendarToken: varchar('CALENDAR_TOKEN', { length: 64 }).unique(
    'idx_user_calendar_token_unique',
  ),
  // Where they leave from for a job: the route to it, and the kilometres
  // for their travel costs (there and back)
  address: varchar('ADDRESS', { length: 255 }),
  latitude: decimal('LATITUDE', { precision: 9, scale: 6, mode: 'number' }),
  longitude: decimal('LONGITUDE', { precision: 9, scale: 6, mode: 'number' }),
  // What they get per hour on a job and per kilometre travelled; together
  // they suggest the fee of a job. Only administrators and managers see them.
  hourlyRate: decimal('HOURLY_RATE', {
    precision: 10,
    scale: 2,
    mode: 'number',
  }),
  kmRate: decimal('KM_RATE', { precision: 6, scale: 2, mode: 'number' }),
  // Works without pay (the owner, a volunteer): their jobs carry no fee and
  // they never show among the fees still owed
  unpaid: tinyint('UNPAID').default(0).notNull(),
  // Their colour in the calendars, chosen by an administrator or manager
  // as a hex code (#0b8043); empty: one given automatically
  calendarColour: varchar('CALENDAR_COLOUR', { length: 20 }),
});

// What kinds of work someone can do, and their rank in each: position 1 is
// asked first. No row for a kind: they don't do it.
export const userSkill = mysqlTable(
  'user_skill',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    userId: bigint('USER_ID', { mode: 'number' })
      .notNull()
      .references(() => user.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    type: varchar('TYPE', { length: 10 }).$type<AssignmentType>().notNull(),
    position: int('POSITION').notNull(),
  },
  (table) => [
    unique('idx_user_skill_user_type').on(table.userId, table.type),
    index('idx_user_skill_type').on(table.type, table.position),
  ],
);

export const media = mysqlTable(
  'media',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    // Object key in the R2 bucket, e.g. media/3f9c...a1.webp
    storageKey: varchar('STORAGE_KEY', { length: 255 }).notNull().unique(),
    originalName: varchar('ORIGINAL_NAME', { length: 255 }).notNull(),
    contentType: varchar('CONTENT_TYPE', { length: 100 }).notNull(),
    sizeBytes: int('SIZE_BYTES').notNull(),
    // Alt text: ALT in Dutch, ALT_EN in English
    alt: varchar('ALT', { length: 255 }),
    altEn: varchar('ALT_EN', { length: 255 }),
    // Pixel size of the original (images only)
    width: int('WIDTH'),
    height: int('HEIGHT'),
    // Smaller WebP copies of an image, for srcset; deleted with the media row
    variants: json('VARIANTS').$type<MediaVariant[]>(),
    category: varchar('CATEGORY', { length: 50 }),
    createdAt: timestamp('CREATED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (table) => [index('idx_media_category').on(table.category)],
);

// A fixed place for an image on a website page, e.g. nightlife / hero / 1.
// Every slot owns its media row: replacing or removing the image deletes it.
export const pageImage = mysqlTable(
  'page_image',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    page: varchar('PAGE', { length: 50 }).notNull(),
    section: varchar('SECTION', { length: 50 }).notNull(),
    position: int('POSITION').notNull(),
    mediaId: bigint('MEDIA_ID', { mode: 'number' })
      .notNull()
      .references(() => media.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
  },
  (table) => [
    unique('idx_page_image_slot').on(table.page, table.section, table.position),
    unique('idx_page_image_media').on(table.mediaId),
  ],
);

// An edited text of a website page, per language: overrides the text the
// site ships with (its translation key). Without a row the default shows.
export const pageText = mysqlTable(
  'page_text',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    page: varchar('PAGE', { length: 50 }).notNull(),
    textKey: varchar('TEXT_KEY', { length: 150 }).notNull(),
    lang: varchar('LANG', { length: 5 }).notNull(),
    value: text('VALUE').notNull(),
    updatedAt: timestamp('UPDATED_AT', { mode: 'string' })
      .defaultNow()
      .onUpdateNow()
      .notNull(),
  },
  (table) => [unique('idx_page_text_key_lang').on(table.textKey, table.lang)],
);

// A list on a website page whose items can be added and removed in the
// admin (the team, the FAQ): all its items as JSON, in order, each with its
// texts per language (and, for the team, its photo slot). Without a row the
// page shows the items it ships with.
export const pageList = mysqlTable(
  'page_list',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    page: varchar('PAGE', { length: 50 }).notNull(),
    listKey: varchar('LIST_KEY', { length: 50 }).notNull(),
    items: json('ITEMS').notNull(),
    updatedAt: timestamp('UPDATED_AT', { mode: 'string' })
      .defaultNow()
      .onUpdateNow()
      .notNull(),
  },
  (table) => [unique('idx_page_list_key').on(table.page, table.listKey)],
);

// The alt text helper's writing style per language (nl, en): style notes and
// example alt texts it imitates. No row: the built-in default
// (src/ai/alt-text.style.ts).
export const aiStyle = mysqlTable(
  'ai_style',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    language: varchar('LANGUAGE', { length: 2 }).notNull(),
    notes: text('NOTES').notNull(),
    examples: json('EXAMPLES').$type<string[]>().notNull(),
    updatedAt: timestamp('UPDATED_AT', { mode: 'string' })
      .defaultNow()
      .onUpdateNow()
      .notNull(),
  },
  (table) => [unique('idx_ai_style_language').on(table.language)],
);

// Clients (webapp, Klanten): companies and private persons such as wedding
// couples. The address comes from the address lookup, which also fills in
// the coordinates for the map.
export const client = mysqlTable(
  'client',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    type: varchar('TYPE', { length: 10 })
      .$type<'company' | 'private'>()
      .notNull(),
    name: varchar('NAME', { length: 255 }).notNull(),
    // Companies: the person to mail or call
    contactName: varchar('CONTACT_NAME', { length: 255 }),
    email: varchar('EMAIL', { length: 255 }),
    // International format: +3291234567
    telephone: varchar('TELEPHONE', { length: 30 }),
    street: varchar('STREET', { length: 255 }),
    houseNumber: varchar('HOUSE_NUMBER', { length: 20 }),
    postalCode: varchar('POSTAL_CODE', { length: 20 }),
    city: varchar('CITY', { length: 255 }),
    // ISO code: BE, NL...
    country: varchar('COUNTRY', { length: 2 }).default('BE').notNull(),
    latitude: decimal('LATITUDE', { precision: 9, scale: 6, mode: 'number' }),
    longitude: decimal('LONGITUDE', { precision: 9, scale: 6, mode: 'number' }),
    website: varchar('WEBSITE', { length: 255 }),
    // Belgian enterprise number, 10 digits without dots (0123456789)
    enterpriseNumber: varchar('ENTERPRISE_NUMBER', { length: 10 }),
    notes: text('NOTES'),
    isActive: tinyint('IS_ACTIVE').default(1).notNull(),
    // The client's own link to the request form, with their details filled
    // in (random, made the first time it's asked for)
    formToken: varchar('FORM_TOKEN', { length: 32 }),
    // Profile picture (a logo or portrait), already cropped to a square in
    // the webapp. The client owns the media row: replacing or removing the
    // picture deletes it.
    photoMediaId: bigint('PHOTO_MEDIA_ID', { mode: 'number' }).references(
      (): AnyMySqlColumn => media.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    // Who added the client; empty once that account is deleted
    createdBy: bigint('CREATED_BY', { mode: 'number' }).references(
      () => user.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    createdAt: timestamp('CREATED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('UPDATED_AT', { mode: 'string' })
      .defaultNow()
      .onUpdateNow()
      .notNull(),
  },
  (table) => [
    unique('idx_client_enterprise_number').on(table.enterpriseNumber),
    unique('idx_client_form_token').on(table.formToken),
    index('idx_client_name').on(table.name),
  ],
);

export interface RequestEventDay {
  // "2026-10-03T14:30" as typed in the form
  start: string;
  end?: string;
}

// Requests from the website's contact form, kept next to the email: what was
// sent, for the commission that's made of it straight away.
export const request = mysqlTable(
  'request',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    // booking: with a location and dates; question: without
    type: varchar('TYPE', { length: 10 })
      .$type<'booking' | 'question'>()
      .notNull(),
    // converted: turned into a commission (COMMISSION.REQUEST_ID)
    status: varchar('STATUS', { length: 10 })
      .$type<'new' | 'handled' | 'converted'>()
      .default('new')
      .notNull(),
    firstName: varchar('FIRST_NAME', { length: 255 }).notNull(),
    surname: varchar('SURNAME', { length: 255 }),
    email: varchar('EMAIL', { length: 255 }).notNull(),
    phone: varchar('PHONE', { length: 50 }),
    message: text('MESSAGE').notNull(),
    companyName: varchar('COMPANY_NAME', { length: 255 }),
    // As typed, and normalized for matching (BE0123456749)
    vatNumber: varchar('VAT_NUMBER', { length: 50 }),
    vatNormalized: varchar('VAT_NORMALIZED', { length: 20 }),
    billingAddress: varchar('BILLING_ADDRESS', { length: 500 }),
    location: varchar('LOCATION', { length: 500 }),
    eventDays: json('EVENT_DAYS').$type<RequestEventDay[]>(),
    // Where in the message the agent found what it filled in
    sources: json('SOURCES').$type<RequestSource[]>(),
    // The website page it was sent from, and its language
    page: varchar('PAGE', { length: 255 }),
    language: varchar('LANGUAGE', { length: 2 }),
    clientId: bigint('CLIENT_ID', { mode: 'number' }).references(
      () => client.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    // How it got its client: the suggestion by vat or email, manual, or
    // sent with the client's own form link
    linkedBy: varchar('LINKED_BY', { length: 10 }).$type<
      'vat' | 'email' | 'manual' | 'link'
    >(),
    createdAt: timestamp('CREATED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('UPDATED_AT', { mode: 'string' })
      .defaultNow()
      .onUpdateNow()
      .notNull(),
  },
  (table) => [
    index('idx_request_client').on(table.clientId),
    index('idx_request_vat').on(table.vatNormalized),
    index('idx_request_status').on(table.status),
  ],
);

// Venues and other places a shoot happens, picked again for later jobs
export const location = mysqlTable(
  'location',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    name: varchar('NAME', { length: 255 }).notNull(),
    street: varchar('STREET', { length: 255 }),
    houseNumber: varchar('HOUSE_NUMBER', { length: 20 }),
    postalCode: varchar('POSTAL_CODE', { length: 20 }),
    city: varchar('CITY', { length: 255 }),
    country: varchar('COUNTRY', { length: 2 }).default('BE').notNull(),
    latitude: decimal('LATITUDE', { precision: 9, scale: 6, mode: 'number' }),
    longitude: decimal('LONGITUDE', { precision: 9, scale: 6, mode: 'number' }),
    // The place on Google Maps it was picked from, so it's picked again
    // instead of saved twice
    googlePlaceId: varchar('GOOGLE_PLACE_ID', { length: 255 }),
    // Practical notes: parking, loading dock, contact on site...
    notes: text('NOTES'),
    isActive: tinyint('IS_ACTIVE').default(1).notNull(),
    createdAt: timestamp('CREATED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('UPDATED_AT', { mode: 'string' })
      .defaultNow()
      .onUpdateNow()
      .notNull(),
  },
  (table) => [
    index('idx_location_name').on(table.name),
    unique('idx_location_google_place').on(table.googlePlaceId),
  ],
);

// The agreement with the client: new (no offer sent yet), an offer
// (declined or confirmed), delivered once the client has the files, invoiced
// and paid by the client (all set by hand), done by itself once the employees
// are paid too, or cancelled
export type CommissionStatus =
  | 'new'
  | 'offer'
  | 'declined'
  | 'confirmed'
  | 'delivered'
  | 'invoiced'
  | 'paid'
  | 'done'
  | 'cancelled';
// How far an assignment's production is (its track and trace), or cancelled
export type AssignmentStatus =
  | 'planned'
  | 'shot'
  | 'selected'
  | 'edited'
  | 'graded'
  | 'delivered'
  | 'cancelled';
export type WorkCategory =
  'corporate' | 'event' | 'wedding' | 'nightlife' | 'other';
// clips: "Short-form" on the screens, all short videos; video is long-form
export type AssignmentType = 'photo' | 'video' | 'clips';

// The agent that works out a commission from a website request: waiting for
// it, done, or given up on (then it stays as the form filled it in). None
// for other commissions, and once someone changes it before the agent did
export type AgentStatus = 'pending' | 'done' | 'failed';
// A passage of a request's message, by its place in it, and what was read
// from it
export type RequestSource = {
  about: 'occasion' | 'work' | 'date' | 'place' | 'budget' | 'details';
  start: number;
  end: number;
};

// The values the agent filled in; null for what the form or a person gave
export type CommissionFilled = {
  title: string | null;
  description?: string | null;
  category: WorkCategory | null;
  location: number | null;
};
export type AssignmentFilled = {
  title: string | null;
  description: string | null;
  periods: string | null;
};

// What the agent has to say beside what it filled in
export interface AgentReport {
  // What is unclear or still to be asked
  notes: string | null;
  // Extra work worth offering this client
  upsell: {
    type: AssignmentType;
    title: string;
    reason: string;
    amount: number | null;
  }[];
}

// Where a price the agent filled in comes from
export interface PriceBasis {
  // Earlier jobs of the same kind, or the standard rates
  source: 'history' | 'rates';
  // How many earlier jobs it was weighed against
  jobs: number;
  // Why this price, in one sentence
  reason: string | null;
  // What holidays make of it, in percent (100: nothing), and which ones
  percentage: number;
  holidays: { title: string; percentage: number }[];
}

// A client's commission, holding one or more assignments
export const commission = mysqlTable(
  'commission',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    clientId: bigint('CLIENT_ID', { mode: 'number' })
      .notNull()
      .references(() => client.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    // The website request it was made from
    requestId: bigint('REQUEST_ID', { mode: 'number' }).references(
      () => request.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    title: varchar('TITLE', { length: 255 }).notNull(),
    description: text('DESCRIPTION'),
    category: varchar('CATEGORY', { length: 20 })
      .$type<WorkCategory>()
      .default('other')
      .notNull(),
    status: varchar('STATUS', { length: 10 })
      .$type<CommissionStatus>()
      .default('new')
      .notNull(),
    // Where it happens, for all its assignments
    locationId: bigint('LOCATION_ID', { mode: 'number' }).references(
      () => location.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    // The agent that works out a request, and what it reports
    agentStatus: varchar('AGENT_STATUS', { length: 10 }).$type<AgentStatus>(),
    agentReport: json('AGENT_REPORT').$type<AgentReport>(),
    // What it filled in itself, to show which values are still its own
    agentFilled: json('AGENT_FILLED').$type<CommissionFilled>(),
    createdBy: bigint('CREATED_BY', { mode: 'number' }).references(
      () => user.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    createdAt: timestamp('CREATED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('UPDATED_AT', { mode: 'string' })
      .defaultNow()
      .onUpdateNow()
      .notNull(),
  },
  (table) => [
    unique('idx_commission_request').on(table.requestId),
    index('idx_commission_client').on(table.clientId),
    index('idx_commission_location').on(table.locationId),
  ],
);

export type AssignmentResponse = 'pending' | 'accepted';

// One job within a commission (photos, video or clips), done by one employee
export const assignment = mysqlTable(
  'assignment',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    commissionId: bigint('COMMISSION_ID', { mode: 'number' })
      .notNull()
      .references(() => commission.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    type: varchar('TYPE', { length: 10 })
      .$type<AssignmentType>()
      .default('photo')
      .notNull(),
    title: varchar('TITLE', { length: 255 }).notNull(),
    description: text('DESCRIPTION'),
    status: varchar('STATUS', { length: 10 })
      .$type<AssignmentStatus>()
      .default('planned')
      .notNull(),
    // Who does it
    employeeId: bigint('EMPLOYEE_ID', { mode: 'number' }).references(
      () => user.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    // The employee's answer: pending until they confirm they're available
    // (accepted); declining takes them off it. None without an employee, or
    // when the one assigning took it on themselves.
    response: varchar('RESPONSE', { length: 10 }).$type<AssignmentResponse>(),
    respondedAt: datetime('RESPONDED_AT', { mode: 'string' }),
    // The last one who said they aren't available, and when; forgotten once
    // someone else is put on it
    declinedBy: bigint('DECLINED_BY', { mode: 'number' }).references(
      () => user.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    declinedAt: datetime('DECLINED_AT', { mode: 'string' }),
    // Who assigned the employee: gets their answer
    assignedBy: bigint('ASSIGNED_BY', { mode: 'number' }).references(
      () => user.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    // A price for this assignment on its own (optional)
    amount: decimal('AMOUNT', { precision: 10, scale: 2, mode: 'number' }),
    // How the agent got to that price; gone once someone changes it
    priceBasis: json('PRICE_BASIS').$type<PriceBasis>(),
    // What else the agent filled in, to show which values are still its own
    agentFilled: json('AGENT_FILLED').$type<AssignmentFilled>(),
    // What the one doing it gets for it (a subcontractor's fee), and when
    // that was paid to them
    fee: decimal('FEE', { precision: 10, scale: 2, mode: 'number' }),
    // By the hour: the rate the fee above follows from, with the job's hours.
    // Empty for a fixed amount
    feeRate: decimal('FEE_RATE', { precision: 10, scale: 2, mode: 'number' }),
    // Their mileage allowance, apart from the fee; paid together with it
    travelFee: decimal('TRAVEL_FEE', {
      precision: 10,
      scale: 2,
      mode: 'number',
    }),
    // A job of several days: there and back every day, or one trip (they stay)
    travelPerDay: tinyint('TRAVEL_PER_DAY').default(1).notNull(),
    feePaidAt: datetime('FEE_PAID_AT', { mode: 'string' }),
    createdAt: timestamp('CREATED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('UPDATED_AT', { mode: 'string' })
      .defaultNow()
      .onUpdateNow()
      .notNull(),
  },
  (table) => [
    index('idx_assignment_commission').on(table.commissionId),
    index('idx_assignment_employee').on(table.employeeId),
  ],
);

// The days or periods of an assignment, in local (Belgian) time as planned
export const assignmentPeriod = mysqlTable(
  'assignment_period',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    assignmentId: bigint('ASSIGNMENT_ID', { mode: 'number' })
      .notNull()
      .references(() => assignment.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    startAt: datetime('START_AT', { mode: 'string' }).notNull(),
    endAt: datetime('END_AT', { mode: 'string' }).notNull(),
    position: int('POSITION').default(1).notNull(),
  },
  (table) => [
    index('idx_period_assignment').on(table.assignmentId),
    index('idx_period_start').on(table.startAt),
  ],
);

// When an assignment reached each production step (its track and trace),
// in local (Belgian) time
export const assignmentStep = mysqlTable(
  'assignment_step',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    assignmentId: bigint('ASSIGNMENT_ID', { mode: 'number' })
      .notNull()
      .references(() => assignment.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    step: varchar('STEP', { length: 10 }).$type<AssignmentStatus>().notNull(),
    reachedAt: datetime('REACHED_AT', { mode: 'string' }).notNull(),
    // Who set it
    setBy: bigint('SET_BY', { mode: 'number' }).references(() => user.id, {
      onDelete: 'set null',
      onUpdate: 'restrict',
    }),
  },
  (table) => [index('idx_step_assignment').on(table.assignmentId)],
);

export const checklistItem = mysqlTable('checklist_item', {
  id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
  name: varchar('NAME', { length: 255 }).notNull(),
  checked: tinyint('CHECKED').default(0).notNull(),
  createdAt: timestamp('CREATED_AT', { mode: 'string' }).defaultNow().notNull(),
});

// Baco counter (webapp, Extra's): every click on the cocktail, when and by whom
export const bacoClick = mysqlTable(
  'baco_click',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    clickedAt: timestamp('CLICKED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
    // Empty once that account is deleted
    clickedBy: bigint('CLICKED_BY', { mode: 'number' }).references(
      () => user.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
  },
  (table) => [index('idx_baco_click_at').on(table.clickedAt)],
);

// The Baco counter's settings (webapp, Instellingen), one row: the hour at
// which a new day of Baco's starts, and what one costs on average. No row:
// 8 o'clock and no price.
export const bacoSetting = mysqlTable('baco_setting', {
  id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
  resetHour: tinyint('RESET_HOUR').default(8).notNull(),
  price: decimal('PRICE', { precision: 8, scale: 2, mode: 'number' }),
  updatedAt: timestamp('UPDATED_AT', { mode: 'string' })
    .defaultNow()
    .onUpdateNow()
    .notNull(),
});

// How many days after its last day a job is to be delivered, per kind of work
// (one row; without it the defaults)
export const deliveryTerm = mysqlTable('delivery_term', {
  id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
  photo: int('PHOTO_DAYS').default(3).notNull(),
  clips: int('CLIPS_DAYS').default(7).notNull(),
  video: int('VIDEO_DAYS').default(21).notNull(),
  updatedAt: timestamp('UPDATED_AT', { mode: 'string' })
    .defaultNow()
    .onUpdateNow()
    .notNull(),
});

// What a job of each kind costs the client when there's no earlier one to go
// by: an amount per job plus one per hour, either may be empty. The hours up
// to MAX_HOURS are in the amount per job, only those above it count
export const standardRate = mysqlTable('standard_rate', {
  type: varchar('TYPE', { length: 10 })
    .$type<AssignmentType>()
    .notNull()
    .primaryKey(),
  perJob: decimal('PER_JOB', { precision: 10, scale: 2, mode: 'number' }),
  maxHours: decimal('MAX_HOURS', { precision: 5, scale: 2, mode: 'number' }),
  perHour: decimal('PER_HOUR', { precision: 10, scale: 2, mode: 'number' }),
});

// Where one category of work (weddings, events…) goes its own way per kind of
// job: its own rate and its own delivery term. What's empty follows the
// general ones above
export const categorySetting = mysqlTable(
  'category_setting',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    category: varchar('CATEGORY', { length: 20 })
      .$type<WorkCategory>()
      .notNull(),
    type: varchar('TYPE', { length: 10 }).$type<AssignmentType>().notNull(),
    perJob: decimal('PER_JOB', { precision: 10, scale: 2, mode: 'number' }),
    maxHours: decimal('MAX_HOURS', { precision: 5, scale: 2, mode: 'number' }),
    perHour: decimal('PER_HOUR', { precision: 10, scale: 2, mode: 'number' }),
    deliveryDays: int('DELIVERY_DAYS'),
  },
  (table) => [
    unique('idx_category_setting_category_type').on(table.category, table.type),
  ],
);

export type CalendarDayKind = 'holiday' | 'day' | 'season';

// The calendar of holidays and special days. The fixed ones are worked out in
// code; one of those only has a row (with its RULE_KEY) once it was changed
// or removed. The others are the team's own, on DATE.
export const calendarDay = mysqlTable('calendar_day', {
  id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
  ruleKey: varchar('RULE_KEY', { length: 40 }).unique('idx_calendar_day_rule'),
  // An own day: its (first) date, and whether it comes back every year
  date: varchar('DATE', { length: 10 }),
  yearly: tinyint('YEARLY').default(1).notNull(),
  title: varchar('TITLE', { length: 255 }).notNull(),
  summary: text('SUMMARY'),
  kind: varchar('KIND', { length: 10 }).$type<CalendarDayKind>().notNull(),
  // How much it matters for social media (0-100)
  relevance: int('RELEVANCE').default(50).notNull(),
  // What a job on that day costs, in percent of the normal price
  percentage: int('PERCENTAGE').default(100).notNull(),
  // A fixed day that was removed
  hidden: tinyint('HIDDEN').default(0).notNull(),
});

// What happened that's for a user: a job they're asked to do, someone's
// answer to one... Shown at the bell in the webapp, and sent as a push
// notification (or an email when they have no push on).
export type NotificationType =
  'assigned' | 'unassigned' | 'accepted' | 'declined';

export interface NotificationData {
  // The job and its commission, as they were then
  assignmentTitle?: string;
  commissionTitle?: string;
  // Its first day, "2027-06-12T14:00"
  startAt?: string | null;
  // Who it's about: the employee who answered, or who assigned
  actorName?: string;
}

export const notification = mysqlTable(
  'notification',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    userId: bigint('USER_ID', { mode: 'number' })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade', onUpdate: 'restrict' }),
    type: varchar('TYPE', { length: 20 }).$type<NotificationType>().notNull(),
    // Who it came from
    actorId: bigint('ACTOR_ID', { mode: 'number' }).references(() => user.id, {
      onDelete: 'set null',
      onUpdate: 'restrict',
    }),
    assignmentId: bigint('ASSIGNMENT_ID', { mode: 'number' }).references(
      () => assignment.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    commissionId: bigint('COMMISSION_ID', { mode: 'number' }).references(
      () => commission.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    data: json('DATA').$type<NotificationData>().notNull(),
    readAt: datetime('READ_AT', { mode: 'string' }),
    createdAt: timestamp('CREATED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (table) => [index('idx_notification_user').on(table.userId, table.createdAt)],
);

// A browser or phone that gets a user's push notifications (Web Push)
export const pushSubscription = mysqlTable(
  'push_subscription',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    userId: bigint('USER_ID', { mode: 'number' })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade', onUpdate: 'restrict' }),
    endpoint: varchar('ENDPOINT', { length: 700 }).notNull(),
    p256dh: varchar('P256DH', { length: 255 }).notNull(),
    auth: varchar('AUTH', { length: 255 }).notNull(),
    createdAt: timestamp('CREATED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('idx_push_subscription_endpoint').on(table.endpoint),
    index('idx_push_subscription_user').on(table.userId),
  ],
);

// Social media planner (webapp, Marketing): posts planned for the company's
// channels. A suggestion (later from the AI helper) becomes a draft, then
// confirmed once it's ready to go out on its day
/**
 * A photo of the pipeline in a post: its id there, a thumbnail the webapp can
 * show (served by the NAS), and what the pipeline made of it.
 */
export interface SocialPostPhoto {
  ref: string;
  thumbnailUrl: string | null;
  category: string | null;
  score: number | null;
}

export const socialPost = mysqlTable(
  'social_post',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    title: varchar('TITLE', { length: 255 }).notNull(),
    caption: text('CAPTION'),
    // instagram, facebook, linkedin, tiktok, youtube, pinterest, google
    platforms: json('PLATFORMS').$type<string[]>().notNull(),
    // photo, carousel, video, story, text
    contentType: varchar('CONTENT_TYPE', { length: 20 }).notNull(),
    // suggested, draft, confirmed
    status: varchar('STATUS', { length: 20 }).default('draft').notNull(),
    // Local (Belgian) date and time it goes out
    plannedAt: datetime('PLANNED_AT', { mode: 'string' }).notNull(),
    // For the team, not posted
    notes: text('NOTES'),
    // Empty once that account is deleted (and for the AI's suggestions)
    createdBy: bigint('CREATED_BY', { mode: 'number' }).references(
      () => user.id,
      { onDelete: 'set null' },
    ),
    // manual (the team) or planner (the content planner on the NAS). Stays
    // planner once the team takes a suggestion over: how many get used
    origin: varchar('ORIGIN', { length: 10 }).default('manual').notNull(),
    // The album its photos come from: a commission
    commissionId: bigint('COMMISSION_ID', { mode: 'number' }).references(
      () => commission.id,
      { onDelete: 'set null' },
    ),
    // The pipeline's photos, as references: the photos stay on the NAS
    photos: json('PHOTOS').$type<SocialPostPhoto[]>(),
    // The context items it builds on (context_item ids)
    contextItemIds: json('CONTEXT_ITEM_IDS').$type<number[]>(),
    // Why the planner suggests it, and which models made it
    reason: text('REASON'),
    modelVersion: varchar('MODEL_VERSION', { length: 255 }),
    createdAt: timestamp('CREATED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('UPDATED_AT', { mode: 'string' })
      .defaultNow()
      .onUpdateNow()
      .notNull(),
  },
  (table) => [
    index('idx_social_post_planned').on(table.plannedAt),
    index('idx_social_post_origin').on(table.origin, table.status),
    index('idx_social_post_status').on(table.status),
  ],
);

// Context for the social media planner (webapp, Marketing > Context): what
// the AI agents found (news, events, the platforms' algorithms) and the
// team's own items, each scored for how much it matters to us. The fixed
// calendar (holidays...) is worked out in code, not stored
export const contextItem = mysqlTable(
  'context_item',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    // news, events, platforms, manual
    source: varchar('SOURCE', { length: 20 }).notNull(),
    title: varchar('TITLE', { length: 255 }).notNull(),
    summary: text('SUMMARY'),
    url: varchar('URL', { length: 1000 }),
    sourceName: varchar('SOURCE_NAME', { length: 255 }),
    // The day it's about (an event), and until when it's worth using
    eventDate: date('EVENT_DATE', { mode: 'string' }),
    relevantUntil: date('RELEVANT_UNTIL', { mode: 'string' }),
    // 0-100: how much it matters to us, and why (the reviewing agent)
    relevance: tinyint('RELEVANCE').default(50).notNull(),
    reason: text('REASON'),
    platforms: json('PLATFORMS').$type<string[]>().notNull(),
    // event, corporate, nightlife, wedding, general
    niches: json('NICHES').$type<string[]>().notNull(),
    // A manual item that comes back every year on its date
    yearly: tinyint('YEARLY').default(0).notNull(),
    pinned: tinyint('PINNED').default(0).notNull(),
    dismissed: tinyint('DISMISSED').default(0).notNull(),
    // The same find again isn't stored twice
    fingerprint: varchar('FINGERPRINT', { length: 64 }).notNull(),
    createdAt: timestamp('CREATED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('UPDATED_AT', { mode: 'string' })
      .defaultNow()
      .onUpdateNow()
      .notNull(),
  },
  (table) => [
    unique('idx_context_item_fingerprint').on(table.fingerprint),
    index('idx_context_item_source').on(table.source, table.relevance),
  ],
);

// Each time an agent looked for context: when, how it went, what it found
export const contextRun = mysqlTable(
  'context_run',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    source: varchar('SOURCE', { length: 20 }).notNull(),
    startedAt: timestamp('STARTED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
    finishedAt: timestamp('FINISHED_AT', { mode: 'string' }),
    // running, ok, error
    status: varchar('STATUS', { length: 10 }).default('running').notNull(),
    // Who searched and who scored
    model: varchar('MODEL', { length: 255 }),
    found: int('FOUND').default(0).notNull(),
    added: int('ADDED').default(0).notNull(),
    message: text('MESSAGE'),
  },
  (table) => [
    index('idx_context_run_source').on(table.source, table.startedAt),
  ],
);

// Reference posts for the social media planner (webapp, Marketing >
// Referentieposts): posts per platform whose text we like, ours or others'.
// The AI that writes the captions of suggested posts learns our tone from them
export const referencePost = mysqlTable(
  'reference_post',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    // instagram, facebook, linkedin, tiktok, youtube, pinterest, google
    platform: varchar('PLATFORM', { length: 20 }).notNull(),
    // A short label for the list (optional)
    title: varchar('TITLE', { length: 255 }),
    // The post's text: what the AI learns from
    caption: text('CAPTION').notNull(),
    // photo, carousel, video, story, text
    contentType: varchar('CONTENT_TYPE', { length: 20 }),
    // event, corporate, nightlife, wedding, general
    niches: json('NICHES').$type<string[]>().notNull(),
    url: varchar('URL', { length: 1000 }),
    // Ours, or another account's (for inspiration)
    own: tinyint('OWN').default(1).notNull(),
    // What's good about it: tone, structure, hashtags, call to action...
    notes: text('NOTES'),
    // Off: kept, but not given to the AI
    active: tinyint('ACTIVE').default(1).notNull(),
    createdBy: bigint('CREATED_BY', { mode: 'number' }).references(
      () => user.id,
      { onDelete: 'set null' },
    ),
    createdAt: timestamp('CREATED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('UPDATED_AT', { mode: 'string' })
      .defaultNow()
      .onUpdateNow()
      .notNull(),
  },
  (table) => [
    index('idx_reference_post_platform').on(table.platform, table.active),
  ],
);
