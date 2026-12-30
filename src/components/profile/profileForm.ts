import { MuscleId, UserProfile } from '../../types';

/** What the profile form shows. */
export interface ProfileFormValues {
  name: string;
  birthday: string;
  weightUnit: 'kg' | 'lbs';
  experienceLevel: UserProfile['experienceLevel'];
  trainingDaysPerWeek: number;
  primaryGoal: UserProfile['primaryGoal'];
  focusMuscles: MuscleId[];
  themePalette: string;
}

/**
 * Only what the person changed since the form opened. Muscles are kept one by one (true = added,
 * false = removed), so a list that arrives later gains or loses just the ones they tapped.
 */
export type ProfileEdits = Partial<Omit<ProfileFormValues, 'focusMuscles'>> & {
  focusMuscles?: Partial<Record<MuscleId, boolean>>;
};

const withMuscleEdits = (saved: MuscleId[], edits: ProfileEdits['focusMuscles'] = {}): MuscleId[] => [
  ...saved.filter(m => edits[m] !== false),
  ...(Object.keys(edits) as MuscleId[]).filter(m => edits[m] && !saved.includes(m))
];

/** Adds or removes one muscle. Tapping it back to how it is saved leaves no edit behind. */
export function toggleMuscle(profile: UserProfile, edits: ProfileEdits, id: MuscleId): ProfileEdits {
  const saved = (profile.focusMuscles || []).includes(id);
  const { [id]: current = saved, ...others } = edits.focusMuscles || {};
  const muscles: ProfileEdits['focusMuscles'] = !current === saved ? others : { ...others, [id]: !current };
  const { focusMuscles, ...fields } = edits;
  return Object.keys(muscles).length ? { ...fields, focusMuscles: muscles } : fields;
}

/** The newest profile with the person's own edits on top. */
export function profileFormValues(profile: UserProfile, edits: ProfileEdits, devicePalette: string): ProfileFormValues {
  const { focusMuscles, ...fields } = edits;
  return {
    name: profile.name || '',
    birthday: profile.birthday || '',
    weightUnit: profile.weightUnit || 'kg',
    experienceLevel: profile.experienceLevel || 'intermediate',
    trainingDaysPerWeek: profile.trainingDaysPerWeek || 4,
    primaryGoal: profile.primaryGoal || 'hypertrophy',
    themePalette: profile.themePalette || devicePalette,
    ...fields,
    focusMuscles: withMuscleEdits(profile.focusMuscles || [], focusMuscles)
  };
}

/**
 * The fields to save: only the edited ones, because the rest of the form may be showing defaults
 * or older values. An edit that matches the shown profile is still sent, as that profile may be a
 * stand-in for one that hasn't loaded. Empty when nothing was edited.
 */
export function changedProfileFields(profile: UserProfile, edits: ProfileEdits): Partial<UserProfile> {
  const { focusMuscles, ...changes } = edits;
  const out: Partial<UserProfile> = { ...changes };
  if (edits.name !== undefined) out.name = edits.name.trim();
  if (edits.birthday !== undefined) out.birthday = edits.birthday.trim();
  if (edits.weightUnit) out.preferredUnit = edits.weightUnit;
  if (focusMuscles) out.focusMuscles = withMuscleEdits(profile.focusMuscles || [], focusMuscles);
  return out;
}
