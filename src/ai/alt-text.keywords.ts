// The most important search terms of seo-keywords-mirco-photo.pdf (priority
// 1, Gent and Oost-Vlaanderen only), ten per language. The alt text
// generator gets the ones that fit the photo's page and uses at most one, and
// only when it reads naturally: a photo's alt text describes the photo first.
export type AltLanguage = 'nl' | 'en';

type Niche = 'general' | 'corporate' | 'wedding' | 'nightlife';

const KEYWORDS: Record<Niche, Record<AltLanguage, string[]>> = {
  general: {
    nl: ['fotograaf Gent', 'fotograaf Oost-Vlaanderen'],
    en: ['photographer Ghent', 'photographer East Flanders'],
  },
  corporate: {
    nl: [
      'bedrijfsfotograaf Gent',
      'corporate fotograaf Gent',
      'eventfotograaf Gent',
    ],
    en: [
      'corporate photographer Ghent',
      'business photographer Ghent',
      'event photographer Ghent',
      'corporate event photographer Ghent',
    ],
  },
  wedding: {
    nl: [
      'trouwfotograaf Gent',
      'huwelijksfotograaf Gent',
      'trouwfotograaf Oost-Vlaanderen',
    ],
    en: ['wedding photographer Ghent', 'wedding photographer East Flanders'],
  },
  nightlife: {
    nl: ['nightlife fotograaf Gent', 'festivalfotograaf Gent'],
    en: ['nightlife photographer Ghent', 'festival photographer Ghent'],
  },
};

// Which niche a website page is about (home and about cover all of them)
const PAGE_NICHES: Record<string, Niche[]> = {
  event: ['corporate'],
  wedding: ['wedding'],
  nightlife: ['nightlife'],
  home: ['corporate', 'wedding', 'nightlife'],
  about: ['corporate', 'wedding', 'nightlife'],
};

/** The keywords for a photo on `page` (any page when it isn't on one). */
export function keywordsFor(
  page: string | null,
  language: AltLanguage,
): string[] {
  const niches = (page && PAGE_NICHES[page]) || [
    'corporate',
    'wedding',
    'nightlife',
  ];
  return [...niches, 'general' as const].flatMap(
    (niche) => KEYWORDS[niche][language],
  );
}

/** Every keyword in both languages, for translating one into the other. */
export const KEYWORD_PAIRS = Object.values(KEYWORDS).map(({ nl, en }) => ({
  nl,
  en,
}));
