/**
 * Source: Free Exercise DB, yuhonas, public domain (Unlicense).
 * https://github.com/yuhonas/free-exercise-db/tree/eeaaab2f1ce627b2f543fc0ca3f4d7b2c13548d9
 *
 * Run from the repository root with this revision's dist/exercises.json:
 * node scripts/import-exercise-db.mjs path/to/exercises.json
 *
 * IDs and order are part of the persisted exercise_catalog receipt. Updates
 * must retain existing definitions in place and append new ones only.
 * French aliases in src/data/exerciseNamesFr.json are maintained separately.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { format } from 'prettier';

const input = JSON.parse(readFileSync(process.argv[2], 'utf8'));
if (
  createHash('sha256').update(JSON.stringify(input)).digest('hex') !==
  '51575dadc44d810a11a6fdf7bf0f66efa8b6c6cd416710dd9356d61929b6823d'
)
  throw Error(
    'Expected the pinned Free Exercise DB snapshot. Check the source and order before updating it.',
  );

// Checked movement, position and equipment against Orbit's first 165 records.
// No name similarity guesses: never illustrate a machine with a free-weight variant.
const existing = new Map(
  Object.entries({
    'Barbell_Bench_Press_-_Medium_Grip': 'Barbell Bench Press',
    Barbell_Squat: 'Barbell Squat',
    'One-Arm_Dumbbell_Row': 'Dumbbell Row',
    Dumbbell_Shoulder_Press: 'Dumbbell Shoulder Press',
    Standing_Biceps_Cable_Curl: 'Cable Curl',
    Pushups: 'Push-up',
    Plank: 'Forearm Plank',
    Dumbbell_Bench_Press: 'Dumbbell Bench Press',
    Decline_Barbell_Bench_Press: 'Decline Barbell Bench Press',
    Dumbbell_Flyes: 'Dumbbell Chest Fly',
    Cable_Crossover: 'Cable Chest Crossover',
    Machine_Bench_Press: 'Seated Machine Chest Press',
    Butterfly: 'Pec Deck Machine Fly',
    Smith_Machine_Bench_Press: 'Smith Machine Bench Press',
    'Dips_-_Chest_Version': 'Chest Dips',
    Svend_Press: 'Plate Svend Press',
    'Barbell_Incline_Bench_Press_-_Medium_Grip': 'Incline Barbell Bench Press',
    Incline_Dumbbell_Press: 'Incline Dumbbell Press',
    Incline_Dumbbell_Flyes: 'Incline Dumbbell Fly',
    Smith_Machine_Incline_Bench_Press: 'Smith Machine Incline Press',
    Low_Cable_Crossover: 'Low-to-High Cable Fly',
    'Decline_Push-Up': 'Decline Push-up',
    Bent_Over_Barbell_Row: 'Barbell Bent-Over Row',
    Seated_Cable_Rows: 'Seated Cable Row',
    Leverage_Iso_Row: 'Chest-Supported Machine Row',
    'T-Bar_Row_with_Handle': 'T-Bar Row',
    Inverted_Row: 'Inverted Row',
    Pullups: 'Pull-up',
    'Chin-Up': 'Chin-up',
    'Wide-Grip_Lat_Pulldown': 'Wide-Grip Lat Pulldown',
    'V-Bar_Pulldown': 'Close-Grip Lat Pulldown',
    'Straight-Arm_Pulldown': 'Straight-Arm Cable Pulldown',
    'Straight-Arm_Dumbbell_Pullover': 'Dumbbell Pullover',
    One_Arm_Lat_Pulldown: 'Single-Arm Cable Lat Pulldown',
    Barbell_Shrug: 'Barbell Shrug',
    Dumbbell_Shrug: 'Dumbbell Shrug',
    Face_Pull: 'Cable Face Pull',
    Reverse_Machine_Flyes: 'Reverse Pec Deck Machine',
    Band_Pull_Apart: 'Resistance Band Pull-Apart',
    Cable_Rear_Delt_Fly: 'Cross-Cable Rear Delt Fly',
    Standing_Military_Press: 'Barbell Overhead Press',
    Arnold_Dumbbell_Press: 'Arnold Dumbbell Press',
    Smith_Machine_Overhead_Shoulder_Press: 'Smith Machine Shoulder Press',
    Machine_Shoulder_Military_Press: 'Machine Shoulder Press',
    Front_Plate_Raise: 'Plate Front Raise',
    Side_Lateral_Raise: 'Dumbbell Lateral Raise',
    'Standing_Low-Pulley_Deltoid_Raise': 'Single-Arm Cable Lateral Raise',
    'Lateral_Raise_-_With_Bands': 'Resistance Band Lateral Raise',
    Barbell_Curl: 'Barbell Biceps Curl',
    'EZ-Bar_Curl': 'EZ-Bar Biceps Curl',
    Hammer_Curls: 'Dumbbell Hammer Curl',
    Incline_Dumbbell_Curl: 'Incline Dumbbell Curl',
    Preacher_Curl: 'EZ-Bar Preacher Curl',
    Concentration_Curls: 'Dumbbell Concentration Curl',
    Machine_Bicep_Curl: 'Machine Biceps Curl',
    Triceps_Pushdown: 'Cable Triceps Pushdown',
    Cable_Rope_Overhead_Triceps_Extension: 'Overhead Cable Triceps Extension',
    'EZ-Bar_Skullcrusher': 'EZ-Bar Skull Crusher',
    'Close-Grip_Barbell_Bench_Press': 'Close-Grip Barbell Bench Press',
    Standing_Dumbbell_Triceps_Extension: 'Overhead Dumbbell Triceps Extension',
    'Palms-Up_Barbell_Wrist_Curl_Over_A_Bench': 'Barbell Wrist Curl',
    Cable_Crunch: 'Kneeling Cable Crunch',
    Hanging_Leg_Raise: 'Hanging Leg Raise',
    Ab_Roller: 'Ab Wheel Rollout',
    Dead_Bug: 'Dead Bug',
    Ab_Crunch_Machine: 'Seated Machine Ab Crunch',
    Weighted_Crunches: 'Weighted Plate Crunch',
    Side_Bridge: 'Side Plank',
    Standing_Cable_Wood_Chop: 'Cable Woodchopper',
    Pallof_Press: 'Cable Pallof Press',
    Plate_Twist: 'Plate Russian Twist',
    Barbell_Hip_Thrust: 'Barbell Hip Thrust',
    'One-Legged_Cable_Kickback': 'Cable Glute Kickback',
    Butt_Lift_Bridge: 'Bodyweight Glute Bridge',
    Thigh_Abductor: 'Seated Hip Abduction Machine',
    Front_Barbell_Squat: 'Barbell Front Squat',
    Goblet_Squat: 'Kettlebell Goblet Squat',
    Leg_Press: '45-Degree Leg Press',
    Hack_Squat: 'Machine Hack Squat',
    Leg_Extensions: 'Seated Leg Extension',
    Split_Squat_with_Dumbbells: 'Dumbbell Bulgarian Split Squat',
    Smith_Machine_Squat: 'Smith Machine Squat',
    Trap_Bar_Deadlift: 'Trap Bar Deadlift',
    Romanian_Deadlift: 'Barbell Romanian Deadlift',
    Barbell_Deadlift: 'Conventional Barbell Deadlift',
    Lying_Leg_Curls: 'Lying Leg Curl Machine',
    Seated_Leg_Curl: 'Seated Leg Curl Machine',
    'Floor_Glute-Ham_Raise': 'Nordic Hamstring Curl',
    Standing_Calf_Raises: 'Standing Machine Calf Raise',
    Seated_Calf_Raise: 'Seated Machine Calf Raise',
    Smith_Machine_Calf_Raise: 'Smith Machine Calf Raise',
    Thigh_Adductor: 'Seated Hip Adduction Machine',
    Sumo_Deadlift: 'Sumo Barbell Deadlift',
    Plie_Dumbbell_Squat: 'Dumbbell Sumo Squat',
    Hyperextensions_Back_Extensions: '45-Degree Back Extension',
    Good_Morning: 'Barbell Good Morning',
    Superman: 'Superman Back Hold',
    Rowing_Stationary: 'Rowing Machine (Ergometer)',
    Bicycling_Stationary: 'Stationary Bike Cycling',
    Rope_Jumping: 'Jump Rope',
    Mountain_Climbers: 'Mountain Climbers',
    Bicycling: 'Outdoor Cycling',
    Sled_Push: 'Weighted Sled Push',
    Kneeling_Hip_Flexor: 'Kneeling Hip Flexor Stretch',
    Worlds_Greatest_Stretch: "World's Greatest Stretch",
    'Kettlebell_Turkish_Get-Up_Lunge_style': 'Kettlebell Turkish Get-Up',
    Power_Clean: 'Barbell Power Clean',
    Dumbbell_Step_Ups: 'Dumbbell Box Step-Up',
    Tricep_Dumbbell_Kickback: 'Dumbbell Triceps Kickback',
    High_Cable_Curls: 'High Cable Biceps Curl',
    Dumbbell_Floor_Press: 'Dumbbell Floor Press',
    Monster_Walk: 'Resistance Band Lateral Monster Walk',
    Pull_Through: 'Cable Pull-Through',
    Air_Bike: 'Bicycle Crunch',
    Kettlebell_Windmill: 'Kettlebell Windmill',
    Stairmaster: 'Stair Climber',
    Elliptical_Trainer: 'Elliptical Trainer',
    Front_Box_Jump: 'Box Jump',
    Weighted_Pull_Ups: 'Weighted Pull-up',
  }),
);

// Synonyms already covered by another entry in this source.
const duplicates = new Set([
  'Alternating_Hang_Clean',
  'Decline_Smith_Press',
  'Incline_Dumbbell_Bench_With_Palms_Facing_In',
  'Leg-Up_Hamstring_Stretch',
  'Neck_Press',
  'Parallel_Bar_Dip',
  'Push-Ups_With_Feet_Elevated',
  'Rope_Crunch',
  'Seated_Dumbbell_Press',
  'Seated_Leg_Tucks',
  'Suspended_Row',
  'Triceps_Overhead_Extension_with_Rope',
]);

// The original snapshot has no text for these four illustrated movements.
const missingDescriptions = {
  Iron_Cross:
    'Bring the dumbbells together in front of you as you squat. Stand up and open your arms out to the sides at shoulder height.',
  'One-Arm_Kettlebell_Swings':
    'Hold the kettlebell in one hand. Hinge at the hips to swing it between your legs, then extend your hips to swing it forward. Repeat on the other side.',
  Push_Press:
    'Start with the bar at shoulder level. Bend your knees slightly, then straighten your legs and press the bar overhead. Lower it back to your shoulders.',
  Side_Jackknife:
    'Lie on your side. Lift your upper leg and bring your torso toward it, then lower both with control. Repeat on the other side.',
};

const muscleMap = {
  abdominals: 'abs',
  'middle back': 'back',
  'lower back': 'lower_back',
};

function muscle(value, name) {
  if (value === 'shoulders') {
    if (
      /rear|reverse fly|reverse machine|face pull|external rotation|reverse.*delt/i.test(
        name,
      )
    )
      return 'rear_delts';
    if (
      /lateral|side raise|upright row|scaption|iron cross|power partial/i.test(
        name,
      )
    )
      return 'side_delts';
    return 'front_delts';
  }
  if (
    value === 'abdominals' &&
    /side bend|wood chop|cross.body|oblique|pallof|side bridge|side jackknife|russian twist|windmill|cable lift|plate twist|landmine 180|torso rotation|barbell twist|heel touch|air bike/i.test(
      name,
    )
  )
    return 'obliques';
  if (value === 'chest' && /incline/i.test(name) && !/push-up/i.test(name))
    return 'upper_chest';
  return muscleMap[value] ?? value;
}

const equipmentMap = {
  'body only': 'bodyweight',
  'foam roll': 'foam_roller',
  bands: 'resistance_band',
  'medicine ball': 'medicine_ball',
  'exercise ball': 'exercise_ball',
  'e-z curl bar': 'ez_bar',
  kettlebells: 'kettlebell',
};

function equipment({ name, equipment }) {
  if (/smith/i.test(name) || name === 'Chair Squat') return 'smith_machine';
  if (/EZ[ -]Bar/i.test(name)) return 'ez_bar';
  if (/^Trap Bar/.test(name)) return 'trap_bar';
  if (/^Band Assisted Pull-Up|^Seated Band/.test(name))
    return 'resistance_band';
  if (
    /plate neck|^plate |^reverse plate|olympic plate|^car drivers/i.test(name)
  )
    return 'plate';
  if (
    /^Bodyweight Flyes|^Chair Squat|^Standing Elevated Quad Stretch/.test(name)
  )
    return 'bodyweight';
  if (/SMR/.test(name) && /Anterior Tibialis|Neck/.test(name))
    return 'foam_roller';
  if (
    /^Sled |^Prowler Sprint|^Backward Drag|^Forward Drag|Sled Drags/.test(name)
  )
    return 'sled';
  if (/^Suspended |^Inverted Row with Straps/.test(name)) return 'suspension';
  return equipmentMap[equipment] ?? equipment ?? 'bodyweight';
}

function trackingType({ name, category }, gear) {
  if (
    category === 'stretching' ||
    /isometric|stomach vacuum|one handed hang|balance board|battling ropes|jumping jacks/i.test(
      name,
    )
  )
    return 'DURATION';
  if (/^Plate Pinch|^Crucifix/.test(name)) return 'WEIGHT_DURATION';
  if (
    /sprint|treadmill|skating|recumbent bike|step mill|trail running|sled drag|sled overhead backward|backward drag|^farmer's walk|yoke walk|rickshaw carry|conan's wheel/i.test(
      name,
    )
  )
    return 'DISTANCE_DURATION';
  if (category === 'cardio') return 'DURATION';
  if (/^Band Assisted Pull-Up/.test(name)) return 'ASSISTED_BODYWEIGHT';
  if (/^Weighted Ball /.test(name)) return 'WEIGHT_REPS';
  if (['bodyweight', 'suspension', 'exercise_ball'].includes(gear))
    return 'BODYWEIGHT_REPS';
  if (
    /^Glute Ham Raise|^Calf Raise On A Dumbbell|^Platform Hamstring Slides/.test(
      name,
    )
  )
    return 'BODYWEIGHT_REPS';
  if (
    gear === 'other' &&
    /pull.up|chin|dip|muscle up|push.up|knee|jump|hop|step|skip|shuffle|rope climb|tuck|bodyweight|leg.raise|london bridges|squat|wipers|glute.ham/i.test(
      name,
    ) &&
    !/weighted|^donkey calf/i.test(name)
  )
    return 'BODYWEIGHT_REPS';
  if (
    gear === 'other' &&
    category === 'plyometrics' &&
    !/bag|ball|hammer/i.test(name)
  )
    return 'BODYWEIGHT_REPS';
  return 'WEIGHT_REPS';
}

const additions = [];
const photoIds = {};
for (const exercise of input) {
  const { name, id, images, primaryMuscles, secondaryMuscles } = exercise;
  if (images.length !== 2 || duplicates.has(id)) continue;
  if (images.some((path, i) => path !== id + '/' + i + '.jpg'))
    throw Error('Unexpected image paths for ' + id);
  const canonical = existing.get(id) ?? name;
  if (Object.hasOwn(photoIds, canonical))
    throw Error('Duplicate photo key ' + canonical);
  photoIds[canonical] = id;
  if (existing.has(id)) continue;
  const [primaryMuscle, ...secondary] = new Set(
    [...primaryMuscles, ...secondaryMuscles].map((value) =>
      muscle(value, name),
    ),
  );
  const gear = equipment(exercise);
  const track = trackingType(exercise, gear);
  const instructions =
    exercise.instructions
      .map((s) => s.trim())
      .join('\n')
      .trim() || missingDescriptions[id];
  if (!instructions) throw Error('Missing instructions: ' + id);
  additions.push({
    id,
    name,
    primaryMuscle,
    secondaryMuscles: secondary,
    equipment: gear,
    trackingType: track,
    defaultRestSeconds: track === 'DURATION' ? 30 : 90,
    instructions,
  });
}
if (additions.length !== 742 || Object.keys(photoIds).length !== 861)
  throw Error('Unexpected catalogue coverage');
writeFileSync(
  'src/data/freeExercises.json',
  await format(JSON.stringify(additions), { parser: 'json' }),
);
writeFileSync(
  'src/data/exercisePhotoIds.ts',
  await format(
    '// Free Exercise DB (yuhonas, public domain) — generated by scripts/import-exercise-db.mjs.\n' +
      '// Keys are canonical GYMTRACK names, never translated or custom names.\n' +
      'export const exercisePhotoIds: Record<string,string> = ' +
      JSON.stringify(photoIds) +
      ';\n',
    { parser: 'typescript', singleQuote: true },
  ),
);
console.log(
  additions.length +
    ' additions, ' +
    Object.keys(photoIds).length +
    ' illustrated movements.',
);
