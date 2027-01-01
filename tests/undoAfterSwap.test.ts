import { expect, it } from 'vitest';
import { removeExercise, undoRemove } from '../src/components/workout/removeExercise';
import { swapExercise } from '../src/components/workout/swapExercise';
import { undoAfterSwap } from '../src/components/workout/undoAfterSwap';

it('TI-3 C2: after a swap with done sets, Undo goes below the new exercise and not between the two', () => {
  const ex = (id: string, exerciseId: string): any => ({
    id, exerciseId, exerciseName: exerciseId, sets: [{ id: `${id}1`, setNumber: 1, type: 'normal', weightKg: 60, reps: 8, completed: true }]
  });
  const first = removeExercise([ex('A', 'barbell_bench_press'), ex('B', 'barbell_back_squat'), ex('C', 'pull_ups')], 1);
  const list = swapExercise(first.exercises, 0, { id: 'leg_press', name: 'Leg Press', equipment: 'machine' } as any, 'N');
  const [removed] = undoAfterSwap([first.removed], 'A', 'N');
  expect(undoRemove(list, removed).map(e => e.id)).toEqual(['A', 'N', 'B', 'C']);
  // Something removed from above the swapped exercise stays above it
  const above = { exercise: ex('Z', 'pull_ups'), aboveIds: [] };
  expect(undoAfterSwap([above], 'A', 'N')).toEqual([above]);
});
