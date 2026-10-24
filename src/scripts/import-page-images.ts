// Uploads the images a website page currently ships with (the frontend's
// src/assets) into its slots, through PageService.setImage - so running it
// again replaces every slot and deletes the previous files.
//
//   node dist/scripts/import-page-images.js <path to frontend src/assets> <page[:section[:from]]...>
//
// e.g. "nightlife" (every section), "nightlife:videos event:videos", or
// "about:team:4" (that section from slot 4 on, for newly added slots). Only
// what you name is imported, so files changed through the admin elsewhere
// stay untouched. See the db:import-pages scripts in package.json.
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { readFileSync } from 'fs';
import { basename, extname, join, resolve } from 'path';
import { AppModule } from '../app.module';
import { PageService } from '../page/page.service';

// Section -> image files (relative to src/assets), in slot order
const PAGE_IMAGES: Record<string, Record<string, string[]>> = {
  home: {
    // Same order as the landing tiles
    tiles: [
      'landing/event.jpg',
      'landing/wedding.jpg',
      'landing/nightlife.jpg',
      'landing/contact.jpg',
      'landing/about.jpg',
    ],
  },
  about: {
    portrait: ['about/crew/presspic-mirco.jpg'],
    hendrik: ['about/crew/presspic-hendrik.jpg'],
    // Same order as the team slider
    team: [
      'about/crew/presspic-mirco.jpg',
      'about/crew/presspic-hendrik.jpg',
      'about/crew/presspic-matteo.jpg',
      'about/crew/presspic-noah.jpg',
      'about/crew/presspic-alp.jpg',
    ],
    bts: range(1, 5).map((n) => `about/bts/bts-${n}.jpg`),
  },
  nightlife: {
    hero: ['landing/nightlife.jpg'],
    intro: ['prtf-night/prtf-night-21.jpg', 'prtf-night/prtf-night-23.jpg'],
    'work-festival': range(1, 20).map((n) => `prtf-night/prtf-night-${n}.jpg`),
    socials: [
      'prtf-night/philosophy/averagerob-post.jpg',
      'prtf-night/philosophy/tagmag-post.jpg',
      'prtf-night/philosophy/ninablack-post.jpg',
    ],
    'social-avatars': [
      'prtf-night/philosophy/averagerob-profile-pic.jpg',
      'prtf-night/philosophy/tagmag-profile-pic.jpg',
      'prtf-night/philosophy/ninablack-profile-pic.jpg',
    ],
    services: [
      'prtf-night/services/dj-trio-crowd.jpg',
      'prtf-night/services/dj-portrait.jpg',
      'prtf-night/services/candid-promo.jpg',
      'prtf-night/services/photobooth.jpg',
    ],
    'work-nightlife': range(21, 40).map(
      (n) => `prtf-night/prtf-night-${n}.jpg`,
    ),
    'video-covers': [
      'prtf-night/video/aftermovie-cover.jpg',
      'prtf-night/video/artist-promo-cover.jpg',
      'prtf-night/video/social-cuts-cover.jpg',
    ],
    videos: [
      'prtf-night/video/aftermovie.mp4',
      'prtf-night/video/artist-promo.mp4',
      'prtf-night/video/social-cuts.mp4',
    ],
  },
  event: {
    hero: ['landing/event.jpg'],
    intro: ['prtf-event/prtf-event-21.jpg', 'prtf-event/prtf-event-25.jpg'],
    'work-event': range(1, 20).map((n) => `prtf-event/prtf-event-${n}.jpg`),
    // Same order as the service cards on the page; the photobooth card used
    // the nightlife photo, the event page now gets its own copy
    services: [
      'prtf-event/prtf-event-5.jpg',
      'prtf-event/prtf-event-33.jpg',
      'prtf-event/prtf-event-29.jpg',
      'prtf-event/prtf-event-39.jpg',
      'prtf-event/prtf-event-18.jpg',
      'prtf-night/services/photobooth.jpg',
    ],
    'work-corporate': range(21, 40).map(
      (n) => `prtf-event/prtf-event-${n}.jpg`,
    ),
    'video-covers': [
      'prtf-event/video/aftermovie-cover.jpg',
      'prtf-event/video/artist-promo-cover.jpg',
      'prtf-event/video/social-cuts-cover.jpg',
    ],
    videos: [
      'prtf-event/video/aftermovie.mp4',
      'prtf-event/video/artist-promo.mp4',
      'prtf-event/video/social-cuts.mp4',
    ],
  },
  wedding: {
    hero: ['landing/wedding.jpg'],
    process: [
      'prtf-wedding/process/first-look.jpg',
      'prtf-wedding/process/koppel-shoot.jpg',
      'prtf-wedding/process/ceremonie.jpg',
      'prtf-wedding/process/trouwfeest.jpg',
      'prtf-wedding/process/golden-hour.jpg',
    ],
    'work-ceremony': range(1, 20).map(
      (n) => `prtf-wedding/prtf-wedding-${n}.jpg`,
    ),
    'work-reception': range(21, 40).map(
      (n) => `prtf-wedding/prtf-wedding-${n}.jpg`,
    ),
  },
};

const MIME_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

function toUploadedFile(path: string): Express.Multer.File {
  const buffer = readFileSync(path);

  return {
    buffer,
    originalname: basename(path),
    mimetype: MIME_TYPES[extname(path).toLowerCase()] ?? 'image/jpeg',
    size: buffer.length,
  } as Express.Multer.File;
}

async function main() {
  const [assetsDir, ...targets] = process.argv.slice(2);
  // "page" means every section of that page, "page:section" just that one,
  // "page:section:n" that one from slot n on
  const jobs = targets.map((target) => {
    const [page, section, from] = target.split(':');
    const start = from ? Number(from) : 1;
    const sections = PAGE_IMAGES[page];
    const names = section ? [section] : Object.keys(sections ?? {});
    const valid =
      sections &&
      names.every((name) => sections[name]) &&
      Number.isInteger(start) &&
      start >= 1;

    return { target, page, names, start, valid };
  });
  const invalid = jobs.filter((job) => !job.valid).map((job) => job.target);

  if (!assetsDir || jobs.length === 0 || invalid.length > 0) {
    throw new Error(
      `Usage: import-page-images <frontend src/assets dir> <page[:section]...> (pages: ${Object.keys(PAGE_IMAGES).join(', ')})` +
        (invalid.length ? ` - unknown: ${invalid.join(', ')}` : ''),
    );
  }

  const logger = new Logger('ImportPageImages');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'error', 'warn'],
  });

  try {
    const pageService = app.get(PageService);

    for (const { page, names, start } of jobs) {
      for (const section of names) {
        const files = PAGE_IMAGES[page][section];
        for (const [index, file] of files.entries()) {
          if (index + 1 < start) continue;
          await pageService.setImage(
            page,
            section,
            index + 1,
            toUploadedFile(join(resolve(assetsDir), file)),
            {},
          );
        }
        logger.log(
          `${page} / ${section}: ${files.length - Math.min(start - 1, files.length)} file(s)`,
        );
      }
    }
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
