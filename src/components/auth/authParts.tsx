import React, { useId } from 'react';
import { btn, field, label as labelClass, muted, selectField } from '../ui/styles';

interface TextFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
}

export const TextField: React.FC<TextFieldProps> = ({ label, hint, ...input }) => {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} className={field} {...input} />
      {hint && (
        <p id={`${id}-hint`} className={`mt-1 text-xs ${muted}`}>
          {hint}
        </p>
      )}
    </div>
  );
};

interface SelectFieldProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
}

export const SelectField: React.FC<SelectFieldProps> = ({ label, children, ...select }) => {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <select id={id} className={selectField} {...select}>
        {children}
      </select>
    </div>
  );
};

interface OptionRowProps<T> {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
}

/** A few short choices side by side, such as the training days a week */
export function OptionRow<T extends string | number>({ label, options, value, onChange }: OptionRowProps<T>): React.ReactElement {
  return (
    <div role="group" aria-label={label}>
      <p className={labelClass}>{label}</p>
      <div className="flex w-full p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
        {options.map(option => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(option)}
            className={`flex-1 min-h-9 rounded-lg text-sm font-medium transition-colors duration-150 cursor-pointer ${
              value === option
                ? 'bg-white dark:bg-slate-600 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

const NOTICE = {
  good: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
  bad: 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200',
  plain: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
};

export const Notice: React.FC<{ tone: keyof typeof NOTICE; children: React.ReactNode }> = ({ tone, children }) => (
  <p role={tone === 'bad' ? 'alert' : 'status'} className={`p-3 rounded-xl text-sm wrap-anywhere ${NOTICE[tone]}`}>
    {children}
  </p>
);

export const GoogleButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = props => (
  <button type="button" className={`${btn.secondary} w-full`} {...props}>
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.65v3.03h3.88c2.27-2.09 3.665-5.17 3.665-9.12z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.03c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.26v3.13C3.25 21.36 7.33 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.57H1.26C.46 8.16 0 9.98 0 12s.46 3.84 1.26 5.43l4.02-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.25 2.64 1.26 6.57l4.02 3.14c.95-2.83 3.6-4.96 6.72-4.96z"
      />
    </svg>
    Continue with Google
  </button>
);
