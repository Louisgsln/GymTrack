import {
  fastingProtocolSchema,
  type FastingLog,
  type FastingProtocol,
} from '../../types/healthProgress';
import { DomainError } from '../../utils/errors';

export interface FastingProtocolPreset {
  protocol: Exclude<FastingProtocol, 'CUSTOM'>;
  label: string;
  fastingHours: number;
  eatingHours: number;
}

export const FASTING_PROTOCOL_PRESETS: Record<
  Exclude<FastingProtocol, 'CUSTOM'>,
  FastingProtocolPreset
> = {
  '16_8': { protocol: '16_8', label: '16:8', fastingHours: 16, eatingHours: 8 },
  '18_6': { protocol: '18_6', label: '18:6', fastingHours: 18, eatingHours: 6 },
  '14_10': {
    protocol: '14_10',
    label: '14:10',
    fastingHours: 14,
    eatingHours: 10,
  },
  '20_4': { protocol: '20_4', label: '20:4', fastingHours: 20, eatingHours: 4 },
};

export const FASTING_PRESET_LIST: readonly FastingProtocolPreset[] = [
  FASTING_PROTOCOL_PRESETS['14_10'],
  FASTING_PROTOCOL_PRESETS['16_8'],
  FASTING_PROTOCOL_PRESETS['18_6'],
  FASTING_PROTOCOL_PRESETS['20_4'],
];

export interface FastingProgress {
  elapsedMinutes: number;
  remainingMinutes: number;
  targetMinutes: number;
  percent: number;
  isTargetReached: boolean;
  isMedicalAdvice: false;
}

function round1(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Resolve and validate fasting/eating window hours for a protocol (`16_8`, `18_6`, `14_10`, `20_4`, `CUSTOM`).
 * Throws `DomainError('INVALID_FASTING_PLAN')` on invalid hours or sum > 24.
 */
export function resolveFastingProtocolHours(
  protocol: FastingProtocol,
  fastingHours?: number,
  eatingHours?: number,
): { fastingHours: number; eatingHours: number } {
  const parsedProtocol = fastingProtocolSchema.safeParse(protocol);
  if (!parsedProtocol.success) {
    throw new DomainError('INVALID_FASTING_PLAN');
  }

  let resolvedFasting: number;
  let resolvedEating: number;

  if (parsedProtocol.data === 'CUSTOM') {
    if (
      typeof fastingHours !== 'number' ||
      !Number.isFinite(fastingHours) ||
      fastingHours < 1 ||
      fastingHours > 24
    ) {
      throw new DomainError('INVALID_FASTING_PLAN');
    }
    resolvedFasting = fastingHours;
    resolvedEating = eatingHours ?? Math.max(0, 24 - fastingHours);
  } else {
    const preset = FASTING_PROTOCOL_PRESETS[parsedProtocol.data];
    resolvedFasting = fastingHours ?? preset.fastingHours;
    resolvedEating = eatingHours ?? preset.eatingHours;
  }

  if (
    !Number.isFinite(resolvedFasting) ||
    !Number.isFinite(resolvedEating) ||
    resolvedFasting < 1 ||
    resolvedFasting > 24 ||
    resolvedEating < 0 ||
    resolvedEating > 23 ||
    resolvedFasting + resolvedEating > 24
  ) {
    throw new DomainError('INVALID_FASTING_PLAN');
  }

  return {
    fastingHours: resolvedFasting,
    eatingHours: resolvedEating,
  };
}

/**
 * Compute elapsed/remaining fasting timer progress (§102).
 * Strictly informational (`isMedicalAdvice: false`).
 */
export function computeFastingProgress(
  log: FastingLog,
  nowIso: string,
): FastingProgress {
  const startMs = Date.parse(log.startedAt);
  const targetEndMs = Date.parse(log.targetEndAt);
  const referenceIso =
    log.status === 'ACTIVE' ? nowIso : (log.endedAt ?? nowIso);
  const referenceMs = Date.parse(referenceIso);

  if (
    !Number.isFinite(startMs) ||
    !Number.isFinite(targetEndMs) ||
    !Number.isFinite(referenceMs) ||
    targetEndMs <= startMs
  ) {
    throw new DomainError('INVALID_FASTING_PLAN');
  }

  const targetMinutes = round1((targetEndMs - startMs) / 60_000);
  const elapsedRawMinutes = Math.max(0, (referenceMs - startMs) / 60_000);
  const elapsedMinutes = round1(elapsedRawMinutes);
  const remainingMinutes = round1(Math.max(0, targetMinutes - elapsedMinutes));
  const percent = round1(
    Math.min(100, Math.max(0, (elapsedRawMinutes / targetMinutes) * 100)),
  );
  const isTargetReached = elapsedRawMinutes >= targetMinutes;

  return {
    elapsedMinutes,
    remainingMinutes,
    targetMinutes,
    percent,
    isTargetReached,
    isMedicalAdvice: false,
  };
}

/** Format a duration in minutes as `Xh YYm` (e.g. `16h 00m`, `0h 45m`). */
export function formatFastingDuration(minutes: number): string {
  const safe =
    Number.isFinite(minutes) && minutes > 0 ? Math.floor(minutes) : 0;
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}
