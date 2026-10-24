// Adds the WebP variants (and width/height) to page images uploaded before
// variants existed. New uploads get them automatically; running this again
// only handles images that still have none.
//
//   node dist/scripts/generate-variants.js
//
// See the db:variants scripts in package.json.
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { and, eq, isNull, like } from 'drizzle-orm';
import { AppModule } from '../app.module';
import {
  DrizzleAsyncProvider,
  type DatabaseProvider,
} from '../drizzle/drizzle.provider';
import { media, pageImage } from '../drizzle/schema';
import { StorageService } from '../storage/storage.service';
import { ImageVariantsService, allKeys } from '../media/image-variants.service';

async function main() {
  const logger = new Logger('GenerateVariants');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'error', 'warn'],
  });

  try {
    const db = app.get<DatabaseProvider>(DrizzleAsyncProvider);
    const storage = app.get(StorageService);
    const imageVariants = app.get(ImageVariantsService);

    const rows = await db
      .select({ media })
      .from(pageImage)
      .innerJoin(media, eq(media.id, pageImage.mediaId))
      .where(and(isNull(media.variants), like(media.contentType, 'image/%')));

    logger.log(`${rows.length} image(s) without variants`);

    for (const [index, { media: row }] of rows.entries()) {
      const buffer = await storage.download(row.storageKey);
      const info = await imageVariants.create(
        row.storageKey,
        buffer,
        row.contentType,
      );

      try {
        await db.update(media).set(info).where(eq(media.id, row.id));
      } catch (error) {
        await imageVariants.deleteKeys(
          allKeys({
            storageKey: row.storageKey,
            variants: info.variants,
          }).slice(1),
        );
        throw error;
      }

      logger.log(
        `${index + 1}/${rows.length} ${row.storageKey}: ${info.variants?.length ?? 0} variant(s)`,
      );
    }
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
