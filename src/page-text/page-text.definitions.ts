// The texts of each website page that can be edited in the admin. A key is
// the site's own translation key (src/i18n/locales/*.json in the frontend),
// so an edited text simply replaces the default; only listed keys can be
// saved. `group` and `field` name the text in the admin; `multiline`
// gives it a larger field; `shared` is one value for both languages (an
// e-mail address, a link), edited in a single field; `toggle` is a
// section's visibility ("hidden", or empty for shown), a switch in the
// admin (see visibility() below).

export const TEXT_LANGUAGES = ['nl', 'en'] as const;
export type TextLanguage = (typeof TEXT_LANGUAGES)[number];

export interface TextDefinition {
  key: string;
  group: string;
  field: string;
  multiline?: boolean;
  shared?: boolean;
  toggle?: boolean;
}

// Whether a section shows on the page: the switch in its admin card
const visibility = (page: string, section: string, group: string): TextDefinition => ({
  key: `visibility.${page}.${section}`,
  group,
  field: 'visible',
  shared: true,
  toggle: true,
});

// The five landing tiles, each with a title, a description and a button
const landingTile = (tile: string): TextDefinition[] => [
  { key: `landing.tiles.${tile}.title`, group: tile, field: 'title' },
  {
    key: `landing.tiles.${tile}.description`,
    group: tile,
    field: 'description',
    multiline: true,
  },
  { key: `landing.tiles.${tile}.cta`, group: tile, field: 'cta' },
];

// Shorthand for a list of texts in one group
const group = (
  name: string,
  fields: [field: string, key: string, multiline?: boolean][],
): TextDefinition[] =>
  fields.map(([field, key, multiline]) => ({
    key,
    group: name,
    field,
    ...(multiline ? { multiline } : {}),
  }));

const P = 'portfolio';

export const TEXT_DEFINITIONS: Record<string, TextDefinition[]> = {
  home: [
    ...['event', 'wedding', 'nightlife', 'contact', 'about'].flatMap(
      landingTile,
    ),
    { key: 'landing.swipeDown', group: 'general', field: 'swipeDown' },
    // The footer, on every page (edited here, with the home page)
    ...group('footer', [
      ['title', 'footer.ctaTitle'],
      ['sub', 'footer.ctaSubtitle'],
      ['newsletterTitle', 'footer.newsletterTitle'],
    ]),
    // The contact details, also in the menu and on the about page
    ...(['email', 'vat', 'instagram', 'facebook', 'linkedin'] as const).map(
      (field): TextDefinition => ({
        key: `contactInfo.${field}`,
        group: 'footer',
        field,
        shared: true,
      }),
    ),
    { key: 'footer.referencesTitle', group: 'footer', field: 'referencesTitle' },
  ],
  // In page order. The services cards show s1, s4, s2, s3 (in that order).
  nightlife: [
    ...group('hero', [
      ['eyebrowPrefix', `${P}.nightlifeHero.eyebrowPrefix`],
      ['eyebrowAccent', `${P}.nightlifeHero.eyebrowAccent`],
      ['headline1', `${P}.nightlifeHero.headline1`],
      ['headline2', `${P}.nightlifeHero.headline2`],
      ['button1', `${P}.nightlifeHero.button1`],
      ['button2', `${P}.nightlifeHero.button2`],
      ['badge', `${P}.nightlifeHero.badge`],
    ]),
    ...group('intro', [
      ['eyebrow', `${P}.nightlifeIntro.eyebrow`],
      ['eyebrowShort', `${P}.nightlifeIntro.eyebrowShort`],
      ['title', `${P}.nightlifeIntro.title`],
      ['lead2', `${P}.nightlifeIntro.lead2`],
      ['copy', `${P}.nightlifeIntro.copy`, true],
      // The figures under the description and their names
      ...(['photos', 'events', 'years'].flatMap((stat, i) => [
        [`stat${i + 1}Value`, `${P}.nightlifeStats.${stat}Value`],
        [`stat${i + 1}Name`, `${P}.nightlifeStats.${stat}`],
      ]) as [string, string][]),
      ['cta', `${P}.nightlifeCta.intro`],
      ['clientsTitle', `${P}.nightlifeIntro.clientsTitle`],
    ]),
    ...group('workFestival', [
      ['eyebrow', `${P}.work.nightEyebrow1`],
      ['title', `${P}.work.nightTitle1`],
    ]),
    ...group('philosophy', [
      ['eyebrow', `${P}.philosophy.eyebrow`],
      ['quote', `${P}.philosophy.quote`, true],
      ['cta', `${P}.nightlifeCta.socials`],
      ['handle', `${P}.philosophy.handle`],
    ]),
    ...[1, 2, 3].flatMap((n) =>
      group(`post${n}`, [
        ['username', `${P}.philosophy.p${n}User`],
        ['likes', `${P}.philosophy.p${n}Likes`],
        ['caption', `${P}.philosophy.p${n}Copy`, true],
      ]),
    ),
    ...group('services', [
      ['eyebrow', `${P}.services.eyebrow`],
      ['title', `${P}.services.title`],
      ['cta', `${P}.nightlifeCta.services`],
    ]),
    ...[1, 4, 2, 3].flatMap((s, i) =>
      group(`service${i + 1}`, [
        ['title', `${P}.services.s${s}Title`],
        ['copy', `${P}.services.s${s}Copy`, true],
      ]),
    ),
    ...group('workNightlife', [
      ['eyebrow', `${P}.work.nightEyebrow2`],
      ['title', `${P}.work.nightTitle2`],
    ]),
    ...group('video', [
      ['eyebrow', `${P}.video.showcase.eyebrow`],
      ['quote', `${P}.video.showcase.quote`, true],
      ['sub', `${P}.video.showcase.sub`],
      ['cta', `${P}.nightlifeCta.video`],
      ['handle', `${P}.video.showcase.handle`],
    ]),
    ...[1, 2, 3].flatMap((n) =>
      group(`video${n}`, [
        ['title', `${P}.video.showcase.i${n}Title`],
        ['label', `${P}.video.showcase.i${n}Label`],
      ]),
    ),
  ],
  // Corporate & event, in page order (same structure as nightlife)
  event: [
    ...group('hero', [
      ['eyebrowPrefix', `${P}.eventHero.eyebrowPrefix`],
      ['eyebrowAccent', `${P}.eventHero.eyebrowAccent`],
      ['headline1', `${P}.eventHero.headline1`],
      ['headline2Accent', `${P}.eventHero.headline2Accent`],
      ['headline2', `${P}.eventHero.headline2`],
      ['button1', `${P}.eventHero.button1`],
      ['button2', `${P}.eventHero.button2`],
      ['badge', `${P}.eventHero.badge`],
    ]),
    ...group('intro', [
      ['eyebrow', `${P}.corporateIntro.eyebrow`],
      ['title', `${P}.corporateIntro.title`],
      ['lead2', `${P}.corporateIntro.lead2`],
      ['copy', `${P}.corporateIntro.copy`, true],
      // The figures under the description and their names
      ...(['photos', 'events', 'years'].flatMap((stat, i) => [
        [`stat${i + 1}Value`, `${P}.eventStats.${stat}Value`],
        [`stat${i + 1}Name`, `${P}.eventStats.${stat}`],
      ]) as [string, string][]),
      ['cta', `${P}.corporateCta.intro`],
      ['clientsTitle', `${P}.corporateIntro.clientsTitle`],
    ]),
    ...group('workEvent', [
      ['eyebrow', `${P}.work.eventEyebrow1`],
      ['title', `${P}.work.eventTitle1`],
    ]),
    ...group('services', [
      ['eyebrow', `${P}.corporateServices.eyebrow`],
      ['title', `${P}.corporateServices.title`],
      ['cta', `${P}.corporateCta.services`],
    ]),
    ...[1, 2, 3, 4, 5, 6].flatMap((n) =>
      group(`service${n}`, [
        ['title', `${P}.corporateServices.s${n}Title`],
        ['copy', `${P}.corporateServices.s${n}Copy`, true],
      ]),
    ),
    ...group('workCorporate', [
      ['eyebrow', `${P}.work.eventEyebrow2`],
      ['title', `${P}.work.eventTitle2`],
    ]),
    ...group('video', [
      ['eyebrow', `${P}.video.eventShowcase.eyebrow`],
      ['title', `${P}.video.eventShowcase.title`],
      ['cta', `${P}.corporateCta.video`],
      // The label on the playing video
      ['nowPlaying', `${P}.video.showcase.nowPlaying`],
    ]),
    ...[1, 2, 3].flatMap((n) =>
      group(`video${n}`, [
        ['title', `${P}.video.eventShowcase.i${n}Title`],
        ['label', `${P}.video.eventShowcase.i${n}Label`],
      ]),
    ),
  ],
  // Wedding, in page order. "whyUs" and "testimonials" have no photos.
  wedding: [
    ...group('hero', [
      ['eyebrowPrefix', `${P}.weddingHero.eyebrowPrefix`],
      ['eyebrowAccent', `${P}.weddingHero.eyebrowAccent`],
      ['headline1', `${P}.weddingHero.headline1`],
      ['headline2', `${P}.weddingHero.headline2`],
      ['button1', `${P}.weddingHero.ctaButton1`],
      ['button2', `${P}.weddingHero.ctaButton2`],
      ['badge', `${P}.weddingHero.badge`],
    ]),
    ...group('process', [
      ['eyebrow', `${P}.weddingProcess.eyebrow`],
      ['title', `${P}.weddingProcess.title`],
      ['cta', `${P}.weddingCta.process`],
    ]),
    ...[1, 2, 3, 4, 5].flatMap((n) =>
      group(`step${n}`, [
        ['time', `${P}.weddingProcess.s${n}Time`],
        ['title', `${P}.weddingProcess.s${n}Title`],
        ['short', `${P}.weddingProcess.s${n}Short`],
        ['copy', `${P}.weddingProcess.s${n}Copy`, true],
      ]),
    ),
    ...group('workCeremony', [
      ['eyebrow', `${P}.work.weddingEyebrow1`],
      ['title', `${P}.work.weddingTitle1`],
    ]),
    ...group('whyUs', [
      ['eyebrow', `${P}.whyUs.eyebrow`],
      ['title', `${P}.whyUs.weddingTitle`],
      ['cta', `${P}.weddingCta.whyUs`],
    ]),
    ...[1, 2, 3, 4].flatMap((n) =>
      group(`reason${n}`, [
        ['title', `${P}.whyUs.wedding.r${n}Title`],
        ['copy', `${P}.whyUs.wedding.r${n}Copy`, true],
      ]),
    ),
    ...group('workReception', [
      ['eyebrow', `${P}.work.weddingEyebrow2`],
      ['title', `${P}.work.weddingTitle2`],
    ]),
    visibility('wedding', 'testimonials', 'testimonials'),
    ...group('testimonials', [
      ['eyebrow', `${P}.testimonials.weddingEyebrow`],
      ['title', `${P}.testimonials.weddingTitle`],
      ['cta', `${P}.weddingCta.testimonials`],
    ]),
    ...[1, 2, 3].flatMap((n) =>
      group(`review${n}`, [
        ['review', `${P}.testimonials.wedding.t${n}Quote`, true],
        ['name', `${P}.testimonials.wedding.t${n}Name`],
        ['detail', `${P}.testimonials.wedding.t${n}Detail`],
        ['stars', `${P}.testimonials.wedding.t${n}Stars`],
      ]),
    ),
  ],
  // About us, in page order. "values", "testimonials" and "faq" have no
  // photos. The team members and the FAQ's questions are lists whose items
  // can be added and removed (page-list.definitions.ts).
  about: [
    ...group('intro', [
      ['eyebrow', 'home.about.subtitle'],
      ['title', 'home.about.title'],
      ['paragraph1', 'home.about.descriptionParagraph1', true],
      ['paragraph2', 'home.about.descriptionParagraph2', true],
      // The four figures under the story and their names
      ...(['photos', 'events', 'years', 'clients'].flatMap((stat, i) => [
        [`stat${i + 1}Value`, `${P}.aboutStats.${stat}Value`],
        [`stat${i + 1}Name`, `${P}.aboutStats.${stat}`],
      ]) as [string, string][]),
      // The value next to "Regio" under the story
      ['region', 'footer.regionValue'],
      ['cta', 'aboutPage.cta.intro'],
    ]),
    visibility('about', 'hendrik', 'hendrik'),
    ...group('hendrik', [
      ['eyebrow', 'aboutPage.hendrik.eyebrow'],
      ['title', 'aboutPage.hendrik.title'],
      ['paragraph1', 'aboutPage.hendrik.body1', true],
      ['paragraph2', 'aboutPage.hendrik.body2', true],
    ]),
    visibility('about', 'team', 'team'),
    ...group('team', [
      ['eyebrow', 'team.eyebrow'],
      ['title', 'team.title'],
      ['sub', 'team.subtitle'],
    ]),
    visibility('about', 'values', 'values'),
    ...group('values', [
      ['eyebrow', 'aboutPage.valuesEyebrow'],
      ['title', 'aboutPage.valuesTitle'],
      ['copy', 'aboutPage.btsBody', true],
      ['cta', 'aboutPage.cta.values'],
    ]),
    ...[1, 2, 3].flatMap((n) =>
      group(`value${n}`, [
        ['title', `aboutPage.value${n}Title`],
        ['copy', `aboutPage.value${n}Body`, true],
      ]),
    ),
    visibility('about', 'testimonials', 'testimonials'),
    ...group('testimonials', [
      ['eyebrow', `${P}.testimonials.eyebrow`],
      ['title', 'aboutPage.testimonialsTitle'],
      ['cta', 'aboutPage.cta.testimonials'],
    ]),
    // The about page's own reviews (not the wedding page's)
    ...[1, 2, 3].flatMap((n) =>
      group(`review${n}`, [
        ['review', `${P}.testimonials.about.t${n}Quote`, true],
        ['name', `${P}.testimonials.about.t${n}Name`],
        ['detail', `${P}.testimonials.about.t${n}Detail`],
        ['stars', `${P}.testimonials.about.t${n}Stars`],
      ]),
    ),
    visibility('about', 'bts', 'bts'),
    ...group('bts', [
      ['eyebrow', 'aboutPage.btsEyebrow'],
      ['title', 'aboutPage.btsTitle'],
    ]),
    // The caption on each behind-the-scenes photo
    ...[1, 2, 3, 4, 5].flatMap((n) =>
      group(`photo${n}`, [['caption', `aboutPage.btsCaption${n}`]]),
    ),
    visibility('about', 'faq', 'faq'),
    ...group('faq', [
      ['eyebrow', 'aboutPage.faqEyebrow'],
      ['title', 'contact.faq.title'],
      ['cta', 'aboutPage.cta.faq'],
    ]),
  ],
};

export function getTextDefinitions(page: string): TextDefinition[] | undefined {
  return TEXT_DEFINITIONS[page];
}
