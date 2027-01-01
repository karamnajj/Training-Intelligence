import { RemovedExercise } from './removeExercise';

/**
 * A swap can put a new exercise directly below the old one. What was removed from below the old one
 * then belongs below the new one too, so Undo doesn't come between them.
 */
export const undoAfterSwap = (removed: RemovedExercise[], oldId: string, newId: string): RemovedExercise[] =>
  removed.map(item => (item.aboveIds.includes(oldId) ? { ...item, aboveIds: [...item.aboveIds, newId] } : item));
