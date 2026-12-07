import { DomainError } from '../utils/errors';

// ---------------------------------------------------------------------------
// Opt-In Leaderboards (§148)
// ---------------------------------------------------------------------------

export const leaderboardServiceMetrics = [
  'WORKOUT_COUNT',
  'TOTAL_VOLUME_KG',
  'LOGGING_STREAK',
  'BEST_E1RM_KG',
] as const;

export type LeaderboardServiceMetric =
  (typeof leaderboardServiceMetrics)[number];

export const leaderboardScopes = ['FRIENDS', 'GLOBAL'] as const;
export type LeaderboardScope = (typeof leaderboardScopes)[number];

export interface LeaderboardParticipant {
  userId: string;
  displayName: string;
  isFriend?: boolean;
  leaderboardOptIn: boolean;
  workoutCount: number;
  totalVolumeKg: number;
  loggingStreak: number;
  bestE1rmKg: number;
}

export interface BuildLeaderboardInput {
  metric: LeaderboardServiceMetric;
  scope: LeaderboardScope;
  viewerId: string;
  participants: readonly LeaderboardParticipant[];
  blockedIds?: readonly string[];
}

export interface LeaderboardRankedEntry {
  rank: number;
  userId: string;
  displayName: string;
  metric: LeaderboardServiceMetric;
  value: number;
  unit: string;
  isViewer: boolean;
  leaderboardOptIn: boolean;
}

export interface LeaderboardResult {
  metric: LeaderboardServiceMetric;
  scope: LeaderboardScope;
  viewerId: string;
  viewerRank: number | null;
  entries: LeaderboardRankedEntry[];
  excludedBlockedCount: number;
}

const METRIC_UNITS: Record<LeaderboardServiceMetric, string> = {
  WORKOUT_COUNT: 'workouts',
  TOTAL_VOLUME_KG: 'kg',
  LOGGING_STREAK: 'days',
  BEST_E1RM_KG: 'kg',
};

function sanitizeNonNegative(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.round(value * 100) / 100;
}

function getParticipantMetricValue(
  participant: LeaderboardParticipant,
  metric: LeaderboardServiceMetric,
): number {
  switch (metric) {
    case 'WORKOUT_COUNT':
      return sanitizeNonNegative(participant.workoutCount);
    case 'TOTAL_VOLUME_KG':
      return sanitizeNonNegative(participant.totalVolumeKg);
    case 'LOGGING_STREAK':
      return sanitizeNonNegative(participant.loggingStreak);
    case 'BEST_E1RM_KG':
      return sanitizeNonNegative(participant.bestE1rmKg);
  }
}

/**
 * Build a deterministic, privacy-respecting leaderboard (§148).
 *
 * Rules:
 * - Excludes all `blockedIds`.
 * - For `GLOBAL`, strictly includes ONLY participants with `leaderboardOptIn === true`.
 * - For `FRIENDS`, includes the viewer and non-blocked friends (`isFriend !== false`).
 * - Sorts deterministically (value desc, displayName asc, userId asc) with ranks `1, 2, 3...`.
 */
export function buildLeaderboard(
  input: BuildLeaderboardInput,
): LeaderboardResult {
  const blockedSet = new Set(input.blockedIds ?? []);
  let excludedBlockedCount = 0;

  const deduped = new Map<string, LeaderboardParticipant>();
  for (const participant of input.participants) {
    if (blockedSet.has(participant.userId)) {
      excludedBlockedCount += 1;
      continue;
    }
    if (!deduped.has(participant.userId)) {
      deduped.set(participant.userId, participant);
    }
  }

  const eligible: { participant: LeaderboardParticipant; value: number }[] = [];

  for (const participant of deduped.values()) {
    if (input.scope === 'GLOBAL') {
      if (participant.leaderboardOptIn !== true) {
        continue;
      }
    } else {
      const isViewer = participant.userId === input.viewerId;
      const isEligibleFriend = participant.isFriend !== false;
      if (!isViewer && !isEligibleFriend) {
        continue;
      }
    }

    eligible.push({
      participant,
      value: getParticipantMetricValue(participant, input.metric),
    });
  }

  eligible.sort((a, b) => {
    if (b.value !== a.value) {
      return b.value - a.value;
    }
    const nameCmp = a.participant.displayName.localeCompare(
      b.participant.displayName,
      'en',
      { sensitivity: 'base' },
    );
    if (nameCmp !== 0) {
      return nameCmp;
    }
    return a.participant.userId.localeCompare(b.participant.userId);
  });

  const unit = METRIC_UNITS[input.metric];
  const entries: LeaderboardRankedEntry[] = eligible.map((item, index) => ({
    rank: index + 1,
    userId: item.participant.userId,
    displayName: item.participant.displayName,
    metric: input.metric,
    value: item.value,
    unit,
    isViewer: item.participant.userId === input.viewerId,
    leaderboardOptIn: item.participant.leaderboardOptIn === true,
  }));

  const viewerEntry = entries.find((entry) => entry.isViewer);

  return {
    metric: input.metric,
    scope: input.scope,
    viewerId: input.viewerId,
    viewerRank: viewerEntry ? viewerEntry.rank : null,
    entries,
    excludedBlockedCount,
  };
}

// ---------------------------------------------------------------------------
// Privacy-Safe User-to-User Comparison (§149)
// ---------------------------------------------------------------------------

export interface ComparisonUserMetrics {
  userId: string;
  displayName: string;
  comparisonOptIn: boolean;
  workoutsLast30Days: number;
  weeklyVolumeKg: number;
  prCount: number;
  consistencyStreakDays: number;
}

export interface BuildUserComparisonInput {
  viewer: ComparisonUserMetrics;
  peer: ComparisonUserMetrics;
  blockedIds?: readonly string[];
}

export interface SafeComparisonProfile {
  userId: string;
  displayName: string;
  workoutsLast30Days: number;
  weeklyVolumeKg: number;
  prCount: number;
  consistencyStreakDays: number;
}

export type ComparisonMetricKey =
  'workoutsLast30Days' | 'weeklyVolumeKg' | 'prCount' | 'consistencyStreakDays';

export interface ComparisonMetricRow {
  key: ComparisonMetricKey;
  unit: 'workouts' | 'kg' | 'prs' | 'days';
  viewerValue: number;
  peerValue: number;
  delta: number;
}

export interface SafeUserComparisonResult {
  viewer: SafeComparisonProfile;
  peer: SafeComparisonProfile;
  metrics: ComparisonMetricRow[];
  excludedSensitiveFields: readonly [
    'bodyWeight',
    'calories',
    'foodDiary',
    'medication',
  ];
}

function projectSafeComparisonProfile(
  user: ComparisonUserMetrics,
): SafeComparisonProfile {
  // Strict allowlist projection — NEVER passes through body weight, calories, food diary, or medication.
  return {
    userId: user.userId,
    displayName: user.displayName,
    workoutsLast30Days: sanitizeNonNegative(user.workoutsLast30Days),
    weeklyVolumeKg: sanitizeNonNegative(user.weeklyVolumeKg),
    prCount: sanitizeNonNegative(user.prCount),
    consistencyStreakDays: sanitizeNonNegative(user.consistencyStreakDays),
  };
}

/**
 * Build a privacy-safe side-by-side training & consistency comparison (§149).
 *
 * Rules:
 * - Throws `SELF_ACTION_NOT_ALLOWED` if comparing a user with themselves.
 * - Throws `USER_BLOCKED` if either user is in `blockedIds`.
 * - Throws `SOCIAL_PRIVACY_DENIED` if `peer.comparisonOptIn !== true`.
 * - Compares ONLY training & consistency metrics (workouts/30d, weekly volume, PR count, consistency streak).
 * - NEVER exposes body weight, calories, food diary, or medication.
 */
export function buildUserComparison(
  input: BuildUserComparisonInput,
): SafeUserComparisonResult {
  const { viewer, peer, blockedIds } = input;

  if (viewer.userId === peer.userId) {
    throw new DomainError('SELF_ACTION_NOT_ALLOWED');
  }

  const blockedSet = new Set(blockedIds ?? []);
  if (blockedSet.has(peer.userId) || blockedSet.has(viewer.userId)) {
    throw new DomainError('USER_BLOCKED');
  }

  if (peer.comparisonOptIn !== true) {
    throw new DomainError('SOCIAL_PRIVACY_DENIED');
  }

  const safeViewer = projectSafeComparisonProfile(viewer);
  const safePeer = projectSafeComparisonProfile(peer);

  const metrics: ComparisonMetricRow[] = [
    {
      key: 'workoutsLast30Days',
      unit: 'workouts',
      viewerValue: safeViewer.workoutsLast30Days,
      peerValue: safePeer.workoutsLast30Days,
      delta: roundDelta(
        safeViewer.workoutsLast30Days - safePeer.workoutsLast30Days,
      ),
    },
    {
      key: 'weeklyVolumeKg',
      unit: 'kg',
      viewerValue: safeViewer.weeklyVolumeKg,
      peerValue: safePeer.weeklyVolumeKg,
      delta: roundDelta(safeViewer.weeklyVolumeKg - safePeer.weeklyVolumeKg),
    },
    {
      key: 'prCount',
      unit: 'prs',
      viewerValue: safeViewer.prCount,
      peerValue: safePeer.prCount,
      delta: roundDelta(safeViewer.prCount - safePeer.prCount),
    },
    {
      key: 'consistencyStreakDays',
      unit: 'days',
      viewerValue: safeViewer.consistencyStreakDays,
      peerValue: safePeer.consistencyStreakDays,
      delta: roundDelta(
        safeViewer.consistencyStreakDays - safePeer.consistencyStreakDays,
      ),
    },
  ];

  return {
    viewer: safeViewer,
    peer: safePeer,
    metrics,
    excludedSensitiveFields: [
      'bodyWeight',
      'calories',
      'foodDiary',
      'medication',
    ],
  };
}

function roundDelta(value: number): number {
  return Math.round(value * 100) / 100;
}
