import React, { useState } from 'react';
import { Dumbbell, Moon, Sun } from 'lucide-react';
import { api } from '../../lib/api';
import { AuthUser, MuscleExposureData, MuscleFreshnessState, MuscleId, UserProfile } from '../../types';
import { signInWithGoogle } from '../../lib/firebase';
import { formatAthleteName } from '../../lib/nameUtils';
import { BodyMapSVG } from '../bodymap/BodyMapSVG';
import { btn, card, iconBtn, muted, segment, segments } from '../ui/styles';
import { GoogleButton, Notice, SelectField, TextField } from './authParts';

/** What the figure beside the form shows: someone the day after training chest and shoulders */
const EXAMPLE_STATES: Partial<Record<MuscleId, MuscleFreshnessState>> = {
  chest_upper: 'high_recent_exposure',
  chest_mid: 'high_recent_exposure',
  chest_lower: 'recently_trained',
  anterior_deltoid: 'recently_trained',
  lateral_deltoid: 'recently_trained',
  triceps: 'recently_trained',
  biceps: 'fresh',
  forearms: 'fresh',
  rectus_abdominis: 'moderate',
  obliques: 'moderate',
  quadriceps: 'fresh',
  adductors: 'fresh',
  calves: 'fresh'
};
const EXAMPLE_MUSCLES = Object.fromEntries(
  Object.entries(EXAMPLE_STATES).map(([muscleId, freshnessStatus]) => [muscleId, { muscleId, freshnessStatus }])
) as Record<MuscleId, MuscleExposureData>;
const ignore = () => {};

interface WelcomeAuthViewProps {
  onAuthSuccess: (user: AuthUser, profile: UserProfile) => void;
  isDarkMode: boolean;
  onToggleTheme: () => void;
}

export function WelcomeAuthView({ onAuthSuccess, isDarkMode, onToggleTheme }: WelcomeAuthViewProps) {
  const [tab, setTab] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [needsNewPassword, setNeedsNewPassword] = useState(false);
  const [username, setUsername] = useState('');
  const [primaryGoal, setPrimaryGoal] = useState<'hypertrophy' | 'strength' | 'endurance' | 'recomp'>('hypertrophy');
  const [experienceLevel, setExperienceLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [weightUnit, setWeightUnit] = useState<'kg' | 'lbs'>('kg');
  const [trainingDaysPerWeek, setTrainingDaysPerWeek] = useState(4);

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

  const handleGuestSignIn = async () => {
    setErrorMessage(null);
    setIsLoading(true);
    try {
      const res = await api.loginAsGuest();
      onAuthSuccess(res.user, res.profile);
    } catch (err: any) {
      setErrorMessage(err.message || 'Could not open the demo.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setIsLoading(true);
    try {
      const fbUser = await signInWithGoogle();
      const uid = fbUser.uid;
      const userEmail = fbUser.email || 'athlete@trainingintel.app';
      const displayName = formatAthleteName(fbUser.displayName, userEmail);

      const res = await api.loginWithGoogle({
        uid,
        email: userEmail,
        displayName
      });

      onAuthSuccess(res.user, res.profile);
    } catch (err: any) {
      console.error('Google sign-in error:', err);
      setErrorMessage(err.message || 'Google sign-in could not be completed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);
    try {
      const res = await api.login({
        email: email.trim(),
        password: password.trim(),
        newPassword: needsNewPassword ? newPassword : undefined
      });
      onAuthSuccess(res.user, res.profile);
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

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);
    try {
      const res = await api.register({
        email: email.trim(),
        username: username.trim(),
        password: password.trim(),
        primaryGoal,
        experienceLevel,
        trainingDaysPerWeek,
        weightUnit
      });
      onAuthSuccess(res.user, res.profile);
    } catch (err: any) {
      setErrorMessage(err.message || 'Could not create the account. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const showTab = (next: 'signin' | 'signup') => {
    setTab(next);
    setErrorMessage(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-8 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white">
            <Dumbbell className="w-5 h-5" />
          </div>
          <span className="text-base font-bold tracking-tight">Training Intelligence</span>
        </div>
        <button
          onClick={onToggleTheme}
          className={iconBtn}
          title={isDarkMode ? 'Use light mode' : 'Use dark mode'}
          aria-label={isDarkMode ? 'Use light mode' : 'Use dark mode'}
        >
          {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-10 grid lg:grid-cols-[minmax(0,1fr)_15rem_25rem] items-center content-start lg:content-center gap-x-10 gap-y-6">
        <div className="max-w-md mx-auto lg:mx-0 w-full">
          <h1 className="text-2xl font-bold tracking-tight text-balance">Know what to train today</h1>
          <p className={`mt-2 text-base leading-relaxed ${muted}`}>
            Log your workouts, see which muscles have recovered, and get a plan built from your own training.
          </p>
          <ul className="max-lg:hidden mt-6 divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            {[
              ['Body map', 'The colors show what is ready and what needs rest'],
              ['Coach', 'Ask a question or get a workout for today'],
              ['Records', 'Your best lifts and how they have grown'],
              ['Saved for you', 'Your workouts are kept in your account']
            ].map(([name, text]) => (
              <li key={name} className="py-3">
                <span className="block font-semibold">{name}</span>
                <span className={muted}>{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="max-lg:hidden" inert aria-hidden="true">
          <BodyMapSVG
            view="front"
            musclesData={EXAMPLE_MUSCLES}
            selectedMuscle={null}
            hoveredMuscle={null}
            onHoverMuscle={ignore}
            onSelectMuscle={ignore}
          />
        </div>

        <div className={`${card} w-full max-w-md mx-auto p-5 sm:p-6`}>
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

          {(resetNotice || errorMessage) && (
            <div className="mt-4 space-y-2">
              {resetNotice && <Notice tone="good">{resetNotice}</Notice>}
              {errorMessage && <Notice tone="bad">{errorMessage}</Notice>}
            </div>
          )}

          {tab === 'signin' && (
            <>
              <form onSubmit={handleSignIn} className="mt-5" autoComplete="off">
                <TextField
                  label="Email"
                  type="email"
                  name="login_email"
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
                    name="login_password"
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
                <GoogleButton id="google-signin-btn" onClick={handleGoogleSignIn} disabled={isLoading} />
              </div>
              <div className="mt-5 pt-3 border-t border-slate-200 dark:border-slate-800 text-center">
                <button type="button" id="guest-signin-btn" onClick={handleGuestSignIn} disabled={isLoading} className={btn.link}>
                  Try the demo without an account
                </button>
                <p className={`text-xs ${muted}`}>Opens the app with example workouts.</p>
              </div>
            </>
          )}

          {tab === 'signup' && (
            <form onSubmit={handleSignUp} className="mt-5 space-y-4" autoComplete="off">
              <TextField
                label="Name"
                type="text"
                name="signup_name"
                autoComplete="off"
                required
                value={username}
                onChange={e => setUsername(e.target.value)}
              />
              <TextField
                label="Email"
                type="email"
                name="signup_email"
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
                name="signup_password"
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
                  <option value="recomp">Lose fat, keep muscle</option>
                </SelectField>
                <SelectField label="Experience" value={experienceLevel} onChange={e => setExperienceLevel(e.target.value as any)}>
                  <option value="beginner">Under 1 year</option>
                  <option value="intermediate">1 to 3 years</option>
                  <option value="advanced">Over 3 years</option>
                </SelectField>
                <SelectField label="Days a week" value={trainingDaysPerWeek} onChange={e => setTrainingDaysPerWeek(Number(e.target.value))}>
                  <option value={3}>3 days</option>
                  <option value={4}>4 days</option>
                  <option value={5}>5 days</option>
                  <option value={6}>6 days</option>
                </SelectField>
                <SelectField label="Weight in" value={weightUnit} onChange={e => setWeightUnit(e.target.value as any)}>
                  <option value="kg">Kilograms</option>
                  <option value="lbs">Pounds</option>
                </SelectField>
              </div>
              <button type="submit" disabled={isLoading} className={`${btn.primary} w-full`}>
                {isLoading ? 'Creating account...' : 'Create account'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
