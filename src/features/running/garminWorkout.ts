import {
  CrcCalculator,
  Encoder,
  Profile,
  Utils,
  type FileIdMesg,
  type WorkoutMesg,
  type WorkoutStepMesg,
} from '@garmin/fitsdk';
import {
  workoutSchema,
  type RunPlan,
  type RunTemplate,
  type RunWorkout,
} from './runPlan';

// Keep the occurrence identifier at the front even on watches that truncate names.
function workoutCode(id: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
  }
  return (hash >>> 0) % 36 ** 6;
}

export function garminWorkoutCode(item: RunPlan | RunTemplate): string {
  return workoutCode(item.id).toString(36).toUpperCase().padStart(6, '0');
}

export function garminWorkoutName(item: RunPlan | RunTemplate): string {
  let name = `Cime ${garminWorkoutCode(item)} `;
  const encoder = new TextEncoder();
  const title = item.title.replace(/[\p{Cc}\p{Cs}\s]+/gu, ' ').trim();
  // Leave one byte for the null terminator in a 32-byte display name.
  for (const char of title) {
    if (encoder.encode(name + char).length > 31) break;
    name += char;
  }
  return name.trimEnd();
}

function openStep(
  intensity: 'warmup' | 'recovery' | 'cooldown',
  seconds: number,
): WorkoutStepMesg {
  return {
    intensity,
    durationType: 'time',
    durationValue: seconds * 1000,
    targetType: 'open',
    targetValue: 0,
  };
}

function workoutSteps(run: RunWorkout) {
  const { target, pace, warmup, cooldown, repeats, recovery } = run;
  // FIT stores raw milliseconds or centimetres in the shared duration field.
  const work: WorkoutStepMesg = {
    intensity: 'active',
    durationType: 'seconds' in target ? 'time' : 'distance',
    durationValue:
      'seconds' in target
        ? target.seconds * 1000
        : Math.round(target.meters * 100),
    targetType: 'open',
    targetValue: 0,
  };
  if (!work.durationValue) throw new RangeError('Distance below FIT precision');
  if (pace !== undefined) {
    // Custom speed limits in mm/s, allowing five seconds per kilometre either side.
    const tolerance = Math.min(5, pace / 2);
    work.targetType = 'speed';
    work.customTargetValueLow = Math.round(1_000_000 / (pace + tolerance));
    work.customTargetValueHigh = Math.round(1_000_000 / (pace - tolerance));
    if (work.customTargetValueHigh >= 0xffffffff)
      throw new RangeError('Speed outside FIT range');
  }

  const steps: WorkoutStepMesg[] = [];
  if (warmup) steps.push(openStep('warmup', warmup));
  const firstWork = steps.length;
  steps.push(work);
  // With recovery, loop over N-1 pairs and finish with one effort on its own.
  const hasRecovery = repeats > 1 && recovery > 0;
  if (hasRecovery) steps.push(openStep('recovery', recovery));
  const cycles = hasRecovery ? repeats - 1 : repeats;
  if (cycles > 1) {
    steps.push({
      durationType: 'repeatUntilStepsCmplt',
      durationValue: firstWork,
      targetType: 'open',
      targetValue: cycles,
    });
  }
  if (hasRecovery) steps.push(work);
  if (cooldown) steps.push(openStep('cooldown', cooldown));
  return steps;
}

export function encodeGarminWorkout(
  item: RunPlan | RunTemplate,
  now = new Date(),
): Uint8Array {
  const steps = workoutSteps(workoutSchema.parse(item));
  const timeCreated = Math.floor(Utils.convertDateToDateTime(now));
  if (
    !Number.isFinite(timeCreated) ||
    timeCreated < 0x10000000 ||
    timeCreated >= 0xffffffff
  ) {
    throw new RangeError('Date outside FIT range');
  }
  const encoder = new Encoder();
  const file: FileIdMesg = {
    type: 'workout',
    manufacturer: 'development',
    product: 0,
    timeCreated,
    serialNumber: workoutCode(item.id) + 1,
  };
  const workout: WorkoutMesg = {
    sport: 'running',
    wktName: garminWorkoutName(item),
    numValidSteps: steps.length,
  };
  encoder.onMesg(Profile.MesgNum.FILE_ID!, file);
  encoder.onMesg(Profile.MesgNum.WORKOUT!, workout);
  steps.forEach((step, messageIndex) => {
    const indexed: WorkoutStepMesg = { ...step, messageIndex };
    encoder.onMesg(Profile.MesgNum.WORKOUT_STEP!, indexed);
  });
  const bytes = encoder.close();
  // JS SDK 21.223 writes 0x02 instead of the FIT 2.0 major/minor nibbles.
  if (bytes[1] === 0x02) {
    bytes[1] = 0x20;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (const offset of [12, bytes.length - 2]) {
      view.setUint16(
        offset,
        CrcCalculator.calculateCRC(bytes, 0, offset),
        true,
      );
    }
  }
  return bytes;
}
