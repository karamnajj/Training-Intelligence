import React, { useEffect, useRef, useState } from 'react';
import { iconBtn } from './styles';

export interface MenuItem {
  label: string;
  icon: React.ReactNode;
  onSelect: () => void;
  id?: string;
  danger?: boolean;
  title?: string;
}

/** A button that opens a short list of actions. */
export const Menu: React.FC<{
  label: string;
  icon: React.ReactNode;
  items: MenuItem[];
  id?: string;
  buttonClassName?: string;
  /** Shown above the actions */
  heading?: React.ReactNode;
}> = ({ label, icon, items, id, buttonClassName = iconBtn, heading }) => {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onOutside = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', onOutside);
    return () => document.removeEventListener('pointerdown', onOutside);
  }, [isOpen]);

  return (
    <div
      ref={rootRef}
      className="relative shrink-0"
      onKeyDown={e => {
        if (e.key === 'Escape' && isOpen) {
          e.stopPropagation();
          setIsOpen(false);
          buttonRef.current?.focus();
        }
      }}
      onBlur={e => {
        if (e.relatedTarget && !rootRef.current?.contains(e.relatedTarget as Node)) setIsOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        id={id}
        type="button"
        onClick={() => setIsOpen(value => !value)}
        className={buttonClassName}
        aria-label={label}
        aria-expanded={isOpen}
        title={label}
      >
        {icon}
      </button>
      {isOpen && (
        <div className="modal-panel absolute right-0 top-full mt-1 z-30 min-w-52 p-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl">
          {heading}
          {items.map(item => (
            <button
              key={item.label}
              id={item.id}
              type="button"
              title={item.title}
              onClick={() => {
                // So a window opened from here gives focus back to this button
                buttonRef.current?.focus();
                setIsOpen(false);
                item.onSelect();
              }}
              className={`w-full flex items-center gap-3 min-h-11 px-3 rounded-lg text-sm font-medium text-left whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                item.danger
                  ? 'text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50'
                  : 'text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
