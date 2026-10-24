// The image and video slots of every website page. `size` is the exact
// amount of files a section holds; `null` is an open list. `kind` says
// whether a section holds images (the default) or videos. Add a page or section here
// and the endpoints and the admin's page dropdown pick it up automatically.

export const MAX_OPEN_SECTION_SIZE = 200;

export type SectionKind = 'image' | 'video';

export interface SectionDefinition {
  label: string;
  size: number | null;
  kind?: SectionKind;
  description?: string;
}

export interface PageDefinition {
  label: string;
  sections: Record<string, SectionDefinition>;
}

// In the order of the admin's Pages menu (the first one opens by default)
export const PAGE_DEFINITIONS: Record<string, PageDefinition> = {
  home: {
    label: 'Home',
    sections: {
      tiles: {
        label: 'Tegels',
        size: 5,
        description: 'Event, huwelijk, nightlife, contact, over ons',
      },
    },
  },
  event: {
    label: 'Corporate & event',
    sections: {
      hero: { label: 'Hero', size: 1 },
      intro: {
        label: 'Intro',
        size: 2,
        description: 'Grote foto, kleine foto',
      },
      'work-event': {
        label: 'Werk: eventfotografie',
        size: 20,
        description: 'Foto 1-20 van de lightbox',
      },
      services: {
        label: 'Diensten',
        size: 6,
        description: 'Zelfde volgorde als de diensten op de pagina',
      },
      'work-corporate': {
        label: 'Werk: corporate fotografie',
        size: 20,
        description: 'Foto 21-40 van de lightbox',
      },
      'video-covers': { label: 'Videocovers', size: 3 },
      videos: {
        label: 'Video’s',
        size: 3,
        kind: 'video',
        description: 'Zelfde volgorde als de videocovers',
      },
    },
  },
  wedding: {
    label: 'Huwelijk',
    sections: {
      hero: { label: 'Hero', size: 1 },
      process: {
        label: 'Verloop van de dag',
        size: 5,
        description:
          'First look, koppelshoot, ceremonie, trouwfeest, golden hour',
      },
      'work-ceremony': {
        label: 'Werk: ceremonie',
        size: 20,
        description: 'Foto 1-20 van de lightbox',
      },
      'work-reception': {
        label: 'Werk: trouwfeest',
        size: 20,
        description: 'Foto 21-40 van de lightbox',
      },
    },
  },
  nightlife: {
    label: 'Nightlife',
    sections: {
      hero: { label: 'Hero', size: 1 },
      intro: {
        label: 'Intro',
        size: 2,
        description: 'Grote foto, kleine foto',
      },
      // The site's gallery mosaic has exactly 20 spots per work section
      'work-festival': {
        label: 'Werk: festivalfotografie',
        size: 20,
        description: 'Foto 1-20 van de lightbox',
      },
      socials: { label: 'Socials: posts', size: 3 },
      // Profile pictures shown with the 3 social posts, in the same order
      'social-avatars': {
        label: 'Socials: profielfoto’s',
        size: 3,
        description: 'Zelfde volgorde als de posts',
      },
      services: { label: 'Diensten', size: 4 },
      'work-nightlife': {
        label: 'Werk: nightlifefotografie',
        size: 20,
        description: 'Foto 21-40 van de lightbox',
      },
      'video-covers': { label: 'Videocovers', size: 3 },
      videos: {
        label: 'Video’s',
        size: 3,
        kind: 'video',
        description: 'Zelfde volgorde als de videocovers',
      },
    },
  },
  about: {
    label: 'Over ons',
    sections: {
      portrait: {
        label: 'Portret',
        size: 1,
        description: 'Foto naast het verhaal bovenaan',
      },
      hendrik: {
        label: 'Hendrik',
        size: 1,
        description: 'Foto bij het kortere stuk over Hendrik',
      },
      // One photo per team member; the members are a list (page-list),
      // each with its own slot here
      team: {
        label: 'Team',
        size: null,
        description: 'Een foto per teamlid',
      },
      bts: {
        label: 'Achter de schermen',
        size: 5,
        description: 'De eerste foto wordt breed getoond',
      },
    },
  },
};

/** The section's definition, or undefined if the page/section doesn't exist. */
export function getSection(
  page: string,
  section: string,
): SectionDefinition | undefined {
  return PAGE_DEFINITIONS[page]?.sections[section];
}

/** Max number of files in a section, or undefined if the page/section doesn't exist. */
export function getSectionSize(
  page: string,
  section: string,
): number | undefined {
  const definition = PAGE_DEFINITIONS[page]?.sections[section];

  if (!definition) {
    return undefined;
  }

  return definition.size ?? MAX_OPEN_SECTION_SIZE;
}
