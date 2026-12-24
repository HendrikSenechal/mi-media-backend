import { calendarEntries, daysBetween, nextDate } from './calendar.dates';

const row = {
  id: 1,
  ruleKey: null as string | null,
  date: '2027-05-03' as string | null,
  yearly: 1,
  title: 'Eigen dag',
  summary: null,
  kind: 'day' as const,
  relevance: 50,
  percentage: 120,
  hidden: 0,
};
const find = (entries: ReturnType<typeof calendarEntries>, key: string) =>
  entries.find((entry) => entry.key === key)!;

describe('calendar', () => {
  it('works out the days that move every year', () => {
    const days = daysBetween(calendarEntries([]), '2027-03-01', '2027-05-31');
    const on = (key: string) => days.find((d) => d.key === key)?.date;
    expect(on('easter')).toBe('2027-03-28');
    expect(on('easter-monday')).toBe('2027-03-29');
    expect(on('pentecost-monday')).toBe('2027-05-17');
  });

  it('starts holidays at 150 percent, other days at the normal price', () => {
    const entries = calendarEntries([]);
    expect(find(entries, 'christmas').percentage).toBe(150);
    expect(find(entries, 'halloween').percentage).toBe(100);
  });

  it('takes over what was changed, and leaves out what was removed', () => {
    const saved = { ...row, date: null, kind: 'holiday' as const };
    const entries = calendarEntries([
      { ...saved, ruleKey: 'christmas', title: 'Kerst', percentage: 200 },
      { ...saved, ruleKey: 'armistice', hidden: 1 },
    ]);
    const days = daysBetween(entries, '2027-11-01', '2027-12-31');
    expect(days.find((d) => d.key === 'christmas')).toMatchObject({
      title: 'Kerst',
      percentage: 200,
      date: '2027-12-25',
    });
    expect(days.some((d) => d.key === 'armistice')).toBe(false);
  });

  it('brings an own day back every year, or only once', () => {
    const yearly = find(calendarEntries([row]), 'own-1');
    expect(nextDate(yearly, '2027-05-03')).toBe('2027-05-03');
    expect(nextDate(yearly, '2027-05-04')).toBe('2028-05-03');
    const once = find(calendarEntries([{ ...row, yearly: 0 }]), 'own-1');
    expect(nextDate(once, '2028-01-01')).toBe('2027-05-03');
    expect(once.on(2028)).toBeNull();
  });

  it('only has 29 February in leap years', () => {
    const leap = find(
      calendarEntries([{ ...row, date: '2028-02-29' }]),
      'own-1',
    );
    expect(leap.on(2029)).toBeNull();
    expect(nextDate(leap, '2028-03-01')).toBe('2032-02-29');
  });
});
