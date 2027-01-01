import { describe, expect, it } from 'vitest';
import { editedTimes } from '../src/components/history/editedTimes';

const shown = { dateTimeLocal: '2026-12-20T18:30', minutes: 60 };
const stored = { startedAt: '2026-12-20T18:30:42.123Z', durationSeconds: 3601 };

describe('TI-3 C6 times after an edit', () => {
  it('writes nothing when neither the date nor the minutes changed', () => {
    for (const workout of [stored, { startedAt: undefined, durationSeconds: undefined }, { ...stored, durationSeconds: 90 }] as any[]) {
      expect(editedTimes(workout, shown, { ...shown })).toEqual({});
    }
  });

  it('keeps the stored start, seconds included, when only the minutes changed', () => {
    expect(editedTimes(stored, shown, { ...shown, minutes: 45 })).toEqual({
      startedAt: stored.startedAt,
      completedAt: '2026-12-20T19:15:42.123Z',
      durationSeconds: 2700
    });
  });

  it('keeps the stored duration when only the date changed', () => {
    const start = new Date('2026-12-19T10:00');
    expect(editedTimes(stored, shown, { ...shown, dateTimeLocal: '2026-12-19T10:00' })).toEqual({
      startedAt: start.toISOString(),
      completedAt: new Date(start.getTime() + 3601_000).toISOString(),
      durationSeconds: 3601
    });
  });

  it('uses what the window shows for a value that was never stored', () => {
    const start = new Date(shown.dateTimeLocal);
    expect(editedTimes({} as any, shown, { ...shown, minutes: 30 })).toEqual({
      startedAt: start.toISOString(),
      completedAt: new Date(start.getTime() + 1800_000).toISOString(),
      durationSeconds: 1800
    });
  });
});
