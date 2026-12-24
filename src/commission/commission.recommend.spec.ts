import { type OpenJob, recommend } from './commission.recommend';

const day = [{ startAt: '2027-06-12T14:00', endAt: '2027-06-12T20:00' }];
const job = (id: number, type: OpenJob['type'], declinedBy?: number) => ({
  id,
  type,
  periods: day,
  declinedBy: declinedBy ?? null,
});
const ranks = { photo: [1, 2, 3], video: [2], clips: [] };

describe('recommend', () => {
  it('is the first in rank for that kind of work', () => {
    expect(recommend([job(9, 'photo')], ranks, new Map()).get(9)).toEqual({
      userId: 1,
      passed: [],
    });
  });

  it('goes on to the next when someone is busy or said no', () => {
    const busy = new Map([
      [1, [{ startAt: '2027-06-12T19:00', endAt: '2027-06-12T23:00' }]],
    ]);
    expect(recommend([job(9, 'photo', 2)], ranks, busy).get(9)).toEqual({
      userId: 3,
      passed: [
        { userId: 1, reason: 'busy' },
        { userId: 2, reason: 'declined' },
      ],
    });
  });

  it('counts someone as free right after another job', () => {
    const busy = new Map([
      [1, [{ startAt: '2027-06-12T10:00', endAt: '2027-06-12T14:00' }]],
    ]);
    expect(recommend([job(9, 'photo')], ranks, busy).get(9)?.userId).toBe(1);
  });

  it('never gives one person two jobs at the same time', () => {
    // 2 is the only one for video, so photos go to someone else
    const only = { photo: [2, 3], video: [2], clips: [] };
    const found = recommend(
      [job(8, 'photo'), job(9, 'video')],
      only,
      new Map(),
    );
    expect(found.get(9)?.userId).toBe(2);
    expect(found.get(8)?.userId).toBe(3);
  });

  it('has nobody when nobody does that work', () => {
    expect(recommend([job(9, 'clips')], ranks, new Map()).size).toBe(0);
  });
});
