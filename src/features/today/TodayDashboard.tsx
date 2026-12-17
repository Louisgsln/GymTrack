import { TodayWorkoutHero, type TodayRunning } from './TodayWorkoutHero';
import { NutritionSummary } from '../../components/NutritionSummary';
import { BrandPhoto } from '../../components/BrandArt';
import { Icon } from '../../components/Icon';
import { SkeletonDashboard } from '../../components/Skeleton';
import { CircleAction, Group, MenuRow, Sheet } from '../../components/mobile';
import type { TrainingInterest } from '../../types/authSync';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import * as ReactNative from 'react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Card, Label } from '../../components/ui';
import { tToday, type TodayMessageKey } from '../../i18n/today';
import { tMineral } from '../../i18n/mineralCopy';
import { tIntegrations } from '../../i18n/integrations';
import { TodayWeightCard } from './TodayWeightCard';
import type { TodayWeightProgress } from './weightProgress';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { palettes } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';
import { panel } from '../../theme/surfaces';
import {
  activeHomeCardOrder,
  type ActiveHomeCardId,
  type HomeCardId,
} from '../../types/ecosystemPlatform';
import type { FastingProtocol } from '../../types/healthProgress';
import type { WeeklyTrainingStreakResult } from '../progress/overview';
import {
  buildContextualQuickActions,
  formatDurationMinutes,
  formatTodayDate,
  formatTodayNumber,
  type TodayDashboardSummary,
  type TodayDayType,
  type TodayQuickActionId,
} from './model';
import { QuickActionSheet } from './QuickActionSheet';

export interface TodayHomePreferences {
  cardOrder: HomeCardId[];
  hiddenCards: HomeCardId[];
  compactMode: boolean;
}

export interface TodayDashboardProps {
  summary?: TodayDashboardSummary | null;
  loading?: boolean;
  locale?: 'fr' | 'en';
  isOffline?: boolean;
  homePreferences?: TodayHomePreferences;
  onQuickAction?: (actionId: TodayQuickActionId) => void;
  onScanBarcode?: () => void;
  onResumeWorkout?: () => void;
  headerActions?: ReactNode;
  unreadCount?: number;
  onOpenNotifications?: () => void;
  startingWorkout?: boolean;
  onStartWorkout?: () => void;
  completedWorkoutTitle?: string;
  scheduledWorkout?: {
    programName: string;
    routineName: string;
    done: boolean;
  };
  running?: TodayRunning;
  interest?: TrainingInterest;
  trainingStreak?: WeeklyTrainingStreakResult;
  onOpenPrograms?: () => void;
  onOpenHistory?: () => void;
  onOpenRoutines?: () => void;
  onOpenDiary?: () => void;
  onLogFood?: () => void;
  onQuickAddWater?: (amountMl: number) => void;
  onOpenHydration?: () => void;
  onLogActivity?: () => void;
  onOpenFasting?: () => void;
  fastingCard?: ReactNode;
  onCompleteDay?: () => void;
  onReopenDay?: () => void;
  onViewProgress?: () => void;
  weightUnit?: 'kg' | 'lb';
  weightProgress?: TodayWeightProgress;
  onSaveWeight?: (weightKg: number, weighInDate: string) => Promise<void>;
}

const DAY_TYPE_LABEL_KEYS: Record<TodayDayType, TodayMessageKey> = {
  TRAINING: 'today.dayType.TRAINING',
  REST: 'today.dayType.REST',
  CUSTOM: 'today.dayType.CUSTOM',
};

const FASTING_PROTOCOL_KEYS: Record<FastingProtocol, TodayMessageKey> = {
  '16_8': 'today.fasting.protocol.16_8',
  '18_6': 'today.fasting.protocol.18_6',
  '14_10': 'today.fasting.protocol.14_10',
  '20_4': 'today.fasting.protocol.20_4',
  CUSTOM: 'today.fasting.protocol.CUSTOM',
};

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function round1(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function computeLiveFasting(
  fasting: TodayDashboardSummary['fasting'],
  nowMs: number,
): TodayDashboardSummary['fasting'] {
  if (!fasting.active || !fasting.startedAt || !fasting.targetEndAt) {
    return fasting;
  }
  const startMs = Date.parse(fasting.startedAt);
  const targetEndMs = Date.parse(fasting.targetEndAt);
  if (
    !Number.isFinite(startMs) ||
    !Number.isFinite(targetEndMs) ||
    targetEndMs <= startMs
  ) {
    return fasting;
  }
  const targetMinutes = round1((targetEndMs - startMs) / 60_000);
  const elapsedRawMinutes = Math.max(0, (nowMs - startMs) / 60_000);
  const elapsedMinutes = round1(elapsedRawMinutes);
  const remainingMinutes = round1(Math.max(0, targetMinutes - elapsedMinutes));
  const percent = round1(
    Math.min(100, Math.max(0, (elapsedRawMinutes / targetMinutes) * 100)),
  );
  return {
    ...fasting,
    elapsedMinutes,
    remainingMinutes,
    percent,
  };
}

/**
 * Unified Today Dashboard (§12) with contextual `+` quick-action sheet (§9).
 * Purely prop-driven / callback-injected with zero fabricated metrics.
 */
export function TodayDashboard({
  summary,
  loading = false,
  locale = 'fr',
  isOffline,
  homePreferences,
  onQuickAction,
  onScanBarcode,
  onResumeWorkout,
  headerActions,
  unreadCount = 0,
  onOpenNotifications,
  startingWorkout,
  onStartWorkout,
  completedWorkoutTitle,
  scheduledWorkout,
  running,
  interest = 'strength',
  trainingStreak,
  onOpenPrograms,
  onOpenHistory,
  onOpenRoutines,
  onOpenDiary,
  onLogFood,
  onQuickAddWater,
  onOpenHydration,
  onLogActivity,
  onOpenFasting,
  fastingCard,
  onCompleteDay,
  onReopenDay,
  onViewProgress,
  weightUnit = 'kg',
  weightProgress,
  onSaveWeight,
}: TodayDashboardProps) {
  const c = useTheme();
  const [foodTools, setFoodTools] = useState(false);
  const [fastingSheetOpen, setFastingSheetOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const fastingActive = Boolean(
    summary?.fasting.active &&
    summary.fasting.startedAt &&
    summary.fasting.targetEndAt,
  );
  const [fastingNowMs, setFastingNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!fastingActive) return;
    const interval = setInterval(() => {
      setFastingNowMs(Date.now());
    }, 30_000);
    let sub: { remove?: () => void } | null = null;
    try {
      const appState = ReactNative.AppState;
      if (typeof appState?.addEventListener === 'function') {
        sub = appState.addEventListener('change', (nextState) => {
          if (nextState === 'active') {
            setFastingNowMs(Date.now());
          }
        });
      }
    } catch {
      // AppState may be omitted from minimal test mocks of react-native.
    }
    return () => {
      clearInterval(interval);
      sub?.remove?.();
    };
  }, [fastingActive, summary?.fasting.startedAt, summary?.fasting.targetEndAt]);

  const liveFasting = useMemo(
    () =>
      summary
        ? computeLiveFasting(summary.fasting, fastingNowMs)
        : { active: false },
    [summary, fastingNowMs],
  );

  const quickActions = useMemo(
    () => (summary ? buildContextualQuickActions(summary, interest) : []),
    [summary, interest],
  );

  const formattedDate = useMemo(
    () => (summary ? formatTodayDate(summary.diaryDate, locale) : ''),
    [summary, locale],
  );

  const compact = Boolean(homePreferences?.compactMode);
  const visibleCardIds = useMemo(() => {
    const hidden = new Set(homePreferences?.hiddenCards);
    return activeHomeCardOrder(homePreferences?.cardOrder).filter(
      (id) => !hidden.has(id),
    );
  }, [homePreferences]);

  if (loading || !summary) {
    return (
      <SkeletonDashboard
        compact={compact}
        label={tMineral(locale, 'mineral.common.loading')}
        testID="today-dashboard-skeleton"
      />
    );
  }

  const showOfflineBanner = isOffline ?? summary.isOffline ?? false;

  const handleSelectQuickAction = (actionId: TodayQuickActionId) => {
    setSheetOpen(false);
    if (onQuickAction) {
      onQuickAction(actionId);
      return;
    }
    switch (actionId) {
      case 'RESUME_WORKOUT':
        onResumeWorkout?.();
        break;
      case 'START_WORKOUT':
        onStartWorkout?.();
        break;
      case 'LOG_FOOD':
        onLogFood?.();
        break;
      case 'QUICK_ADD':
        onOpenDiary?.();
        break;
      case 'LOG_WATER':
        onOpenHydration?.();
        break;
      case 'LOG_WEIGHT':
        onViewProgress?.();
        break;
      case 'LOG_ACTIVITY':
        onLogActivity?.();
        break;
      case 'COMPLETE_DAY':
        onCompleteDay?.();
        break;
      case 'REOPEN_DAY':
        onReopenDay?.();
        break;
    }
  };

  const { nutrition, water, activity } = summary;
  const fasting = liveFasting;

  const waterFillPercent =
    water.percent !== undefined ? clampPercent(water.percent) : undefined;

  const planned = summary.activeWorkout ? undefined : scheduledWorkout;
  const showHistory =
    !!planned?.done ||
    (!summary.activeWorkout && !planned && !!completedWorkoutTitle);
  const trainingLink = planned ? onOpenPrograms : onOpenRoutines;
  const trainingLinkLabel =
    planned?.programName ?? tToday(locale, 'today.training.routinesCta');
  const runToday = interest !== 'strength' && running?.run;
  const restDay =
    !runToday &&
    (interest === 'running' ||
      (!planned &&
        !summary.activeWorkout &&
        !showHistory &&
        !summary.workoutsCompletedToday));
  const effectiveDayType: TodayDayType =
    interest === 'running' && !runToday && nutrition.dayType === 'TRAINING'
      ? 'REST'
      : runToday && nutrition.dayType === 'REST'
        ? 'TRAINING'
        : nutrition.caloriesGoal !== undefined
          ? nutrition.dayType
          : scheduledWorkout
            ? 'TRAINING'
            : nutrition.dayType;
  const streakCount =
    trainingStreak?.currentWeeks ?? summary.streaks.trainingCurrent;
  // Re-evaluate the default when the day, sports or sessions change.
  const runFirst =
    !!runToday &&
    !summary.activeWorkout &&
    (!planned || (planned.done && !runToday.done));
  const strengthAction = tToday(
    locale,
    summary.activeWorkout
      ? 'today.training.resumeShort'
      : showHistory
        ? 'today.training.history'
        : 'today.training.startShort',
  );
  const trainingCard = (
    <TodayWorkoutHero
      key={JSON.stringify([
        summary.diaryDate,
        interest,
        summary.activeWorkout?.id,
        planned?.routineName,
        planned?.done,
        completedWorkoutTitle,
        running?.run?.id,
        running?.run?.done,
      ])}
      locale={locale}
      interest={interest}
      restDay={restDay}
      running={running}
      runFirst={runFirst}
      strength={{
        streak:
          streakCount > 0
            ? {
                count: streakCount,
                label: tToday(
                  locale,
                  trainingStreak ? 'today.streak.weeks' : 'today.streak.days',
                  { count: streakCount },
                ),
              }
            : undefined,
        eyebrow: tToday(
          locale,
          summary.activeWorkout
            ? 'today.training.activeBadge'
            : showHistory
              ? 'today.training.done'
              : planned
                ? 'today.training.scheduled'
                : 'today.training.title',
        ),
        title:
          summary.activeWorkout?.title ??
          planned?.routineName ??
          completedWorkoutTitle ??
          tToday(locale, 'today.training.free'),
        link: trainingLink || planned ? trainingLinkLabel : '',
        linkLabel: planned
          ? [tToday(locale, 'today.training.plan'), trainingLinkLabel].join(
              ' · ',
            )
          : trainingLinkLabel,
        linkId: planned ? 'today-training-program' : 'today-training-routines',
        onLink: trainingLink,
        busy: startingWorkout,
        done: showHistory,
        action: strengthAction,
        actionLabel: tToday(
          locale,
          summary.activeWorkout
            ? 'today.training.resumeCta'
            : showHistory
              ? 'today.training.history'
              : 'today.training.startCta',
        ),
        onAction: () =>
          summary.activeWorkout
            ? onResumeWorkout?.()
            : showHistory
              ? onOpenHistory?.()
              : onStartWorkout?.(),
      }}
    >
      {!planned &&
        (summary.activeWorkout ||
          summary.workoutsCompletedToday > 1 ||
          (!showHistory && summary.workoutsCompletedToday === 1)) && (
          <Text
            style={[
              styles.captionText,
              { color: palettes.dark.text, fontWeight: '600' },
            ]}
          >
            {summary.activeWorkout
              ? tToday(locale, 'today.training.activeProgress', {
                  exercises: summary.activeWorkout.exerciseCount,
                  sets: summary.activeWorkout.completedSets,
                })
              : tToday(locale, 'today.training.completedCount', {
                  count: summary.workoutsCompletedToday,
                })}
          </Text>
        )}
    </TodayWorkoutHero>
  );

  const nutritionCard =
    nutrition.entryCount === 0 && nutrition.caloriesGoal === undefined ? (
      <Group>
        <MenuRow
          icon="utensils"
          label={tToday(locale, 'today.nutrition.title')}
          detail={tToday(locale, 'today.nutrition.logFood')}
          onPress={() => onLogFood?.()}
        />
      </Group>
    ) : (
      // Extend the touch area while keeping the title and options independently
      // accessible, along with the individual nutrition values.
      <Pressable
        testID="today-nutrition-card"
        accessible={false}
        focusable={false}
        disabled={!onOpenDiary}
        onPress={onOpenDiary}
        style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
      >
        <Card>
          <NutritionSummary
            locale={locale}
            {...nutrition}
            emptyArtwork={<BrandPhoto scene="nutrition" width={76} />}
            heading={
              <View style={styles.nutritionHeading}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tToday(
                    locale,
                    'today.nutrition.openDiary',
                  )}
                  onPress={onOpenDiary}
                  disabled={!onOpenDiary}
                  style={({ pressed }) => [
                    styles.openDiary,
                    { opacity: pressed ? 0.65 : 1 },
                  ]}
                >
                  <Icon name="utensils" color={c.accent} size={22} />
                  <Text style={[styles.nutritionTitle, { color: c.text }]}>
                    {tToday(locale, 'today.nutrition.title')}
                  </Text>
                  <Icon name="chevron-right" color={c.muted} size={18} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tMineral(
                    locale,
                    'mineral.today.nutritionOptions',
                  )}
                  onPress={() => setFoodTools(true)}
                  style={({ pressed }) => [
                    styles.nutritionOptions,
                    { backgroundColor: pressed ? c.soft : 'transparent' },
                  ]}
                >
                  <Icon name="ellipsis" color={c.muted} size={20} />
                </Pressable>
              </View>
            }
          />
          {nutrition.entryCount === 0 ? (
            <Text style={[styles.captionText, { color: c.muted }]}>
              {tToday(locale, 'today.nutrition.emptyState')}
            </Text>
          ) : null}
        </Card>
      </Pressable>
    );

  const waterTotal = formatTodayNumber(water.totalMl);
  const waterDetail =
    water.goalMl !== undefined && water.percent !== undefined
      ? tToday(locale, 'today.hydration.progress', {
          total: '',
          goal: formatTodayNumber(water.goalMl),
          percent: water.percent,
        })
      : tToday(locale, 'today.hydration.totalOnly', { total: '' });

  const hydrationCard = (
    <View style={[styles.tile, panel(c)]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tToday(locale, 'today.hydration.title')}
        accessibilityValue={{ text: waterTotal + waterDetail }}
        onPress={onOpenHydration}
        disabled={!onOpenHydration}
        style={({ pressed }) => [
          styles.tileSummary,
          { opacity: pressed ? 0.65 : 1 },
        ]}
      >
        <View style={styles.tileHeading}>
          <Icon name="droplets" color={c.accent} size={20} />
          <Text style={[styles.tileLabel, { color: c.text }]}>
            {tToday(locale, 'today.hydration.title')}
          </Text>
        </View>
        <Text style={[styles.captionText, { color: c.muted }]}>
          <Text style={[styles.tileValue, { color: c.text }]}>
            {waterTotal}
          </Text>
          {waterDetail.replace(' %', '\u00a0%')}
        </Text>
        {waterFillPercent !== undefined ? (
          <View style={[styles.progressTrack, { backgroundColor: c.border }]}>
            <View
              style={[
                styles.progressFill,
                { backgroundColor: c.accent, width: `${waterFillPercent}%` },
              ]}
            />
          </View>
        ) : null}
      </Pressable>
      <View style={styles.waterActions}>
        {([250, 500] as const).map((amount) => {
          const label = tToday(
            locale,
            amount === 250
              ? 'today.hydration.add250'
              : 'today.hydration.add500',
          );
          return (
            <Pressable
              key={amount}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => onQuickAddWater?.(amount)}
              style={({ pressed }) => [
                styles.waterButton,
                { backgroundColor: c.soft, opacity: pressed ? 0.65 : 1 },
              ]}
            >
              <Text style={[styles.waterLabel, { color: c.accent }]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const stepSource = activity.phoneSource
    ? tIntegrations(locale, `integrations.provider.${activity.phoneSource}`)
    : activity.usesGarmin
      ? 'Garmin'
      : undefined;
  const hasSteps = activity.steps > 0 || !!stepSource;
  const hasActivity = hasSteps || activity.activityCount > 0;
  const activityCard = (
    <View style={[styles.tile, panel(c)]}>
      <View style={styles.tileSummary}>
        <View style={styles.tileHeading}>
          <Icon name="footprints" color={c.accent} size={20} />
          <Text style={[styles.tileLabel, { color: c.text }]}>
            {tToday(locale, 'today.activity.title')}
          </Text>
        </View>
        {hasSteps ? (
          <Text style={[styles.captionText, { color: c.muted }]}>
            <Text style={[styles.tileValue, { color: c.text }]}>
              {formatTodayNumber(activity.steps)}
            </Text>
            {tToday(locale, 'today.activity.steps', { steps: '' })}
          </Text>
        ) : hasActivity ? (
          <Text style={[styles.captionText, { color: c.muted }]}>
            {tToday(locale, 'today.activity.noSteps')}
          </Text>
        ) : null}
        {stepSource && (
          <Text
            style={[styles.captionText, { color: c.accent, fontWeight: '600' }]}
          >
            {stepSource}
          </Text>
        )}
        {hasActivity &&
        (!stepSource ||
          activity.activityCount > 0 ||
          activity.deduplicatedExerciseCalories > 0) ? (
          <Text style={[styles.captionText, { color: c.muted }]}>
            {activity.activityCount > 0
              ? tToday(locale, 'today.activity.activityCount', {
                  count: activity.activityCount,
                }) + ' · '
              : null}
            {tToday(locale, 'today.activity.exerciseCalories', {
              calories: formatTodayNumber(
                activity.deduplicatedExerciseCalories,
              ),
            })}
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tToday(locale, 'today.activity.logActivity')}
        onPress={() => onLogActivity?.()}
        style={({ pressed }) => [
          styles.logActivity,
          { backgroundColor: c.soft, opacity: pressed ? 0.65 : 1 },
        ]}
      >
        <Icon name="plus" color={c.accent} size={18} />
        <Text style={[styles.waterLabel, { color: c.accent, flexShrink: 1 }]}>
          {tToday(locale, 'today.activity.logActivity')}
        </Text>
      </Pressable>
    </View>
  );
  const fastingBody = fasting.active ? (
    <View
      style={[
        styles.fastingBox,
        compact && styles.compactBox,
        { backgroundColor: c.raised, borderColor: c.border },
      ]}
    >
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionValue, { color: c.text }]}>
          {tToday(locale, 'today.fasting.title')}
        </Text>
        {fasting.protocol ? (
          <Text style={[styles.captionText, { color: c.accent }]}>
            {tToday(locale, 'today.fasting.protocol', {
              protocol: tToday(locale, FASTING_PROTOCOL_KEYS[fasting.protocol]),
            })}
          </Text>
        ) : null}
      </View>

      <View style={styles.sectionHeader}>
        {fasting.elapsedMinutes !== undefined ? (
          <Text style={[styles.captionText, { color: c.text }]}>
            {tToday(locale, 'today.fasting.elapsed', {
              duration: formatDurationMinutes(fasting.elapsedMinutes),
            })}
          </Text>
        ) : null}
        {fasting.remainingMinutes !== undefined ? (
          <Text style={[styles.captionText, { color: c.muted }]}>
            {tToday(locale, 'today.fasting.remaining', {
              duration: formatDurationMinutes(fasting.remainingMinutes),
            })}
          </Text>
        ) : null}
      </View>

      {fasting.percent !== undefined ? (
        <View style={styles.fastingProgressRow}>
          <View
            style={[
              styles.progressTrack,
              styles.flexGrow,
              { backgroundColor: c.surface },
            ]}
          >
            <View
              style={[
                styles.progressFill,
                {
                  backgroundColor: c.accent,
                  width: `${clampPercent(fasting.percent)}%`,
                },
              ]}
            />
          </View>
          <Text style={[styles.captionText, { color: c.text }]}>
            {tToday(locale, 'today.fasting.percent', {
              percent: clampPercent(fasting.percent),
            })}
          </Text>
        </View>
      ) : null}
    </View>
  ) : null;
  const fastingContent =
    fastingBody && (fastingCard || onOpenFasting) ? (
      <Pressable
        testID="today-fasting-open"
        accessibilityRole="button"
        accessibilityLabel={tToday(locale, 'today.fasting.title')}
        onPress={() => {
          if (fastingCard) {
            setFastingSheetOpen(true);
          } else {
            onOpenFasting?.();
          }
        }}
        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
      >
        {fastingBody}
      </Pressable>
    ) : (
      fastingBody
    );

  const progressCard = (
    <TodayWeightCard
      locale={locale}
      unit={weightUnit}
      diaryDate={summary.diaryDate}
      progress={
        weightProgress ?? { latestKg: summary.latestWeightKg, points: [] }
      }
      onOpen={onViewProgress}
      onSave={onSaveWeight}
      onAdd={onQuickAction ? () => onQuickAction('LOG_WEIGHT') : undefined}
    />
  );

  const cardNodes: Record<ActiveHomeCardId, ReactNode> = {
    TRAINING: trainingCard,
    NUTRITION: nutritionCard,
    HYDRATION: hydrationCard,
    ACTIVITY: activityCard,
    FASTING: fastingContent ? <Card>{fastingContent}</Card> : null,
    PROGRESS: progressCard,
  };
  // Only pair adjacent tiles. Respect custom order and individually hidden cards.
  const cards = visibleCardIds.filter((id) => cardNodes[id]);
  const renderCard = (id: ActiveHomeCardId, paired = false) => (
    <View
      key={id}
      testID={`today-card-${id}`}
      style={paired ? styles.stripHalf : undefined}
    >
      {cardNodes[id]}
    </View>
  );
  const orderedCards: ReactNode[] = [];
  for (let i = 0; i < cards.length; i++) {
    const current = cards[i]!;
    const next = cards[i + 1];
    if (
      (current === 'HYDRATION' && next === 'ACTIVITY') ||
      (current === 'ACTIVITY' && next === 'HYDRATION')
    ) {
      orderedCards.push(
        <View
          key="daily-metrics"
          style={[styles.stripRow, compact && styles.compactGap]}
        >
          {renderCard(current, true)}
          {renderCard(next, true)}
        </View>,
      );
      i++;
    } else {
      orderedCards.push(renderCard(current));
    }
  }

  return (
    <View
      testID="today-dashboard-root"
      style={[styles.container, compact && styles.containerCompact]}
    >
      <View style={styles.header}>
        <View>
          <View style={styles.headerTopRow}>
            <Text
              testID="today-screen"
              accessibilityRole="header"
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[styles.title, { color: c.text }]}
            >
              {tToday(locale, 'today.title')}
            </Text>
            <View style={styles.headerActions}>
              {headerActions}
              {onOpenNotifications ? (
                <View style={styles.notificationActionWrap}>
                  <CircleAction
                    testID="today-notifications-action"
                    icon="bell"
                    label={
                      unreadCount > 0
                        ? tToday(locale, 'today.header.notificationsUnread', {
                            count: unreadCount,
                          })
                        : tToday(locale, 'today.header.notifications')
                    }
                    onPress={onOpenNotifications}
                  />
                  {unreadCount > 0 ? (
                    <View
                      testID="today-notifications-unread-badge"
                      pointerEvents="none"
                      style={[
                        styles.unreadBadge,
                        { backgroundColor: c.danger },
                      ]}
                    >
                      <Text
                        style={[
                          styles.unreadBadgeText,
                          { color: c.accentText },
                        ]}
                      >
                        {unreadCount > 99 ? '99+' : String(unreadCount)}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
              <CircleAction
                icon="plus"
                primary
                label={tToday(locale, 'today.quickAddButton')}
                onPress={() => setSheetOpen(true)}
              />
            </View>
          </View>
          <Text style={[styles.date, { color: c.muted }]}>
            {formattedDate}
            {(scheduledWorkout ||
              runToday ||
              nutrition.caloriesGoal !== undefined) && (
              <>
                {'  ·  '}
                <Text testID="today-day-type" style={styles.dayType}>
                  {tToday(locale, DAY_TYPE_LABEL_KEYS[effectiveDayType])}
                </Text>
              </>
            )}
          </Text>
        </View>
        {summary.dayCompleted && (
          <Label muted>{tToday(locale, 'today.status.completed')}</Label>
        )}
        {showOfflineBanner ? (
          <View
            style={[
              styles.offlineBanner,
              { backgroundColor: c.raised, borderColor: c.border },
            ]}
          >
            <Text style={[styles.captionText, { color: c.muted }]}>
              {tToday(locale, 'today.offlineBanner')}
            </Text>
          </View>
        ) : null}
      </View>
      {orderedCards}
      <Sheet
        title={tMineral(locale, 'mineral.today.nutritionOptions')}
        visible={foodTools}
        onClose={() => setFoodTools(false)}
      >
        <Label muted>
          {tToday(locale, 'today.nutrition.entriesCount', {
            count: nutrition.entryCount,
          })}
        </Label>
        <Group>
          <MenuRow
            icon="utensils"
            label={tToday(locale, 'today.nutrition.logFood')}
            onPress={() => {
              setFoodTools(false);
              onLogFood?.();
            }}
          />
        </Group>
      </Sheet>
      {fastingCard ? (
        <Sheet
          title={tToday(locale, 'today.fasting.title')}
          visible={fastingSheetOpen && fasting.active}
          onClose={() => setFastingSheetOpen(false)}
        >
          {fastingCard}
        </Sheet>
      ) : null}
      <QuickActionSheet
        visible={sheetOpen}
        actions={quickActions}
        locale={locale}
        onSelectAction={handleSelectQuickAction}
        onScanBarcode={onScanBarcode}
        onClose={() => setSheetOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
  },
  containerCompact: {
    gap: spacing.sm,
  },
  compactBox: {
    padding: spacing.sm,
    gap: spacing.xs,
  },
  compactGap: {
    gap: spacing.xs,
  },
  notificationActionWrap: {
    position: 'relative',
  },
  unreadBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  header: {
    gap: spacing.md,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    flex: 1,
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: -1.6,
    fontWeight: '800',
  },
  date: {
    marginTop: spacing.xs,
    fontSize: typography.caption,
    lineHeight: 18,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  dayType: {
    fontWeight: '500',
  },
  nutritionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: -6,
  },
  openDiary: {
    flexDirection: 'row',
    flexShrink: 1,
    alignItems: 'center',
    minHeight: 44,
    gap: 5,
  },
  nutritionTitle: {
    fontWeight: '800',
    fontSize: 20,
    letterSpacing: -0.8,
    flexShrink: 1,
  },
  nutritionOptions: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  offlineBanner: {
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  sectionValue: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  captionText: {
    fontSize: typography.caption,
  },
  tile: {
    flexGrow: 1,
    padding: 13,
    gap: 10,
  },
  tileHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tileSummary: {
    flexGrow: 1,
    gap: spacing.sm,
  },
  tileLabel: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  tileValue: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.9,
  },
  waterActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  waterButton: {
    flexGrow: 1,
    flexBasis: 60,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    padding: 4,
  },
  waterLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: -0.15,
    textAlign: 'center',
  },
  logActivity: {
    minHeight: 44,
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 5,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  stripRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  stripHalf: {
    flexGrow: 1,
    flexBasis: 154,
  },
  fastingBox: {
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  fastingProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flexGrow: {
    flex: 1,
  },
});
