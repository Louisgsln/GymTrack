import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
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

export function GoalBackdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <SvgXml xml={goalLight} width="100%" height="100%" accessible={false} />
    </View>
  );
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
          { backgroundColor: c.primary, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <GoalBackdrop />
        <View style={s.row}>
          <Icon name="target" color="#DBEAFF" size={19} />
          <Text style={s.goalLabel}>{t('onboarding.field.fitnessGoal')}</Text>
          <View style={s.goalEdit}>
            <Icon name="pencil" size={16} color="#FFFFFF" />
          </View>
        </View>
        <Text style={s.goalValue}>{goal}</Text>
        <View style={s.row}>
          <Icon name="activity" color="#CBEEFF" size={17} />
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
            <View style={s.energyArt} pointerEvents="none">
              <SvgXml
                xml={flame}
                width="100%"
                height="100%"
                accessible={false}
              />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const flame = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -16 132 140">
<defs>
  <radialGradient id="halo">
    <stop stop-color="#6BE8FF" stop-opacity=".42"/>
    <stop offset=".6" stop-color="#6198FF" stop-opacity=".20"/>
    <stop offset="1" stop-color="#5483FF" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="outer" x1="25%" y1="0%" x2="65%" y2="100%">
    <stop stop-color="#68DFFF"/><stop offset=".45" stop-color="#2765FF"/><stop offset="1" stop-color="#172FC3"/>
  </linearGradient>
  <linearGradient id="inner" x1="75%" y1="0%" x2="30%" y2="95%">
    <stop stop-color="#AEFCFF"/><stop offset=".5" stop-color="#4FCDFF"/><stop offset="1" stop-color="#3974FF"/>
  </linearGradient>
</defs>
<circle cx="78" cy="55" r="68" fill="url(#halo)"/>
<g fill="none" stroke="#699FFF" transform="rotate(-27 74 55)">
  <ellipse cx="74" cy="55" rx="65" ry="31" stroke-opacity=".22"/>
  <ellipse cx="74" cy="55" rx="52" ry="25" stroke-opacity=".38"/>
  <circle cx="23" cy="50" r="3" fill="#6BAAFF" stroke="none"/>
</g>
<path fill="url(#outer)" d="M66 16C71 34 47 41 47 61C47 77 59 88 74 88C90 88 102 76 102 59C102 48 96 39 88 33C90 42 86 47 82 48C86 34 78 22 66 16Z"/>
<path fill="url(#inner)" d="M74 88C94 85 105 65 92 46C94 60 81 63 78 71C78 61 85 57 75 40C77 54 57 58 59 73C60 82 67 87 74 88Z"/>
<path fill="#E5FFFF" d="M75 87C85 85 87 77 80 68C80 73 78 75 75 76C76 70 73 67 71 64C71 70 65 73 66 79C67 84 70 87 75 87Z"/>
</svg>`;

const goalLight = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 140" preserveAspectRatio="none">
<defs>
 <linearGradient id="base" x1="0%" y1="100%" x2="95%" y2="0%">
   <stop stop-color="#122D84"/><stop offset=".68" stop-color="#204CF2"/><stop offset="1" stop-color="#3476FA"/>
 </linearGradient>
 <linearGradient id="facet" x1="0%" y1="95%" x2="100%" y2="15%">
   <stop stop-color="#1436C5" stop-opacity="0"/><stop offset=".55" stop-color="#5ABBFF" stop-opacity=".48"/><stop offset="1" stop-color="#B0F6FF"/>
 </linearGradient>
 <linearGradient id="edge" x1="0%" y1="80%" x2="100%" y2="20%">
   <stop stop-color="#B2F5FF" stop-opacity="0"/><stop offset="1" stop-color="#D8FFFF" stop-opacity=".8"/>
 </linearGradient>
</defs>
<rect width="360" height="140" fill="url(#base)"/>
<g fill="url(#facet)">
 <path opacity=".33" d="M149 140 266 0H305L188 140Z"/>
 <path opacity=".54" d="M199 140 316 0H355L238 140Z"/>
 <path opacity=".72" d="M249 140 366 0H405L288 140Z"/>
 <path d="M299 140 416 0H455L338 140Z"/>
</g>
<path d="M188 140 305 0M238 140 355 0M288 140 405 0" fill="none" stroke="url(#edge)" stroke-width="1"/>
</svg>`;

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
  goalLabel: { color: '#E6F1FF', fontWeight: '700', fontSize: 14, flex: 1 },
  goalValue: {
    color: '#FFFFFF',
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    letterSpacing: -1.1,
    marginRight: 22,
    marginBottom: 3,
  },
  activity: { color: '#EBF2FF', fontSize: 15, fontWeight: '500', flex: 1 },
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
  energyArt: {
    width: '45%',
    maxWidth: 122,
    height: 130,
    marginVertical: -33,
    marginLeft: -8,
    marginRight: -18,
  },
});
