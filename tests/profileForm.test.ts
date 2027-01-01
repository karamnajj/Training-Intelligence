import { describe, expect, it } from 'vitest';
import { changedProfileFields, profileFormValues, toggleMuscle, ProfileEdits } from '../src/components/profile/profileForm';
import { DEFAULT_USER_PROFILE } from '../src/lib/seedData';
import type { UserProfile } from '../src/types';

/** What the app shows before the real profile arrives. */
const standIn: UserProfile = {
  id: 'p', name: 'Athlete', experienceLevel: 'intermediate', primaryGoal: 'hypertrophy', trainingDaysPerWeek: 4
};
const real: UserProfile = {
  id: 'p', name: 'Sam', birthday: '1990-05-01', experienceLevel: 'advanced', primaryGoal: 'strength',
  trainingDaysPerWeek: 6, weightUnit: 'lbs', preferredUnit: 'lbs', focusMuscles: ['latissimus_dorsi', 'biceps'] as any,
  themePalette: 'cyan', notes: 'bad knee'
};
const show = (profile: UserProfile, edits: ProfileEdits = {}) => profileFormValues(profile, edits, 'default');

describe('profile form', () => {
  it('saves nothing when nothing was edited', () => {
    expect(changedProfileFields(standIn, {})).toEqual({});
    expect(changedProfileFields(real, {})).toEqual({});
  });

  it('opened before the real profile arrived: untouched fields refresh, edits stay', () => {
    const edits: ProfileEdits = { name: 'Sammy' };
    expect(show(standIn, edits)).toMatchObject({ name: 'Sammy', primaryGoal: 'hypertrophy' });
    expect(show(real, edits)).toEqual({ ...show(real), name: 'Sammy' });
    expect(show(real, edits)).toMatchObject({ primaryGoal: 'strength', trainingDaysPerWeek: 6, themePalette: 'cyan' });
  });

  it('saving after that replaces only the edited field', () => {
    const changes = changedProfileFields(real, { name: 'Sammy' });
    expect(changes).toEqual({ name: 'Sammy' });
    expect({ ...real, ...changes }).toEqual({ ...real, name: 'Sammy' });
  });

  it('a profile changed elsewhere while the form is open is not put back', () => {
    const newer = { ...real, primaryGoal: 'endurance' as const, trainingDaysPerWeek: 3 };
    const edits: ProfileEdits = { birthday: '1991-01-01' };
    expect(show(newer, edits)).toMatchObject({ birthday: '1991-01-01', primaryGoal: 'endurance', trainingDaysPerWeek: 3 });
    expect({ ...newer, ...changedProfileFields(newer, edits) }).toEqual({ ...newer, birthday: '1991-01-01' });
  });

  it('muscles tapped before the real list arrived are added to or removed from it', () => {
    const edits: ProfileEdits = { focusMuscles: { triceps: true, biceps: false } as any };
    expect(show(standIn, edits).focusMuscles).toEqual(['triceps']);
    expect(show(real, edits).focusMuscles).toEqual(['latissimus_dorsi', 'triceps']);
    expect(changedProfileFields(real, edits)).toEqual({ focusMuscles: ['latissimus_dorsi', 'triceps'] });
  });

  it('a muscle tapped on and off again leaves the real list alone', () => {
    const on = toggleMuscle(standIn, {}, 'biceps' as any);
    expect(show(standIn, on).focusMuscles).toEqual(['biceps']);
    const off = toggleMuscle(standIn, on, 'biceps' as any);
    expect(off).toEqual({});
    expect(show(real, off).focusMuscles).toEqual(real.focusMuscles);
    // Tapped on before the real list arrived with it, then tapped off: they want it gone
    expect(show(real, toggleMuscle(real, on, 'biceps' as any)).focusMuscles).toEqual(['latissimus_dorsi']);
  });

  it('a muscle tapped while defaults were shown never drops the real ones, also after a refused save', () => {
    // What sign-in used to put on screen (M9)
    const defaults = { ...DEFAULT_USER_PROFILE, name: 'Sam' };
    const edits = toggleMuscle(defaults, {}, 'triceps' as any);
    expect(changedProfileFields(defaults, edits)).toEqual({ focusMuscles: ['triceps'] }); // refused: not loaded
    expect(changedProfileFields(real, edits)).toEqual({ focusMuscles: ['latissimus_dorsi', 'biceps', 'triceps'] });
  });

  it('does not add a muscle that is already on the list', () => {
    expect(show(real, { focusMuscles: { biceps: true } as any }).focusMuscles).toEqual(['latissimus_dorsi', 'biceps']);
  });

  it('a choice that matches the stand-in profile still counts', () => {
    expect(changedProfileFields(standIn, { trainingDaysPerWeek: 4 })).toEqual({ trainingDaysPerWeek: 4 });
  });

  it('TI-3 F1d a stored lbs preference is not shown, not sent and not changed', () => {
    expect(show(real)).not.toHaveProperty('weightUnit');
    const changes = changedProfileFields(real, { name: 'Sammy' });
    expect(changes).toEqual({ name: 'Sammy' });
    expect({ ...real, ...changes }).toMatchObject({ weightUnit: 'lbs', preferredUnit: 'lbs' });
  });

  it('trims text and allows clearing the birthday', () => {
    expect(changedProfileFields(real, { name: ' Sam B ', birthday: '' })).toEqual({ name: 'Sam B', birthday: '' });
  });

  it('shows the palette of this device until the profile has one, without saving it', () => {
    expect(profileFormValues(standIn, {}, 'amber').themePalette).toBe('amber');
    expect(changedProfileFields(standIn, {})).not.toHaveProperty('themePalette');
  });
});
