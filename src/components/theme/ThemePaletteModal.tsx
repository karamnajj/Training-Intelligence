import React from 'react';
import { THEME_PALETTES, ThemePaletteId } from '../../lib/theme';
import { nativeHaptics } from '../../lib/nativeBridge';
import { Check } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { btn } from '../ui/styles';

interface ThemePaletteModalProps {
  currentPalette: ThemePaletteId;
  /** Saves the palette, then applies it. */
  onSelectPalette: (id: ThemePaletteId) => void;
  onClose: () => void;
}

export const ThemePaletteModal: React.FC<ThemePaletteModalProps> = ({
  currentPalette,
  onSelectPalette,
  onClose
}) => {
  const handleSelect = (id: ThemePaletteId) => {
    onSelectPalette(id);
    nativeHaptics.selection();
  };

  return (
    <Modal
      title="Color palette"
      description="Each one works in light and dark mode."
      onClose={onClose}
      dismissible
      closeLabel="Close color palette"
      footer={
        <div className="flex justify-end">
          <button onClick={onClose} className={btn.primary}>Done</button>
        </div>
      }
      bodyClassName="px-3 pb-3"
    >
      <ul>
        {THEME_PALETTES.map(palette => {
          const isSelected = currentPalette === palette.id;
          return (
            <li key={palette.id}>
              <button
                onClick={() => handleSelect(palette.id)}
                aria-pressed={isSelected}
                className={`w-full min-h-13 px-2 flex items-center gap-4 rounded-xl text-left cursor-pointer transition-colors duration-150 ${
                  isSelected ? 'bg-blue-50 dark:bg-blue-950' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex -space-x-2 shrink-0" aria-hidden="true">
                  {palette.previewSwatches.map((color, idx) => (
                    <span key={idx} className="w-7 h-7 rounded-full border border-black/15 ring-2 ring-white dark:ring-slate-900" style={{ backgroundColor: color }} />
                  ))}
                </span>
                <span className="flex-1 text-sm font-medium">{palette.name}</span>
                {isSelected && <Check className="w-5 h-5 mr-1 text-blue-600 dark:text-blue-400" />}
              </button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
};
