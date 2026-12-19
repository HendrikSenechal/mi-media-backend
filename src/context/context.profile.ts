import { type WorkCategory } from '../drizzle/schema';
import { type Niche } from './context.constants';

/**
 * Who we are: the context agents judge what's worth knowing by it, and the
 * content planner (the photo pipeline on the NAS) gets it with its context.
 */
export const BUSINESS = `Mirco Photo is a photo and video company from Gent (Belgium) that works all over Flanders.
Its work: event and corporate photography (company events, conferences, team portraits), nightlife (clubs, festivals, parties, aftermovies) and weddings.
Its customers: event organisers, clubs and festivals, companies (HR and marketing) and couples.
It posts on Instagram, Facebook, LinkedIn, TikTok, YouTube, Pinterest and its Google Business profile, in Dutch.`;

// Posts are planned in Belgian time
export const TIMEZONE = 'Europe/Brussels';

/** A commission's kind of work (an album's) as a context niche: the same, but "other" is general. */
export const NICHE_OF_CATEGORY: Record<WorkCategory, Niche> = {
  event: 'event',
  corporate: 'corporate',
  nightlife: 'nightlife',
  wedding: 'wedding',
  other: 'general',
};
