// What a planned social media post can be: where it goes, what it is and
// how far along it is

export const PLATFORMS = [
  'instagram',
  'facebook',
  'linkedin',
  'tiktok',
  'youtube',
  'pinterest',
  'google',
] as const;
export type Platform = (typeof PLATFORMS)[number];

export const CONTENT_TYPES = [
  'photo',
  'carousel',
  'video',
  'story',
  'text',
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

// A suggestion (later from the AI helper), a draft being worked on, or
// confirmed: ready to go out on its day
export const POST_STATUSES = ['suggested', 'draft', 'confirmed'] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

// The longest caption each platform takes (the webapp warns past it)
export const CAPTION_LIMITS: Record<Platform, number> = {
  instagram: 2200,
  facebook: 63206,
  linkedin: 3000,
  tiktok: 4000,
  youtube: 5000,
  pinterest: 500,
  google: 1500,
};

// Who made it: the team, or the content planner (the photo pipeline on the
// NAS), whose suggestions keep that origin once the team takes them over
export const ORIGINS = ['manual', 'planner'] as const;
export type Origin = (typeof ORIGINS)[number];

// At most this many photos in one post (Instagram's carousel limit)
export const MAX_PHOTOS = 20;

// Which posts the list shows: from today on, before today, or all
export const WHEN = ['upcoming', 'past', 'all'] as const;
export type When = (typeof WHEN)[number];
