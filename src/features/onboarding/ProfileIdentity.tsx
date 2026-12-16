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
import {
  bodyMeasurementUnitValues,
  distanceUnitValues,
  profileLocaleValues,
  weightUnitValues,
} from '../../types/authSync';
import type { WizardDraftState } from './model';
import { ProfileSegments } from './ProfileSegments';

type Props = {
  draft: WizardDraftState;
  disabled: boolean;
  savedUsername?: string | null;
  onChange(
    patch: Partial<
      Pick<
        WizardDraftState,
        'displayName' | 'username' | 'locale' | 'distanceUnit'
      >
    >,
  ): void;
  onWeightUnitChange(unit: WizardDraftState['weightUnit']): void;
  onMeasurementUnitChange(unit: WizardDraftState['measurementUnit']): void;
  errorText(field: 'displayName' | 'username'): string | undefined;
};

function IdentityField({
  username = false,
  label,
  placeholder,
  value,
  disabled,
  error,
  onChange,
}: {
  username?: boolean;
  label: string;
  placeholder: string;
  value: string;
  disabled: boolean;
  error?: string;
  onChange(text: string): void;
}) {
  const c = useTheme();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  return (
    <>
      <Pressable
        accessible={false}
        disabled={disabled}
        onPress={() => input.current?.focus()}
        style={[
          s.field,
          {
            backgroundColor: focused ? c.surface : c.raised,
            borderColor: error ? c.danger : focused ? c.accent : c.edge,
          },
        ]}
      >
        <Icon
          name={username ? 'at' : 'circle-user-round'}
          size={22}
          color={c.accent}
        />
        <View style={s.value}>
          <Text style={[s.label, { color: c.muted }]}>{label}</Text>
          <TextInput
            ref={input}
            testID={
              username ? 'onboarding-username' : 'onboarding-display-name'
            }
            accessibilityLabel={label}
            style={[s.input, { color: c.text }]}
            editable={!disabled}
            maxLength={username ? undefined : 80}
            autoCapitalize={username ? 'none' : 'words'}
            autoCorrect={false}
            selectTextOnFocus
            placeholder={placeholder}
            placeholderTextColor={c.muted}
            selectionColor={c.accent + '40'}
            cursorColor={c.accent}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            value={value}
            onChangeText={onChange}
          />
        </View>
        <Icon name="pencil" size={17} color={c.accent} />
      </Pressable>
      {error && (
        <Text accessibilityRole="alert" style={[s.label, { color: c.danger }]}>
          {error}
        </Text>
      )}
    </>
  );
}

function UnitRow<T extends string>({
  icon,
  title,
  options,
  value,
  disabled,
  onSelect,
}: {
  icon: IconName;
  title: string;
  options: readonly T[];
  value: T;
  disabled: boolean;
  onSelect(unit: T): void;
}) {
  const c = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const stacked = (Math.min(width, 650) - 40) / fontScale < 280;
  return (
    <View style={[s.unitRow, stacked && s.stacked]}>
      <View style={s.unitTitle}>
        <Icon name={icon} color={c.accent} size={20} />
        <Text style={[s.unitLabel, { color: c.text }]}>{title}</Text>
      </View>
      <View style={!stacked && s.unitSwitch}>
        <ProfileSegments
          compact
          options={options}
          value={value}
          onSelect={onSelect}
          disabled={disabled}
        />
      </View>
    </View>
  );
}

export function ProfileIdentity({
  draft,
  disabled,
  savedUsername,
  onChange,
  onWeightUnitChange,
  onMeasurementUnitChange,
  errorText,
}: Props) {
  const c = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const t = (key: OnboardingMessageKey) => tOnboarding(draft.locale, key);
  return (
    <View style={s.form}>
      <View style={s.group}>
        <IdentityField
          label={t('onboarding.field.displayName')}
          placeholder={t('onboarding.field.displayNamePlaceholder')}
          value={draft.displayName}
          disabled={disabled}
          error={errorText('displayName')}
          onChange={(displayName) => onChange({ displayName })}
        />
        {savedUsername ? (
          <View style={s.handleRow}>
            <Text selectable style={[s.handle, { color: c.text }]}>
              {'@' + savedUsername}
            </Text>
            <View style={s.lock}>
              <Icon name="lock" size={15} color={c.muted} />
              <Text style={[s.label, { color: c.muted }]}>
                {t('onboarding.sport.usernameLocked')}
              </Text>
            </View>
          </View>
        ) : (
          <>
            <IdentityField
              username
              label={t('onboarding.field.username')}
              placeholder={t('onboarding.field.usernamePlaceholder')}
              value={draft.username}
              disabled={disabled}
              error={errorText('username')}
              onChange={(text) =>
                onChange({
                  username: text.trim().replace(/^@/, '').toLowerCase(),
                })
              }
            />
            <Text style={[s.label, { color: c.muted }]}>
              {t('onboarding.sport.usernameHint')}
            </Text>
          </>
        )}
      </View>
      <View style={s.group}>
        <Text style={[s.heading, { color: c.text }]}>
          {t('onboarding.field.locale')}
        </Text>
        <ProfileSegments
          options={profileLocaleValues}
          label={(loc) => t(`onboarding.locale.${loc}`)}
          value={draft.locale}
          disabled={disabled}
          vertical={(Math.min(width, 650) - 40) / fontScale < 200}
          onSelect={(locale) => onChange({ locale })}
        />
      </View>
      <View style={s.group}>
        <Text style={[s.heading, { color: c.text }]}>
          {t('onboarding.review.units')}
        </Text>
        <UnitRow
          icon="scale"
          title={t('onboarding.field.weightUnit')}
          options={weightUnitValues}
          value={draft.weightUnit}
          disabled={disabled}
          onSelect={onWeightUnitChange}
        />
        <UnitRow
          icon="footprints"
          title={t('onboarding.field.distanceUnit')}
          options={distanceUnitValues}
          value={draft.distanceUnit}
          disabled={disabled}
          onSelect={(distanceUnit) => onChange({ distanceUnit })}
        />
        <UnitRow
          icon="ruler"
          title={t('onboarding.field.measurementUnit')}
          options={bodyMeasurementUnitValues}
          value={draft.measurementUnit}
          disabled={disabled}
          onSelect={onMeasurementUnitChange}
        />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  form: { gap: 14, paddingTop: 2, paddingBottom: 4 },
  group: { gap: 7 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1.5,
    borderRadius: radius.md,
  },
  value: { flex: 1, minWidth: 0 },
  label: { fontSize: 13, fontWeight: '500' },
  handleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 3,
    paddingHorizontal: 10,
    gap: 7,
  },
  handle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  lock: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  input: {
    padding: 0,
    minHeight: 30,
    fontSize: 18,
    fontFamily: fontFace(700),
    letterSpacing: -0.35,
  },
  heading: { fontSize: 16, fontWeight: '800', letterSpacing: -0.5 },
  unitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  unitTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: 9,
  },
  unitLabel: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  unitSwitch: { width: '45%' },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
});
