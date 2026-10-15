import {
  mysqlTable,
  varchar,
  int,
  bigint,
  timestamp,
  index,
  tinyint,
} from 'drizzle-orm/mysql-core';
import { Role } from '../common/enums';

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
    alt: varchar('ALT', { length: 255 }),
    category: varchar('CATEGORY', { length: 50 }),
    createdAt: timestamp('CREATED_AT', { mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (table) => [index('idx_media_category').on(table.category)],
);
