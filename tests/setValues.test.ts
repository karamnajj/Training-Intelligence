import { describe, expect, it } from 'vitest';
import { repsHint, toggleDone, weightHint } from '../src/components/workout/setValues';

const set = (weightKg: number, reps: number, completed = false) => ({ weightKg, reps, completed });
const last = { weightKg: 30, reps: 12 };

describe('ticking Done', () => {
  it('saves the hints an untouched set shows', () => {
    expect(toggleDone(set(0, 0), false, last)).toEqual({ completed: true, weightKg: 30, reps: 12 });
  });

  it('never replaces a typed value, and fills only the empty field', () => {
    expect(toggleDone(set(42.5, 8), false, last)).toEqual({ completed: true });
    expect(toggleDone(set(42.5, 0), false, last)).toEqual({ completed: true, reps: 12 });
    expect(toggleDone(set(0, 5), false, last)).toEqual({ completed: true, weightKg: 30 });
  });

  it('keeps a bodyweight set at +0, even when weight was added last time', () => {
    expect(weightHint(true, { weightKg: 10, reps: 8 })).toBeNull();
    expect(toggleDone(set(0, 0), true, { weightKg: 10, reps: 8 })).toEqual({ completed: true, reps: 8 });
  });

  it('fills nothing when no number is shown', () => {
    expect(toggleDone(set(0, 0), false, undefined)).toEqual({ completed: true });
    expect(toggleDone(set(0, 0), false, { weightKg: 0, reps: 0 })).toEqual({ completed: true });
    expect(repsHint({ weightKg: 30, reps: 0 })).toBeNull();
  });

  it('only un-ticks a done set', () => {
    expect(toggleDone(set(0, 0, true), false, last)).toEqual({ completed: false });
  });

  it('copes with a set from old data that has no numbers', () => {
    expect(toggleDone({ completed: false } as any, false, { weightKg: undefined, reps: undefined } as any)).toEqual({ completed: true });
  });
});
