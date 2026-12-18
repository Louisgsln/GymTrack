import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BrandPhoto, RidgeBackdrop } from '../../components/BrandArt';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Group, MenuRow } from '../../components/mobile';
import { tOnboarding, type OnboardingMessageKey } from '../../i18n/onboarding';
import { palettes } from '../../theme/colors';
import { radius } from '../../theme/radius';
import { panel, iconTile } from '../../theme/surfaces';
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
          panel(palettes.dark),
          { opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <RidgeBackdrop />
        </View>
        <View style={s.row}>
          <View style={[iconTile(palettes.dark, 32), { borderRadius: 10 }]}>
            <Icon name="target" color={palettes.dark.accent} size={17} />
          </View>
          <Text style={s.goalLabel}>{t('onboarding.field.fitnessGoal')}</Text>
          <View style={[iconTile(palettes.dark, 32), { borderRadius: 16 }]}>
            <Icon name="pencil" size={14} color={palettes.dark.accent} />
          </View>
        </View>
        <Text style={s.goalValue}>{goal}</Text>
        <View style={s.activityPill}>
          <Icon name="activity" color="#70E8FF" size={14} />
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
          panel(c),
          pressed && { backgroundColor: c.raised },
        ]}
      >
        <View style={s.row}>
          <View style={[iconTile(c, 32), { borderRadius: 10 }]}>
            <Icon name="scale" size={17} color={c.accent} />
          </View>
          <Text style={[s.title, { color: c.text }]}>
            {t('onboarding.sport.measures')}
          </Text>
          <View style={[iconTile(c, 32), { borderRadius: 16 }]}>
            <Icon name="pencil" size={14} color={c.accent} />
          </View>
        </View>
        <View style={vertical ? s.vertical : s.metrics}>
          {metrics.map(({ label, value, unit }, i) => (
            <View
              key={label}
              style={
                vertical
                  ? s.row
                  : [s.metric, i > 0 && [s.divider, { borderColor: c.edge }]]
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
          style={[s.energy, panel(c)]}
        >
          <View style={s.grow}>
            <Text style={[s.energyLabel, { color: c.muted }]}>
              {t('onboarding.sport.energy')}
            </Text>
            <Text style={[s.energyValue, { color: c.text }]}>
              {Math.round(energy.recommendedCalories)
                .toLocaleString(locale)
                .replaceAll('\u202f', '\u00a0')}
              <Text style={[s.energyUnit, { color: c.accent }]}>
                {' ' + t('onboarding.sport.energyUnit')}
              </Text>
            </Text>
          </View>
          {!vertical && (
            <View style={[s.energyArtWrap, { borderColor: c.edge }]}>
              <BrandPhoto scene="nutrition" width="100%" style={s.energyArt} />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  stack: { gap: 14 },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  goal: {
    overflow: 'hidden',
    paddingHorizontal: 16,
    paddingTop: 15,
    paddingBottom: 18,
    gap: 10,
  },
  goalLabel: {
    color: '#E8FBFF',
    fontWeight: '700',
    fontSize: 12,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    flex: 1,
  },
  goalValue: {
    color: '#FFFFFF',
    fontSize: 29,
    lineHeight: 34,
    fontWeight: '800',
    letterSpacing: -1.1,
    marginRight: 16,
  },
  activityPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(18, 73, 94, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(112, 232, 255, 0.25)',
  },
  activity: { color: '#E8FBFF', fontSize: 13, fontWeight: '600' },
  measures: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 18,
    gap: 14,
  },
  title: { fontSize: 17, letterSpacing: -0.45, fontWeight: '800', flex: 1 },
  metrics: { flexDirection: 'row' },
  metric: { flex: 1, gap: 3, minWidth: 0 },
  divider: { borderLeftWidth: 1, paddingLeft: 12 },
  vertical: { gap: 8 },
  caption: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  number: { fontSize: 22, letterSpacing: -0.7, fontWeight: '800' },
  unit: { fontSize: 13, letterSpacing: -0.1, fontWeight: '700' },
  energy: {
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 94,
  },
  energyLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  energyValue: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -1.2,
    marginTop: 2,
  },
  energyUnit: { fontSize: 15, fontWeight: '700', letterSpacing: -0.2 },
  energyArtWrap: {
    width: 68,
    height: 68,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  energyArt: {
    width: '100%',
    height: '100%',
    aspectRatio: undefined,
    borderRadius: 0,
  },
});
