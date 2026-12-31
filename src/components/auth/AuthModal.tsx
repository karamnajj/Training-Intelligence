import React, { useState, useEffect } from 'react';
import { AuthUser, UserProfile } from '../../types';
import { api } from '../../lib/api';
import { signInWithGoogle } from '../../lib/firebase';
import { formatAthleteName } from '../../lib/nameUtils';
import { Modal } from '../ui/Modal';
import { btn, muted, segment, segments } from '../ui/styles';
import { GoogleButton, Notice, OptionRow, SelectField, TextField } from './authParts';

interface AuthModalProps {
  currentUser: AuthUser | null;
  currentProfile: UserProfile | null;
  onAuthSuccess: (user: AuthUser, profile: UserProfile) => void;
  onLogout?: () => void;
  onClose: () => void;
  initialMode?: 'signin' | 'signup' | 'switch';
}

export const AuthModal: React.FC<AuthModalProps> = ({
  currentUser,
  currentProfile,
  onAuthSuccess,
  onLogout,
  onClose,
  initialMode = 'signin'
}) => {
  const [tab, setTab] = useState<'signin' | 'signup' | 'switch'>(initialMode);

  useEffect(() => {
    setTab(initialMode);
  }, [initialMode]);

  // Form states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [needsNewPassword, setNeedsNewPassword] = useState(false);
  const [username, setUsername] = useState('');
  const [primaryGoal, setPrimaryGoal] = useState<'hypertrophy' | 'strength' | 'endurance' | 'general_fitness'>('hypertrophy');
  const [experienceLevel, setExperienceLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [trainingDaysPerWeek, setTrainingDaysPerWeek] = useState(4);
  const [weightUnit, setWeightUnit] = useState<'kg' | 'lbs'>('kg');

  // Loading & Error states
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  const handleForgotPassword = async () => {
    setErrorMessage(null);
    setResetNotice(null);
    try {
      await api.sendPasswordReset(email);
      setResetNotice(`If an account exists for ${email.trim()}, a password reset link is on its way. Check your inbox (and spam).`);
    } catch (err: any) {
      setErrorMessage(err.message || 'Could not send the reset email.');
    }
  };
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const res = await api.login({
        email: email.trim(),
        password: password.trim(),
        newPassword: needsNewPassword ? newPassword : undefined
      });
      const cleanAthleteName = formatAthleteName(res.user.username, res.user.email);
      setSuccessMessage(`Welcome back, ${cleanAthleteName}.`);
      setTimeout(() => {
        onAuthSuccess(res.user, res.profile);
        onClose();
      }, 500);
    } catch (err: any) {
      if (err?.code === 'NEEDS_NEW_PASSWORD') {
        setNeedsNewPassword(true);
        setResetNotice(err.message);
        return;
      }
      setErrorMessage(err.message || 'Could not sign in. Check your email and password.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const cleanAthleteName = formatAthleteName(username.trim(), email.trim());
      const res = await api.register({
        email: email.trim(),
        username: cleanAthleteName,
        password: password.trim(),
        primaryGoal,
        experienceLevel,
        trainingDaysPerWeek,
        weightUnit
      });
      setSuccessMessage(`Account created. Welcome, ${formatAthleteName(res.user.username, res.user.email)}.`);
      setTimeout(() => {
        onAuthSuccess(res.user, res.profile);
        onClose();
      }, 600);
    } catch (err: any) {
      setErrorMessage(err.message || 'Could not create the account. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGuestLogin = async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await api.loginAsGuest();
      const cleanAthleteName = formatAthleteName(res.user.username, res.user.email);
      setSuccessMessage(`Welcome, ${cleanAthleteName}.`);
      setTimeout(() => {
        onAuthSuccess(res.user, res.profile);
        onClose();
      }, 400);
    } catch (err: any) {
      setErrorMessage(err.message || 'Could not open the demo.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const firebaseUser = await signInWithGoogle();
      const userId = firebaseUser.uid;
      const userEmail = firebaseUser.email || 'athlete@google.com';
      const userDisplayName = formatAthleteName(firebaseUser.displayName, userEmail);

      const res = await api.loginWithGoogle({
        uid: userId,
        email: userEmail,
        displayName: userDisplayName
      });

      setSuccessMessage('Signed in with Google.');
      setTimeout(() => {
        onAuthSuccess(res.user, res.profile);
        onClose();
      }, 400);
    } catch (err: any) {
      console.error('Google sign-in error:', err);
      setErrorMessage(err.message || 'Google sign-in could not be completed.');
    } finally {
      setIsLoading(false);
    }
  };

  const showTab = (next: 'signin' | 'signup') => {
    setTab(next);
    setErrorMessage(null);
  };

  return (
    <Modal title="Account" onClose={onClose}>
      {currentUser && (
        <>
          <div className="pb-4 mb-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="min-w-0 text-sm">
              <p className={muted}>Signed in as</p>
              <p className="font-semibold wrap-anywhere">{formatAthleteName(currentUser.username, currentUser.email)}</p>
              {currentUser.email && <p className={`wrap-anywhere ${muted}`}>{currentUser.email}</p>}
            </div>
            {onLogout && (
              <button
                type="button"
                onClick={() => {
                  onLogout();
                  onClose();
                }}
                className={`${btn.secondary} shrink-0`}
              >
                Sign out
              </button>
            )}
          </div>
          <p className="mb-3 text-sm font-medium">Use another account</p>
        </>
      )}
      <div className={`${segments} w-full`}>
        <button
          type="button"
          aria-pressed={tab === 'signin'}
          onClick={() => showTab('signin')}
          className={`${segment(tab === 'signin')} flex-1`}
        >
          Sign in
        </button>
        <button
          type="button"
          aria-pressed={tab === 'signup'}
          onClick={() => showTab('signup')}
          className={`${segment(tab === 'signup')} flex-1`}
        >
          Create account
        </button>
      </div>

      {(resetNotice || errorMessage || successMessage) && (
        <div className="mt-4 space-y-2">
          {resetNotice && <Notice tone="good">{resetNotice}</Notice>}
          {errorMessage && <Notice tone="bad">{errorMessage}</Notice>}
          {successMessage && <Notice tone="good">{successMessage}</Notice>}
        </div>
      )}

      {tab === 'signin' && (
        <>
          <form onSubmit={handleLogin} className="mt-5" autoComplete="off">
            <TextField
              label="Email"
              type="email"
              name="modal_login_email"
              autoComplete="off"
              required
              value={email}
              onChange={e => {
                setEmail(e.target.value);
                setNeedsNewPassword(false);
              }}
            />
            <div className="mt-4">
              <TextField
                label="Password"
                type="password"
                name="modal_login_password"
                autoComplete="current-password"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
            </div>
            <button type="button" onClick={handleForgotPassword} className={btn.link}>
              Forgot password?
            </button>
            {needsNewPassword && (
              <div className="mt-2">
                <TextField
                  label="New password"
                  hint="At least 6 characters"
                  type="password"
                  name="new_password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  autoFocus
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                />
              </div>
            )}
            <button type="submit" disabled={isLoading} className={`${btn.primary} w-full mt-3`}>
              {isLoading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
          <div className="mt-2">
            <GoogleButton id="modal-google-signin-btn" onClick={handleGoogleSignIn} disabled={isLoading} />
          </div>
        </>
      )}

      {tab === 'signup' && (
        <form onSubmit={handleRegister} className="mt-5 space-y-4" autoComplete="off">
          <TextField
            label="Name"
            type="text"
            name="modal_signup_name"
            autoComplete="off"
            required
            value={username}
            onChange={e => setUsername(e.target.value)}
          />
          <TextField
            label="Email"
            type="email"
            name="modal_signup_email"
            autoComplete="off"
            required
            value={email}
            onChange={e => {
              setEmail(e.target.value);
              setNeedsNewPassword(false);
            }}
          />
          <TextField
            label="Password"
            type="password"
            name="modal_signup_password"
            autoComplete="new-password"
            required
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
            <SelectField label="Goal" value={primaryGoal} onChange={e => setPrimaryGoal(e.target.value as any)}>
              <option value="hypertrophy">Build muscle</option>
              <option value="strength">Get stronger</option>
              <option value="endurance">Endurance</option>
              <option value="general_fitness">General health</option>
            </SelectField>
            <SelectField label="Experience" value={experienceLevel} onChange={e => setExperienceLevel(e.target.value as any)}>
              <option value="beginner">Under 1 year</option>
              <option value="intermediate">1 to 3 years</option>
              <option value="advanced">Over 3 years</option>
            </SelectField>
            <OptionRow label="Days a week" options={[3, 4, 5, 6]} value={trainingDaysPerWeek} onChange={d => setTrainingDaysPerWeek(d)} />
            <OptionRow label="Weight in" options={['kg', 'lbs'] as const} value={weightUnit} onChange={u => setWeightUnit(u)} />
          </div>
          <button type="submit" disabled={isLoading} className={`${btn.primary} w-full`}>
            {isLoading ? 'Creating account...' : 'Create account'}
          </button>
        </form>
      )}
    </Modal>
  );
};
