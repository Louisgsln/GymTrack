import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BrandPhoto, RidgeBackdrop } from '../../components/BrandArt';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Group, MenuRow } from '../../components/mobile';
import { tOnboarding, type OnboardingMessageKey } from '../../i18n/onboarding';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import {
  localizedMeasurement,
  type EnergyGoalPreview,
  type OnboardingStepIndex,
  type WizardDraftState,
} from './model';

interface Props {
  draft: WizardDraftState;
  energy: EnergyGoalPreview | null;
  onEdit: (section: OnboardingStepIndex) => void;
}

export function SportsProfile({ draft, energy, onEdit }: Props) {
  const c = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const {
    locale,
    fitnessGoal,
    activityLevel,
    liftingExperience,
    weightUnit,
    measurementUnit,
  } = draft;
  const t = (key: OnboardingMessageKey, count?: number) =>
    tOnboarding(locale, key, count === undefined ? undefined : { count });
  const goal = fitnessGoal
    ? t(`onboarding.goal.${fitnessGoal}`)
    : t('onboarding.sport.goal');
  const activity = activityLevel
    ? t(`onboarding.activity.${activityLevel}`)
    : t('onboarding.sport.activity');
  const sessions = draft.weeklySessionsText.trim();
  const runningOnly = draft.trainingInterest === 'running';
  const training = [
    sessions &&
      t(
        Number(sessions) === 1
          ? 'onboarding.sport.once'
          : 'onboarding.sport.weekly',
        Number(sessions),
      ),
    !runningOnly &&
      liftingExperience &&
      t(`onboarding.experience.${liftingExperience}`),
  ]
    .filter(Boolean)
    .join(' · ');
  const name =
    draft.displayName.trim() || (draft.username && '@' + draft.username);
  const identity = [
    name,
    [weightUnit, draft.distanceUnit, measurementUnit].join(' / '),
  ]
    .filter(Boolean)
    .join(' · ');
  const metrics = [
    {
      label: t('onboarding.sport.weight'),
      value: localizedMeasurement(draft.weightKgText.trim(), locale),
      unit: weightUnit,
    },
    {
      label: t('onboarding.sport.target'),
      value: localizedMeasurement(draft.targetWeightKgText.trim(), locale),
      unit: weightUnit,
    },
    {
      label: t('onboarding.review.height'),
      value: localizedMeasurement(draft.heightCmText.trim(), locale),
      unit: measurementUnit,
    },
  ];
  const vertical = width / fontScale < 303;

  const edit = (
    index: OnboardingStepIndex,
    title: string,
    detail?: string,
  ) => ({
    onPress: () => onEdit(index),
    testID: 'onboarding-edit-' + index,
    accessibilityLabel: [t('onboarding.edit') + ' ' + title, detail]
      .filter(Boolean)
      .join(', '),
  });

  return (
    <View testID="sport-profile" style={s.stack}>
      <Pressable
        {...edit(2, t('onboarding.step.GOALS_ACTIVITY.title'))}
        accessibilityRole="button"
        accessibilityValue={{ text: goal + ', ' + activity }}
        style={({ pressed }) => [
          s.goal,
          { backgroundColor: '#0D293C', opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <RidgeBackdrop />
        </View>
        <View style={s.row}>
          <Icon name="target" color="#70E8FF" size={19} />
          <Text style={s.goalLabel}>{t('onboarding.field.fitnessGoal')}</Text>
          <View style={s.goalEdit}>
            <Icon name="pencil" size={16} color="#FFFFFF" />
          </View>
        </View>
        <Text style={s.goalValue}>{goal}</Text>
        <View style={s.row}>
          <Icon name="activity" color="#70E8FF" size={17} />
          <Text style={s.activity}>{activity}</Text>
        </View>
      </Pressable>

      <Pressable
        {...edit(1, t('onboarding.sport.measures'))}
        accessibilityRole="button"
        accessibilityValue={{
          text: metrics
            .map(
              (m) =>
                m.label +
                ' ' +
                (m.value
                  ? m.value + ' ' + m.unit
                  : t('onboarding.review.notProvided')),
            )
            .join(', '),
        }}
        style={({ pressed }) => [
          s.measures,
          { backgroundColor: pressed ? c.raised : c.surface },
        ]}
      >
        <View style={s.row}>
          <Icon name="scale" size={20} color={c.accent} />
          <Text style={[s.title, { color: c.text }]}>
            {t('onboarding.sport.measures')}
          </Text>
          <View style={[s.edit, { backgroundColor: c.soft }]}>
            <Icon name="pencil" size={16} color={c.accent} />
          </View>
        </View>
        <View style={vertical ? s.vertical : s.metrics}>
          {metrics.map(({ label, value, unit }, i) => (
            <View
              key={label}
              style={
                vertical
                  ? s.row
                  : [s.metric, i > 0 && [s.divider, { borderColor: c.border }]]
              }
            >
              <Text style={[s.caption, { color: c.muted }, vertical && s.grow]}>
                {label}
              </Text>
              <Text
                style={[s.number, { color: c.text }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.68}
              >
                {value || '—'}
                {value ? (
                  <Text style={[s.unit, { color: c.muted }]}>{' ' + unit}</Text>
                ) : null}
              </Text>
            </View>
          ))}
        </View>
      </Pressable>

      <Group>
        <MenuRow
          {...edit(3, t('onboarding.sport.training'), training)}
          icon={runningOnly ? 'runner' : 'dumbbell'}
          label={t('onboarding.sport.training')}
          detail={training || t('onboarding.sport.configure')}
        />
        <MenuRow
          {...edit(0, t('onboarding.step.IDENTITY.title'), identity)}
          icon="circle-user-round"
          label={t('onboarding.step.IDENTITY.title')}
          detail={identity}
        />
      </Group>

      {energy && (
        <View
          testID="sport-energy-estimate"
          accessible
          accessibilityRole="text"
          style={[s.energy, { backgroundColor: c.surface }]}
        >
          <View style={s.grow}>
            <Text style={[s.energyLabel, { color: c.muted }]}>
              {t('onboarding.sport.energy')}
            </Text>
            <Text style={[s.energyValue, { color: c.text }]}>
              {Math.round(energy.recommendedCalories)
                .toLocaleString(locale)
                .replaceAll('\u202f', '\u00a0')}
              <Text style={[s.energyUnit, { color: c.muted }]}>
                {' ' + t('onboarding.sport.energyUnit')}
              </Text>
            </Text>
          </View>
          {!vertical && (
            <BrandPhoto scene="nutrition" width="29%" maxWidth={84} />
          )}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  stack: { gap: 16 },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  goal: {
    overflow: 'hidden',
    borderRadius: radius.lg,
    paddingHorizontal: 19,
    paddingTop: 14,
    paddingBottom: 19,
    gap: 6,
  },
  goalLabel: { color: '#E8FBFF', fontWeight: '700', fontSize: 14, flex: 1 },
  goalValue: {
    color: '#FFFFFF',
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    letterSpacing: -1.1,
    marginRight: 22,
    marginBottom: 3,
  },
  activity: { color: '#E8FBFF', fontSize: 15, fontWeight: '500', flex: 1 },
  goalEdit: {
    height: 32,
    width: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(8,29,106,0.42)',
  },
  measures: {
    borderRadius: radius.lg,
    paddingHorizontal: 17,
    paddingTop: 14,
    paddingBottom: 19,
    gap: 15,
  },
  title: { fontSize: 18, letterSpacing: -0.55, fontWeight: '700', flex: 1 },
  edit: {
    height: 32,
    width: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  metrics: { flexDirection: 'row' },
  metric: { flex: 1, gap: 3, minWidth: 0 },
  divider: { borderLeftWidth: StyleSheet.hairlineWidth, paddingLeft: 12 },
  vertical: { gap: 8 },
  caption: { fontSize: 14, fontWeight: '500' },
  number: { fontSize: 21, letterSpacing: -0.7, fontWeight: '800' },
  unit: { fontSize: 14, letterSpacing: -0.1, fontWeight: '600' },
  energy: {
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.lg,
    paddingHorizontal: 18,
    paddingVertical: 15,
    minHeight: 94,
  },
  energyLabel: { fontSize: 15, fontWeight: '600', letterSpacing: -0.3 },
  energyValue: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -1.2,
    marginTop: 1,
  },
  energyUnit: { fontSize: 16, fontWeight: '600', letterSpacing: -0.35 },
});
