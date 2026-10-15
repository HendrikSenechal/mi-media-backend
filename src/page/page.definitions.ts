// The image slots of every website page. A number is the exact amount of
// images a section holds; `null` is an open list (e.g. a portfolio grid).
// Add a page or section here and the endpoints accept it automatically.

export const MAX_OPEN_SECTION_SIZE = 200;

export const PAGE_DEFINITIONS: Record<string, Record<string, number | null>> = {
  nightlife: {
    hero: 1,
    intro: 2,
    'work-festival': null,
    socials: 3,
    services: 4,
    'work-nightlife': null,
    'video-covers': 3,
  },
};

/** Max number of images in a section, or undefined if the page/section doesn't exist. */
export function getSectionSize(
  page: string,
  section: string,
): number | undefined {
  const sections = PAGE_DEFINITIONS[page];

  if (!sections || !(section in sections)) {
    return undefined;
  }

  return sections[section] ?? MAX_OPEN_SECTION_SIZE;
}
