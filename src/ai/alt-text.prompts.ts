import { type AltLanguage, KEYWORD_PAIRS } from './alt-text.keywords';
import { type AltStyle, stylePrompt } from './alt-text.style';

// Screen readers read long alt texts in one go: the webapp advises 125
export const ADVISED_LENGTH = 125;

const LANGUAGE_NAMES: Record<AltLanguage, string> = {
  nl: 'Dutch (as written in Flanders, Belgium)',
  en: 'English',
};

// Last in every prompt: the writing style shapes the text within these
const RULES = `Rules (these always win over the style):
- Output only the alt text: one line, no quotes, no label, no hashtags, no emoji.
- At most ${ADVISED_LENGTH} characters.
- Don't start with "Image of", "Photo of", "Afbeelding van", "Foto van" or the like.
- Names, venues and places the editor gives are facts: use them exactly as written. Never invent names, places, brands or events.
- Keep places to Gent (Ghent in English) and Oost-Vlaanderen (East Flanders in English) unless the editor names another place.`;

/** System prompt for writing a new alt text in `language`. */
export function generatePrompt(language: AltLanguage, style: AltStyle): string {
  return `You write alt text for the photos on the website of Mirco Photo, a photo and video studio in Gent, Belgium (corporate, events, weddings, nightlife and festivals). The alt text is read by screen readers and search engines.

Write the alt text in ${LANGUAGE_NAMES[language]}.

- Describe what the photo actually shows: who (or what), what is happening, and where. Be concrete and specific; mention the mood only when it says something.
- The editor's notes are the most important input: they may name the people, the venue or place, the occasion and the photographer, or hold a draft to improve. Use every fact in them.
- When the editor names the photographer, credit them briefly at the end (e.g. "door Mirco Buyls" / "by Mirco Buyls").
- You may use ONE of the given search keywords, only when it fits the photo. Work it into the sentence naturally; you may add a small word so it reads well (e.g. "trouwfotograaf in Gent", "wedding photographer in Ghent"). Never paste it in where it breaks the sentence, and leave it out when it doesn't fit. Never list keywords.
  Wrong: "by wedding photographer East Flanders Mirco Buyls". Right: "by Mirco Buyls, wedding photographer in East Flanders".
  Wrong: "door trouwfotograaf Gent Mirco Buyls". Right: "door Mirco Buyls, trouwfotograaf in Gent".

${stylePrompt(style)}

${RULES}`;
}

/** System prompt for translating an alt text into `language`. */
export function translatePrompt(
  language: AltLanguage,
  style: AltStyle,
): string {
  const pairs = KEYWORD_PAIRS.map(
    ({ nl, en }) => `${nl.join(', ')} = ${en.join(', ')}`,
  ).join('\n');

  return `You translate alt text for the photos on the website of Mirco Photo, a photo and video studio in Gent, Belgium, into ${LANGUAGE_NAMES[language]}.

- Keep the meaning and every fact: names, venues, places and photographer credits. People's names and venue names stay as they are.
- Gent is "Ghent" in English and Oost-Vlaanderen is "East Flanders".
- Translate only what is there: never add anything that isn't in the original (no keywords, photographer credits or details).
- Only when the original already holds a search keyword, use the matching keyword of the other language from these lists (same niche):
${pairs}
  Work it in naturally; you may add a small word so it reads well (e.g. "wedding photographer in Ghent", "trouwfotograaf in Gent").
- Write it the way a native speaker would, not word for word.

${stylePrompt(style)}

${RULES}`;
}
