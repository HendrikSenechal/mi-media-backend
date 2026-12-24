import { periodsKey, stillFilled } from './commission.filled';

describe('what the agent filled in', () => {
  it('is the agent’s until someone changes it', () => {
    const filled = { title: 'Wedding', category: 'wedding', locationId: null };
    expect(
      stillFilled(filled, {
        title: 'Wedding Ann',
        category: 'wedding',
        locationId: null,
      }),
    ).toEqual(['category']);
    expect(stillFilled(null, {})).toEqual([]);
  });

  it('compares periods whatever their order', () => {
    const one = { startAt: '2027-06-12T10:00', endAt: '2027-06-12T12:00' };
    const two = { startAt: '2027-06-13T10:00', endAt: '2027-06-13T12:00' };
    expect(periodsKey([one, two])).toBe(periodsKey([two, one]));
    expect(periodsKey([one])).not.toBe(periodsKey([one, two]));
  });
});
