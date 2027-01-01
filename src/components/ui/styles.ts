/** Shared class names, so a button or a card looks the same on every screen. */

const button =
  'inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export const btn = {
  /** The one main action of a screen or window */
  primary: `${button} min-h-11 px-4 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white`,
  secondary: `${button} min-h-11 px-4 bg-slate-200/60 hover:bg-slate-200 active:bg-slate-300 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:active:bg-slate-700 dark:text-slate-100`,
  /** On a raised surface in the same grey as "secondary", or where a fill would be too loud */
  quiet: `${button} min-h-10 px-3 text-slate-700 hover:bg-slate-100 active:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800 dark:active:bg-slate-700`,
  link: `${button} min-h-10 px-1 text-blue-700 dark:text-blue-400 hover:underline underline-offset-4`,
  /** Opens a question; the answer that deletes is "danger" */
  dangerQuiet: `${button} min-h-10 px-3 text-rose-700 hover:bg-rose-50 active:bg-rose-100 dark:text-rose-400 dark:hover:bg-rose-950/40 dark:active:bg-rose-950/70`,
  danger: `${button} min-h-11 px-4 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white`
};

export const iconBtn =
  'inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 active:bg-slate-200 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 dark:active:bg-slate-700 transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export const card = 'rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800';

/**
 * Phones only: stays at the bottom of the screen until its own place in the page scrolls into view.
 * The strip under it hides what would show through the gap.
 */
export const docked =
  "max-md:sticky max-md:z-20 max-md:after:content-[''] max-md:after:absolute max-md:after:top-[calc(100%+1px)] max-md:after:-inset-x-4 max-md:after:h-2 max-md:after:bg-slate-50 dark:max-md:after:bg-slate-950";
/** Just above the tab bar */
export const aboveTabBar = 'max-md:bottom-[calc(4rem+1px+var(--safe-area-bottom))]';
/** Above the Resume bar, which is there while a workout runs */
export const aboveResumeBar = 'max-md:bottom-[calc(8.375rem+var(--safe-area-bottom))]';

/** 16 px text on phones: iOS zooms into anything smaller when it is focused */
export const field =
  'w-full min-h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 transition-colors duration-150 focus:outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-500/40 disabled:opacity-60';

export const selectField = `${field} select-chevron pr-9`;

/** A select with no look of its own, laid over the label it changes */
export const overlaySelect =
  'absolute inset-0 w-full h-full opacity-0 cursor-pointer text-base text-slate-900 bg-white dark:text-white dark:bg-slate-900';

export const label = 'block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5';

export const muted = 'text-slate-600 dark:text-slate-400';

export const pageTitle = 'text-2xl font-bold text-slate-900 dark:text-white text-balance';

export const sectionTitle = 'text-base font-semibold text-slate-900 dark:text-white';

/** A filter that is on or off */
export const chip = (on: boolean) =>
  `inline-flex items-center justify-center min-h-10 px-3.5 rounded-full text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
    on
      ? 'bg-blue-600 text-white'
      : 'bg-slate-200/60 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300'
  }`;

/** A choice between a few views: wrap the options in `segments` */
export const segments = 'inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800';
export const segment = (on: boolean) =>
  `inline-flex items-center justify-center gap-2 min-h-9 px-3.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer ${
    on
      ? 'bg-white dark:bg-slate-600 text-slate-900 dark:text-white shadow-xs'
      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
  }`;

export const recordText = 'text-amber-700 dark:text-amber-400';
