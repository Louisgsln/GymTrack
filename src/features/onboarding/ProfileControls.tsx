import type { PropsWithChildren } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Label } from '../../components/ui';
import { fontFace, typography } from '../../theme/typography';
import { Icon } from '../../components/Icon';
import { BrandPhoto } from '../../components/BrandArt';
import { tOnboarding } from '../../i18n/onboarding';
import type { IconName } from '../../theme/icons';
import { radius } from '../../theme/radius';
import { iconTile, inset, selectedSurface } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import type { FitnessGoal, UserProfile } from '../../types/authSync';
import {
  ONBOARDING_STEPS,
  ONBOARDING_STEP_COUNT,
  type OnboardingStepIndex,
  type EnergyGoalPreview,
} from './model';

type Locale = NonNullable<UserProfile['locale']>;
const stepArtwork = [
  'identity',
  'metrics',
  'goals',
  'strength',
  'nutrition',
  'summit',
] as const;
const symbols = [
  'circle-user-round',
  'scale',
  'target',
  'calendar-days',
  'apple',
  'check',
] as const;
export const goalSymbols: Record<FitnessGoal, IconName> = {
  FAT_LOSS: 'scale',
  MUSCLE_GAIN: 'dumbbell',
  STRENGTH: 'trophy',
  RECOMPOSITION: 'layers',
  MAINTENANCE: 'target',
  ENDURANCE: 'activity',
};

export function ProfileHeading({
  step,
  running,
  title,
  subtitle,
  locale,
  firstRun,
  optional,
}: {
  step: OnboardingStepIndex;
  running: boolean;
  title: string;
  subtitle: string;
  locale: Locale;
  firstRun: boolean;
  optional: boolean;
}) {
  const c = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 380;
  const count = { current: step + 1, total: ONBOARDING_STEP_COUNT };
  const progress = tOnboarding(locale, 'onboarding.stepProgress', count);
  return (
    <View style={s.heading}>
      <View
        style={s.progress}
        accessibilityRole="progressbar"
        accessibilityLabel={progress}
        accessibilityValue={{
          min: 0,
          max: ONBOARDING_STEP_COUNT,
          now: step + 1,
        }}
      >
        {ONBOARDING_STEPS.map(({ index }) => {
          const active = index === step;
          const completed = index < step;
          return (
            <View
              key={index}
              style={[
                s.segment,
                active && s.activeSegment,
                {
                  backgroundColor: active || completed ? c.accent : c.border,
                  opacity: completed ? 0.65 : 1,
                },
              ]}
            />
          );
        })}
      </View>

      <View style={s.hero}>
        <View style={s.heroText}>
          <View style={s.eyebrow}>
            <View style={[s.stepBadge, selectedSurface(c)]}>
              <Text style={[s.stepBadgeText, { color: c.accent }]}>
                {firstRun
                  ? progress
                  : tOnboarding(locale, 'onboarding.title') +
                    ' · ' +
                    tOnboarding(locale, 'onboarding.stepBadge', count)}
              </Text>
            </View>
            {optional && firstRun && (
              <View style={[s.optionalBadge, inset(c)]}>
                <Text style={[s.optionalBadgeText, { color: c.muted }]}>
                  {tOnboarding(locale, 'onboarding.optional')}
                </Text>
              </View>
            )}
          </View>
          <Text
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            style={[s.title, compact && s.compactTitle, { color: c.text }]}
          >
            {title}
          </Text>
          <Text style={[s.subtitle, { color: c.muted }]}>{subtitle}</Text>
        </View>
        {fontScale <= 1.15 && (
          <View
            style={[
              s.artworkFrame,
              {
                borderColor: c.edge,
                width: compact ? 92 : 112,
                height: compact ? 92 : 112,
              },
            ]}
          >
            <BrandPhoto
              scene={
                running && stepArtwork[step] === 'strength'
                  ? 'run'
                  : stepArtwork[step]
              }
              width="100%"
              style={s.artworkImage}
            />
          </View>
        )}
      </View>
    </View>
  );
}

export function Choice({
  label,
  selected,
  disabled = false,
  testID,
  goal,
  segmented,
  multiple,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  testID?: string;
  goal?: FitnessGoal;
  segmented?: boolean;
  multiple?: boolean;
  onPress(): void;
}) {
  const c = useTheme();
  const filled = selected && !goal && !segmented;
  const foreground = filled
    ? c.onPrimary
    : goal && selected
      ? c.accent
      : c.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.choice,
        {
          backgroundColor: filled ? c.primary : c.raised,
          borderColor: filled ? c.primary : c.edge,
          opacity: disabled ? 0.5 : pressed ? 0.74 : 1,
        },
        multiple && s.multiChoice,
        goal && s.goal,
        goal && selected && selectedSurface(c),
        segmented && s.segmented,
        segmented && selected && selectedSurface(c),
      ]}
    >
      {goal && (
        <View style={s.symbolRow}>
          <View
            style={[
              iconTile(c, 36),
              {
                borderRadius: 11,
                ...(selected && {
                  backgroundColor: c.primary + '22',
                  borderColor: c.accent,
                }),
              },
            ]}
          >
            <Icon
              name={goalSymbols[goal]}
              color={selected ? c.accent : c.muted}
              size={19}
            />
          </View>
          {selected && (
            <View style={[s.check, { backgroundColor: c.primary }]}>
              <Icon name="check" color={c.onPrimary} size={12} />
            </View>
          )}
        </View>
      )}
      {multiple && (
        <Icon
          name={selected ? 'check' : 'plus'}
          size={14}
          color={selected ? foreground : c.muted}
        />
      )}
      <Text
        style={[
          s.choiceText,
          goal && s.goalText,
          {
            color: foreground,
            fontWeight: goal || segmented || selected ? '700' : '600',
          },
          segmented && { color: selected ? c.accent : c.muted },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Setting({
  icon,
  title,
  children,
}: PropsWithChildren<{ icon: IconName; title: string }>) {
  const c = useTheme();
  return (
    <View style={s.setting}>
      <View style={s.settingTitle}>
        <View style={[iconTile(c, 34), { borderRadius: 10 }]}>
          <Icon name={icon} color={c.accent} size={17} />
        </View>
        <Text style={[s.label, { color: c.text }]}>{title}</Text>
      </View>
      <View
        style={[s.switch, inset(c), { borderColor: c.edge, borderWidth: 1 }]}
      >
        {children}
      </View>
    </View>
  );
}

export function ReviewGroup({
  index,
  title,
  children,
  locale,
  disabled,
  onEdit,
}: PropsWithChildren<{
  index: OnboardingStepIndex;
  title: string;
  locale: Locale;
  disabled: boolean;
  onEdit(): void;
}>) {
  const c = useTheme();
  const edit = tOnboarding(locale, 'onboarding.edit');
  return (
    <View style={[s.review, inset(c), { borderColor: c.edge, borderWidth: 1 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={edit + ' ' + title}
        testID={'onboarding-edit-' + index}
        onPress={onEdit}
        disabled={disabled}
        style={({ pressed }) => [
          s.reviewLink,
          { opacity: disabled ? 0.45 : pressed ? 0.65 : 1 },
        ]}
      >
        <View style={[iconTile(c, 32), { borderRadius: 10 }]}>
          <Icon name={symbols[index]} size={16} color={c.accent} />
        </View>
        <Text style={[s.reviewTitle, { color: c.text }]}>{title}</Text>
        <View style={[s.editPill, selectedSurface(c)]}>
          <Text style={[s.edit, { color: c.accent }]}>{edit}</Text>
        </View>
      </Pressable>
      <View style={s.reviewBody}>{children}</View>
    </View>
  );
}

export function SummaryRow({ label, value }: { label: string; value: string }) {
  const c = useTheme();
  return (
    <View style={s.summary}>
      <Text style={[s.key, { color: c.muted }]}>{label}</Text>
      <Text style={[s.value, { color: c.text }]}>{value}</Text>
    </View>
  );
}

export function EnergyDetails({
  locale,
  preview,
}: {
  locale: Locale;
  preview: EnergyGoalPreview;
}) {
  const c = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <Label muted>
        {tOnboarding(locale, 'onboarding.review.energyFormula')}
      </Label>
      <View style={s.energyGrid}>
        {(['bmr', 'tdee'] as const).map((metric) => (
          <View
            key={metric}
            style={[
              s.energyTile,
              inset(c),
              { borderColor: c.edge, borderWidth: 1 },
            ]}
          >
            <Text style={[s.energyMetricLabel, { color: c.muted }]}>
              {tOnboarding(locale, `onboarding.review.${metric}`)}
            </Text>
            <Text style={[s.energyMetricValue, { color: c.text }]}>
              {tOnboarding(locale, 'onboarding.review.recommendedCalories', {
                value: Math.round(preview[metric]),
              })}
            </Text>
          </View>
        ))}
      </View>
      {preview.dailyAdjustmentKcal !== 0 && (
        <Text style={{ color: c.muted, fontSize: typography.caption }}>
          {tOnboarding(locale, 'onboarding.review.dailyAdjustment', {
            value: `${preview.dailyAdjustmentKcal > 0 ? '+' : ''}${Math.round(preview.dailyAdjustmentKcal)}`,
          })}
        </Text>
      )}
      {preview.clampedToFloor && (
        <Text style={{ color: c.warning, fontSize: typography.caption }}>
          {tOnboarding(locale, 'onboarding.review.floorNotice')}
        </Text>
      )}
      <Text style={{ color: c.muted, fontSize: typography.caption }}>
        {tOnboarding(locale, 'onboarding.review.nonMedicalDisclaimer')}
      </Text>
    </View>
  );
}

export function SessionCounter({
  text,
  disabled,
  locale,
  onChange,
  standalone = false,
}: {
  text: string;
  disabled: boolean;
  locale: Locale;
  onChange(value: string): void;
  standalone?: boolean;
}) {
  const c = useTheme();
  const n = Number.parseInt(text, 10) || 0;
  const button = (delta: -1 | 1) => {
    const off = disabled || (delta < 0 ? n <= 0 : n >= 14);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: off }}
        disabled={off}
        accessibilityLabel={tOnboarding(
          locale,
          delta === 1 ? 'onboarding.addSession' : 'onboarding.removeSession',
        )}
        onPress={() => onChange(String(Math.min(14, Math.max(0, n + delta))))}
        style={({ pressed }) => [
          s.countButton,
          standalone && s.largeDisc,
          { opacity: off ? 0.42 : pressed ? 0.68 : 1 },
        ]}
      >
        <View
          style={[
            iconTile(c, standalone ? 48 : 36),
            { borderRadius: standalone ? 16 : 11 },
          ]}
        >
          <Icon
            size={standalone ? 22 : 17}
            color={c.accent}
            name={delta < 0 ? 'minus' : 'plus'}
          />
        </View>
      </Pressable>
    );
  };
  return (
    <View
      style={[
        s.counter,
        standalone && [
          s.fullCounter,
          inset(c),
          { borderColor: c.edge, borderWidth: 1 },
        ],
      ]}
    >
      {button(-1)}
      {standalone && (
        <TextInput
          testID="onboarding-weekly-sessions"
          accessibilityLabel={tOnboarding(
            locale,
            'onboarding.field.weeklySessions',
          )}
          keyboardType="number-pad"
          selectTextOnFocus
          placeholder="—"
          placeholderTextColor={c.muted}
          selectionColor={c.accent + '40'}
          cursorColor={c.accent}
          editable={!disabled}
          value={text}
          onChangeText={onChange}
          style={[s.sessionValue, { color: c.text }]}
        />
      )}
      {button(1)}
    </View>
  );
}

const s = StyleSheet.create({
  heading: { gap: 14 },
  progress: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  segment: { height: 4, borderRadius: 4, flex: 1 },
  activeSegment: { height: 5, flex: 1.8 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroText: { flex: 1, gap: 6 },
  eyebrow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  stepBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  stepBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  optionalBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  optionalBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  artworkFrame: {
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    flexShrink: 0,
  },
  artworkImage: {
    width: '100%',
    height: '100%',
    aspectRatio: undefined,
    borderRadius: 0,
  },
  title: {
    fontSize: 29,
    lineHeight: 33,
    letterSpacing: -1.25,
    fontWeight: '800',
  },
  compactTitle: { fontSize: 25, lineHeight: 29, letterSpacing: -1.0 },
  subtitle: { fontSize: 14, lineHeight: 20, letterSpacing: -0.1 },
  choice: {
    minWidth: 44,
    maxWidth: '100%',
    borderWidth: 1,
    borderRadius: radius.pill,
    minHeight: 44,
    paddingHorizontal: 13,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  choiceText: {
    fontSize: 13,
    letterSpacing: -0.15,
    lineHeight: 18,
    flexShrink: 1,
    textAlign: 'center',
  },
  multiChoice: { paddingHorizontal: 12, gap: 5 },
  goal: {
    borderRadius: radius.lg,
    flexDirection: 'column',
    alignItems: 'flex-start',
    justifyContent: 'flex-start',
    gap: 9,
    flexBasis: '46%',
    flexGrow: 1,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  goalText: { textAlign: 'left', flexShrink: 0, lineHeight: 18, fontSize: 14 },
  check: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  symbolRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
  },
  segmented: {
    paddingHorizontal: 10,
    minWidth: 48,
    minHeight: 38,
    flexGrow: 1,
    borderRadius: radius.pill,
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  setting: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 3,
  },
  settingTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 19,
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  switch: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    padding: 3,
    gap: 3,
    minWidth: '47%',
    maxWidth: '100%',
    borderRadius: radius.pill,
  },
  review: {
    borderRadius: radius.lg,
    padding: 13,
    gap: 9,
  },
  reviewLink: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  reviewTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.3,
    flex: 1,
  },
  editPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  edit: { fontSize: 12, fontWeight: '700' },
  reviewBody: {
    gap: 6,
    paddingTop: 2,
  },
  energyGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  energyTile: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 3,
  },
  energyMetricLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  energyMetricValue: {
    fontSize: 16,
    fontWeight: '800',
  },
  summary: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  key: { fontSize: 13, lineHeight: 19, flexShrink: 1, flexBasis: '44%' },
  value: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
    textAlign: 'right',
    flexShrink: 1,
    flexBasis: '56%',
  },
  counter: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  fullCounter: { padding: 12, gap: 8, borderRadius: radius.lg },
  sessionValue: {
    flex: 1,
    minHeight: 52,
    padding: 0,
    fontSize: 34,
    fontFamily: fontFace(800),
    textAlign: 'center',
  },
  largeDisc: { height: 48, width: 48 },
  countButton: {
    height: 44,
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
