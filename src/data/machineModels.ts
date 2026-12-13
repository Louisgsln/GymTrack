import type { Exercise } from '../types/entities';

// Representative models, indexed by movement. Read at query time so a brand
// never creates a second history or rewrites an existing installation.
export const machineBrands = ['gym80', 'Hammer Strength', 'Technogym'] as const;
export type MachineBrand = (typeof machineBrands)[number];
export type MachineModel = { brand: MachineBrand; model: string };

// Make the differences from the standing and horizontal variants explicit
// even on devices with the old French aliases already stored in SQLite.
export const machineLabelsFr: Readonly<Record<string, string>> = {
  '45-Degree Leg Press': 'Presse à cuisses à 45°',
  'Seated Hip Abduction Machine': 'Abduction de hanches assise à la machine',
  'Seated Hip Adduction Machine': 'Adduction de hanches assise à la machine',
  'Seated Machine Chest Press': 'Presse à pectoraux assise',
};

export const machineModels: Readonly<
  Record<string, Partial<Record<MachineBrand, string | readonly string[]>>>
> = {
  'Standing Linear Row Machine': {
    gym80: '4383 · Pure Kraft Linear Row',
  },
  'Reclined Machine Chest Fly': {
    gym80: '4341 · Pure Kraft Butterfly Dual',
  },
  'Leverage Wide Chest Press': {
    'Hammer Strength': 'IL-WC · Iso-Lateral Wide Chest',
  },
  'Standing Lateral Raise Machine': {
    gym80: '4385 · Pure Kraft Standing Lateral Raise Dual',
  },
  '3D Hip Abduction Machine': {
    gym80: '4384 · Pure Kraft Abduction 3D',
  },
  'Pendulum Squat': {
    gym80: '4353N · Pure Kraft Pendulum Squat',
  },
  'Belt Squat': {
    gym80: '4360 · Pure Kraft Belt Squat',
    'Hammer Strength': 'Plate Loaded Belt Squat',
    Technogym: 'Pure Strength Belt Squat',
  },
  'V-Squat Machine': {
    'Hammer Strength': 'Plate Loaded V-Squat',
  },
  'Leverage Low Row': {
    gym80: '4319 · Pure Kraft Low Row Dual',
    'Hammer Strength': 'Iso-Lateral Low Row',
    Technogym: 'Pure Strength Low Row',
  },
  'Leverage Front Lat Pulldown': {
    'Hammer Strength': 'IL-PD · Iso-Lateral Front Lat Pulldown',
  },
  'Machine Pullover': {
    gym80: '4350N · Pure Kraft Pullover',
    'Hammer Strength': 'Plate Loaded Pullover',
    Technogym: 'Pure Strength Pullover',
  },
  'Machine Hip Thrust': {
    gym80: '4352 · Pure Kraft Booty Booster',
    'Hammer Strength': 'PL-GLD · Plate Loaded Glute Drive',
    Technogym: 'MG80 · Pure Strength Hip Thrust',
  },
  'Standing Hip Abduction Machine': {
    gym80: '4374 · Pure Kraft Standing Abduction',
    Technogym: 'MG95 · Pure Strength Standing Abductor',
  },
  'Standing Glute Kickback Machine': {
    Technogym: 'MG40 · Pure Strength Rear Kick',
  },
  'Seated Horizontal Leg Press': {
    gym80: '3030 · Seated Leg Press',
    'Hammer Strength': 'Select Seated Leg Press',
    Technogym: 'MNAP · Selection 900 Leg Press',
  },
  'Seated Rotary Torso Machine': {
    Technogym: 'MNYP · Selection 900 Rotary Torso',
  },
  'Seated Lower Back Extension Machine': {
    gym80: '3007 · Lower Back Machine',
    'Hammer Strength': 'Select Back Extension',
    Technogym: 'MNCP · Selection 900 Lower Back',
  },
  'Seated Machine Chest Press': {
    gym80: '3016 · Seated Chest Press',
    'Hammer Strength': 'Select Chest Press',
    Technogym: 'Selection 900 Chest Press',
  },
  'Pec Deck Machine Fly': {
    gym80: '3022 · Butterfly',
    Technogym: 'Selection 900 Pectoral',
  },
  'Chest-Supported Machine Row': {
    gym80: '4322 · Pure Kraft Seated Row Dual',
    'Hammer Strength': 'Iso-Lateral Row',
    Technogym: 'Pure Strength Row',
  },
  'Reverse Pec Deck Machine': {
    gym80: '3025 · Butterfly Reverse',
    Technogym: 'Selection 900 Reverse Fly',
  },
  'Machine Shoulder Press': {
    gym80: '3032 · Shoulder Press',
    'Hammer Strength': 'Select Shoulder Press',
    Technogym: 'Selection 900 Shoulder Press',
  },
  'Machine Lateral Raise': {
    'Hammer Strength': 'Select Lateral Raise',
    Technogym: 'Selection 900 Delts Machine',
  },
  'Machine Biceps Curl': {
    gym80: '3010 · Biceps Machine',
    'Hammer Strength': 'Select Biceps Curl',
    Technogym: 'Selection 900 Arm Curl',
  },
  'Seated Machine Ab Crunch': {
    gym80: '3008 · Abdominal Crunch',
    'Hammer Strength': 'Select Abdominal Crunch',
    Technogym: 'Selection 900 Abdominal Crunch',
  },
  'Seated Hip Abduction Machine': {
    gym80: '3028 · Abduction Machine',
    'Hammer Strength': 'Select Hip Abduction',
    Technogym: 'MNPP · Selection 900 Abductor',
  },
  '45-Degree Leg Press': {
    gym80: '4023 · Pure Kraft 45° Linear Leg Press',
    'Hammer Strength': 'Plate Loaded Linear Leg Press',
    Technogym: 'Pure Strength Linear Leg Press',
  },
  'Machine Hack Squat': {
    gym80: '4159N · Pure Kraft Hack Squat',
    'Hammer Strength': 'Plate Loaded Hack Squat',
    Technogym: 'Pure Strength Hack Squat',
  },
  'Seated Leg Extension': {
    gym80: '3001 · Leg Extension',
    'Hammer Strength': 'Select Leg Extension',
    Technogym: 'Selection 900 Leg Extension',
  },
  'Lying Leg Curl Machine': {
    gym80: '3002 · Lying Leg Curl',
    'Hammer Strength': 'Iso-Lateral Leg Curl',
    Technogym: 'Selection 900 Prone Leg Curl',
  },
  'Seated Leg Curl Machine': {
    gym80: '3003 · Seated Leg Curl',
    'Hammer Strength': 'Select Leg Curl',
    Technogym: 'Selection 900 Leg Curl',
  },
  'Standing Machine Calf Raise': {
    gym80: '3018 · Standing Calf Raise',
    'Hammer Strength': 'Select Standing Calf',
    Technogym: 'Selection 900 Standing Calf',
  },
  'Seated Machine Calf Raise': {
    'Hammer Strength': 'Plate Loaded Seated Calf Raise',
    Technogym: 'Pure Strength Seated Calf',
  },
  'Seated Hip Adduction Machine': {
    gym80: '3029 · Adduction Machine',
    'Hammer Strength': 'Select Hip Adduction',
    Technogym: 'Selection 900 Adductor',
  },
  'Dip Machine': {
    gym80: '3036 · Dip Machine',
    'Hammer Strength': 'Plate Loaded Seated Dip',
    Technogym: 'Pure Strength Seated Dip',
  },
  'Leverage Chest Press': {
    gym80: '4328 · Pure Kraft Seated Chest Press Dual',
    'Hammer Strength': 'Iso-Lateral Bench Press',
    Technogym: 'Pure Strength Chest Press',
  },
  'Leverage Deadlift': {
    Technogym: 'Pure Strength Deadlift',
  },
  'Leverage Decline Chest Press': {
    gym80: '4346 · Pure Kraft Decline Chest Press Dual',
    'Hammer Strength': 'Iso-Lateral Decline Chest Press',
  },
  'Leverage High Row': {
    gym80: [
      '4340 · Pure Kraft High Row Dual',
      '4382 · Pure Kraft High Row Dual with Movable Handles',
    ],
    'Hammer Strength': 'IL-HR · Iso-Lateral High Row',
  },
  'Leverage Incline Chest Press': {
    gym80: '4329N · Pure Kraft Incline Chest Press Dual',
    'Hammer Strength': 'IL-IP · Iso-Lateral Incline Press',
    Technogym: 'Pure Strength Incline Chest Press',
  },
  'Leverage Shoulder Press': {
    gym80: '4320 · Pure Kraft Shoulder Press Dual',
    'Hammer Strength': 'Iso-Lateral Shoulder Press',
    Technogym: 'Pure Strength Shoulder Press',
  },
  'Leverage Shrug': {
    'Hammer Strength': 'Plate Loaded Standing Shrug',
  },
  'Lying T-Bar Row': {
    'Hammer Strength': 'T-Bar Row',
  },
  'Machine Triceps Extension': {
    gym80: '3011 · Triceps Extension',
    Technogym: 'Selection 900 Arm Extension',
  },
  'Standing Leg Curl': {
    gym80: '3013 · Standing Leg Curl',
    Technogym: 'Pure Strength Standing Leg Curl',
  },
};

export function modelsFor(
  exercise: Pick<Exercise, 'source' | 'name'>,
): MachineModel[] {
  const models =
    exercise.source === 'GYMTRACK' ? machineModels[exercise.name] : undefined;
  if (!models) return [];
  return machineBrands.flatMap((brand) => {
    const value = models[brand];
    if (!value) return [];
    const entries = typeof value === 'string' ? [value] : value;
    return entries.map((model) => ({ brand, model }));
  });
}

// Keep the names printed in the German catalogue scoped to the specific model.
const modelAliases: Readonly<Record<string, string>> = {
  '4382': 'High Row Dual mit beweglichen Griffen poignées mobiles',
  '4383': 'Linear Rudermaschine',
  '4384': 'Abduktion 3D',
  '4385': 'Seithebemaschine stehend Dual',
};

export function modelSearchNames(model: string) {
  return modelAliases[model.split(' · ')[0]!] ?? '';
}
