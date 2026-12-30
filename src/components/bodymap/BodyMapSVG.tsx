import React from 'react';
import { MuscleId, MuscleExposureData } from '../../types';
import { MUSCLE_CATALOG, getEffectiveMuscleData } from '../../lib/muscleMath';

interface BodyMapSVGProps {
  view: 'front' | 'back';
  musclesData: Record<MuscleId, MuscleExposureData>;
  selectedMuscle: MuscleId | null;
  hoveredMuscle: MuscleId | null;
  onHoverMuscle: (id: MuscleId | null) => void;
  onSelectMuscle: (id: MuscleId) => void;
}

export const BodyMapSVG: React.FC<BodyMapSVGProps> = ({
  view,
  musclesData,
  selectedMuscle,
  hoveredMuscle,
  onHoverMuscle,
  onSelectMuscle
}) => {
  // Fitbod-style dynamic gradient or solid fill based on recovery state
  const getMuscleFill = (id: MuscleId) => {
    const data = getEffectiveMuscleData(id, musclesData);
    const status = data?.freshnessStatus || 'untrained';
    if (status === 'fresh') return 'url(#fitbod-grad-fresh)';
    if (status === 'moderate') return 'url(#fitbod-grad-moderate)';
    if (status === 'recently_trained') return 'url(#fitbod-grad-recently-trained)';
    if (status === 'high_recent_exposure') return 'url(#fitbod-grad-fatigued)';
    return 'url(#fitbod-grad-untrained)';
  };

  const getMuscleStroke = (id: MuscleId) => {
    // Muscle only shines with radiant white border when hovered!
    if (hoveredMuscle === id) return '#ffffff';
    const data = getEffectiveMuscleData(id, musclesData);
    const status = data?.freshnessStatus || 'untrained';
    if (status === 'fresh') return '#34d399';
    if (status === 'moderate') return '#fbbf24';
    if (status === 'recently_trained') return '#f97316';
    if (status === 'high_recent_exposure') return '#f87171';
    return 'rgba(148, 163, 184, 0.28)';
  };

  const getStrokeWidth = (id: MuscleId) => {
    if (hoveredMuscle === id) return '2';
    return '1';
  };

  const getOpacity = (id: MuscleId) => {
    if (hoveredMuscle && hoveredMuscle !== id) return '0.75';
    return '0.98';
  };

  const getFilter = (id: MuscleId) => {
    // Radiant shine filter applies only on hover
    if (hoveredMuscle === id) return 'url(#fitbod-glow-active)';
    const data = getEffectiveMuscleData(id, musclesData);
    const status = data?.freshnessStatus || 'untrained';
    if (status === 'fresh') return 'url(#fitbod-glow-subtle)';
    if (status === 'recently_trained') return 'url(#fitbod-glow-orange)';
    return undefined;
  };

  const renderMuscleGroup = (
    id: MuscleId,
    name: string,
    children: React.ReactNode
  ) => {
    const displayName = MUSCLE_CATALOG[id]?.name || name;
    const isHovered = hoveredMuscle === id;

    return (
      <g
        id={`fitbod-muscle-${id}`}
        className="cursor-pointer transition-transform duration-200 focus:outline-none"
        style={{
          transformOrigin: '100px 175px',
          transform: isHovered ? 'scale(1.02)' : 'scale(1)'
        }}
        onMouseEnter={() => onHoverMuscle(id)}
        onMouseLeave={() => onHoverMuscle(null)}
        onClick={(e) => {
          e.stopPropagation();
          onSelectMuscle(id);
        }}
        role="button"
        tabIndex={0}
        aria-label={displayName}
      >
        {children}
      </g>
    );
  };

  return (
    <svg
      viewBox="0 0 200 350"
      className="w-full h-auto max-h-[460px] select-none mx-auto drop-shadow-md"
      aria-label={`${view === 'front' ? 'Front' : 'Back'} Fitbod Body Map`}
    >
      <defs>
        {/* Fitbod Fresh Radiant Gradient (Emerald to Mint) */}
        <linearGradient id="fitbod-grad-fresh" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>

        {/* Fitbod Moderate Recovery Gradient (Gold Amber to Honey) */}
        <linearGradient id="fitbod-grad-moderate" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>

        {/* Fitbod Recently Trained / 40% Recovery Gradient (Vibrant Athletic Pure Orange - No Red) */}
        <linearGradient id="fitbod-grad-recently-trained" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fb923c" />
          <stop offset="100%" stopColor="#f97316" />
        </linearGradient>

        {/* Fitbod High-Exposure / Fatigued Gradient (Crimson to Coral) */}
        <linearGradient id="fitbod-grad-fatigued" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f87171" />
          <stop offset="100%" stopColor="#dc2626" />
        </linearGradient>

        {/* Fitbod Untrained / Stealth Matte Gradient */}
        <linearGradient id="fitbod-grad-untrained" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#334155" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#1e293b" stopOpacity="0.9" />
        </linearGradient>

        {/* Subtle Athletic Silhouette Gradient */}
        <linearGradient id="fitbod-silhouette-grad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#0f172a" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#090d16" stopOpacity="0.98" />
        </linearGradient>

        {/* Glow Filters */}
        <filter id="fitbod-glow-subtle" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="0" stdDeviation="1.5" floodColor="#10b981" floodOpacity="0.35" />
        </filter>
        <filter id="fitbod-glow-orange" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="0" stdDeviation="1.5" floodColor="#f97316" floodOpacity="0.4" />
        </filter>
        <filter id="fitbod-glow-active" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor="#ffffff" floodOpacity="0.85" />
        </filter>
      </defs>

      {/* ============================================================ */}
      {/* BASE HUMAN ATHLETIC SILHOUETTE (FITBOD CONTOUR)               */}
      {/* ============================================================ */}
      <g id="fitbod-base-silhouette" className="stroke-slate-800/80 dark:stroke-slate-700/50" strokeWidth="1">
        {/* Head & Cranium - Athletic Sculpted Jawline */}
        <path
          d="M 100,7 C 111,7 116,15 116,24 C 116,33 111,40 106,44 C 103,46 102,47 100,47 C 98,47 97,46 94,44 C 89,40 84,33 84,24 C 84,15 89,7 100,7 Z"
          fill="url(#fitbod-silhouette-grad)"
        />
        {/* Neck Column with Trapezius Flare */}
        <path
          d="M 94,44 C 93,50 88,54 78,57 L 122,57 C 112,54 107,50 106,44 Z"
          fill="url(#fitbod-silhouette-grad)"
        />

        {/* Clavicular Collarbone Landmark (Front only) */}
        {view === 'front' && (
          <path
            d="M 78,57 C 88,60 96,61 100,60 C 104,61 112,60 122,57"
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="0.8"
            strokeLinecap="round"
          />
        )}

        {/* Spine Furrow Landmark (Back only) */}
        {view === 'back' && (
          <path
            d="M 100,56 L 100,148"
            fill="none"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="0.8"
            strokeDasharray="2 3"
          />
        )}

        {/* Wrist & Hands / Stylized Athletic Fists */}
        <path
          d="M 44,183 C 40,189 40,196 43,202 C 46,206 49,205 51,200 L 53,183 Z"
          fill="url(#fitbod-silhouette-grad)"
        />
        <path
          d="M 156,183 C 160,189 160,196 157,202 C 154,206 151,205 149,200 L 147,183 Z"
          fill="url(#fitbod-silhouette-grad)"
        />

        {/* Knee Joints */}
        {view === 'front' ? (
          <>
            <circle cx="82" cy="242" r="4.5" fill="#1e293b" stroke="rgba(255,255,255,0.18)" strokeWidth="0.8" />
            <circle cx="118" cy="242" r="4.5" fill="#1e293b" stroke="rgba(255,255,255,0.18)" strokeWidth="0.8" />
          </>
        ) : (
          /* Popliteal Fossa behind knees */
          <>
            <path d="M 77,241 Q 82,244 87,241" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="0.8" strokeLinecap="round" />
            <path d="M 113,241 Q 118,244 123,241" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="0.8" strokeLinecap="round" />
          </>
        )}

        {/* Ankles & Athletic Feet */}
        <path
          d="M 75,324 C 74,332 67,338 65,342 C 73,342 85,342 88,342 C 88,338 87,332 86,324 Z"
          fill="url(#fitbod-silhouette-grad)"
        />
        <path
          d="M 125,324 C 126,332 133,338 135,342 C 127,342 115,342 112,342 C 112,338 113,332 114,324 Z"
          fill="url(#fitbod-silhouette-grad)"
        />
      </g>

      {/* ============================================================ */}
      {/* ANTERIOR (FRONT) MUSCLES - SCULPTED ORGANIC FITBOD VECTOR    */}
      {/* ============================================================ */}
      {view === 'front' && (
        <g id="fitbod-anterior-muscles" strokeLinejoin="round" strokeLinecap="round">
          {/* CHEST - Upper (Clavicular Head) */}
          {renderMuscleGroup(
            'chest_upper',
            'Upper Chest',
            <>
              {/* Left Clavicular Head */}
              <path
                d="M 98,57 C 90,56 80,57 73,59 C 70,61 68,64 69,67 C 77,68 87,68 98,69 Z"
                fill={getMuscleFill('chest_upper')}
                stroke={getMuscleStroke('chest_upper')}
                strokeWidth={getStrokeWidth('chest_upper')}
                opacity={getOpacity('chest_upper')}
                filter={getFilter('chest_upper')}
                strokeLinejoin="round"
              />
              {/* Right Clavicular Head */}
              <path
                d="M 102,57 C 110,56 120,57 127,59 C 130,61 132,64 131,67 C 123,68 113,68 102,69 Z"
                fill={getMuscleFill('chest_upper')}
                stroke={getMuscleStroke('chest_upper')}
                strokeWidth={getStrokeWidth('chest_upper')}
                opacity={getOpacity('chest_upper')}
                filter={getFilter('chest_upper')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* CHEST - Mid (Sternal Head - Organic Muscle Bellies) */}
          {renderMuscleGroup(
            'chest_mid',
            'Mid Chest',
            <>
              {/* Left Mid Chest */}
              <path
                d="M 98,71 C 86,70 76,70 69,70 C 67,76 68,82 72,86 C 80,88 89,88 98,87 Z"
                fill={getMuscleFill('chest_mid')}
                stroke={getMuscleStroke('chest_mid')}
                strokeWidth={getStrokeWidth('chest_mid')}
                opacity={getOpacity('chest_mid')}
                filter={getFilter('chest_mid')}
                strokeLinejoin="round"
              />
              {/* Right Mid Chest */}
              <path
                d="M 102,71 C 114,70 124,70 131,70 C 133,76 132,82 128,86 C 120,88 111,88 102,87 Z"
                fill={getMuscleFill('chest_mid')}
                stroke={getMuscleStroke('chest_mid')}
                strokeWidth={getStrokeWidth('chest_mid')}
                opacity={getOpacity('chest_mid')}
                filter={getFilter('chest_mid')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* CHEST - Lower (Abdominal/Costal Head) */}
          {renderMuscleGroup(
            'chest_lower',
            'Lower Chest',
            <>
              {/* Left Lower Chest Underline */}
              <path
                d="M 98,89 C 87,90 77,89 73,88 C 73,95 78,101 87,103 C 93,103 96,99 98,96 Z"
                fill={getMuscleFill('chest_lower')}
                stroke={getMuscleStroke('chest_lower')}
                strokeWidth={getStrokeWidth('chest_lower')}
                opacity={getOpacity('chest_lower')}
                filter={getFilter('chest_lower')}
                strokeLinejoin="round"
              />
              {/* Right Lower Chest Underline */}
              <path
                d="M 102,89 C 113,90 123,89 127,88 C 127,95 122,101 113,103 C 107,103 104,99 102,96 Z"
                fill={getMuscleFill('chest_lower')}
                stroke={getMuscleStroke('chest_lower')}
                strokeWidth={getStrokeWidth('chest_lower')}
                opacity={getOpacity('chest_lower')}
                filter={getFilter('chest_lower')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* DELTOIDS - Anterior (Front Delts - 3D Rounded Cap) */}
          {renderMuscleGroup(
            'anterior_deltoid',
            'Front Shoulders',
            <>
              {/* Left Front Delt */}
              <path
                d="M 72,58 C 66,59 61,63 59,69 C 57,75 58,82 64,86 C 67,82 69,75 70,68 C 71,63 71,60 72,58 Z"
                fill={getMuscleFill('anterior_deltoid')}
                stroke={getMuscleStroke('anterior_deltoid')}
                strokeWidth={getStrokeWidth('anterior_deltoid')}
                opacity={getOpacity('anterior_deltoid')}
                filter={getFilter('anterior_deltoid')}
                strokeLinejoin="round"
              />
              {/* Right Front Delt */}
              <path
                d="M 128,58 C 134,59 139,63 141,69 C 143,75 142,82 136,86 C 133,82 131,75 130,68 C 129,63 129,60 128,58 Z"
                fill={getMuscleFill('anterior_deltoid')}
                stroke={getMuscleStroke('anterior_deltoid')}
                strokeWidth={getStrokeWidth('anterior_deltoid')}
                opacity={getOpacity('anterior_deltoid')}
                filter={getFilter('anterior_deltoid')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* DELTOIDS - Lateral (Side Delts - Width Cap) */}
          {renderMuscleGroup(
            'lateral_deltoid',
            'Side Shoulders',
            <>
              {/* Left Side Delt */}
              <path
                d="M 59,66 C 53,70 49,76 50,83 C 51,89 54,93 58,94 C 58,86 57,78 59,66 Z"
                fill={getMuscleFill('lateral_deltoid')}
                stroke={getMuscleStroke('lateral_deltoid')}
                strokeWidth={getStrokeWidth('lateral_deltoid')}
                opacity={getOpacity('lateral_deltoid')}
                filter={getFilter('lateral_deltoid')}
                strokeLinejoin="round"
              />
              {/* Right Side Delt */}
              <path
                d="M 141,66 C 147,70 151,76 150,83 C 149,89 146,93 142,94 C 142,86 143,78 141,66 Z"
                fill={getMuscleFill('lateral_deltoid')}
                stroke={getMuscleStroke('lateral_deltoid')}
                strokeWidth={getStrokeWidth('lateral_deltoid')}
                opacity={getOpacity('lateral_deltoid')}
                filter={getFilter('lateral_deltoid')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* ARMS - Biceps (Biceps Brachii - Peak Curvature) */}
          {renderMuscleGroup(
            'biceps',
            'Biceps',
            <>
              {/* Left Bicep */}
              <path
                d="M 58,95 C 53,99 51,110 52,122 C 54,127 58,129 62,127 C 66,122 67,112 66,100 C 65,96 61,94 58,95 Z"
                fill={getMuscleFill('biceps')}
                stroke={getMuscleStroke('biceps')}
                strokeWidth={getStrokeWidth('biceps')}
                opacity={getOpacity('biceps')}
                filter={getFilter('biceps')}
                strokeLinejoin="round"
              />
              {/* Right Bicep */}
              <path
                d="M 142,95 C 147,99 149,110 148,122 C 146,127 142,129 138,127 C 134,122 133,112 134,100 C 135,96 139,94 142,95 Z"
                fill={getMuscleFill('biceps')}
                stroke={getMuscleStroke('biceps')}
                strokeWidth={getStrokeWidth('biceps')}
                opacity={getOpacity('biceps')}
                filter={getFilter('biceps')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* ARMS - Forearms (Brachioradialis & Wrist Flexors) */}
          {renderMuscleGroup(
            'forearms',
            'Forearms',
            <>
              {/* Left Forearm */}
              <path
                d="M 53,131 C 47,136 45,147 46,162 C 47,173 49,180 52,181 C 55,181 58,174 60,164 C 62,151 62,137 59,131 Z"
                fill={getMuscleFill('forearms')}
                stroke={getMuscleStroke('forearms')}
                strokeWidth={getStrokeWidth('forearms')}
                opacity={getOpacity('forearms')}
                filter={getFilter('forearms')}
                strokeLinejoin="round"
              />
              {/* Right Forearm */}
              <path
                d="M 147,131 C 153,136 155,147 154,162 C 153,173 151,180 148,181 C 145,181 142,174 140,164 C 138,151 138,137 141,131 Z"
                fill={getMuscleFill('forearms')}
                stroke={getMuscleStroke('forearms')}
                strokeWidth={getStrokeWidth('forearms')}
                opacity={getOpacity('forearms')}
                filter={getFilter('forearms')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* CORE - Rectus Abdominis (Curved, Pillowed 6-Pack - Zero Boxiness) */}
          {renderMuscleGroup(
            'rectus_abdominis',
            'Abdominals',
            <>
              {/* Upper Abs Left */}
              <path
                d="M 98,103 C 94,103 91,104 89,106 C 88,110 88,114 90,116 C 93,117 96,116 98,116 Z"
                fill={getMuscleFill('rectus_abdominis')}
                stroke={getMuscleStroke('rectus_abdominis')}
                strokeWidth={getStrokeWidth('rectus_abdominis')}
                opacity={getOpacity('rectus_abdominis')}
                filter={getFilter('rectus_abdominis')}
                strokeLinejoin="round"
              />
              {/* Upper Abs Right */}
              <path
                d="M 102,103 C 106,103 109,104 111,106 C 112,110 112,114 110,116 C 107,117 104,116 102,116 Z"
                fill={getMuscleFill('rectus_abdominis')}
                stroke={getMuscleStroke('rectus_abdominis')}
                strokeWidth={getStrokeWidth('rectus_abdominis')}
                opacity={getOpacity('rectus_abdominis')}
                filter={getFilter('rectus_abdominis')}
                strokeLinejoin="round"
              />
              {/* Middle Abs Left */}
              <path
                d="M 98,118 C 94,118 91,119 89,121 C 88,125 88,129 90,131 C 93,132 96,131 98,131 Z"
                fill={getMuscleFill('rectus_abdominis')}
                stroke={getMuscleStroke('rectus_abdominis')}
                strokeWidth={getStrokeWidth('rectus_abdominis')}
                opacity={getOpacity('rectus_abdominis')}
                filter={getFilter('rectus_abdominis')}
                strokeLinejoin="round"
              />
              {/* Middle Abs Right */}
              <path
                d="M 102,118 C 106,118 109,119 111,121 C 112,125 112,129 110,131 C 107,132 104,131 102,131 Z"
                fill={getMuscleFill('rectus_abdominis')}
                stroke={getMuscleStroke('rectus_abdominis')}
                strokeWidth={getStrokeWidth('rectus_abdominis')}
                opacity={getOpacity('rectus_abdominis')}
                filter={getFilter('rectus_abdominis')}
                strokeLinejoin="round"
              />
              {/* Lower Abs / V-Taper Left */}
              <path
                d="M 98,133 C 94,133 91,134 90,136 C 89,141 90,146 93,148 C 95,148 97,147 98,146 Z"
                fill={getMuscleFill('rectus_abdominis')}
                stroke={getMuscleStroke('rectus_abdominis')}
                strokeWidth={getStrokeWidth('rectus_abdominis')}
                opacity={getOpacity('rectus_abdominis')}
                filter={getFilter('rectus_abdominis')}
                strokeLinejoin="round"
              />
              {/* Lower Abs / V-Taper Right */}
              <path
                d="M 102,133 C 106,133 109,134 110,136 C 111,141 110,146 107,148 C 105,148 103,147 102,146 Z"
                fill={getMuscleFill('rectus_abdominis')}
                stroke={getMuscleStroke('rectus_abdominis')}
                strokeWidth={getStrokeWidth('rectus_abdominis')}
                opacity={getOpacity('rectus_abdominis')}
                filter={getFilter('rectus_abdominis')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* CORE - Obliques (Curved Waist Taper & Apollo's Belt) */}
          {renderMuscleGroup(
            'obliques',
            'Obliques & Waist',
            <>
              {/* Left Oblique */}
              <path
                d="M 72,103 C 69,112 69,124 71,136 C 73,143 75,147 79,150 C 85,149 87,144 87,138 C 87,125 86,112 85,103 Z"
                fill={getMuscleFill('obliques')}
                stroke={getMuscleStroke('obliques')}
                strokeWidth={getStrokeWidth('obliques')}
                opacity={getOpacity('obliques')}
                filter={getFilter('obliques')}
                strokeLinejoin="round"
              />
              {/* Right Oblique */}
              <path
                d="M 128,103 C 131,112 131,124 129,136 C 127,143 125,147 121,150 C 115,149 113,144 113,138 C 113,125 114,112 115,103 Z"
                fill={getMuscleFill('obliques')}
                stroke={getMuscleStroke('obliques')}
                strokeWidth={getStrokeWidth('obliques')}
                opacity={getOpacity('obliques')}
                filter={getFilter('obliques')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* LEGS - Quadriceps (Athletic Thigh Sweeps with Teardrop Medialis) */}
          {renderMuscleGroup(
            'quadriceps',
            'Quadriceps',
            <>
              {/* Left Quad */}
              <path
                d="M 76,155 C 69,166 66,189 67,213 C 68,227 72,236 78,237 C 84,238 88,233 91,225 C 94,206 95,181 94,157 C 88,155 81,154 76,155 Z"
                fill={getMuscleFill('quadriceps')}
                stroke={getMuscleStroke('quadriceps')}
                strokeWidth={getStrokeWidth('quadriceps')}
                opacity={getOpacity('quadriceps')}
                filter={getFilter('quadriceps')}
                strokeLinejoin="round"
              />
              {/* Right Quad */}
              <path
                d="M 124,155 C 131,166 134,189 133,213 C 132,227 128,236 122,237 C 116,238 112,233 109,225 C 106,206 105,181 106,157 C 112,155 119,154 124,155 Z"
                fill={getMuscleFill('quadriceps')}
                stroke={getMuscleStroke('quadriceps')}
                strokeWidth={getStrokeWidth('quadriceps')}
                opacity={getOpacity('quadriceps')}
                filter={getFilter('quadriceps')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* LEGS - Adductors (Inner Thighs) */}
          {renderMuscleGroup(
            'adductors',
            'Inner Thighs',
            <>
              {/* Left Adductor */}
              <path
                d="M 94,163 C 95,176 95,196 93,216 C 91,216 90,206 91,186 C 92,173 93,166 94,163 Z"
                fill={getMuscleFill('adductors')}
                stroke={getMuscleStroke('adductors')}
                strokeWidth={getStrokeWidth('adductors')}
                opacity={getOpacity('adductors')}
                filter={getFilter('adductors')}
                strokeLinejoin="round"
              />
              {/* Right Adductor */}
              <path
                d="M 106,163 C 105,176 105,196 107,216 C 109,216 110,206 109,186 C 108,173 107,166 106,163 Z"
                fill={getMuscleFill('adductors')}
                stroke={getMuscleStroke('adductors')}
                strokeWidth={getStrokeWidth('adductors')}
                opacity={getOpacity('adductors')}
                filter={getFilter('adductors')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* LEGS - Calves (Gastrocnemius Front & Shins) */}
          {renderMuscleGroup(
            'calves',
            'Calves & Shins',
            <>
              {/* Left Calf / Shin */}
              <path
                d="M 76,251 C 70,259 69,273 71,291 C 73,307 75,319 78,323 C 82,323 85,317 87,306 C 90,289 89,267 86,251 Z"
                fill={getMuscleFill('calves')}
                stroke={getMuscleStroke('calves')}
                strokeWidth={getStrokeWidth('calves')}
                opacity={getOpacity('calves')}
                filter={getFilter('calves')}
                strokeLinejoin="round"
              />
              {/* Right Calf / Shin */}
              <path
                d="M 124,251 C 130,259 131,273 129,291 C 127,307 125,319 122,323 C 118,323 115,317 113,306 C 110,289 111,267 114,251 Z"
                fill={getMuscleFill('calves')}
                stroke={getMuscleStroke('calves')}
                strokeWidth={getStrokeWidth('calves')}
                opacity={getOpacity('calves')}
                filter={getFilter('calves')}
                strokeLinejoin="round"
              />
            </>
          )}
        </g>
      )}

      {/* ============================================================ */}
      {/* POSTERIOR (BACK) MUSCLES - SCULPTED ORGANIC FITBOD VECTOR    */}
      {/* ============================================================ */}
      {view === 'back' && (
        <g id="fitbod-posterior-muscles" strokeLinejoin="round" strokeLinecap="round">
          {/* BACK - Trapezius / Upper Back (Clean Symmetrical Diamond) */}
          {renderMuscleGroup(
            'rhomboids',
            'Trapezius & Upper Back',
            <>
              {/* Left Trap Yoke & Mid-Back */}
              <path
                d="M 98,45 C 92,47 84,51 77,56 C 80,66 84,72 87,76 C 92,84 96,93 98,101 Z"
                fill={getMuscleFill('rhomboids')}
                stroke={getMuscleStroke('rhomboids')}
                strokeWidth={getStrokeWidth('rhomboids')}
                opacity={getOpacity('rhomboids')}
                filter={getFilter('rhomboids')}
                strokeLinejoin="round"
              />
              {/* Right Trap Yoke & Mid-Back */}
              <path
                d="M 102,45 C 108,47 116,51 123,56 C 120,66 116,72 113,76 C 108,84 104,93 102,101 Z"
                fill={getMuscleFill('rhomboids')}
                stroke={getMuscleStroke('rhomboids')}
                strokeWidth={getStrokeWidth('rhomboids')}
                opacity={getOpacity('rhomboids')}
                filter={getFilter('rhomboids')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* DELTOIDS - Posterior (Rear Delts - 3D Rounded Cap) */}
          {renderMuscleGroup(
            'posterior_deltoid',
            'Rear Shoulders',
            <>
              {/* Left Rear Delt */}
              <path
                d="M 72,58 C 65,60 59,66 57,73 C 56,79 57,84 63,86 C 67,82 70,76 71,68 C 72,64 72,60 72,58 Z"
                fill={getMuscleFill('posterior_deltoid')}
                stroke={getMuscleStroke('posterior_deltoid')}
                strokeWidth={getStrokeWidth('posterior_deltoid')}
                opacity={getOpacity('posterior_deltoid')}
                filter={getFilter('posterior_deltoid')}
                strokeLinejoin="round"
              />
              {/* Right Rear Delt */}
              <path
                d="M 128,58 C 135,60 141,66 143,73 C 144,79 143,84 137,86 C 133,82 130,76 129,68 C 128,64 128,60 128,58 Z"
                fill={getMuscleFill('posterior_deltoid')}
                stroke={getMuscleStroke('posterior_deltoid')}
                strokeWidth={getStrokeWidth('posterior_deltoid')}
                opacity={getOpacity('posterior_deltoid')}
                filter={getFilter('posterior_deltoid')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* ARMS - Triceps (Horseshoe Anatomy - Clear Torso Separation) */}
          {renderMuscleGroup(
            'triceps',
            'Triceps',
            <>
              {/* Left Tricep */}
              <path
                d="M 56,90 C 51,96 50,108 52,122 C 53,125 55,126 57,126 C 62,122 63,113 64,101 C 64,95 62,91 56,90 Z"
                fill={getMuscleFill('triceps')}
                stroke={getMuscleStroke('triceps')}
                strokeWidth={getStrokeWidth('triceps')}
                opacity={getOpacity('triceps')}
                filter={getFilter('triceps')}
                strokeLinejoin="round"
              />
              {/* Right Tricep */}
              <path
                d="M 144,90 C 149,96 150,108 148,122 C 147,125 145,126 143,126 C 138,122 137,113 136,101 C 136,95 138,91 144,90 Z"
                fill={getMuscleFill('triceps')}
                stroke={getMuscleStroke('triceps')}
                strokeWidth={getStrokeWidth('triceps')}
                opacity={getOpacity('triceps')}
                filter={getFilter('triceps')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* ARMS - Forearms Posterior (Extensors) */}
          {renderMuscleGroup(
            'forearms',
            'Forearm Extensors',
            <>
              {/* Left Forearm */}
              <path
                d="M 53,132 C 47,137 45,148 46,162 C 47,173 48,179 49,180 C 51,180 52,180 53,180 C 56,176 58,166 59,150 C 60,141 60,135 59,132 Z"
                fill={getMuscleFill('forearms')}
                stroke={getMuscleStroke('forearms')}
                strokeWidth={getStrokeWidth('forearms')}
                opacity={getOpacity('forearms')}
                filter={getFilter('forearms')}
                strokeLinejoin="round"
              />
              {/* Right Forearm */}
              <path
                d="M 147,132 C 153,137 155,148 154,162 C 153,173 152,179 151,180 C 149,180 148,180 147,180 C 144,176 142,166 141,150 C 140,141 140,135 141,132 Z"
                fill={getMuscleFill('forearms')}
                stroke={getMuscleStroke('forearms')}
                strokeWidth={getStrokeWidth('forearms')}
                opacity={getOpacity('forearms')}
                filter={getFilter('forearms')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* BACK - Latissimus Dorsi (Clean Sweeping Full V-Taper Wings - Organic Lumbar Curves) */}
          {renderMuscleGroup(
            'latissimus_dorsi',
            'Lats & Back (V-Taper)',
            <>
              {/* Left Lat Wing */}
              <path
                d="M 73,81 C 68,96 70,120 78,144 C 82,146 86,146 90,145 C 90,131 91,116 96,104 C 89,95 81,88 73,81 Z"
                fill={getMuscleFill('latissimus_dorsi')}
                stroke={getMuscleStroke('latissimus_dorsi')}
                strokeWidth={getStrokeWidth('latissimus_dorsi')}
                opacity={getOpacity('latissimus_dorsi')}
                filter={getFilter('latissimus_dorsi')}
                strokeLinejoin="round"
              />
              {/* Right Lat Wing */}
              <path
                d="M 127,81 C 132,96 130,120 122,144 C 118,146 114,146 110,145 C 110,131 109,116 104,104 C 111,95 119,88 127,81 Z"
                fill={getMuscleFill('latissimus_dorsi')}
                stroke={getMuscleStroke('latissimus_dorsi')}
                strokeWidth={getStrokeWidth('latissimus_dorsi')}
                opacity={getOpacity('latissimus_dorsi')}
                filter={getFilter('latissimus_dorsi')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* BACK - Lower Back / Erector Spinae (Lumbar Spine Muscular Columns) */}
          {renderMuscleGroup(
            'spinal_erectors',
            'Lower Back (Erector Spinae)',
            <>
              {/* Left Lower Back Pillar */}
              <path
                d="M 97,103 C 94,115 92,130 92,146 C 94,147 96,147 98,147 C 98,132 98,118 98,103 Z"
                fill={getMuscleFill('spinal_erectors')}
                stroke={getMuscleStroke('spinal_erectors')}
                strokeWidth={getStrokeWidth('spinal_erectors')}
                opacity={getOpacity('spinal_erectors')}
                filter={getFilter('spinal_erectors')}
                strokeLinejoin="round"
              />
              {/* Right Lower Back Pillar */}
              <path
                d="M 103,103 C 106,115 108,130 108,146 C 106,147 104,147 102,147 C 102,132 102,118 102,103 Z"
                fill={getMuscleFill('spinal_erectors')}
                stroke={getMuscleStroke('spinal_erectors')}
                strokeWidth={getStrokeWidth('spinal_erectors')}
                opacity={getOpacity('spinal_erectors')}
                filter={getFilter('spinal_erectors')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* GLUTES (Sculpted Gluteus Maximus - Organic Rounded Contours) */}
          {renderMuscleGroup(
            'gluteus',
            'Glutes',
            <>
              {/* Left Gluteus Maximus */}
              <path
                d="M 98,149 C 91,149 84,149 78,150 C 70,162 72,182 82,194 C 89,196 95,192 98,186 Z"
                fill={getMuscleFill('gluteus')}
                stroke={getMuscleStroke('gluteus')}
                strokeWidth={getStrokeWidth('gluteus')}
                opacity={getOpacity('gluteus')}
                filter={getFilter('gluteus')}
                strokeLinejoin="round"
              />
              {/* Right Gluteus Maximus */}
              <path
                d="M 102,149 C 109,149 116,149 122,150 C 130,162 128,182 118,194 C 111,196 105,192 102,186 Z"
                fill={getMuscleFill('gluteus')}
                stroke={getMuscleStroke('gluteus')}
                strokeWidth={getStrokeWidth('gluteus')}
                opacity={getOpacity('gluteus')}
                filter={getFilter('gluteus')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* LEGS - Hamstrings (Posterior Thighs - Organic Sweeps) */}
          {renderMuscleGroup(
            'hamstrings',
            'Hamstrings',
            <>
              {/* Left Hamstring */}
              <path
                d="M 75,200 C 69,212 70,227 73,235 C 78,236 84,236 89,235 C 92,227 93,212 93,200 C 87,199 81,199 75,200 Z"
                fill={getMuscleFill('hamstrings')}
                stroke={getMuscleStroke('hamstrings')}
                strokeWidth={getStrokeWidth('hamstrings')}
                opacity={getOpacity('hamstrings')}
                filter={getFilter('hamstrings')}
                strokeLinejoin="round"
              />
              {/* Right Hamstring */}
              <path
                d="M 125,200 C 131,212 130,227 127,235 C 122,236 116,236 111,235 C 108,227 107,212 107,200 C 113,199 119,199 125,200 Z"
                fill={getMuscleFill('hamstrings')}
                stroke={getMuscleStroke('hamstrings')}
                strokeWidth={getStrokeWidth('hamstrings')}
                opacity={getOpacity('hamstrings')}
                filter={getFilter('hamstrings')}
                strokeLinejoin="round"
              />
            </>
          )}

          {/* LEGS - Calves Posterior (Diamond Gastrocnemius Bellies) */}
          {renderMuscleGroup(
            'calves',
            'Calves (Posterior)',
            <>
              {/* Left Calf */}
              <path
                d="M 76,245 C 68,260 70,290 75,318 C 77,319 79,319 81,318 C 88,290 89,260 85,245 Z"
                fill={getMuscleFill('calves')}
                stroke={getMuscleStroke('calves')}
                strokeWidth={getStrokeWidth('calves')}
                opacity={getOpacity('calves')}
                filter={getFilter('calves')}
                strokeLinejoin="round"
              />
              {/* Right Calf */}
              <path
                d="M 124,245 C 132,260 130,290 125,318 C 123,319 121,319 119,318 C 112,290 111,260 115,245 Z"
                fill={getMuscleFill('calves')}
                stroke={getMuscleStroke('calves')}
                strokeWidth={getStrokeWidth('calves')}
                opacity={getOpacity('calves')}
                filter={getFilter('calves')}
                strokeLinejoin="round"
              />
            </>
          )}
        </g>
      )}
    </svg>
  );
};
