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
  primaryKey,
  smallint,
} from 'drizzle-orm/mysql-core';
import { ColorMode, Role, Theme } from '../common/enums';

export interface MediaVariant {
  width: number;
  storageKey: string;
  sizeBytes: number;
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
});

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

// Requests from the website's contact form, kept next to the email. Linked to
// a client by hand; a company with the same VAT number or a private client
// with the same email is suggested.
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
  (table) => [index('idx_location_name').on(table.name)],
);

// The agreement with the client: an offer (declined or confirmed), done once
// every assignment is delivered, or cancelled
export type CommissionStatus =
  'offer' | 'declined' | 'confirmed' | 'done' | 'cancelled';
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
export type AssignmentType = 'photo' | 'video' | 'clips';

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
    // The website request it was made from (that request is then converted)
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
      .default('offer')
      .notNull(),
    // Where it happens, for all its assignments
    locationId: bigint('LOCATION_ID', { mode: 'number' }).references(
      () => location.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    // The payment, apart from the production: invoiced, then paid
    invoicedAt: datetime('INVOICED_AT', { mode: 'string' }),
    paidAt: datetime('PAID_AT', { mode: 'string' }),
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
    // Who assigned the employee: gets their answer
    assignedBy: bigint('ASSIGNED_BY', { mode: 'number' }).references(
      () => user.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    // A price for this assignment on its own (optional)
    amount: decimal('AMOUNT', { precision: 10, scale: 2, mode: 'number' }),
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

// What the work costs (webapp, Werk > Kosten): one purchase document (an
// invoice, a receipt) from a supplier, with what of it counts for the work
// and how much of its VAT may be deducted
export type CostCategory =
  | 'goods'
  | 'small_purchases'
  | 'equipment'
  | 'equipment_rental'
  | 'software'
  | 'subcontracting'
  | 'travel'
  | 'car'
  | 'restaurant'
  | 'phone_internet'
  | 'office'
  | 'marketing'
  | 'training'
  | 'insurance'
  | 'bank'
  | 'other';
export const cost = mysqlTable(
  'cost',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    // The document's date; booked on another day when BOOKING_DATE is set
    date: date('DATE', { mode: 'string' }).notNull(),
    bookingDate: date('BOOKING_DATE', { mode: 'string' }),
    dueDate: date('DUE_DATE', { mode: 'string' }),
    // The invoice's number
    reference: varchar('REFERENCE', { length: 100 }),
    description: varchar('DESCRIPTION', { length: 255 }),
    // An invoice that meets the VAT rules (a receipt doesn't)
    validVatInvoice: tinyint('VALID_VAT_INVOICE').default(1).notNull(),
    category: varchar('CATEGORY', { length: 30 })
      .$type<CostCategory>()
      .default('other')
      .notNull(),
    // Percentages: what's for the work, and of the VAT what may be deducted
    professionalUse: tinyint('PROFESSIONAL_USE').default(100).notNull(),
    vatDeduction: tinyint('VAT_DEDUCTION').default(100).notNull(),
    // As on the document: with or without VAT, at that rate
    amount: decimal('AMOUNT', {
      precision: 10,
      scale: 2,
      mode: 'number',
    }).notNull(),
    amountIncludesVat: tinyint('AMOUNT_INCLUDES_VAT').default(0).notNull(),
    vatRate: tinyint('VAT_RATE').default(21).notNull(),
    supplierId: bigint('SUPPLIER_ID', { mode: 'number' }).references(
      (): AnyMySqlColumn => supplier.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    commissionId: bigint('COMMISSION_ID', { mode: 'number' }).references(
      () => commission.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    remarks: text('REMARKS'),
    // The receipt or invoice itself (an image or a PDF)
    receiptMediaId: bigint('RECEIPT_MEDIA_ID', { mode: 'number' }).references(
      () => media.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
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
    index('idx_cost_date').on(table.date),
    index('idx_cost_commission').on(table.commissionId),
    index('idx_cost_supplier').on(table.supplierId),
  ],
);

// Who costs come from (webapp, Werk > Kosten > Leveranciers). Its default
// category and percentages fill in a new cost from it.
export type SupplierType = 'be_company' | 'foreign_company' | 'private';
export const supplier = mysqlTable(
  'supplier',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    type: varchar('TYPE', { length: 20 })
      .$type<SupplierType>()
      .default('be_company')
      .notNull(),
    // Belgian: 10 digits (0123456789); foreign: the VAT number as typed
    enterpriseNumber: varchar('ENTERPRISE_NUMBER', { length: 30 }),
    name: varchar('NAME', { length: 255 }).notNull(),
    email: varchar('EMAIL', { length: 255 }),
    telephone: varchar('TELEPHONE', { length: 30 }),
    street: varchar('STREET', { length: 255 }),
    houseNumber: varchar('HOUSE_NUMBER', { length: 20 }),
    box: varchar('BOX', { length: 20 }),
    postalCode: varchar('POSTAL_CODE', { length: 20 }),
    city: varchar('CITY', { length: 255 }),
    country: varchar('COUNTRY', { length: 2 }).default('BE').notNull(),
    defaultCategory: varchar('DEFAULT_CATEGORY', {
      length: 30,
    }).$type<CostCategory>(),
    defaultProfessionalUse: tinyint('DEFAULT_PROFESSIONAL_USE')
      .default(100)
      .notNull(),
    defaultVatDeduction: tinyint('DEFAULT_VAT_DEDUCTION')
      .default(100)
      .notNull(),
    remarks: text('REMARKS'),
    createdAt: timestamp('CREATED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('UPDATED_AT', { mode: 'string' })
      .defaultNow()
      .onUpdateNow()
      .notNull(),
  },
  (table) => [index('idx_supplier_name').on(table.name)],
);

// A closed quarter of a fiscal year (the calendar year): what's booked in it
// (costs by their booking day, commissions by the day they end) can no longer
// change. Closed in order; closing the fourth closes the year.
export const fiscalQuarter = mysqlTable(
  'fiscal_quarter',
  {
    year: smallint('YEAR').notNull(),
    quarter: tinyint('QUARTER').notNull(),
    closedBy: bigint('CLOSED_BY', { mode: 'number' }).references(
      () => user.id,
      { onDelete: 'set null', onUpdate: 'restrict' },
    ),
    closedAt: timestamp('CLOSED_AT', { mode: 'string' }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.year, table.quarter] })],
);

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
