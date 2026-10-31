import {
  type AnyMySqlColumn,
  mysqlTable,
  varchar,
  int,
  bigint,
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
    index('idx_client_name').on(table.name),
  ],
);

export const checklistItem = mysqlTable('checklist_item', {
  id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
  name: varchar('NAME', { length: 255 }).notNull(),
  checked: tinyint('CHECKED').default(0).notNull(),
  createdAt: timestamp('CREATED_AT', { mode: 'string' }).defaultNow().notNull(),
});
