import { useRef, useState, type ComponentRef } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tOnboarding, type OnboardingMessageKey } from '../../i18n/onboarding';
import type { IconName } from '../../theme/icons';
import { fontFace } from '../../theme/typography';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { profileBiologicalSexValues } from '../../types/authSync';
import {
  computeAgeYears,
  localizedMeasurement,
  type WizardDraftState,
} from './model';
import { ProfileSegments } from './ProfileSegments';

type Props = {
  draft: WizardDraftState;
  birthDateText: string;
  nowDate?: string;
  disabled: boolean;
  onChange(
    patch: Partial<
      Pick<
        WizardDraftState,
        'weightKgText' | 'targetWeightKgText' | 'heightCmText' | 'biologicalSex'
      >
    >,
  ): void;
  onChangeBirthDate(value: string): void;
  errorText(
    field: 'weightKg' | 'targetWeightKg' | 'heightCm' | 'birthDate',
  ): string | undefined;
};

function MeasureField({
  id,
  icon,
  title,
  label,
  value,
  onChange,
  disabled,
  unit,
  error,
  dateFormat,
  age,
  tile,
}: {
  id: string;
  icon: IconName;
  title: string;
  label: string;
  value: string;
  onChange(value: string): void;
  disabled: boolean;
  unit?: string;
  error?: string;
  dateFormat?: string;
  age?: string;
  tile?: boolean;
}) {
  const c = useTheme();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const dateDetail = age ?? (focused && value ? dateFormat : undefined);
  return (
    <View style={[s.field, tile && s.tile]}>
      <Pressable
        accessible={false}
        disabled={disabled}
        onPress={() => input.current?.focus()}
        style={[
          s.box,
          !tile && !dateFormat && s.inline,
          {
            backgroundColor: focused ? c.surface : c.raised,
            borderColor: error ? c.danger : focused ? c.accent : c.edge,
          },
        ]}
      >
        <View style={s.labelRow}>
          <Icon name={icon} size={20} color={c.accent} />
          <Text style={[s.label, { color: c.text }]}>{title}</Text>
        </View>
        <View style={[s.valueRow, !tile && !dateFormat && s.grow]}>
          <TextInput
            ref={input}
            testID={id}
            accessibilityLabel={label}
            editable={!disabled}
            keyboardType={dateFormat ? 'number-pad' : 'decimal-pad'}
            maxLength={dateFormat ? 10 : undefined}
            placeholder={dateFormat ?? '—'}
            placeholderTextColor={c.muted}
            selectionColor={c.accent + '40'}
            cursorColor={c.accent}
            value={value}
            onChangeText={onChange}
            onFocus={() => {
              setFocused(true);
              // Select once. Android's selectTextOnFocus can select again when the age label resizes.
              if (value) input.current?.setSelection(0, value.length);
            }}
            onBlur={() => setFocused(false)}
            style={[
              s.input,
              tile && s.weight,
              !tile && !dateFormat && s.right,
              { color: c.text },
            ]}
          />
          {unit && <Text style={[s.unit, { color: c.muted }]}>{unit}</Text>}
          {dateDetail && (
            <View
              style={[s.age, { backgroundColor: focused ? c.soft : c.surface }]}
            >
              <Text style={[s.ageText, { color: c.accent }]}>{dateDetail}</Text>
            </View>
          )}
        </View>
      </Pressable>
      {error && (
        <Text accessibilityRole="alert" style={[s.note, { color: c.danger }]}>
          {error}
        </Text>
      )}
    </View>
  );
}

export function ProfileMeasurements({
  draft,
  birthDateText,
  nowDate,
  disabled,
  onChange,
  onChangeBirthDate,
  errorText,
}: Props) {
  const c = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const { locale, weightUnit, measurementUnit } = draft;
  const t = (key: OnboardingMessageKey) => tOnboarding(locale, key);
  const age = computeAgeYears(draft.birthDate, nowDate);
  const narrow = Math.min(width, 650) / fontScale < 330;
  return (
    <View style={s.form}>
      <View style={s.group}>
        <View style={[s.weights, narrow && s.vertical]}>
          <MeasureField
            tile={!narrow}
            id="onboarding-weight"
            title={t('onboarding.review.weight')}
            label={t(
              weightUnit === 'lb'
                ? 'onboarding.field.weightLb'
                : 'onboarding.field.weightKg',
            )}
            icon="scale"
            unit={weightUnit}
            value={localizedMeasurement(draft.weightKgText, locale)}
            disabled={disabled}
            onChange={(weightKgText) => onChange({ weightKgText })}
            error={errorText('weightKg')}
          />
          <MeasureField
            tile={!narrow}
            id="onboarding-target-weight"
            title={t('onboarding.review.targetWeight')}
            label={t(
              weightUnit === 'lb'
                ? 'onboarding.field.targetWeightLb'
                : 'onboarding.field.targetWeightKg',
            )}
            icon="target"
            unit={weightUnit}
            value={localizedMeasurement(draft.targetWeightKgText, locale)}
            disabled={disabled}
            onChange={(targetWeightKgText) => onChange({ targetWeightKgText })}
            error={errorText('targetWeightKg')}
          />
        </View>
        <MeasureField
          id="onboarding-height"
          title={t('onboarding.review.height')}
          label={t(
            measurementUnit === 'in'
              ? 'onboarding.field.heightIn'
              : 'onboarding.field.heightCm',
          )}
          icon="ruler"
          unit={measurementUnit}
          value={localizedMeasurement(draft.heightCmText, locale)}
          disabled={disabled}
          onChange={(heightCmText) => onChange({ heightCmText })}
          error={errorText('heightCm')}
        />
        <MeasureField
          id="onboarding-birth-date"
          title={t('onboarding.review.birthDate')}
          label={t('onboarding.field.birthDateLocal')}
          icon="calendar-days"
          dateFormat={t('onboarding.sport.dateFormat')}
          value={birthDateText}
          disabled={disabled}
          onChange={onChangeBirthDate}
          age={
            age !== null && age >= 10 && age <= 120
              ? tOnboarding(locale, 'onboarding.sport.age', { count: age })
              : undefined
          }
          error={errorText('birthDate')}
        />
      </View>
      <View style={s.group}>
        <View style={s.titleRow}>
          <Text style={[s.title, { color: c.text }]}>
            {t('onboarding.sport.sex')}
          </Text>
          <Text style={[s.note, { color: c.muted }]}>
            {t('onboarding.optional')}
          </Text>
        </View>
        <ProfileSegments
          options={profileBiologicalSexValues}
          value={draft.biologicalSex}
          disabled={disabled}
          vertical={narrow}
          label={(sex) => t(`onboarding.sex.${sex}`)}
          onSelect={(sex) =>
            onChange({
              biologicalSex: draft.biologicalSex === sex ? undefined : sex,
            })
          }
        />
        <View style={s.noteRow}>
          <Icon name="info" color={c.muted} size={15} />
          <Text style={[s.note, { color: c.muted }]}>
            {t('onboarding.sport.sexHint')}
          </Text>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  form: { gap: 20, paddingVertical: 5 },
  group: { gap: 10 },
  weights: { flexDirection: 'row', gap: 10 },
  field: { gap: 4, minWidth: 0 },
  tile: { flexGrow: 1, flexBasis: 0 },
  box: {
    borderRadius: radius.md,
    paddingHorizontal: 13,
    paddingTop: 12,
    paddingBottom: 5,
    borderWidth: 1.5,
  },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 5,
    gap: 10,
  },
  grow: { flex: 1 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  label: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.35,
    flexShrink: 1,
  },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    paddingVertical: 4,
    paddingHorizontal: 0,
    fontSize: 20,
    fontFamily: fontFace(700),
    letterSpacing: -0.5,
  },
  weight: { fontSize: 26, fontFamily: fontFace(800) },
  right: { textAlign: 'right' },
  unit: { fontSize: 15, fontWeight: '600' },
  age: { borderRadius: radius.sm, paddingVertical: 4, paddingHorizontal: 10 },
  ageText: { fontSize: 13, fontWeight: '700' },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  title: { fontSize: 16, fontWeight: '800', letterSpacing: -0.5 },
  vertical: { flexDirection: 'column' },
  noteRow: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  note: { fontSize: 13, fontWeight: '500', flexShrink: 1 },
});
