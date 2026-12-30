import { Exercise } from '../types';

export const EXERCISE_DATABASE: Exercise[] = [
  // CHEST & PUSH HORIZONTAL (UPPER, MID, LOWER CHEST DIVISIONS)
  {
    id: 'barbell_bench_press',
    name: 'Barbell Bench Press (Flat)',
    category: 'chest',
    movementPattern: 'push_horizontal',
    equipment: 'barbell',
    mechanics: 'compound',
    description: 'The premier compound exercise for upper body horizontal pushing power and sternal mid-chest mass.',
    muscles: [
      { muscleId: 'chest_mid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_upper', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'chest_lower', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.6 }
    ],
    tips: ['Keep shoulder blades retracted and depressed.', 'Control the eccentric phase smoothly to lower sternum.']
  },
  {
    id: 'incline_barbell_bench_press',
    name: 'Incline Barbell Bench Press',
    category: 'chest',
    movementPattern: 'push_horizontal',
    equipment: 'barbell',
    mechanics: 'compound',
    description: 'Heavy compound pressing set at 30-45° targeting clavicular upper chest mass and front deltoids.',
    muscles: [
      { muscleId: 'chest_upper', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_mid', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.7 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.6 }
    ],
    tips: ['Touch the bar to upper chest / clavicular notch with controlled descent.']
  },
  {
    id: 'incline_dumbbell_press',
    name: 'Incline Dumbbell Bench Press',
    category: 'chest',
    movementPattern: 'push_horizontal',
    equipment: 'dumbbell',
    mechanics: 'compound',
    description: 'Targeted upper clavicular chest pressing with independent dumbbell stabilization and deep stretch.',
    muscles: [
      { muscleId: 'chest_upper', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_mid', role: 'SECONDARY', contributionFactor: 0.35 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.7 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.5 }
    ],
    tips: ['Set bench angle between 30° and 45°.', 'Converge dumbbells naturally without clashing at top.']
  },
  {
    id: 'flat_dumbbell_press',
    name: 'Flat Dumbbell Bench Press',
    category: 'chest',
    movementPattern: 'push_horizontal',
    equipment: 'dumbbell',
    mechanics: 'compound',
    description: 'Free-weight dumbbell pressing providing deep sternal mid-chest stretch and peak adduction.',
    muscles: [
      { muscleId: 'chest_mid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_upper', role: 'SECONDARY', contributionFactor: 0.35 },
      { muscleId: 'chest_lower', role: 'SECONDARY', contributionFactor: 0.35 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.5 }
    ]
  },
  {
    id: 'decline_barbell_bench_press',
    name: 'Decline Barbell Bench Press',
    category: 'chest',
    movementPattern: 'push_horizontal',
    equipment: 'barbell',
    mechanics: 'compound',
    description: 'Decline angle pressing putting direct focus on lower costal/abdominal chest fibers with reduced shoulder strain.',
    muscles: [
      { muscleId: 'chest_lower', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_mid', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.4 }
    ]
  },
  {
    id: 'decline_dumbbell_press',
    name: 'Decline Dumbbell Press',
    category: 'chest',
    movementPattern: 'push_horizontal',
    equipment: 'dumbbell',
    mechanics: 'compound',
    description: 'Targeted lower chest dumbbell press with enhanced adduction and deep eccentric stretch.',
    muscles: [
      { muscleId: 'chest_lower', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_mid', role: 'SECONDARY', contributionFactor: 0.45 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.5 }
    ]
  },
  {
    id: 'cable_chest_fly',
    name: 'Cable Chest Fly (Mid Chest)',
    category: 'chest',
    movementPattern: 'isolation',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Constant continuous tension through complete horizontal adduction targeting the sternal mid chest.',
    muscles: [
      { muscleId: 'chest_mid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_upper', role: 'SECONDARY', contributionFactor: 0.3 },
      { muscleId: 'chest_lower', role: 'SECONDARY', contributionFactor: 0.3 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.3 }
    ],
    tips: ['Maintain a slight bend in elbows throughout.', 'Focus on bringing inner biceps towards sternum.']
  },
  {
    id: 'low_to_high_cable_fly',
    name: 'Low-to-High Cable Fly (Upper Chest)',
    category: 'chest',
    movementPattern: 'isolation',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Upward scooping cable trajectory directly isolating the upper clavicular chest fibers.',
    muscles: [
      { muscleId: 'chest_upper', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.4 }
    ]
  },
  {
    id: 'high_to_low_cable_fly',
    name: 'High-to-Low Cable Fly (Lower Chest)',
    category: 'chest',
    movementPattern: 'isolation',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Downward angle cable fly directly targeting the lower costal pectoralis fibers.',
    muscles: [
      { muscleId: 'chest_lower', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_mid', role: 'SECONDARY', contributionFactor: 0.4 }
    ]
  },
  {
    id: 'chest_dips',
    name: 'Parallel Bar Dips (Chest Focused)',
    category: 'chest',
    movementPattern: 'push_vertical',
    equipment: 'bodyweight',
    mechanics: 'compound',
    description: 'High-intensity compound push hitting the lower costal pectorals, triceps, and anterior delts.',
    muscles: [
      { muscleId: 'chest_lower', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_mid', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'triceps', role: 'PRIMARY', contributionFactor: 0.9 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.5 }
    ],
    tips: ['Lean torso slightly forward to bias lower chest over triceps.']
  },
  {
    id: 'pushups',
    name: 'Standard Push-Up',
    category: 'chest',
    movementPattern: 'push_horizontal',
    equipment: 'bodyweight',
    mechanics: 'compound',
    description: 'Foundational bodyweight push establishing scapular rhythm, mid chest activation, and core integration.',
    muscles: [
      { muscleId: 'chest_mid', role: 'PRIMARY', contributionFactor: 0.9 },
      { muscleId: 'chest_upper', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'chest_lower', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'rectus_abdominis', role: 'STABILIZER', contributionFactor: 0.3 }
    ]
  },

  // SHOULDERS & PUSH VERTICAL
  {
    id: 'overhead_barbell_press',
    name: 'Overhead Barbell Press (OHP)',
    category: 'shoulders',
    movementPattern: 'push_vertical',
    equipment: 'barbell',
    mechanics: 'compound',
    description: 'Strict standing barbell press developing overhead power, anterior deltoids, and core stability.',
    muscles: [
      { muscleId: 'anterior_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'lateral_deltoid', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'rectus_abdominis', role: 'STABILIZER', contributionFactor: 0.3 }
    ],
    tips: ['Squeeze glutes and brace core to prevent hyperextending lower back.', 'Lock out directly overhead.']
  },
  {
    id: 'seated_dumbbell_shoulder_press',
    name: 'Seated Dumbbell Shoulder Press',
    category: 'shoulders',
    movementPattern: 'push_vertical',
    equipment: 'dumbbell',
    mechanics: 'compound',
    description: 'Stabilized overhead press focusing direct mechanical tension on front and lateral delts.',
    muscles: [
      { muscleId: 'anterior_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'lateral_deltoid', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.5 }
    ]
  },
  {
    id: 'dumbbell_lateral_raise',
    name: 'Dumbbell Lateral Raise',
    category: 'shoulders',
    movementPattern: 'isolation',
    equipment: 'dumbbell',
    mechanics: 'isolation',
    description: 'Pure isolation movement targeting the lateral head of the deltoid for maximum shoulder width.',
    muscles: [
      { muscleId: 'lateral_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'STABILIZER', contributionFactor: 0.3 }
    ],
    tips: ['Raise dumbbells in the scapular plane (15-30° forward).', 'Lead with elbows, not wrists.']
  },
  {
    id: 'cable_lateral_raise',
    name: 'Cable Lateral Raise',
    category: 'shoulders',
    movementPattern: 'isolation',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Constant resistance profile lateral raise maintaining high tension even at the bottom.',
    muscles: [
      { muscleId: 'lateral_deltoid', role: 'PRIMARY', contributionFactor: 1.0 }
    ]
  },
  {
    id: 'face_pulls',
    name: 'Cable Face Pull',
    category: 'shoulders',
    movementPattern: 'pull_horizontal',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Essential bulletproofing exercise for rear delts, external rotators, and postural upper back.',
    muscles: [
      { muscleId: 'posterior_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'PRIMARY', contributionFactor: 0.85 },
      { muscleId: 'biceps', role: 'STABILIZER', contributionFactor: 0.2 }
    ],
    tips: ['Pull rope towards forehead while externally rotating thumbs back.']
  },
  {
    id: 'rear_delt_reverse_fly',
    name: 'Dumbbell / Machine Rear Delt Fly',
    category: 'shoulders',
    movementPattern: 'isolation',
    equipment: 'dumbbell',
    mechanics: 'isolation',
    description: 'Direct horizontal abduction isolating the posterior head of the deltoid.',
    muscles: [
      { muscleId: 'posterior_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.4 }
    ]
  },

  // BACK & PULL VERTICAL / HORIZONTAL
  {
    id: 'barbell_deadlift',
    name: 'Conventional Barbell Deadlift',
    category: 'back',
    movementPattern: 'hinge',
    equipment: 'barbell',
    mechanics: 'compound',
    description: 'The supreme test of posterior chain kinetic strength, spinal bracing, and total body power.',
    muscles: [
      { muscleId: 'spinal_erectors', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'gluteus', role: 'PRIMARY', contributionFactor: 0.9 },
      { muscleId: 'hamstrings', role: 'PRIMARY', contributionFactor: 0.8 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.7 },
      { muscleId: 'latissimus_dorsi', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.7 },
      { muscleId: 'quadriceps', role: 'SECONDARY', contributionFactor: 0.5 }
    ],
    tips: ['Drag the bar close to shins and engage lats before breaking off floor.']
  },
  {
    id: 'barbell_bent_over_row',
    name: 'Barbell Bent-Over Row',
    category: 'back',
    movementPattern: 'pull_horizontal',
    equipment: 'barbell',
    mechanics: 'compound',
    description: 'Heavy horizontal rowing building dense mid-back thickness, lat volume, and isometric lower back stability.',
    muscles: [
      { muscleId: 'rhomboids', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 0.9 },
      { muscleId: 'posterior_deltoid', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'spinal_erectors', role: 'STABILIZER', contributionFactor: 0.6 }
    ],
    tips: ['Maintain a rigid 45° torso angle without jerky hip extension.']
  },
  {
    id: 'lat_pulldown',
    name: 'Lat Pulldown (Wide/Neutral Grip)',
    category: 'back',
    movementPattern: 'pull_vertical',
    equipment: 'cable',
    mechanics: 'compound',
    description: 'Primary vertical pulling cable exercise building lat width and scapular depression.',
    muscles: [
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'posterior_deltoid', role: 'SECONDARY', contributionFactor: 0.3 }
    ],
    tips: ['Drive elbows straight down towards your back pockets.']
  },
  {
    id: 'lat_pulldown_machine',
    name: 'Lat Pulldown Machine',
    category: 'back',
    movementPattern: 'pull_vertical',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Plate-loaded or selectorized vertical lat pulldown machine with guided lever arms that isolate the latissimus dorsi and upper back with high stability.',
    muscles: [
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'posterior_deltoid', role: 'SECONDARY', contributionFactor: 0.35 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.25 }
    ],
    tips: [
      'Adjust the thigh pad snugly so your hips stay anchored throughout the pull.',
      'Depress your shoulder blades first, then drive your elbows down toward your sides.',
      'Control the ascent to a full overhead lat stretch without shrugging at the top.'
    ]
  },
  {
    id: 'pull_ups',
    name: 'Pull-Ups / Chin-Ups',
    category: 'back',
    movementPattern: 'pull_vertical',
    equipment: 'bodyweight',
    mechanics: 'compound',
    description: 'Calisthenic upper body pulling benchmark demanding high relative strength.',
    muscles: [
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.7 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'rectus_abdominis', role: 'STABILIZER', contributionFactor: 0.4 }
    ]
  },
  {
    id: 'chest_supported_row',
    name: 'Chest-Supported T-Bar / Dumbbell Row',
    category: 'back',
    movementPattern: 'pull_horizontal',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Eliminates lower back fatigue to allow maximum overload on upper back, rhomboids, and lats.',
    muscles: [
      { muscleId: 'rhomboids', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 0.85 },
      { muscleId: 'posterior_deltoid', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.5 }
    ]
  },
  {
    id: 'seated_cable_row_narrow',
    name: 'Seated Cable Row (Narrow Grip)',
    category: 'back',
    movementPattern: 'pull_horizontal',
    equipment: 'cable',
    mechanics: 'compound',
    description: 'Close-grip horizontal cable row using a V-bar or neutral handle, driving elbows tight along the ribcage into the lower abdomen to heavily overload the latissimus dorsi and mid-back thickness.',
    muscles: [
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'PRIMARY', contributionFactor: 0.85 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.35 },
      { muscleId: 'spinal_erectors', role: 'STABILIZER', contributionFactor: 0.4 }
    ],
    tips: [
      'Attach a close-grip V-bar attachment to the low pulley.',
      'Pull into your lower abdomen / navel while keeping elbows tight to your sides.',
      'Squeeze the lats at peak contraction without leaning excessively back.'
    ]
  },
  {
    id: 'seated_cable_row_wide',
    name: 'Seated Cable Row (Wide Grip)',
    category: 'back',
    movementPattern: 'pull_horizontal',
    equipment: 'cable',
    mechanics: 'compound',
    description: 'Wide-grip horizontal cable row using a wide straight or lat bar with flared elbows, pulling into the sternum to heavily target the upper back, rhomboids, middle trapezius, and posterior deltoids.',
    muscles: [
      { muscleId: 'rhomboids', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'posterior_deltoid', role: 'PRIMARY', contributionFactor: 0.85 },
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 0.8 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'spinal_erectors', role: 'STABILIZER', contributionFactor: 0.4 }
    ],
    tips: [
      'Attach a wide lat or straight bar with an overhand grip slightly wider than shoulders.',
      'Pull horizontally towards your lower chest/sternum with elbows flared at roughly 45-60 degrees.',
      'Retract your scapulae firmly on every repetition for maximum upper-back thickness.'
    ]
  },
  // LEGS — QUADS, HAMSTRINGS, GLUTES, CALVES
  {
    id: 'barbell_back_squat',
    name: 'Barbell Back Squat',
    category: 'legs',
    movementPattern: 'squat',
    equipment: 'barbell',
    mechanics: 'compound',
    description: 'The golden standard of lower body power, quadriceps hypertrophy, and systemic hormonal stimulus.',
    muscles: [
      { muscleId: 'quadriceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'gluteus', role: 'PRIMARY', contributionFactor: 0.8 },
      { muscleId: 'adductors', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'spinal_erectors', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'hamstrings', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'calves', role: 'STABILIZER', contributionFactor: 0.3 }
    ],
    tips: ['Hit parallel depth or lower while keeping heels planted and knees tracking over toes.']
  },
  {
    id: 'romanian_deadlift',
    name: 'Romanian Deadlift (RDL)',
    category: 'legs',
    movementPattern: 'hinge',
    equipment: 'barbell',
    mechanics: 'compound',
    description: 'Premier hinge exercise focusing intense eccentric stretch and hypertrophy on hamstrings and glutes.',
    muscles: [
      { muscleId: 'hamstrings', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'gluteus', role: 'PRIMARY', contributionFactor: 0.9 },
      { muscleId: 'spinal_erectors', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'forearms', role: 'STABILIZER', contributionFactor: 0.4 }
    ],
    tips: ['Push hips back horizontally like closing a car door with your glutes.', 'Keep bar tight against thighs.']
  },
  {
    id: 'leg_press',
    name: '45-Degree Leg Press',
    category: 'legs',
    movementPattern: 'squat',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Heavy quad and glute loading without spinal compressive fatigue.',
    muscles: [
      { muscleId: 'quadriceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'gluteus', role: 'SECONDARY', contributionFactor: 0.7 },
      { muscleId: 'adductors', role: 'SECONDARY', contributionFactor: 0.5 }
    ]
  },
  {
    id: 'bulgarian_split_squat',
    name: 'Bulgarian Split Squat',
    category: 'legs',
    movementPattern: 'lunge',
    equipment: 'dumbbell',
    mechanics: 'compound',
    description: 'Unilateral leg punishment eliminating side imbalances while deeply stimulating glutes and quads.',
    muscles: [
      { muscleId: 'quadriceps', role: 'PRIMARY', contributionFactor: 0.9 },
      { muscleId: 'gluteus', role: 'PRIMARY', contributionFactor: 0.9 },
      { muscleId: 'adductors', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'hamstrings', role: 'SECONDARY', contributionFactor: 0.4 }
    ]
  },
  {
    id: 'leg_extension',
    name: 'Seated Leg Extension',
    category: 'legs',
    movementPattern: 'isolation',
    equipment: 'machine',
    mechanics: 'isolation',
    description: 'Direct quad isolation loading the rectus femoris in its fully shortened peak contraction.',
    muscles: [
      { muscleId: 'quadriceps', role: 'PRIMARY', contributionFactor: 1.0 }
    ],
    tips: ['Pause for 1 second at full top extension.']
  },
  {
    id: 'lying_leg_curl',
    name: 'Lying Hamstring Curl',
    category: 'legs',
    movementPattern: 'isolation',
    equipment: 'machine',
    mechanics: 'isolation',
    description: 'Knee-flexion hamstring isolation ensuring full posterior thigh development.',
    muscles: [
      { muscleId: 'hamstrings', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'calves', role: 'STABILIZER', contributionFactor: 0.2 }
    ]
  },
  {
    id: 'standing_calf_raise',
    name: 'Standing Calf Raise',
    category: 'legs',
    movementPattern: 'isolation',
    equipment: 'machine',
    mechanics: 'isolation',
    description: 'Full ankle range of motion targeting gastrocnemius with maximum deep stretch at the bottom.',
    muscles: [
      { muscleId: 'calves', role: 'PRIMARY', contributionFactor: 1.0 }
    ],
    tips: ['Pause for 2 seconds at bottom stretch to eliminate Achilles tendon recoil.']
  },
  {
    id: 'hip_thrust',
    name: 'Barbell Hip Thrust',
    category: 'legs',
    movementPattern: 'hinge',
    equipment: 'barbell',
    mechanics: 'compound',
    description: 'Highest peak glute activation exercise in resistance training.',
    muscles: [
      { muscleId: 'gluteus', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'hamstrings', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'adductors', role: 'SECONDARY', contributionFactor: 0.3 }
    ]
  },

  // ARMS — BICEPS, TRICEPS, FOREARMS
  {
    id: 'barbell_bicep_curl',
    name: 'Barbell Bicep Curl',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'barbell',
    mechanics: 'isolation',
    description: 'Foundational mass builder for the long and short heads of the biceps brachii.',
    muscles: [
      { muscleId: 'biceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.4 }
    ],
    tips: ['Keep elbows pinned at sides; do not sway torso.']
  },
  {
    id: 'standing_dumbbell_bicep_curl',
    name: 'Standing Dumbbell Bicep Curl',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'dumbbell',
    mechanics: 'isolation',
    description: 'Classic standing dumbbell curl with active supination at the top, delivering peak bicep contraction, rotational forearm stability, and balanced arm development.',
    muscles: [
      { muscleId: 'biceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.4 }
    ],
    tips: [
      'Stand upright with feet hip-width apart and dumbbells hanging at sides with neutral palms.',
      'Curl the weights upward while supinating your palms outward towards the ceiling at the apex.',
      'Squeeze the biceps at peak contraction without swaying your hips or shoulders.',
      'Lower under strict control with a smooth 2-3 second eccentric cadence.'
    ]
  },
  {
    id: 'cable_bicep_curl',
    name: 'Cable Bicep Curl (Standing)',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Standing cable curl executed from a low pulley with straight bar or EZ-attachment, providing smooth, uninterrupted muscular tension from full stretch to peak contraction.',
    muscles: [
      { muscleId: 'biceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.35 }
    ],
    tips: [
      'Position low cable attachment with a straight bar or EZ-curl bar.',
      'Pin your upper arms firmly to your sides throughout the entire range of motion.',
      'Curl the handle upwards towards your upper chest and hold the peak contraction for 1 second.'
    ]
  },
  {
    id: 'incline_dumbbell_curl',
    name: 'Incline Dumbbell Curl',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'dumbbell',
    mechanics: 'isolation',
    description: 'Deep eccentric stretch on the long head of the bicep from an inclined shoulder position.',
    muscles: [
      { muscleId: 'biceps', role: 'PRIMARY', contributionFactor: 1.0 }
    ]
  },
  {
    id: 'hammer_curl',
    name: 'Dumbbell Hammer Curl',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'dumbbell',
    mechanics: 'isolation',
    description: 'Neutral grip curl targeting brachialis and brachioradialis for upper arm thickness and forearm size.',
    muscles: [
      { muscleId: 'biceps', role: 'PRIMARY', contributionFactor: 0.8 },
      { muscleId: 'forearms', role: 'PRIMARY', contributionFactor: 0.8 }
    ]
  },
  {
    id: 'ez_bar_reverse_curl',
    name: 'EZ-Bar Reverse Curl',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'barbell',
    mechanics: 'isolation',
    description: 'Pronated (overhand) grip curl executed with an ergonomic EZ-curl bar. Directly overloads the brachioradialis, brachialis, and forearm extensors for upper arm thickness and forearm grip strength while eliminating straight-bar wrist torque.',
    muscles: [
      { muscleId: 'forearms', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'biceps', role: 'PRIMARY', contributionFactor: 0.7 }
    ],
    tips: [
      'Grip the outer or inner cambers with an overhand (palms facing down) pronated grip.',
      'Pin elbows tightly to your ribcage and keep wrists neutral without letting them bend backwards.',
      'Emphasize a controlled 2 to 3 second eccentric lower to build forearm size and grip strength.'
    ]
  },
  {
    id: 'triceps_rope_pushdown',
    name: 'Cable Triceps Pushdown',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Constant cable tension targeting lateral and medial triceps heads. Compatible with all handle attachments (straight bar, V-bar, rope, or single handles).',
    muscles: [
      { muscleId: 'triceps', role: 'PRIMARY', contributionFactor: 1.0 }
    ],
    tips: [
      'Keep upper arms pinned at your sides throughout the movement.',
      'Works with any handle attachment: straight bar, V-bar, rope, or single D-handle.'
    ]
  },
  {
    id: 'skull_crushers',
    name: 'EZ-Bar Skull Crushers (Lying Triceps Extension)',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'barbell',
    mechanics: 'isolation',
    description: 'High-stretch triceps builder emphasizing the long head across the elbow joint.',
    muscles: [
      { muscleId: 'triceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'forearms', role: 'STABILIZER', contributionFactor: 0.3 }
    ]
  },
  {
    id: 'overhead_cable_triceps_ext',
    name: 'Overhead Cable Triceps Extension',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Places the triceps long head in its most lengthened position for superior hypertrophy.',
    muscles: [
      { muscleId: 'triceps', role: 'PRIMARY', contributionFactor: 1.0 }
    ]
  },

  // CORE & ABDOMINALS
  {
    id: 'hanging_leg_raise',
    name: 'Hanging Leg / Knee Raise',
    category: 'core',
    movementPattern: 'core',
    equipment: 'bodyweight',
    mechanics: 'compound',
    description: 'Demanding lower abdominal and hip flexor movement with grip and shoulder engagement.',
    muscles: [
      { muscleId: 'rectus_abdominis', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'obliques', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'forearms', role: 'STABILIZER', contributionFactor: 0.4 }
    ],
    tips: ['Curl pelvis upward at the top instead of just swinging legs.']
  },
  {
    id: 'cable_woodchopper',
    name: 'Cable Rotational Woodchopper',
    category: 'core',
    movementPattern: 'core',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Rotational kinetic core training firing the internal and external obliques.',
    muscles: [
      { muscleId: 'obliques', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rectus_abdominis', role: 'SECONDARY', contributionFactor: 0.5 }
    ]
  },
  {
    id: 'cable_crunch',
    name: 'Kneeling Cable Rope Crunch',
    category: 'core',
    movementPattern: 'core',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Direct progressive overload abdominal crunch allowing incremental weight additions.',
    muscles: [
      { muscleId: 'rectus_abdominis', role: 'PRIMARY', contributionFactor: 1.0 }
    ]
  },

  // -------------------------------------------------------------------------
  // EXTENSIVE GYM MACHINES (CHEST, BACK, LEGS, SHOULDERS, ARMS, CORE)
  // -------------------------------------------------------------------------
  {
    id: 'seated_machine_chest_press',
    name: 'Seated Machine Chest Press',
    category: 'chest',
    movementPattern: 'push_horizontal',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Guided converged machine pressing providing maximum mid-pectoralis tension with zero stabilizer fatigue.',
    muscles: [
      { muscleId: 'chest_mid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_upper', role: 'SECONDARY', contributionFactor: 0.35 },
      { muscleId: 'chest_lower', role: 'SECONDARY', contributionFactor: 0.35 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.5 }
    ],
    tips: ['Adjust seat height so handles align with mid-to-lower sternum.', 'Drive elbows inward at peak contraction.']
  },
  {
    id: 'incline_machine_chest_press',
    name: 'Incline Machine Chest Press',
    category: 'chest',
    movementPattern: 'push_horizontal',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Plate-loaded or selectorized upward pressing trajectory targeting the clavicular upper chest.',
    muscles: [
      { muscleId: 'chest_upper', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_mid', role: 'SECONDARY', contributionFactor: 0.35 },
      { muscleId: 'anterior_deltoid', role: 'PRIMARY', contributionFactor: 0.8 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.5 }
    ]
  },
  {
    id: 'pec_deck_fly',
    name: 'Pec Deck / Machine Fly',
    category: 'chest',
    movementPattern: 'isolation',
    equipment: 'machine',
    mechanics: 'isolation',
    description: 'Constant tension horizontal adduction placing direct tension on the sternal mid chest without triceps involvement.',
    muscles: [
      { muscleId: 'chest_mid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_upper', role: 'SECONDARY', contributionFactor: 0.3 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.3 }
    ],
    tips: ['Keep a slight bend in the elbows and maintain a proud chest throughout.']
  },
  {
    id: 'machine_shoulder_press',
    name: 'Seated Machine Shoulder Press',
    category: 'shoulders',
    movementPattern: 'push_vertical',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Fixed-track vertical pressing allowing safe, high-intensity loading on anterior and lateral deltoids.',
    muscles: [
      { muscleId: 'anterior_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'lateral_deltoid', role: 'SECONDARY', contributionFactor: 0.7 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.4 }
    ]
  },
  {
    id: 'machine_lateral_raise',
    name: 'Machine Lateral Raise',
    category: 'shoulders',
    movementPattern: 'isolation',
    equipment: 'machine',
    mechanics: 'isolation',
    description: 'Pad-leveraged side deltoid isolation maintaining constant resistance curve at the bottom stretch.',
    muscles: [
      { muscleId: 'lateral_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.3 }
    ],
    tips: ['Press outward through elbows rather than gripping tightly with hands.']
  },
  {
    id: 'smith_machine_incline_press',
    name: 'Smith Machine Incline Bench Press',
    category: 'chest',
    movementPattern: 'push_horizontal',
    equipment: 'smith_machine',
    mechanics: 'compound',
    description: 'Fixed-plane incline barbell pressing enabling safe failure training for upper chest hypertrophy.',
    muscles: [
      { muscleId: 'chest_upper', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_mid', role: 'SECONDARY', contributionFactor: 0.35 },
      { muscleId: 'anterior_deltoid', role: 'PRIMARY', contributionFactor: 0.8 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.5 }
    ]
  },
  {
    id: 'smith_machine_squat',
    name: 'Smith Machine Squat',
    category: 'legs',
    movementPattern: 'squat',
    equipment: 'smith_machine',
    mechanics: 'compound',
    description: 'Guided vertical track squat allowing forward foot placement to isolate quadriceps with reduced lumbar strain.',
    muscles: [
      { muscleId: 'quadriceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'gluteus', role: 'PRIMARY', contributionFactor: 0.8 },
      { muscleId: 'adductors', role: 'SECONDARY', contributionFactor: 0.5 }
    ],
    tips: ['Place feet 6-10 inches in front of bar line for maximum quad-dominant knee flexion.']
  },
  {
    id: 'smith_machine_rdl',
    name: 'Smith Machine Romanian Deadlift',
    category: 'legs',
    movementPattern: 'hinge',
    equipment: 'smith_machine',
    mechanics: 'compound',
    description: 'Fixed-bar hip hinge maximizing deep eccentric stretch on hamstrings and glutes.',
    muscles: [
      { muscleId: 'hamstrings', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'gluteus', role: 'PRIMARY', contributionFactor: 0.9 },
      { muscleId: 'spinal_erectors', role: 'SECONDARY', contributionFactor: 0.5 }
    ]
  },
  {
    id: 'hack_squat_machine',
    name: 'Hack Squat Machine',
    category: 'legs',
    movementPattern: 'squat',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Angled back-supported sled squat providing pure quad overloading at deep knee flexion angles.',
    muscles: [
      { muscleId: 'quadriceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'gluteus', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'adductors', role: 'SECONDARY', contributionFactor: 0.4 }
    ],
    tips: ['Keep heels firmly planted on the platform; control the descent to full depth.']
  },
  {
    id: 'seated_leg_curl_machine',
    name: 'Seated Hamstring Leg Curl',
    category: 'legs',
    movementPattern: 'isolation',
    equipment: 'machine',
    mechanics: 'isolation',
    description: 'Seated knee flexion training hamstrings at lengthened hip position for superior hypertrophy.',
    muscles: [
      { muscleId: 'hamstrings', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'calves', role: 'STABILIZER', contributionFactor: 0.2 }
    ],
    tips: ['Keep thighs firmly clamped down under the thigh pad to prevent hip lifting.']
  },
  {
    id: 'machine_adductor',
    name: 'Machine Hip Adductor (Inner Thigh)',
    category: 'legs',
    movementPattern: 'isolation',
    equipment: 'machine',
    mechanics: 'isolation',
    description: 'Direct inner thigh adductor strengthening crucial for squat power and groin balance.',
    muscles: [
      { muscleId: 'adductors', role: 'PRIMARY', contributionFactor: 1.0 }
    ]
  },
  {
    id: 'machine_abductor',
    name: 'Machine Hip Abductor (Outer Glute)',
    category: 'legs',
    movementPattern: 'isolation',
    equipment: 'machine',
    mechanics: 'isolation',
    description: 'Seated outer hip abduction firing the gluteus medius and minimus for hip stability and pelvic width.',
    muscles: [
      { muscleId: 'gluteus', role: 'PRIMARY', contributionFactor: 1.0 }
    ]
  },
  {
    id: 'seated_calf_raise_machine',
    name: 'Seated Calf Raise Machine',
    category: 'legs',
    movementPattern: 'isolation',
    equipment: 'machine',
    mechanics: 'isolation',
    description: 'Bent-knee plantarflexion targeting the deep soleus muscle underneath the gastrocnemius.',
    muscles: [
      { muscleId: 'calves', role: 'PRIMARY', contributionFactor: 1.0 }
    ],
    tips: ['Pause for 2 full seconds at the bottom stretch before pushing through the balls of the feet.']
  },
  {
    id: 'plate_loaded_iso_lat_row',
    name: 'Plate-Loaded ISO-Lateral Row Machine',
    category: 'back',
    movementPattern: 'pull_horizontal',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Independent arm horizontal pulling machine providing deep lat stretch and unilateral focus.',
    muscles: [
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.7 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'posterior_deltoid', role: 'SECONDARY', contributionFactor: 0.4 }
    ]
  },
  {
    id: 'assisted_pullup_dip_machine',
    name: 'Assisted Pull-Up & Dip Machine',
    category: 'back',
    movementPattern: 'pull_vertical',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Counter-balanced knee pad machine allowing strict high-rep vertical pulling and chest/tricep dipping.',
    muscles: [
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.4 }
    ]
  },
  {
    id: 'machine_preacher_curl',
    name: 'Machine Preacher Bicep Curl',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'machine',
    mechanics: 'isolation',
    description: 'Strict elbow-locked bicep curl eliminating momentum and maintaining resistance at peak lockout.',
    muscles: [
      { muscleId: 'biceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.4 }
    ]
  },
  {
    id: 'machine_triceps_dip_press',
    name: 'Machine Triceps Dip Press',
    category: 'arms',
    movementPattern: 'push_vertical',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Seated downward lever press directly engaging all three heads of the triceps with chest assist.',
    muscles: [
      { muscleId: 'triceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_lower', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.4 }
    ]
  },
  {
    id: 'machine_abdominal_crunch',
    name: 'Seated Machine Abdominal Crunch',
    category: 'core',
    movementPattern: 'core',
    equipment: 'machine',
    mechanics: 'isolation',
    description: 'Biomechanical seated spinal flexion machine with chest pad to progressively overload rectus abdominis.',
    muscles: [
      { muscleId: 'rectus_abdominis', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'obliques', role: 'SECONDARY', contributionFactor: 0.4 }
    ]
  },
  {
    id: 'smith_machine_shrug',
    name: 'Smith Machine Shrug',
    category: 'back',
    movementPattern: 'pull_vertical',
    equipment: 'smith_machine',
    mechanics: 'isolation',
    description: 'Heavy vertical elevation of the clavicles along a locked vertical axis for upper trapezius thickness.',
    muscles: [
      { muscleId: 'rhomboids', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'forearms', role: 'STABILIZER', contributionFactor: 0.4 }
    ]
  },
  // EXPANDED SELECTION: SMITH MACHINE MASTER CLASS
  {
    id: 'smith_machine_shoulder_press',
    name: 'Smith Machine Overhead Shoulder Press',
    category: 'shoulders',
    movementPattern: 'push_vertical',
    equipment: 'smith_machine',
    mechanics: 'compound',
    description: 'Fixed-track overhead barbell pressing providing supreme anterior and lateral deltoid mechanical tension without wasting energy on stabilization.',
    muscles: [
      { muscleId: 'anterior_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'lateral_deltoid', role: 'PRIMARY', contributionFactor: 0.7 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'chest_upper', role: 'SECONDARY', contributionFactor: 0.35 }
    ],
    tips: [
      'Position bench so bar descends smoothly just in front of your nose to upper chest.',
      'Maintain an upright posture and drive straight upward through the palms without flaring wrists.'
    ]
  },
  {
    id: 'smith_machine_flat_bench_press',
    name: 'Smith Machine Flat Bench Press',
    category: 'chest',
    movementPattern: 'push_horizontal',
    equipment: 'smith_machine',
    mechanics: 'compound',
    description: 'Fixed-plane horizontal press enabling aggressive overload to concentric failure on mid and lower sternal chest fibers.',
    muscles: [
      { muscleId: 'chest_mid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_upper', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'chest_lower', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.6 }
    ],
    tips: [
      'Touch the bar to lower-mid sternum with a 1-second controlled stretch.'
    ]
  },
  {
    id: 'smith_machine_decline_bench_press',
    name: 'Smith Machine Decline Bench Press',
    category: 'chest',
    movementPattern: 'push_horizontal',
    equipment: 'smith_machine',
    mechanics: 'compound',
    description: 'Decline-angled guided barbell press focusing mechanical tension on lower pectoralis major with reduced anterior shoulder strain.',
    muscles: [
      { muscleId: 'chest_lower', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_mid', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.3 }
    ]
  },
  {
    id: 'smith_machine_close_grip_bench_press',
    name: 'Smith Machine Close-Grip Bench Press',
    category: 'arms',
    movementPattern: 'push_horizontal',
    equipment: 'smith_machine',
    mechanics: 'compound',
    description: 'Shoulder-width grip guided pressing isolating the lateral and medial heads of the triceps while minimizing wrist shearing.',
    muscles: [
      { muscleId: 'triceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_mid', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.4 }
    ],
    tips: [
      'Keep elbows tucked tight against your ribcage during the descent.'
    ]
  },
  {
    id: 'smith_machine_bent_over_row',
    name: 'Smith Machine Bent-Over Row',
    category: 'back',
    movementPattern: 'pull_horizontal',
    equipment: 'smith_machine',
    mechanics: 'compound',
    description: 'Guided horizontal pulling eliminating horizontal sway to lock isolation on lats, rhomboids, and mid-trapezius.',
    muscles: [
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 0.95 },
      { muscleId: 'rhomboids', role: 'PRIMARY', contributionFactor: 0.95 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'spinal_erectors', role: 'SECONDARY', contributionFactor: 0.4 }
    ],
    tips: [
      'Hinge hips back at 45 degrees; pull bar smoothly towards lower abdomen.'
    ]
  },
  {
    id: 'smith_machine_hip_thrust',
    name: 'Smith Machine Hip Thrust',
    category: 'legs',
    movementPattern: 'hinge',
    equipment: 'smith_machine',
    mechanics: 'compound',
    description: 'Bench-supported pelvic thrust along a fixed track with effortless un-racking for maximum gluteus maximus contraction.',
    muscles: [
      { muscleId: 'gluteus', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'hamstrings', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'adductors', role: 'SECONDARY', contributionFactor: 0.3 }
    ],
    tips: [
      'Lock shins vertical at top of extension and hold peak contraction for 1 second.'
    ]
  },
  {
    id: 'smith_machine_bulgarian_split_squat',
    name: 'Smith Machine Bulgarian Split Squat',
    category: 'legs',
    movementPattern: 'lunge',
    equipment: 'smith_machine',
    mechanics: 'compound',
    description: 'Rear-foot elevated split squat with fixed-plane track stability eliminating balance hurdles to fully fatigue the front quad and glute.',
    muscles: [
      { muscleId: 'quadriceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'gluteus', role: 'PRIMARY', contributionFactor: 0.9 },
      { muscleId: 'hamstrings', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'adductors', role: 'SECONDARY', contributionFactor: 0.4 }
    ],
    tips: [
      'Place front foot forward so your shin stays perpendicular to floor at bottom depth.'
    ]
  },
  {
    id: 'smith_machine_standing_calf_raise',
    name: 'Smith Machine Standing Calf Raise',
    category: 'legs',
    movementPattern: 'isolation',
    equipment: 'smith_machine',
    mechanics: 'isolation',
    description: 'Heavy gastrocnemius plantarflexion with balls of feet elevated on a step or bumper plate for maximum calf stretch and contraction.',
    muscles: [
      { muscleId: 'calves', role: 'PRIMARY', contributionFactor: 1.0 }
    ],
    tips: [
      'Pause for 2 full seconds in the deep heel-drop stretch before pressing up onto toes.'
    ]
  },
  {
    id: 'smith_machine_behind_the_neck_press',
    name: 'Smith Machine Behind-The-Neck Press',
    category: 'shoulders',
    movementPattern: 'push_vertical',
    equipment: 'smith_machine',
    mechanics: 'compound',
    description: 'Vertical overhead press lowered behind the head along the fixed Smith track targeting the lateral and posterior deltoids.',
    muscles: [
      { muscleId: 'lateral_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'anterior_deltoid', role: 'PRIMARY', contributionFactor: 0.8 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.5 }
    ],
    tips: [
      'Lower bar only to top of ear-line and maintain a smooth, controlled cadence.'
    ]
  },
  {
    id: 'smith_machine_upright_row',
    name: 'Smith Machine Upright Row',
    category: 'shoulders',
    movementPattern: 'pull_vertical',
    equipment: 'smith_machine',
    mechanics: 'compound',
    description: 'Guided vertical pulling motion targeting lateral deltoids and upper trapezius with stabilized bar path.',
    muscles: [
      { muscleId: 'lateral_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'PRIMARY', contributionFactor: 0.85 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.3 }
    ],
    tips: [
      'Use a wide grip beyond shoulder width to optimize lateral deltoid activation.'
    ]
  },

  // EXPANDED SELECTION: SHOULDERS, CHEST, BACK & ARMS HYPERTROPHY
  {
    id: 'arnold_press',
    name: 'Arnold Dumbbell Press',
    category: 'shoulders',
    movementPattern: 'push_vertical',
    equipment: 'dumbbell',
    mechanics: 'compound',
    description: 'Rotational overhead dumbbell press hitting anterior, lateral, and stabilizing shoulder fibers through an expansive arc.',
    muscles: [
      { muscleId: 'anterior_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'lateral_deltoid', role: 'PRIMARY', contributionFactor: 0.8 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.5 }
    ],
    tips: [
      'Rotate palms smoothly from facing chest at bottom to facing forward at overhead lockout.'
    ]
  },
  {
    id: 'cable_y_raise',
    name: 'Cable Y-Raise (Scapular Plane)',
    category: 'shoulders',
    movementPattern: 'isolation',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Dual cable lateral elevation pulling in a 30-degree forward Y angle for optimal side delt alignment and lower trap synergy.',
    muscles: [
      { muscleId: 'lateral_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.5 }
    ],
    tips: [
      'Cross low cables and raise hands upward and outward in a wide Y shape.'
    ]
  },
  {
    id: 'dumbbell_front_raise',
    name: 'Dumbbell Front Raise',
    category: 'shoulders',
    movementPattern: 'isolation',
    equipment: 'dumbbell',
    mechanics: 'isolation',
    description: 'Isolated anterior deltoid flexion raising dumbbells to eye level with strict form.',
    muscles: [
      { muscleId: 'anterior_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_upper', role: 'SECONDARY', contributionFactor: 0.4 }
    ],
    tips: [
      'Avoid swinging or hip thrust; initiate pull strictly from the front deltoids.'
    ]
  },
  {
    id: 'cable_front_raise',
    name: 'Cable Straight-Bar Front Raise',
    category: 'shoulders',
    movementPattern: 'isolation',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Continuous resistance anterior deltoid isolation maintaining uniform tension at the initial liftoff.',
    muscles: [
      { muscleId: 'anterior_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_upper', role: 'SECONDARY', contributionFactor: 0.35 }
    ]
  },
  {
    id: 'single_arm_cable_lateral_raise',
    name: 'Behind-The-Back Single-Arm Cable Lateral Raise',
    category: 'shoulders',
    movementPattern: 'isolation',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Cable side raise routed behind the hips providing maximum stretch on the lateral deltoid head at the bottom.',
    muscles: [
      { muscleId: 'lateral_deltoid', role: 'PRIMARY', contributionFactor: 1.0 }
    ],
    tips: [
      'Set pulley around wrist or hip height; pull up and slightly outward.'
    ]
  },
  {
    id: 'seated_bent_over_dumbbell_rear_delt_raise',
    name: 'Seated Bent-Over Dumbbell Rear Delt Raise',
    category: 'shoulders',
    movementPattern: 'isolation',
    equipment: 'dumbbell',
    mechanics: 'isolation',
    description: 'Seated horizontal abduction targeting the posterior deltoid head with torso rested against thighs.',
    muscles: [
      { muscleId: 'posterior_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.5 }
    ]
  },
  {
    id: 'landmine_single_arm_press',
    name: 'Landmine Single-Arm Shoulder Press',
    category: 'shoulders',
    movementPattern: 'push_vertical',
    equipment: 'barbell',
    mechanics: 'compound',
    description: 'Natural arc pressing using a landmine barbell sleeve, extremely friendly for rotator cuff and clavicular joints.',
    muscles: [
      { muscleId: 'anterior_deltoid', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_upper', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.5 }
    ]
  },
  {
    id: 'single_arm_dumbbell_row',
    name: 'Single-Arm Dumbbell Row',
    category: 'back',
    movementPattern: 'pull_horizontal',
    equipment: 'dumbbell',
    mechanics: 'compound',
    description: 'Unilateral bench-supported heavy dumbbell row providing full lat stretch at bottom and strong lat/rhomboid contraction at top.',
    muscles: [
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'PRIMARY', contributionFactor: 0.85 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.4 }
    ],
    tips: [
      'Drive your elbow back towards your hip pocket to load lats rather than bicep.'
    ]
  },
  {
    id: 'cable_straight_arm_pulldown',
    name: 'Cable Straight-Arm Lat Pulldown',
    category: 'back',
    movementPattern: 'pull_vertical',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Pure shoulder extension exercise isolating the latissimus dorsi and back musculature without bicep fatigue.',
    muscles: [
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'triceps', role: 'SECONDARY', contributionFactor: 0.3 }
    ],
    tips: [
      'Maintain a slight forward torso lean and pull bar in a wide arc down to mid-thighs.'
    ]
  },
  {
    id: 'chest_supported_t_bar_row',
    name: 'Chest-Supported T-Bar Row',
    category: 'back',
    movementPattern: 'pull_horizontal',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Heavy mid-back rowing with chest firmly braced against pad to completely eliminate lower back fatigue and momentum.',
    muscles: [
      { muscleId: 'rhomboids', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 0.9 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.5 }
    ]
  },
  {
    id: 'incline_dumbbell_fly',
    name: 'Incline Dumbbell Chest Fly',
    category: 'chest',
    movementPattern: 'isolation',
    equipment: 'dumbbell',
    mechanics: 'isolation',
    description: 'Deep adduction and eccentric stretch for upper clavicular pectoralis major.',
    muscles: [
      { muscleId: 'chest_upper', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_mid', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.4 }
    ]
  },
  {
    id: 'cable_bayesian_bicep_curl',
    name: 'Bayesian Curl',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Facing away from the low pulley to keep the shoulder in hyperextension, producing extreme long-head bicep stretch tension. Compatible with all handle attachments (single D-handles, dual handles, straight bar, or rope).',
    muscles: [
      { muscleId: 'biceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.3 }
    ],
    tips: [
      'Take 1-2 steps forward from the stack, let arms be pulled back behind torso before curling.',
      'Works with all handles: single D-handles, dual cables, straight bar, or rope attachments.'
    ]
  },
  {
    id: 'preacher_curl_ez_bar',
    name: 'EZ-Bar Preacher Curl',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'barbell',
    mechanics: 'isolation',
    description: 'Arm-anchored bicep curl on preacher bench placing maximal tension at the lengthened bottom position and short head.',
    muscles: [
      { muscleId: 'biceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.4 }
    ]
  },
  {
    id: 'dumbbell_concentration_curl',
    name: 'Dumbbell Concentration Curl',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'dumbbell',
    mechanics: 'isolation',
    description: 'Seated single-arm curl with elbow braced against inner thigh for absolute isolation of the bicep peak.',
    muscles: [
      { muscleId: 'biceps', role: 'PRIMARY', contributionFactor: 1.0 }
    ]
  },
  {
    id: 'seated_dumbbell_hammer_curl',
    name: 'Seated Incline Dumbbell Hammer Curl',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'dumbbell',
    mechanics: 'isolation',
    description: 'Neutral-grip bicep curling on an incline targeting the brachialis and brachioradialis for arm thickness.',
    muscles: [
      { muscleId: 'biceps', role: 'PRIMARY', contributionFactor: 0.9 },
      { muscleId: 'forearms', role: 'PRIMARY', contributionFactor: 0.8 }
    ]
  },
  {
    id: 'cable_overhead_rope_tricep_extension',
    name: 'Cable Overhead Rope Triceps Extension',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Overhead cable extension placing the long head of the triceps under deep stretch throughout.',
    muscles: [
      { muscleId: 'triceps', role: 'PRIMARY', contributionFactor: 1.0 }
    ],
    tips: [
      'Flare rope ends apart at full overhead lockout for peak contraction.'
    ]
  },
  {
    id: 'barbell_hip_thrust',
    name: 'Barbell Hip Thrust',
    category: 'legs',
    movementPattern: 'hinge',
    equipment: 'barbell',
    mechanics: 'compound',
    description: 'The golden standard glute hypertrophy compound exercise loading maximum barbell weight at full hip extension.',
    muscles: [
      { muscleId: 'gluteus', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'hamstrings', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'adductors', role: 'SECONDARY', contributionFactor: 0.3 }
    ]
  },
  {
    id: 'dumbbell_bulgarian_split_squat',
    name: 'Dumbbell Bulgarian Split Squat',
    category: 'legs',
    movementPattern: 'lunge',
    equipment: 'dumbbell',
    mechanics: 'compound',
    description: 'Unilateral rear-foot elevated split squat with dumbbells held at sides for pure leg strength, balance, and hypertrophy.',
    muscles: [
      { muscleId: 'quadriceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'gluteus', role: 'PRIMARY', contributionFactor: 0.9 },
      { muscleId: 'hamstrings', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'adductors', role: 'SECONDARY', contributionFactor: 0.4 }
    ]
  },
  {
    id: 'tricep_curl_dips_machine',
    name: 'Tricep Curl (Dips Machine)',
    category: 'arms',
    movementPattern: 'push_vertical',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Seated machine dip press (also referred to as tricep dip curl machine) where dual handles are driven downward with lap belt or thigh restraint to heavily load the triceps while minimizing shoulder strain.',
    muscles: [
      { muscleId: 'triceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_lower', role: 'SECONDARY', contributionFactor: 0.4 },
      { muscleId: 'chest_mid', role: 'SECONDARY', contributionFactor: 0.3 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.4 }
    ],
    tips: [
      'Fasten the lap belt or adjust the thigh pad securely so your body stays anchored to the seat.',
      'Tuck elbows in close to the torso to channel maximal force through the triceps rather than pecs.',
      'Descend with smooth control to approximately 90 degrees before driving down into lockout.'
    ]
  },
  {
    id: 'chest_supported_seated_back_row_narrow',
    name: 'Chest-Supported Seated Back Row (Narrow Grip)',
    category: 'back',
    movementPattern: 'pull_horizontal',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Horizontal seated back row with chest pinned against support pad using narrow neutral handles, driving elbows close to the ribs to maximally overload the latissimus dorsi and mid-back without spinal strain.',
    muscles: [
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'PRIMARY', contributionFactor: 0.9 },
      { muscleId: 'posterior_deltoid', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.3 }
    ],
    tips: [
      'Use the vertical or close neutral grip handles on the machine.',
      'Pull elbows straight back alongside your ribs, focusing on lower and mid-lat contraction.',
      'Keep your chest firmly pressed to the pad without hyperextending your spine.'
    ]
  },
  {
    id: 'chest_supported_seated_back_row_wide',
    name: 'Chest-Supported Seated Back Row (Wide Grip)',
    category: 'back',
    movementPattern: 'pull_horizontal',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Horizontal seated back row with chest pinned against support pad using wide pronated handles, flaring elbows out to target the upper back, rhomboids, rear deltoids, and middle trapezius.',
    muscles: [
      { muscleId: 'rhomboids', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'posterior_deltoid', role: 'PRIMARY', contributionFactor: 0.85 },
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 0.8 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.3 }
    ],
    tips: [
      'Grip the outer horizontal handles with an overhand (pronated) grip.',
      'Pull your elbows wide at roughly 45 to 60 degrees from your torso.',
      'Squeeze your shoulder blades forcefully together at full contraction.'
    ]
  },
  {
    id: 'single_arm_seated_back_row',
    name: 'Single-Arm Seated Back Row',
    category: 'back',
    movementPattern: 'pull_horizontal',
    equipment: 'cable',
    mechanics: 'compound',
    description: 'Unilateral horizontal seated row using a single cable D-handle or machine lever, allowing deeper rotational stretch and peak lat contraction while fixing bilateral muscular imbalances.',
    muscles: [
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'rhomboids', role: 'PRIMARY', contributionFactor: 0.9 },
      { muscleId: 'posterior_deltoid', role: 'SECONDARY', contributionFactor: 0.6 },
      { muscleId: 'biceps', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'obliques', role: 'STABILIZER', contributionFactor: 0.35 }
    ],
    tips: [
      'Grip a single D-handle attached to the cable pulley or machine arm with a neutral grip.',
      'Allow the shoulder to gently protract forward at full extension for a deep lat stretch.',
      'Drive your elbow back tight against your hip pocket while keeping your torso upright and braced.'
    ]
  },
  {
    id: 'lower_back_extensions',
    name: 'Lower Back Extensions',
    category: 'back',
    movementPattern: 'hinge',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Trunk hyperextensions performed on a 45-degree roman chair bench or specialized lower back extension machine, directly strengthening the erector spinae, lumbar stabilizers, glutes, and hamstrings.',
    muscles: [
      { muscleId: 'spinal_erectors', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'gluteus', role: 'PRIMARY', contributionFactor: 0.8 },
      { muscleId: 'hamstrings', role: 'SECONDARY', contributionFactor: 0.7 }
    ],
    tips: [
      'Position the thigh pad just below your hip crease so your hips can hinge freely without rounding.',
      'Cross arms over your chest or hold a weight plate close to your torso.',
      'Hinge forward from the hips with a neutral spine, then extend upward until your body forms a straight line without hyperextending.'
    ]
  },
  {
    id: 'back_supported_cable_tricep_pushdown',
    name: 'Back-Supported Cable Tricep Pushdown',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Ultra-stable tricep pushdown executed with back braced against an incline bench or vertical pad, completely neutralizing body sway and shoulder momentum for hyper-pure triceps tension.',
    muscles: [
      { muscleId: 'triceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.2 }
    ],
    tips: [
      'Set an incline bench or vertical pad directly behind you to brace your spine and hips rigidly.',
      'Pin upper arms tight to your ribs and extend elbows fully to contract all three triceps heads.',
      'Hold the bottom squeeze for a full second before controlling the negative back to 90 degrees.'
    ]
  },
  {
    id: 'single_arm_cable_tricep_pushdown',
    name: 'Single-Arm Cable Tricep Pushdown',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'cable',
    mechanics: 'isolation',
    description: 'Unilateral cable triceps pushdown allowing each arm to move freely along its natural elbow alignment, eliminating left-to-right strength imbalances and maximizing peak lateral and medial triceps head contraction.',
    muscles: [
      { muscleId: 'triceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.2 }
    ],
    tips: [
      'Stand with a slight forward lean and pin your working upper arm securely against your ribcage.',
      'Use a single D-handle, cuff attachment, or bare cable ball for ergonomic wrist mobility.',
      'Extend the elbow down and slightly outward into full extension, holding the peak tricep contraction for 1 second.',
      'Control the negative with a 2-second eccentric phase back to 90 degrees without letting the shoulder drift forward.'
    ]
  },
  {
    id: 'seated_machine_tricep_curl',
    name: 'Seated Machine Tricep Curl (Extension)',
    category: 'arms',
    movementPattern: 'isolation',
    equipment: 'machine',
    mechanics: 'isolation',
    description: 'Arm-supported selectorized tricep curl/extension machine with angled elbow pads, locking the humerus in place to isolate the lateral and medial heads through full extension.',
    muscles: [
      { muscleId: 'triceps', role: 'PRIMARY', contributionFactor: 1.0 }
    ],
    tips: [
      'Line up your elbow joint with the machine rotational pivot cam.',
      'Keep your upper arms flat against the pad and squeeze triceps hard at peak contraction.'
    ]
  },
  {
    id: 'assisted_dip_machine',
    name: 'Assisted Dip Machine (Dips)',
    category: 'arms',
    movementPattern: 'push_vertical',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Counterbalanced knee/foot pad machine providing selectable weight assistance to execute strict parallel bar dips, heavily overloading triceps, lower pectorals, and anterior delts.',
    muscles: [
      { muscleId: 'triceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'chest_lower', role: 'PRIMARY', contributionFactor: 0.8 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'chest_mid', role: 'SECONDARY', contributionFactor: 0.4 }
    ],
    tips: [
      'Choose counterweight to offset bodyweight and maintain full range of motion.',
      'To prioritize triceps, keep torso upright with elbows tracking close to your sides.',
      'To engage more lower chest, lean forward slightly at a 15-30 degree angle.'
    ]
  },
  {
    id: 'assisted_pullup_machine',
    name: 'Assisted Pull-Up Machine (Pull-Ups)',
    category: 'back',
    movementPattern: 'pull_vertical',
    equipment: 'machine',
    mechanics: 'compound',
    description: 'Counterbalanced machine providing adjustable weight assistance to perform full-range vertical pull-ups and chin-ups, building lat width and upper-body pulling strength.',
    muscles: [
      { muscleId: 'latissimus_dorsi', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'biceps', role: 'PRIMARY', contributionFactor: 0.7 },
      { muscleId: 'rhomboids', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'forearms', role: 'SECONDARY', contributionFactor: 0.4 }
    ],
    tips: [
      'Set counterweight to enable a full hang at the bottom without resting.',
      'Initiate the pull by depressing scapulae downward before bending the elbows.',
      'Pull until chin clears the bar or upper chest approaches the handles.'
    ]
  },
  {
    id: 'tricep_focused_dips',
    name: 'Tricep Focused Dips',
    category: 'arms',
    movementPattern: 'push_vertical',
    equipment: 'bodyweight',
    mechanics: 'compound',
    description: 'Parallel bar dips performed with an upright, vertical torso and elbows tucked close to the ribs, isolating the lateral, medial, and long heads of the triceps while minimizing chest contribution. Calisthenic bodyweight movement.',
    muscles: [
      { muscleId: 'triceps', role: 'PRIMARY', contributionFactor: 1.0 },
      { muscleId: 'anterior_deltoid', role: 'SECONDARY', contributionFactor: 0.5 },
      { muscleId: 'chest_lower', role: 'SECONDARY', contributionFactor: 0.3 }
    ],
    tips: [
      'Keep your torso completely vertical and avoid forward torso lean to bias triceps.',
      'Keep elbows pinned close to your body rather than flaring wide.',
      'Lower until upper arms are parallel to the floor, then forcefully press back up to full lockout.'
    ]
  }
];

export const EXERCISES_MAP: Record<string, Exercise> = EXERCISE_DATABASE.reduce(
  (acc, ex) => {
    acc[ex.id] = ex;
    return acc;
  },
  {} as Record<string, Exercise>
);

// Backward-compatible & flexible handle aliases
if (EXERCISES_MAP['triceps_rope_pushdown']) {
  EXERCISES_MAP['triceps_pushdown'] = EXERCISES_MAP['triceps_rope_pushdown'];
  EXERCISES_MAP['cable_triceps_pushdown'] = EXERCISES_MAP['triceps_rope_pushdown'];
}
if (EXERCISES_MAP['cable_bayesian_bicep_curl']) {
  EXERCISES_MAP['bayesian_curl'] = EXERCISES_MAP['cable_bayesian_bicep_curl'];
  EXERCISES_MAP['bayesian_bicep_curl'] = EXERCISES_MAP['cable_bayesian_bicep_curl'];
}
if (EXERCISES_MAP['assisted_dip_machine']) {
  EXERCISES_MAP['assisted_dips'] = EXERCISES_MAP['assisted_dip_machine'];
  EXERCISES_MAP['assisted_dip'] = EXERCISES_MAP['assisted_dip_machine'];
}
if (EXERCISES_MAP['assisted_pullup_machine']) {
  EXERCISES_MAP['assisted_pullups'] = EXERCISES_MAP['assisted_pullup_machine'];
  EXERCISES_MAP['assisted_pullup'] = EXERCISES_MAP['assisted_pullup_machine'];
}
if (EXERCISES_MAP['tricep_focused_dips']) {
  EXERCISES_MAP['bodyweight_tricep_dips'] = EXERCISES_MAP['tricep_focused_dips'];
  EXERCISES_MAP['bodyweight_dip_triceps'] = EXERCISES_MAP['tricep_focused_dips'];
  EXERCISES_MAP['tricep_dips'] = EXERCISES_MAP['tricep_focused_dips'];
  EXERCISES_MAP['parallel_bar_dips_tricep'] = EXERCISES_MAP['tricep_focused_dips'];
}
if (EXERCISES_MAP['ez_bar_reverse_curl']) {
  EXERCISES_MAP['reverse_curl'] = EXERCISES_MAP['ez_bar_reverse_curl'];
  EXERCISES_MAP['ez_bar_reverse_curls'] = EXERCISES_MAP['ez_bar_reverse_curl'];
  EXERCISES_MAP['reverse_curls'] = EXERCISES_MAP['ez_bar_reverse_curl'];
  EXERCISES_MAP['reverse_barbell_curl'] = EXERCISES_MAP['ez_bar_reverse_curl'];
  EXERCISES_MAP['reverse_ez_bar_curl'] = EXERCISES_MAP['ez_bar_reverse_curl'];
}
if (EXERCISES_MAP['standing_dumbbell_bicep_curl']) {
  EXERCISES_MAP['standing_dumbbell_curl'] = EXERCISES_MAP['standing_dumbbell_bicep_curl'];
  EXERCISES_MAP['dumbbell_bicep_curl'] = EXERCISES_MAP['standing_dumbbell_bicep_curl'];
  EXERCISES_MAP['dumbbell_biceps_curl'] = EXERCISES_MAP['standing_dumbbell_bicep_curl'];
  EXERCISES_MAP['standing_bicep_curl'] = EXERCISES_MAP['standing_dumbbell_bicep_curl'];
  EXERCISES_MAP['dumbbell_curl'] = EXERCISES_MAP['standing_dumbbell_bicep_curl'];
}
if (EXERCISES_MAP['cable_bicep_curl']) {
  EXERCISES_MAP['cable_bicep_curls'] = EXERCISES_MAP['cable_bicep_curl'];
  EXERCISES_MAP['cable_curl'] = EXERCISES_MAP['cable_bicep_curl'];
  EXERCISES_MAP['standing_cable_bicep_curl'] = EXERCISES_MAP['cable_bicep_curl'];
  EXERCISES_MAP['standing_cable_curl'] = EXERCISES_MAP['cable_bicep_curl'];
}
if (EXERCISES_MAP['seated_cable_row_narrow']) {
  EXERCISES_MAP['seated_row_narrow'] = EXERCISES_MAP['seated_cable_row_narrow'];
  EXERCISES_MAP['close_grip_seated_cable_row'] = EXERCISES_MAP['seated_cable_row_narrow'];
  EXERCISES_MAP['seated_cable_row_close'] = EXERCISES_MAP['seated_cable_row_narrow'];
  EXERCISES_MAP['v_bar_seated_row'] = EXERCISES_MAP['seated_cable_row_narrow'];
  EXERCISES_MAP['seated_back_row_narrow'] = EXERCISES_MAP['seated_cable_row_narrow'];
}
if (EXERCISES_MAP['seated_cable_row_wide']) {
  EXERCISES_MAP['seated_row_wide'] = EXERCISES_MAP['seated_cable_row_wide'];
  EXERCISES_MAP['wide_grip_seated_cable_row'] = EXERCISES_MAP['seated_cable_row_wide'];
  EXERCISES_MAP['wide_seated_cable_row'] = EXERCISES_MAP['seated_cable_row_wide'];
  EXERCISES_MAP['seated_back_row_wide'] = EXERCISES_MAP['seated_cable_row_wide'];
}
if (EXERCISES_MAP['chest_supported_seated_back_row_narrow']) {
  EXERCISES_MAP['seated_machine_back_row_narrow'] = EXERCISES_MAP['chest_supported_seated_back_row_narrow'];
  EXERCISES_MAP['chest_supported_row_narrow'] = EXERCISES_MAP['chest_supported_seated_back_row_narrow'];
}
if (EXERCISES_MAP['chest_supported_seated_back_row_wide']) {
  EXERCISES_MAP['seated_machine_back_row_wide'] = EXERCISES_MAP['chest_supported_seated_back_row_wide'];
  EXERCISES_MAP['chest_supported_row_wide'] = EXERCISES_MAP['chest_supported_seated_back_row_wide'];
}
if (EXERCISES_MAP['seated_cable_row_narrow']) {
  EXERCISES_MAP['seated_cable_row'] = EXERCISES_MAP['seated_cable_row_narrow'];
  EXERCISES_MAP['seated_row'] = EXERCISES_MAP['seated_cable_row_narrow'];
  EXERCISES_MAP['seated_back_row'] = EXERCISES_MAP['seated_cable_row_narrow'];
}
if (EXERCISES_MAP['chest_supported_seated_back_row_narrow']) {
  EXERCISES_MAP['chest_supported_seated_back_row'] = EXERCISES_MAP['chest_supported_seated_back_row_narrow'];
}
if (EXERCISES_MAP['single_arm_seated_back_row']) {
  EXERCISES_MAP['single_arm_seated_row'] = EXERCISES_MAP['single_arm_seated_back_row'];
  EXERCISES_MAP['single_arm_cable_row'] = EXERCISES_MAP['single_arm_seated_back_row'];
  EXERCISES_MAP['one_arm_seated_row'] = EXERCISES_MAP['single_arm_seated_back_row'];
  EXERCISES_MAP['single_arm_seated_cable_row'] = EXERCISES_MAP['single_arm_seated_back_row'];
}
if (EXERCISES_MAP['lower_back_extensions']) {
  EXERCISES_MAP['back_extensions'] = EXERCISES_MAP['lower_back_extensions'];
  EXERCISES_MAP['hyperextensions'] = EXERCISES_MAP['lower_back_extensions'];
  EXERCISES_MAP['lower_back_extension'] = EXERCISES_MAP['lower_back_extensions'];
  EXERCISES_MAP['back_extension'] = EXERCISES_MAP['lower_back_extensions'];
  EXERCISES_MAP['hyperextension'] = EXERCISES_MAP['lower_back_extensions'];
}
if (EXERCISES_MAP['single_arm_cable_tricep_pushdown']) {
  EXERCISES_MAP['single_arm_tricep_pushdown'] = EXERCISES_MAP['single_arm_cable_tricep_pushdown'];
  EXERCISES_MAP['single_arm_pushdown'] = EXERCISES_MAP['single_arm_cable_tricep_pushdown'];
  EXERCISES_MAP['one_arm_tricep_pushdown'] = EXERCISES_MAP['single_arm_cable_tricep_pushdown'];
  EXERCISES_MAP['single_arm_cable_pushdown'] = EXERCISES_MAP['single_arm_cable_tricep_pushdown'];
  EXERCISES_MAP['unilateral_tricep_pushdown'] = EXERCISES_MAP['single_arm_cable_tricep_pushdown'];
  EXERCISES_MAP['one_arm_cable_pushdown'] = EXERCISES_MAP['single_arm_cable_tricep_pushdown'];
}
if (EXERCISES_MAP['lat_pulldown_machine']) {
  EXERCISES_MAP['machine_lat_pulldown'] = EXERCISES_MAP['lat_pulldown_machine'];
  EXERCISES_MAP['lat_pull_down_machine'] = EXERCISES_MAP['lat_pulldown_machine'];
  EXERCISES_MAP['iso_lat_pulldown_machine'] = EXERCISES_MAP['lat_pulldown_machine'];
}

/**
 * The library id an exercise is stored and compared under: a real id returns itself, an
 * alias returns its target, an unknown id returns unchanged.
 */
export function canonicalExerciseId(id: string): string {
  return Object.prototype.hasOwnProperty.call(EXERCISES_MAP, id) ? EXERCISES_MAP[id].id : id;
}

/**
 * Checks whether an exercise is naturally a calisthenic/bodyweight movement
 * (e.g. pull-ups, chin-ups, dips, push-ups, hanging leg raises, etc.)
 * Strictly avoids non-calisthenic machines and free weights.
 */
export function isBodyweightExercise(
  exerciseId: string,
  exerciseName?: string,
  equipment?: string
): boolean {
  const def = EXERCISES_MAP[exerciseId];
  const eq = equipment || def?.equipment;

  // Strict exclusions for non-calisthenic equipment
  if (eq && ['barbell', 'dumbbell', 'kettlebell', 'cable', 'smith_machine'].includes(eq)) {
    return false;
  }

  // If explicitly flagged as bodyweight equipment
  if (eq === 'bodyweight') return true;

  const id = (exerciseId || '').toLowerCase();
  const name = (exerciseName || (def ? def.name : '')).toLowerCase();

  // Explicitly exclude non-calisthenic machines and free weights
  if (
    id.includes('machine_triceps_dip') ||
    id.includes('tricep_curl_dips_machine') ||
    id.includes('smith_machine') ||
    name.includes('barbell') ||
    name.includes('dumbbell') ||
    name.includes('cable') ||
    name.includes('smith machine')
  ) {
    return false;
  }

  // Assisted calisthenic machines (where the movement is a dip or pull-up)
  if (id.includes('assisted_pullup') || id.includes('assisted_dip') || name.includes('assisted dip') || name.includes('assisted pull')) {
    return true;
  }

  // Calisthenic bodyweight movements
  return (
    id.includes('pull_up') ||
    id.includes('pullup') ||
    id.includes('chin_up') ||
    id.includes('chinup') ||
    id.includes('chest_dips') ||
    id.includes('tricep_dips') ||
    id.includes('tricep_focused_dips') ||
    id.includes('bodyweight_tricep_dips') ||
    id.includes('parallel_bar_dip') ||
    id.includes('pushup') ||
    id.includes('push_up') ||
    id.includes('hanging_leg') ||
    id.includes('inverted_row') ||
    id.includes('hyperextension') ||
    name.includes('pull-up') ||
    name.includes('pull up') ||
    name.includes('chin-up') ||
    name.includes('chin up') ||
    name.includes('parallel bar dip') ||
    name.includes('bodyweight dip') ||
    name.includes('tricep focused dip') ||
    name.includes('tricep focused dips') ||
    name.includes('tricep dip') ||
    name.includes('triceps dip') ||
    name.includes('push-up') ||
    name.includes('push up') ||
    name.includes('hanging leg') ||
    name.includes('inverted row')
  );
}
