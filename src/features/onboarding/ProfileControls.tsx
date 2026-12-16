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
import { PlateStack } from '../../components/PlateArt';
import { tOnboarding } from '../../i18n/onboarding';
import type { IconName } from '../../theme/icons';
import { useTheme } from '../../theme/useTheme';
import type { FitnessGoal, UserProfile } from '../../types/authSync';
import { RunningArt } from '../running/RunningArt';
import {
  ONBOARDING_STEPS,
  ONBOARDING_STEP_COUNT,
  type OnboardingStepIndex,
  type EnergyGoalPreview,
} from './model';

type Locale = NonNullable<UserProfile['locale']>;
const stepArtwork = [
  'plates',
  'stack',
  'progress',
  'side',
  'stack',
  'plates',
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
        {ONBOARDING_STEPS.map(({ index }) => (
          <View
            key={index}
            style={[
              s.segment,
              { backgroundColor: index <= step ? c.accent : c.accent + '28' },
            ]}
          />
        ))}
      </View>
      <View style={s.hero}>
        <View style={s.heroText}>
          <View style={s.eyebrow}>
            <Text style={[s.step, { color: c.accent }]}>
              {firstRun
                ? progress
                : tOnboarding(locale, 'onboarding.title') +
                  '  ·  ' +
                  tOnboarding(locale, 'onboarding.stepBadge', count)}
            </Text>
            {optional && firstRun && (
              <Text style={[s.step, { color: c.muted }]}>
                · {tOnboarding(locale, 'onboarding.optional')}
              </Text>
            )}
          </View>
          <Text
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            style={[s.title, compact && s.compactTitle, { color: c.text }]}
          >
            {title}
          </Text>
        </View>
        {fontScale <= 1.15 &&
          (running ? (
            <View
              style={{
                width: compact ? '32%' : '39%',
                maxWidth: 158,
                aspectRatio: 1.25,
              }}
            >
              <RunningArt />
            </View>
          ) : (
            <PlateStack
              pose={stepArtwork[step]}
              width={compact ? '32%' : '39%'}
              maxWidth={158}
            />
          ))}
      </View>
      <Text style={[s.subtitle, { color: c.muted }]}>{subtitle}</Text>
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
  const foreground = filled ? c.onPrimary : c.text;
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
          backgroundColor: filled ? c.primary : c.raised + '99',
          borderColor: filled ? c.primary : c.border,
          opacity: disabled ? 0.5 : pressed ? 0.72 : 1,
        },
        multiple && s.multiChoice,
        goal && s.goal,
        goal && selected && { backgroundColor: c.soft, borderColor: c.accent },
        segmented && s.segmented,
        segmented &&
          selected && [s.switchActive, { backgroundColor: c.surface }],
      ]}
    >
      {goal && (
        <View style={s.symbolRow}>
          <Icon name={goalSymbols[goal]} color={c.accent} size={21} />
          {selected && (
            <View style={[s.check, { backgroundColor: c.primary }]}>
              <Icon name="check" color={c.onPrimary} size={14} />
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
          { color: foreground, fontWeight: goal || segmented ? '700' : '600' },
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
        <Icon name={icon} color={c.accent} size={18} />
        <Text style={[s.label, { color: c.text }]}>{title}</Text>
      </View>
      <View style={[s.switch, { backgroundColor: c.soft }]}>{children}</View>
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
    <View style={[s.review, { borderColor: c.border }]}>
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
        <Icon name={symbols[index]} size={19} color={c.accent} />
        <Text style={[s.reviewTitle, { color: c.text }]}>{title}</Text>
        <Text style={[s.edit, { color: c.accent }]}>{edit}</Text>
      </Pressable>
      {children}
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
    <>
      <Label muted>
        {tOnboarding(locale, 'onboarding.review.energyFormula')}
      </Label>
      <View style={[s.energyMetrics, { borderColor: c.border }]}>
        {(['bmr', 'tdee'] as const).map((metric) => (
          <SummaryRow
            key={metric}
            label={tOnboarding(locale, `onboarding.review.${metric}`)}
            value={tOnboarding(
              locale,
              'onboarding.review.recommendedCalories',
              { value: Math.round(preview[metric]) },
            )}
          />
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
        <Text style={{ color: c.muted, fontSize: typography.caption }}>
          {tOnboarding(locale, 'onboarding.review.floorNotice')}
        </Text>
      )}
      <Text style={{ color: c.muted, fontSize: typography.caption }}>
        {tOnboarding(locale, 'onboarding.review.nonMedicalDisclaimer')}
      </Text>
    </>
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
          { opacity: off ? 0.44 : pressed ? 0.68 : 1 },
        ]}
      >
        <View
          style={[
            s.countDisc,
            standalone && s.largeDisc,
            { backgroundColor: standalone ? c.surface : c.soft },
          ]}
        >
          <Icon
            size={standalone ? 23 : 18}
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
        standalone && [s.fullCounter, { backgroundColor: c.raised }],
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
  heading: { gap: 10 },
  progress: { flexDirection: 'row', gap: 5 },
  segment: { height: 4, borderRadius: 6, flex: 1 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroText: { flex: 1, gap: 8 },
  eyebrow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 7,
    alignItems: 'center',
  },
  step: { fontSize: 13, fontWeight: '700', lineHeight: 18 },
  title: {
    fontSize: 32,
    lineHeight: 36,
    letterSpacing: -1.45,
    fontWeight: '800',
  },
  compactTitle: { fontSize: 27, lineHeight: 31, letterSpacing: -1.15 },
  subtitle: { fontSize: 15, lineHeight: 21, letterSpacing: -0.16 },
  choice: {
    minWidth: 44,
    maxWidth: '100%',
    borderWidth: 1,
    borderRadius: 24,
    minHeight: 44,
    paddingHorizontal: 11,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  choiceText: {
    fontSize: 14,
    letterSpacing: -0.2,
    lineHeight: 19,
    flexShrink: 1,
    textAlign: 'center',
  },
  multiChoice: { paddingHorizontal: 10, gap: 4, borderRadius: 14 },
  goal: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    justifyContent: 'flex-start',
    gap: 7,
    borderRadius: 16,
    flexBasis: '46%',
    flexGrow: 1,
    paddingVertical: 10,
    paddingHorizontal: 9,
  },
  goalText: { textAlign: 'left', flexShrink: 0, lineHeight: 18 },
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
    paddingHorizontal: 9,
    minWidth: 48,
    flexGrow: 1,
    borderRadius: 14,
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  switchActive: {
    boxShadow: '0 2px 6px rgba(13, 57, 141, 0.12)',
  },
  setting: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  settingTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flexShrink: 1,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 19,
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  switch: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 17,
    flexWrap: 'wrap',
    padding: 3,
    minWidth: '47%',
    maxWidth: '100%',
  },
  review: { gap: 7, paddingBottom: 14, borderBottomWidth: 1 },
  reviewLink: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reviewTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.42,
    flex: 1,
  },
  edit: { fontSize: 14, fontWeight: '700' },
  energyMetrics: {
    gap: 6,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    paddingVertical: 12,
    marginVertical: 3,
  },
  summary: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  key: { fontSize: 14, lineHeight: 20, flexShrink: 1, flexBasis: '44%' },
  value: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    textAlign: 'right',
    flexShrink: 1,
    flexBasis: '56%',
  },
  counter: { flexDirection: 'row', alignItems: 'center' },
  fullCounter: { padding: 10, borderRadius: 19, gap: 6 },
  sessionValue: {
    flex: 1,
    minHeight: 50,
    padding: 0,
    fontSize: 30,
    fontFamily: fontFace(800),
    textAlign: 'center',
  },
  largeDisc: { height: 48, width: 48, borderRadius: 24 },
  countButton: {
    height: 44,
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countDisc: {
    height: 36,
    width: 36,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
