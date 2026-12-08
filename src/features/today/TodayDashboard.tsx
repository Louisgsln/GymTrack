import { WorkoutHero } from '../../components/WorkoutHero';
import { MetricRing } from '../../components/MetricRing';
import { Icon } from '../../components/Icon';
import { SkeletonDashboard, SkeletonLine } from '../../components/Skeleton';
import {
  CircleAction,
  Group,
  Heading,
  MenuRow,
  Sheet,
} from '../../components/mobile';
import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Label, Row } from '../../components/ui';
import { tToday, type TodayMessageKey } from '../../i18n/today';
import { tMineral } from '../../i18n/mineralCopy';
import { tUiPolish } from '../../i18n/uiPolish';
import type { FeatureDiscoveryTip } from '../../services/personalization';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { HOME_CARD_IDS, type HomeCardId } from '../../types/ecosystemPlatform';
import type { FastingProtocol } from '../../types/healthProgress';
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
  discoveryTips?: FeatureDiscoveryTip[];
  onDismissDiscoveryTip?: (tipId: string) => void;
  onQuickAction?: (actionId: TodayQuickActionId) => void;
  onScanBarcode?: () => void;
  onResumeWorkout?: () => void;
  headerActions?: ReactNode;
  unreadCount?: number;
  onOpenNotifications?: () => void;
  startingWorkout?: boolean;
  onStartWorkout?: () => void;
  onOpenRoutines?: () => void;
  onOpenDiary?: () => void;
  onLogFood?: () => void;
  onOpenGoalsAnalytics?: () => void;
  onQuickAddWater?: (amountMl: number) => void;
  onOpenHydration?: () => void;
  onLogActivity?: () => void;
  onCompleteDay?: () => void;
  onReopenDay?: () => void;
  onViewProgress?: () => void;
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
  discoveryTips,
  onDismissDiscoveryTip,
  onQuickAction,
  onScanBarcode,
  onResumeWorkout,
  headerActions,
  unreadCount = 0,
  onOpenNotifications,
  startingWorkout,
  onStartWorkout,
  onOpenRoutines,
  onOpenDiary,
  onLogFood,
  onOpenGoalsAnalytics,
  onQuickAddWater,
  onOpenHydration,
  onLogActivity,
  onCompleteDay,
  onReopenDay,
  onViewProgress,
}: TodayDashboardProps) {
  const c = useTheme();
  const [discoveryOpen, setDiscoveryOpen] = useState(false),
    [foodTools, setFoodTools] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const quickActions = useMemo(
    () => (summary ? buildContextualQuickActions(summary) : []),
    [summary],
  );

  const formattedDate = useMemo(
    () => (summary ? formatTodayDate(summary.diaryDate, locale) : ''),
    [summary, locale],
  );

  const compact = Boolean(homePreferences?.compactMode);
  const topDiscoveryTip =
    discoveryTips && discoveryTips.length > 0 ? discoveryTips[0] : null;

  const visibleCardIds = useMemo<HomeCardId[] | null>(() => {
    if (!homePreferences) return null;
    const hidden = new Set<HomeCardId>(homePreferences.hiddenCards);
    const ordered: HomeCardId[] = [];
    const seen = new Set<HomeCardId>();
    for (const id of homePreferences.cardOrder) {
      if (!seen.has(id)) {
        seen.add(id);
        ordered.push(id);
      }
    }
    for (const fallback of HOME_CARD_IDS) {
      if (!seen.has(fallback)) {
        seen.add(fallback);
        ordered.push(fallback);
      }
    }
    return ordered.filter((id) => !hidden.has(id));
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

  const { nutrition, water, activity, fasting, streaks } = summary;
  const caloriePercent =
    nutrition.caloriesGoal !== undefined && nutrition.caloriesGoal > 0
      ? clampPercent(
          (nutrition.caloriesConsumed / nutrition.caloriesGoal) * 100,
        )
      : undefined;

  const macros: readonly {
    key: 'protein' | 'carbs' | 'fat';
    labelKey: TodayMessageKey;
    consumed: number;
    goal?: number;
  }[] = [
    {
      key: 'protein',
      labelKey: 'today.nutrition.protein',
      consumed: nutrition.proteinG,
      goal: nutrition.proteinGoalG,
    },
    {
      key: 'carbs',
      labelKey: 'today.nutrition.carbs',
      consumed: nutrition.carbsG,
      goal: nutrition.carbsGoalG,
    },
    {
      key: 'fat',
      labelKey: 'today.nutrition.fat',
      consumed: nutrition.fatG,
      goal: nutrition.fatGoalG,
    },
  ];

  const streakItems: readonly {
    key: string;
    labelKey: TodayMessageKey;
    days: number;
  }[] = [
    {
      key: 'nutrition',
      labelKey: 'today.streaks.nutrition',
      days: streaks.nutritionCurrent,
    },
    {
      key: 'training',
      labelKey: 'today.streaks.training',
      days: streaks.trainingCurrent,
    },
    {
      key: 'water',
      labelKey: 'today.streaks.water',
      days: streaks.waterCurrent,
    },
    {
      key: 'completion',
      labelKey: 'today.streaks.completion',
      days: streaks.completionCurrent,
    },
  ];

  const waterFillPercent =
    water.percent !== undefined ? clampPercent(water.percent) : undefined;

  const trainingCard = (
    <WorkoutHero
      eyebrow={
        summary.activeWorkout
          ? tToday(locale, 'today.training.activeBadge')
          : undefined
      }
      title={
        summary.activeWorkout?.title ??
        tMineral(locale, 'mineral.today.defaultWorkoutTitle')
      }
    >
      {(summary.activeWorkout || summary.workoutsCompletedToday > 0) && (
        <Label muted>
          {summary.activeWorkout
            ? tToday(locale, 'today.training.activeProgress', {
                exercises: summary.activeWorkout.exerciseCount,
                sets: summary.activeWorkout.completedSets,
              })
            : tToday(locale, 'today.training.completedCount', {
                count: summary.workoutsCompletedToday,
              })}
        </Label>
      )}
      {startingWorkout ? (
        <SkeletonLine
          width="60%"
          height={12}
          tone="soft"
          testID="today-workout-starting-skeleton"
        />
      ) : null}
      <Row>
        <Button
          testID="today-training-action"
          disabled={startingWorkout}
          title={tToday(
            locale,
            summary.activeWorkout
              ? 'today.training.resumeCta'
              : 'today.training.startCta',
          )}
          onPress={() =>
            summary.activeWorkout ? onResumeWorkout?.() : onStartWorkout?.()
          }
        />
        {onOpenRoutines ? (
          <Button
            testID="today-training-routines"
            secondary
            title={tToday(locale, 'today.training.routinesCta')}
            onPress={onOpenRoutines}
          />
        ) : null}
      </Row>
    </WorkoutHero>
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
      <Card>
        <View style={styles.sectionHeader}>
          <Row>
            <Icon name="utensils" color={c.muted} size={18} />
            <Label large>{tToday(locale, 'today.nutrition.title')}</Label>
          </Row>
          <Text style={[styles.captionText, { color: c.muted }]}>
            {tToday(locale, 'today.nutrition.entriesCount', {
              count: nutrition.entryCount,
            })}
          </Text>
        </View>

        <View style={styles.sectionHeader}>
          <View style={{ flex: 1, minWidth: 138, gap: 3 }}>
            <Text
              style={{
                fontSize: compact ? 26 : 36,
                lineHeight: compact ? 34 : 44,
                fontWeight: '700',
                color: c.text,
              }}
            >
              {formatTodayNumber(
                Math.abs(
                  nutrition.caloriesRemaining ?? nutrition.caloriesConsumed,
                ),
                0,
              )}
            </Text>
            <Text style={[styles.captionText, { color: c.muted }]}>
              {nutrition.caloriesRemaining === undefined
                ? tToday(locale, 'today.nutrition.caloriesLabel')
                : tToday(
                    locale,
                    nutrition.caloriesRemaining >= 0
                      ? 'today.nutrition.remaining'
                      : 'today.nutrition.overGoal',
                    {
                      value: formatTodayNumber(
                        Math.abs(nutrition.caloriesRemaining),
                        0,
                      ),
                    },
                  )}
            </Text>
            <Text style={[styles.captionText, { color: c.muted }]}>
              {nutrition.caloriesGoal === undefined
                ? tToday(locale, 'today.nutrition.noGoal')
                : tToday(locale, 'today.nutrition.consumedOfGoal', {
                    consumed: formatTodayNumber(nutrition.caloriesConsumed, 0),
                    goal: formatTodayNumber(nutrition.caloriesGoal, 0),
                  })}
            </Text>
          </View>
          {caloriePercent !== undefined && (
            <MetricRing percent={caloriePercent} />
          )}
        </View>

        {nutrition.entryCount === 0 ? (
          <Text style={[styles.captionText, { color: c.muted }]}>
            {tToday(locale, 'today.nutrition.emptyState')}
          </Text>
        ) : null}

        <View style={[styles.macrosColumn, compact && styles.compactGap]}>
          {macros.map((macro) => {
            const fillPct =
              macro.goal !== undefined && macro.goal > 0
                ? clampPercent((macro.consumed / macro.goal) * 100)
                : undefined;

            return (
              <View key={macro.key} style={styles.macroRow}>
                <View style={styles.macroHeader}>
                  <Text style={[styles.macroLabel, { color: c.text }]}>
                    {tToday(locale, macro.labelKey)}
                  </Text>
                  <Text style={[styles.captionText, { color: c.muted }]}>
                    {macro.goal !== undefined
                      ? tToday(locale, 'today.nutrition.macroWithGoal', {
                          consumed: formatTodayNumber(macro.consumed, 1),
                          goal: formatTodayNumber(macro.goal, 0),
                        })
                      : tToday(locale, 'today.nutrition.macroOnly', {
                          consumed: formatTodayNumber(macro.consumed, 1),
                        })}
                  </Text>
                </View>
                {fillPct !== undefined ? (
                  <View
                    style={[
                      styles.progressTrack,
                      { backgroundColor: c.raised },
                    ]}
                  >
                    <View
                      style={[
                        styles.progressFill,
                        {
                          backgroundColor: c[macro.key],
                          width: `${fillPct}%`,
                        },
                      ]}
                    />
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>

        <View style={styles.sectionHeader}>
          <Button
            title={tToday(locale, 'today.nutrition.openDiary')}
            secondary
            onPress={() => onOpenDiary?.()}
          />
          <CircleAction
            icon="ellipsis"
            label={tMineral(locale, 'mineral.today.nutritionOptions')}
            onPress={() => setFoodTools(true)}
          />
        </View>
      </Card>
    );

  const hydrationCard = (
    <Card>
      <Row>
        <Icon name="droplets" color={c.accent} size={16} />
        <Label>{tToday(locale, 'today.hydration.title')}</Label>
      </Row>
      <Text style={[styles.sectionValue, { color: c.text }]}>
        {water.goalMl !== undefined && water.percent !== undefined
          ? tToday(locale, 'today.hydration.progress', {
              total: formatTodayNumber(water.totalMl, 0),
              goal: formatTodayNumber(water.goalMl, 0),
              percent: water.percent,
            })
          : tToday(locale, 'today.hydration.totalOnly', {
              total: formatTodayNumber(water.totalMl, 0),
            })}
      </Text>

      {waterFillPercent !== undefined ? (
        <View style={[styles.progressTrack, { backgroundColor: c.raised }]}>
          <View
            style={[
              styles.progressFill,
              {
                backgroundColor: c.accent,
                width: `${waterFillPercent}%`,
              },
            ]}
          />
        </View>
      ) : null}
      <Row>
        <Button
          title={tToday(locale, 'today.hydration.add250')}
          secondary
          onPress={() => onQuickAddWater?.(250)}
        />
        <Button
          title={tToday(locale, 'today.hydration.add500')}
          secondary
          onPress={() => onQuickAddWater?.(500)}
        />
      </Row>
    </Card>
  );

  const activityCard =
    activity.steps === 0 && activity.activityCount === 0 ? (
      <Group>
        <MenuRow
          icon="footprints"
          label={tToday(locale, 'today.activity.title')}
          detail={tToday(locale, 'today.activity.logActivity')}
          onPress={() => onLogActivity?.()}
        />
      </Group>
    ) : (
      <Card>
        <Row>
          <Icon name="footprints" color={c.muted} size={16} />
          <Label>{tToday(locale, 'today.activity.title')}</Label>
        </Row>
        <Text style={[styles.sectionValue, { color: c.text }]}>
          {activity.steps > 0
            ? tToday(locale, 'today.activity.steps', {
                steps: formatTodayNumber(activity.steps, 0),
              })
            : tToday(locale, 'today.activity.noSteps')}
        </Text>
        <Text style={[styles.captionText, { color: c.muted }]}>
          {tToday(locale, 'today.activity.exerciseCalories', {
            calories: formatTodayNumber(
              activity.deduplicatedExerciseCalories,
              0,
            ),
          })}
        </Text>
        <Text style={[styles.captionText, { color: c.muted }]}>
          {activity.activityCount > 0
            ? tToday(locale, 'today.activity.activityCount', {
                count: activity.activityCount,
              })
            : tToday(locale, 'today.activity.emptyState')}
        </Text>
        <Button
          title={tToday(locale, 'today.activity.logActivity')}
          secondary
          onPress={() => onLogActivity?.()}
        />
      </Card>
    );

  const fastingContent = fasting.active ? (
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

  const renderStreaksSection = (includeViewProgressCta: boolean) => (
    <>
      <Label large>{tToday(locale, 'today.streaks.title')}</Label>
      <View style={[styles.streaksGrid, compact && styles.compactGap]}>
        {streakItems
          .filter((item) => item.days > 0)
          .map((item) => (
            <View
              key={item.key}
              style={[
                styles.streakTile,
                compact && styles.streakTileCompact,
                { backgroundColor: c.raised, borderColor: c.border },
              ]}
            >
              <Text
                style={[
                  styles.streakValue,
                  compact && styles.metricHeadlineCompact,
                  { color: c.text },
                ]}
              >
                {tToday(locale, 'today.streaks.days', { count: item.days })}
              </Text>
              <Text style={[styles.captionText, { color: c.muted }]}>
                {tToday(locale, item.labelKey)}
              </Text>
            </View>
          ))}
      </View>

      <Row>
        <Button
          title={tToday(
            locale,
            summary.dayCompleted
              ? 'today.streaks.reopenDayCta'
              : 'today.streaks.completeDayCta',
          )}
          secondary={summary.dayCompleted}
          onPress={() =>
            summary.dayCompleted ? onReopenDay?.() : onCompleteDay?.()
          }
        />
        {includeViewProgressCta ? (
          <Button
            title={tToday(locale, 'today.streaks.viewProgressCta')}
            secondary
            onPress={() => onViewProgress?.()}
          />
        ) : null}
      </Row>
    </>
  );

  const progressCard = (
    <Card>
      <Label large>
        {tUiPolish(locale, 'uiPolish.today.progressCard.title')}
      </Label>
      <Text style={[styles.captionText, { color: c.muted }]}>
        {summary.latestWeightKg !== undefined
          ? tUiPolish(locale, 'uiPolish.today.progressCard.latestWeight', {
              weight: formatTodayNumber(summary.latestWeightKg, 1),
            })
          : tUiPolish(locale, 'uiPolish.today.progressCard.noWeight')}
      </Text>
      <Row>
        <Button
          title={tToday(locale, 'today.streaks.viewProgressCta')}
          secondary
          onPress={() => onViewProgress?.()}
        />
      </Row>
    </Card>
  );

  const renderOrderedCard = (cardId: HomeCardId) => {
    switch (cardId) {
      case 'TRAINING':
        return (
          <View key={cardId} testID={`today-card-${cardId}`}>
            {trainingCard}
          </View>
        );
      case 'NUTRITION':
        return (
          <View key={cardId} testID={`today-card-${cardId}`}>
            {nutritionCard}
          </View>
        );
      case 'HYDRATION':
        return (
          <View key={cardId} testID={`today-card-${cardId}`}>
            {hydrationCard}
          </View>
        );
      case 'ACTIVITY':
        return (
          <View key={cardId} testID={`today-card-${cardId}`}>
            {activityCard}
          </View>
        );
      case 'FASTING':
        return fastingContent ? (
          <View key={cardId} testID={`today-card-${cardId}`}>
            <Card>{fastingContent}</Card>
          </View>
        ) : null;
      case 'STREAKS':
        if (!streakItems.some((item) => item.days > 0) && !summary.dayCompleted)
          return null;
        return (
          <View key={cardId} testID={`today-card-${cardId}`}>
            <Card>
              {renderStreaksSection(!visibleCardIds?.includes('PROGRESS'))}
            </Card>
          </View>
        );
      case 'PROGRESS':
        if (summary.latestWeightKg === undefined) return null;
        return (
          <View key={cardId} testID={`today-card-${cardId}`}>
            {progressCard}
          </View>
        );
    }
  };

  return (
    <View
      testID="today-dashboard-root"
      style={[styles.container, compact && styles.containerCompact]}
    >
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text
            style={{ flex: 1, color: c.muted, fontSize: 13, fontWeight: '500' }}
          >
            {formattedDate}
          </Text>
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
                  style={[styles.unreadBadge, { backgroundColor: c.danger }]}
                >
                  <Text
                    style={[styles.unreadBadgeText, { color: c.accentText }]}
                  >
                    {unreadCount > 99 ? '99+' : String(unreadCount)}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
          {headerActions}
          <CircleAction
            icon="plus"
            primary
            label={tToday(locale, 'today.quickAddButton')}
            onPress={() => setSheetOpen(true)}
          />
        </View>
        <Heading title={tToday(locale, 'today.title')} testID="today-screen" />
        {(summary.dayCompleted || nutrition.caloriesGoal !== undefined) && (
          <Label muted>
            {[
              nutrition.caloriesGoal !== undefined
                ? tToday(locale, DAY_TYPE_LABEL_KEYS[nutrition.dayType])
                : null,
              summary.dayCompleted
                ? tToday(locale, 'today.status.completed')
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Label>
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

      {(visibleCardIds ?? HOME_CARD_IDS).map(renderOrderedCard)}
      {topDiscoveryTip && (
        <>
          <Group>
            <MenuRow
              icon="notebook"
              label={tMineral(locale, 'mineral.today.tipsTitle')}
              onPress={() => setDiscoveryOpen(true)}
            />
          </Group>
          <Sheet
            title={tMineral(locale, 'mineral.today.tipsTitle')}
            visible={discoveryOpen}
            onClose={() => setDiscoveryOpen(false)}
          >
            <View testID="today-discovery-banner" style={{ gap: 10 }}>
              <Label large>{topDiscoveryTip.title}</Label>
              <Label muted>{topDiscoveryTip.description}</Label>
              <Button
                secondary
                title={tUiPolish(locale, 'uiPolish.today.discovery.dismiss')}
                onPress={() => {
                  setDiscoveryOpen(false);
                  onDismissDiscoveryTip?.(topDiscoveryTip.id);
                }}
              />
            </View>
          </Sheet>
        </>
      )}
      <Sheet
        title={tMineral(locale, 'mineral.today.nutritionOptions')}
        visible={foodTools}
        onClose={() => setFoodTools(false)}
      >
        <Group>
          <MenuRow
            icon="utensils"
            label={tToday(locale, 'today.nutrition.logFood')}
            onPress={() => {
              setFoodTools(false);
              onLogFood?.();
            }}
          />
          <MenuRow
            icon="activity"
            label={tToday(locale, 'today.nutrition.goalsAnalytics')}
            onPress={() => {
              setFoodTools(false);
              onOpenGoalsAnalytics?.();
            }}
          />
        </Group>
      </Sheet>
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
    gap: spacing.lg,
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
  metricHeadlineCompact: {
    fontSize: 18,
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
  streakTileCompact: {
    padding: spacing.sm,
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  headerTitleBlock: {
    flexShrink: 1,
    gap: spacing.xs,
  },
  quickAddFab: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickAddPlus: {
    fontSize: typography.heading,
    fontWeight: '700',
    lineHeight: typography.heading,
  },
  pill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  pillText: {
    fontSize: typography.caption,
    fontWeight: '600',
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
  activeWorkoutBox: {
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  badgeText: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  sectionValue: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  metricHeadline: {
    fontSize: typography.heading,
    fontWeight: '700',
  },
  captionText: {
    fontSize: typography.caption,
  },
  calorieBlock: {
    gap: spacing.xs,
  },
  macrosColumn: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  macroRow: {
    flexGrow: 1,
    flexBasis: 72,
    gap: spacing.xs,
  },
  macroHeader: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  macroLabel: {
    fontSize: typography.caption,
    fontWeight: '600',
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
    flexBasis: 140,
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
  streaksGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  streakTile: {
    flexGrow: 1,
    flexBasis: 120,
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.xs,
  },
  streakValue: {
    fontSize: typography.heading,
    fontWeight: '700',
  },
});
