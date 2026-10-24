import { type AltLanguage } from './alt-text.keywords';

// Limits for what the webapp can save: enough for a style, small enough to
// send along with every request
export const MAX_NOTES_LENGTH = 1000;
export const MAX_EXAMPLES = 10;
export const MAX_EXAMPLE_LENGTH = 255;

export interface AltStyle {
  notes: string;
  examples: string[];
}

// The default writing style, until an administrator saves one: derived from
// Hendrik's own (Dutch) writing - businesslike, concrete and neutral - and
// the same in English
export const DEFAULT_STYLES: Record<AltLanguage, AltStyle> = {
  nl: {
    notes: [
      'Zakelijk en helder Nederlands zoals in Vlaanderen geschreven, geen spreektaal.',
      'Feitelijk en concreet: wie, wat en waar. Geen superlatieven of marketingwoorden zoals "prachtig", "magisch" of "onvergetelijk".',
      'Eén goed lopende volzin met een duidelijke opbouw, geen opsomming.',
      'Neutraal perspectief: geen "ik" of "wij" en geen aanspreking van de lezer.',
      'Gangbare Engelse vaktermen mogen waar ze in het Nederlands gebruikelijk zijn (bijvoorbeeld corporate, aftermovie).',
      'Geen uitroeptekens of emoji.',
    ].join('\n'),
    examples: [
      'Lotte en Pieter wisselen hun ringen uit tijdens de ceremonie in Kasteel van Laarne, door Mirco Buyls, trouwfotograaf in Gent.',
      'Sprekers en deelnemers in gesprek tijdens het netwerkmoment van een bedrijfsevent, door Mirco Buyls, bedrijfsfotograaf in Gent.',
      'Publiek met de handen in de lucht voor het hoofdpodium tijdens een nachtfeest.',
    ],
  },
  en: {
    notes: [
      'Clear, businesslike English; no slang.',
      'Factual and concrete: who, what and where. No superlatives or marketing words such as "stunning", "magical" or "unforgettable".',
      'One well-built sentence, not a list.',
      'Neutral perspective: no "I" or "we" and no addressing the reader.',
      'No exclamation marks or emoji.',
    ].join('\n'),
    examples: [
      'Lotte and Pieter exchange rings during the ceremony at Kasteel van Laarne, by Mirco Buyls, wedding photographer in Ghent.',
      'Speakers and guests talking during the networking break of a corporate event, by Mirco Buyls, corporate photographer in Ghent.',
      'A crowd with hands in the air in front of the main stage at a night event.',
    ],
  },
};

/** The style part of a prompt: imitate the tone, not the content. */
export function stylePrompt(style: AltStyle): string {
  const examples = style.examples.map((example) => `- ${example}`).join('\n');

  return `Write in the editor's own style.${style.notes.trim() ? `\nStyle notes:\n${style.notes.trim()}` : ''}${
    examples
      ? `\nExamples of alt texts in this style. Match their tone, word choice and sentence structure; never copy their names, places or content:\n${examples}`
      : ''
  }`;
}
