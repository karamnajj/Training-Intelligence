import React, { useState, useRef, useMemo } from 'react';
import { UserProfile, MuscleId } from '../../types';
import { GOALS, TRAINING_DAYS, goalLabel } from '../../lib/profileChoices';
import { MUSCLE_CATALOG, getMuscleBroName } from '../../lib/muscleMath';
import { api } from '../../lib/api';
import { auth } from '../../lib/firebase';
import { storageVault } from '../../lib/storageVault';
import { THEME_PALETTES, ThemePaletteId, getSavedThemePalette, applyThemePalette } from '../../lib/theme';
import { nativeHaptics } from '../../lib/nativeBridge';
import { ProfileEdits, ProfileFormValues, changedProfileFields, profileFormValues, toggleMuscle } from './profileForm';
import { Check, Download, RefreshCw, Upload } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useDiscardQuestion } from '../ui/useDiscardQuestion';
import { Notice, OptionRow, SelectField, TextField } from '../auth/authParts';
import { btn, chip, field, muted, sectionTitle } from '../ui/styles';

interface ProfileModalProps {
  profile: UserProfile;
  /** Rejects with a message to show when the changes couldn't be saved. */
  onSave: (changes: Partial<UserProfile>) => Promise<void>;
  onResetData: (mode: 'seed' | 'empty') => void;
  onReloadData?: () => void;
  onClose: () => void;
  isGuest?: boolean;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profile,
  onSave,
  onResetData,
  onReloadData,
  onClose,
  isGuest = false
}) => {
  // Only the person's own edits are kept here. Everything else shows the newest profile, so a
  // profile that arrives while the form is open fills in the fields they haven't touched.
  const [edits, setEdits] = useState<ProfileEdits>({});
  const [paletteBefore] = useState(getSavedThemePalette); // trying a palette out saves it on the device
  const { name, birthday, experienceLevel, trainingDaysPerWeek, primaryGoal, focusMuscles, themePalette } =
    profileFormValues(profile, edits, paletteBefore);
  const edit = (change: ProfileEdits) => setEdits(prev => ({ ...prev, ...change }));
  const shown = (values: ProfileFormValues) =>
    JSON.stringify({ ...values, name: values.name.trim(), focusMuscles: [...values.focusMuscles].sort() });
  const changed = shown(profileFormValues(profile, edits, paletteBefore)) !== shown(profileFormValues(profile, {}, paletteBefore));
  const { tryToClose, question } = useDiscardQuestion(changed, onClose);
  const [confirmClear, setConfirmClear] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [vaultStatusMsg, setVaultStatusMsg] = useState<string | null>(null);
  const [oldPassword, setOldPassword] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const [checkMsg, setCheckMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const usesGoogle = api.usesGoogleSignIn();

  const handleRecheckPrevious = async () => {
    setIsChecking(true);
    setCheckMsg(null);
    try {
      const text = await api.recheckPreviousVersion(usesGoogle ? undefined : oldPassword);
      setCheckMsg({ ok: true, text });
      setOldPassword('');
    } catch (err: any) {
      setCheckMsg({ ok: false, text: err?.message || 'Could not check the previous version.' });
    } finally {
      setIsChecking(false);
    }
  };
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSelectPalette = (id: ThemePaletteId) => {
    edit({ themePalette: id });
    applyThemePalette(id);
    nativeHaptics.selection();
  };

  const calculatedAge = useMemo(() => {
    if (!birthday) return null;
    const birth = new Date(birthday);
    if (isNaN(birth.getTime())) return null;
    const now = new Date();
    let age = now.getFullYear() - birth.getFullYear();
    const m = now.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) {
      age--;
    }
    return age >= 0 && age <= 120 ? age : null;
  }, [birthday]);

  const handleToggleFocusMuscle = (id: MuscleId) => {
    setEdits(prev => toggleMuscle(profile, prev, id));
  };

  const handleExportBackup = async () => {
    try {
      setIsExporting(true);
      setVaultStatusMsg('Preparing your backup...');
      await api.exportBackup(null, profile);
      setVaultStatusMsg('Backup downloaded.');
      setTimeout(() => setVaultStatusMsg(null), 4000);
    } catch (err: any) {
      setVaultStatusMsg(`Could not make the backup: ${err.message || 'unknown error'}`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsImporting(true);
      setVaultStatusMsg('Restoring your backup...');
      const text = await file.text();
      const res = await api.importBackup(text);
      if (res.success) {
        setVaultStatusMsg(res.message || 'Backup restored.');
        if (onReloadData) {
          onReloadData();
        }
        setTimeout(() => setVaultStatusMsg(null), 4000);
      } else {
        setVaultStatusMsg('That file is not a backup from this app.');
      }
    } catch (err: any) {
      setVaultStatusMsg(`Could not restore: ${err.message || 'the file is not a backup'}`);
    } finally {
      setIsImporting(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleForceSync = async () => {
    try {
      setIsSyncing(true);
      setVaultStatusMsg('Checking that everything is saved...');
      const res = await api.syncAllData();
      if (res.success) {
        setVaultStatusMsg(res.message || 'Everything is saved to your account.');
        if (onReloadData) {
          onReloadData();
        }
        setTimeout(() => setVaultStatusMsg(null), 4000);
      } else {
        setVaultStatusMsg(res.message || 'Saved on this device. It will upload when you are back online.');
      }
    } catch (err: any) {
      setVaultStatusMsg(`Could not finish: ${err.message || 'unknown error'}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSave = async () => {
    setSaveError(null);
    const changes = changedProfileFields(profile, edits);
    try {
      if (Object.keys(changes).length) await onSave(changes);
      onClose();
    } catch (err: any) {
      setSaveError(`Couldn't save profile: ${err?.message || 'unknown error'}`);
    }
  };

  const section = 'mt-6 pt-5 border-t border-slate-200 dark:border-slate-800';
  // A stored goal can have an older name for one of the choices ("recomp"), or be none of them
  const shownGoal = GOALS.find(([, text]) => text === goalLabel(primaryGoal))?.[0] ?? primaryGoal;
  const goals = GOALS.some(([id]) => id === shownGoal) ? GOALS : [[shownGoal, goalLabel(shownGoal)] as const, ...GOALS];
  /** Choosing the stored goal again keeps the name it is stored with */
  const editGoal = (id: UserProfile['primaryGoal']) =>
    edit({ primaryGoal: profile.primaryGoal && goalLabel(profile.primaryGoal) === goalLabel(id) ? profile.primaryGoal : id });

  return (
    <Modal
      title="Profile and settings"
      size="lg"
      onClose={tryToClose}
      footer={
        <>
          {saveError && (
            <div className="mb-3">
              <Notice tone="bad">{saveError}</Notice>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button onClick={tryToClose} className={`${btn.quiet} min-h-11`}>Cancel</button>
            <button onClick={handleSave} className={btn.primary}>Save</button>
          </div>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <TextField label="Name" type="text" value={name} onChange={e => edit({ name: e.target.value })} />
        <TextField
          label={calculatedAge !== null ? `Birthday (age ${calculatedAge})` : 'Birthday'}
          type="date"
          value={birthday}
          max={new Date().toISOString().slice(0, 10)}
          onChange={e => edit({ birthday: e.target.value })}
        />
        <SelectField label="Goal" value={shownGoal} onChange={e => editGoal(e.target.value as UserProfile['primaryGoal'])}>
          {goals.map(([id, text]) => (
            <option key={id} value={id}>{text}</option>
          ))}
        </SelectField>
        <SelectField label="Lifting experience" value={experienceLevel} onChange={e => edit({ experienceLevel: e.target.value as any })}>
          <option value="beginner">Under 1 year</option>
          <option value="intermediate">1 to 3 years</option>
          <option value="advanced">Over 3 years</option>
        </SelectField>
        <OptionRow label="Training days a week" options={TRAINING_DAYS} value={trainingDaysPerWeek} onChange={d => edit({ trainingDaysPerWeek: d })} />
      </div>

      <section className={section} aria-labelledby="focus-muscles-title">
        <h3 id="focus-muscles-title" className={sectionTitle}>Muscles to focus on</h3>
        <p className={`text-sm ${muted}`}>The coach puts these first.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(Object.keys(MUSCLE_CATALOG) as MuscleId[]).map(mId => (
            <button
              key={mId}
              type="button"
              aria-pressed={focusMuscles.includes(mId)}
              title={MUSCLE_CATALOG[mId].name}
              onClick={() => handleToggleFocusMuscle(mId)}
              className={chip(focusMuscles.includes(mId))}
            >
              {getMuscleBroName(mId)}
            </button>
          ))}
        </div>
      </section>

      <section className={section} aria-labelledby="colors-title">
        <h3 id="colors-title" className={sectionTitle}>Color palette</h3>
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {THEME_PALETTES.map(p => (
            <button
              key={p.id}
              type="button"
              aria-pressed={themePalette === p.id}
              onClick={() => handleSelectPalette(p.id)}
              className={`p-3 rounded-xl border text-left cursor-pointer transition-colors duration-150 ${
                themePalette === p.id
                  ? 'border-blue-600 ring-1 ring-blue-600'
                  : 'border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <span className="flex items-center justify-between">
                <span className="flex -space-x-1.5" aria-hidden="true">
                  {p.previewSwatches.map((color, i) => (
                    <span key={i} className="w-5 h-5 rounded-full border border-black/15 ring-2 ring-white dark:ring-slate-900" style={{ backgroundColor: color }} />
                  ))}
                </span>
                {themePalette === p.id && <Check className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
              </span>
              <span className="mt-2 block text-sm font-medium">{p.name}</span>
            </button>
          ))}
        </div>
      </section>

      <section className={section} aria-labelledby="data-title">
        <h3 id="data-title" className={sectionTitle}>Your data</h3>
        <p className={`text-sm wrap-anywhere ${muted}`}>
          {isGuest
            ? 'This is the demo. Create an account to keep your own workouts.'
            : `Workouts, routines and records are saved to ${auth.currentUser?.email || 'your account'}.`}{' '}
          A backup is a file you keep yourself.
        </p>
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
          <button type="button" disabled={isExporting} onClick={handleExportBackup} className={btn.secondary}>
            <Download className="w-4 h-4" /> {isExporting ? 'Saving...' : 'Back up'}
          </button>
          <button type="button" disabled={isImporting} onClick={() => fileInputRef.current?.click()} className={btn.secondary}>
            <Upload className="w-4 h-4" /> {isImporting ? 'Restoring...' : 'Restore'}
          </button>
          <button type="button" disabled={isSyncing} onClick={handleForceSync} className={`${btn.secondary} max-sm:col-span-2`}>
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} /> {isSyncing ? 'Syncing...' : 'Sync now'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Backup file"
          />
        </div>
        {vaultStatusMsg && (
          <div className="mt-3">
            <Notice tone="plain">{vaultStatusMsg}</Notice>
          </div>
        )}
      </section>

      {!isGuest && (
        <section className={section} aria-labelledby="previous-title">
          <h3 id="previous-title" className={sectionTitle}>Missing workouts from the old app?</h3>
          <p className={`text-sm ${muted}`}>This brings over any that aren't here yet. Nothing here is changed or replaced.</p>
          <div className="mt-3 flex flex-col sm:flex-row gap-2">
            {!usesGoogle && (
              <input
                type="password"
                autoComplete="off"
                placeholder="Your old app password"
                aria-label="Password you used on the old app"
                value={oldPassword}
                onChange={e => setOldPassword(e.target.value)}
                className={field}
              />
            )}
            <button
              type="button"
              disabled={isChecking || (!usesGoogle && !oldPassword.trim())}
              onClick={handleRecheckPrevious}
              className={`${btn.secondary} shrink-0`}
            >
              {isChecking ? 'Checking the old app...' : 'Bring over workouts'}
            </button>
          </div>
          {checkMsg && (
            <div className="mt-3">
              <Notice tone={checkMsg.ok ? 'good' : 'bad'}>{checkMsg.text}</Notice>
            </div>
          )}
        </section>
      )}

      <section className={section} aria-labelledby="reset-title">
        <h3 id="reset-title" className={sectionTitle}>Start over</h3>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {isGuest && (
            <button
              type="button"
              onClick={() => {
                onResetData('seed');
                onClose();
              }}
              className={btn.secondary}
            >
              Reload example workouts
            </button>
          )}
          <button type="button" onClick={() => setConfirmClear(true)} className={`${btn.dangerQuiet} min-h-11`}>
            Delete all workouts
          </button>
        </div>
      </section>

      {question}

      {confirmClear && (
        <Modal
          title="Delete all workouts?"
          description="Your whole workout history will be deleted. Make a backup first if you might want it back."
          role="alertdialog"
          size="sm"
          onTop
          dismissible
          onClose={() => setConfirmClear(false)}
          footer={
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirmClear(false)} className={btn.secondary}>Keep them</button>
              <button
                onClick={() => {
                  onResetData('empty');
                  onClose();
                }}
                className={btn.danger}
              >
                Delete all
              </button>
            </div>
          }
        />
      )}
    </Modal>
  );
};
