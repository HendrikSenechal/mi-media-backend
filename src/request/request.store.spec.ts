import { categoryFromPage, commissionTitle } from './request.store';

describe('categoryFromPage', () => {
  it('follows the website page it was sent from', () => {
    expect(categoryFromPage('/nl/foto/wedding')).toBe('wedding');
    expect(categoryFromPage('/en/foto/event')).toBe('event');
    expect(categoryFromPage('/nl/foto/nightlife')).toBe('nightlife');
  });

  it('is other for any other page, or none', () => {
    expect(categoryFromPage('/nl/contact')).toBe('other');
    expect(categoryFromPage(null)).toBe('other');
  });
});

describe('commissionTitle', () => {
  it('says what it is and who asked', () => {
    expect(commissionTitle('Lotte Maes', 'wedding', true)).toBe(
      'Huwelijk Lotte Maes',
    );
    expect(commissionTitle('Techwave', 'other', true)).toBe('Techwave');
  });

  it('calls one without a day or place a question', () => {
    expect(commissionTitle('Emma Wouters', 'event', false)).toBe(
      'Vraag van Emma Wouters',
    );
  });

  it('fits the column', () => {
    expect(commissionTitle('x'.repeat(255), 'wedding', true)).toHaveLength(255);
  });
});
