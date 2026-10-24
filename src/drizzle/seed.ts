import { drizzle } from 'drizzle-orm/mysql2';
import * as mysql from 'mysql2/promise';
import * as argon2 from 'argon2';
import { eq } from 'drizzle-orm';
import * as schema from './schema';
import { Role } from '../common/enums';

// Creates the admin account for SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD from
// the env file, or resets an existing one (name, password, role, active).

const connection = mysql.createPool({
  uri: process.env.DATABASE_URL,
  connectionLimit: 5,
});

const db = drizzle(connection, {
  schema,
  mode: 'default',
});

async function seedAdmin() {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!email || !password) {
    throw new Error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD must be set');
  }

  console.log('📍 Seeding admin user...');

  const hash = await argon2.hash(password, {
    type: argon2.argon2id,
    hashLength: parseInt(process.env.AUTH_HASH_LENGTH || '32'),
    timeCost: parseInt(process.env.AUTH_HASH_TIME_COST || '6'),
    memoryCost: parseInt(process.env.AUTH_HASH_MEMORY_COST || '65536'),
  });

  // Applied to a new account and to an existing one alike
  const admin = {
    name: 'Hendrik',
    lastname: 'Senechal',
    password: hash,
    role: Role.ADMINISTRATOR,
    active: 1,
  };

  const [existing] = await db
    .select()
    .from(schema.user)
    .where(eq(schema.user.email, email));

  if (existing) {
    await db
      .update(schema.user)
      .set(admin)
      .where(eq(schema.user.id, existing.id));
  } else {
    await db.insert(schema.user).values({ email, ...admin });
  }

  console.log('✅ Admin user seeded successfully\n');
}

async function main() {
  try {
    await seedAdmin();
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
