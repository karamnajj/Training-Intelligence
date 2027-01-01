import { describe, expect, it } from 'vitest';
import { afterRepsEdit, repsHint, toggleDone, weightHint } from '../src/components/workout/setValues';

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

  it('TI-3 F4a, F4b, F6e does nothing when no reps are typed or shown', () => {
    expect(toggleDone(set(60, 0), false, undefined)).toBeNull();
    expect(toggleDone(set(0, 0), false, undefined)).toBeNull();
    expect(toggleDone(set(0, 0), true, undefined)).toBeNull();
    expect(toggleDone(set(0, 0), false, { weightKg: 30, reps: 0 })).toBeNull();
    expect(toggleDone(set(60, -3), false, undefined)).toBeNull();
    expect(toggleDone(set(60, 8), false, undefined)).toEqual({ completed: true });
    expect(repsHint({ weightKg: 30, reps: 0 })).toBeNull();
  });

  it('TI-3 F4b, F4c, F4d an empty weight is fine, on every kind of exercise', () => {
    expect(toggleDone(set(0, 12), true, undefined)).toEqual({ completed: true });
    expect(toggleDone(set(0, 0), true, last)).toEqual({ completed: true, reps: 12 });
    expect(toggleDone(set(0, 8), false, undefined)).toEqual({ completed: true });
  });

  it('only un-ticks a done set', () => {
    expect(toggleDone(set(0, 0, true), false, last)).toEqual({ completed: false });
  });

  it('copes with a set from old data that has no numbers', () => {
    expect(toggleDone({ completed: false } as any, false, { weightKg: undefined, reps: undefined } as any)).toBeNull();
  });
});

describe('TI-3 F4 leaving the Reps field', () => {
  it('F4e a done set whose reps were cleared is not done; with new reps it stays done', () => {
    expect(afterRepsEdit(set(60, 0, true), 8)).toEqual({ completed: false });
    expect(afterRepsEdit(set(60, 10, true), 8)).toBeNull();
    expect(afterRepsEdit(set(60, 0), 8)).toBeNull();
  });

  it('F4f a set saved long ago as done with 0 reps is left alone', () => {
    expect(afterRepsEdit(set(60, 0, true), 0)).toBeNull();
    expect(afterRepsEdit({ completed: true } as any, undefined as any)).toBeNull();
  });
});
