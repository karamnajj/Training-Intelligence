import React, { useId, useState } from 'react';
import { MuscleId, MuscleExposureData } from '../../types';
import { MUSCLE_CATALOG, getEffectiveMuscleData, getMuscleBroName, getRecoveryPercentage } from '../../lib/muscleMath';
import { FIGURES, HEADS, SKIN, MuscleArt } from './bodyArt';
import { RECOVERY_LOOK } from './recoveryLook';

interface BodyMapSVGProps {
  view: 'front' | 'back';
  musclesData: Record<MuscleId, MuscleExposureData>;
  selectedMuscle: MuscleId | null;
  hoveredMuscle: MuscleId | null;
  onHoverMuscle: (id: MuscleId | null) => void;
  onSelectMuscle: (id: MuscleId) => void;
}

/** Draws its children twice: as they are, and mirrored about the middle of the figure. */
const BothSides: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <>
    <g>{children}</g>
    <g transform="matrix(-1 0 0 1 400 0)">{children}</g>
  </>
);

/** Down and right go to the next muscle, from the shoulders to the calves; Home and End to the first and last */
const STEPS: Record<string, number> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
  Home: -Infinity,
  End: Infinity
};

const muscleAt = (e: React.SyntheticEvent): MuscleId | null =>
  ((e.target as Element).closest?.('[data-muscle]')?.getAttribute('data-muscle') as MuscleId) || null;

export const BodyMapSVG: React.FC<BodyMapSVGProps> = ({
  view,
  musclesData,
  selectedMuscle,
  hoveredMuscle,
  onHoverMuscle,
  onSelectMuscle
}) => {
  const uid = useId().replace(/:/g, '');
  const { muscles, quiet, lines } = FIGURES[view];
  const entries = Object.entries(muscles) as Array<[MuscleId, MuscleArt]>;
  // One Tab stop for the whole figure: the muscle last focused here, or else the first one
  const [tabStop, setTabStop] = useState<MuscleId>(entries[0][0]);
  const [focused, setFocused] = useState<MuscleId | null>(null);
  const outlined = focused || hoveredMuscle || selectedMuscle;
  const outlinedArt = outlined ? muscles[outlined] : undefined;

  return (
    <svg
      viewBox="20 4 360 846"
      className="block w-full h-auto select-none touch-manipulation"
      role="group"
      aria-label={`${view === 'front' ? 'Front' : 'Back'} of the body. Arrow keys move between the muscles.`}
      onKeyDown={e => {
        const move = STEPS[e.key];
        const at = entries.findIndex(([id]) => id === muscleAt(e));
        if (move === undefined || at < 0) return;
        e.preventDefault();
        const next = Math.abs(move) === 1 ? (at + move + entries.length) % entries.length : move < 0 ? 0 : entries.length - 1;
        e.currentTarget.querySelector<SVGGElement>(`[role="button"][data-muscle="${entries[next][0]}"]`)?.focus();
      }}
      onPointerOver={e => e.pointerType === 'mouse' && onHoverMuscle(muscleAt(e))}
      onPointerLeave={() => onHoverMuscle(null)}
      onClick={e => {
        const id = muscleAt(e);
        if (!id) return;
        e.stopPropagation();
        onSelectMuscle(id);
      }}
    >
      <defs>
        {/* Light from above rounds each muscle, whatever its colour */}
        <radialGradient id={`${uid}-form`} cx="0.5" cy="0.2" r="0.85">
          <stop offset="0" stopColor="#fff" stopOpacity="0.26" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.28" />
        </radialGradient>
        <linearGradient id={`${uid}-skin`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.07" />
          <stop offset="1" stopColor="#000" stopOpacity="0.1" />
        </linearGradient>
      </defs>

      {/* Outline first, then fills over it, so the parts read as one body */}
      <g className="fill-slate-300 stroke-slate-400 dark:fill-slate-800 dark:stroke-slate-600" strokeWidth="3">
        <path d={HEADS[view]} />
        <BothSides>
          {SKIN.map(d => (
            <path key={d} d={d} />
          ))}
        </BothSides>
      </g>
      <g className="fill-slate-300 dark:fill-slate-800">
        <BothSides>
          {SKIN.map(d => (
            <path key={d} d={d} />
          ))}
        </BothSides>
      </g>
      <path d={HEADS[view]} className="fill-slate-300 dark:fill-slate-800" />
      <path d={HEADS[view]} fill={`url(#${uid}-skin)`} />

      <BothSides>
        <path
          d={quiet.bellies.join('')}
          className="fill-slate-400/50 stroke-slate-200/60 dark:fill-slate-600/40 dark:stroke-slate-950/60"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d={quiet.fibres} fill="none" className="stroke-slate-500/30 dark:stroke-slate-950/40" />
        <path
          d={lines}
          fill="none"
          className="stroke-slate-500/70 dark:stroke-slate-500/80"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </BothSides>

      {/* Finger-sized touch areas, under every muscle so they never take a neighbour's tap */}
      <BothSides>
        {entries.map(([id, art]) => (
          <path
            key={id}
            data-muscle={id}
            d={art.bellies.join('')}
            fill="transparent"
            stroke="transparent"
            strokeWidth="24"
            className="cursor-pointer"
          />
        ))}
      </BothSides>

      {entries.map(([id, art]) => {
        const data = getEffectiveMuscleData(id, musclesData);
        const look = RECOVERY_LOOK[data?.freshnessStatus || 'untrained'];
        const name = getMuscleBroName(MUSCLE_CATALOG[id].name);
        const shape = art.bellies.join('');
        const dimmed = selectedMuscle !== null && selectedMuscle !== id && hoveredMuscle !== id;
        const drawnOnFront = view === 'back' && FIGURES.front.muscles[id];
        return (
          <g
            key={id}
            id={`fitbod-muscle-${id}${drawnOnFront ? '-back' : ''}`}
            data-muscle={id}
            className={`cursor-pointer outline-none transition-opacity duration-200 motion-reduce:transition-none ${dimmed ? 'opacity-45' : ''}`}
            role="button"
            tabIndex={id === tabStop ? 0 : -1}
            aria-pressed={selectedMuscle === id}
            aria-label={`${name}: ${look.label}${data && data.freshnessStatus !== 'untrained' ? `, ${getRecoveryPercentage(data)}%` : ''}`}
            onFocus={e => {
              setTabStop(id);
              if (!e.currentTarget.matches(':focus-visible')) return;
              setFocused(id);
              onHoverMuscle(id);
            }}
            onBlur={() => {
              setFocused(null);
              onHoverMuscle(null);
            }}
            onKeyDown={e => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              onSelectMuscle(id);
            }}
          >
            <BothSides>
              <path
                d={shape}
                className={`${look.fillClass} stroke-slate-200 dark:stroke-slate-950 transition-colors duration-200 motion-reduce:transition-none`}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              {art.bellies.map(d => (
                <path key={d} d={d} fill={`url(#${uid}-form)`} />
              ))}
              <path d={art.fibres} fill="none" stroke="#020617" strokeOpacity="0.2" strokeWidth="1.1" strokeLinecap="round" />
            </BothSides>
          </g>
        );
      })}

      {/* Drawn last so neighbouring muscles never cover the outline */}
      {outlinedArt && (
        <g pointerEvents="none" fill="none" strokeLinejoin="round">
          <BothSides>
            <path
              d={outlinedArt.bellies.join('')}
              className="stroke-slate-950 dark:stroke-white"
              strokeWidth={focused ? 11 : outlined === selectedMuscle ? 5 : 3.5}
            />
            {/* The keyboard is here: a line in the app's focus colour inside the outline */}
            {focused && <path d={outlinedArt.bellies.join('')} className="stroke-blue-500" strokeWidth="5" />}
          </BothSides>
        </g>
      )}
    </svg>
  );
};
