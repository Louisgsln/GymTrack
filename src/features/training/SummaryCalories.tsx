import { type ComponentRef, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import type { WorkoutReview } from '../../services/workoutSummary';
import { usePreferences } from '../../store/preferences';
import { fontFace } from '../../theme/typography';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { fromKg } from './calculations';

export function SummaryCalories({
  estimate,
  value,
  onChange,
  locked,
}: {
  estimate: WorkoutReview['calorieEstimate'];
  value: string;
  onChange(value: string): void;
  locked: boolean;
}) {
  const c = useTheme();
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const unit = usePreferences((s) => s.weightUnit);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const automatic = estimate && !value.trim();
  const heading = t(automatic ? 'summaryEstimate' : 'summaryEnergy');
  const weight =
    estimate &&
    fromKg(estimate.weightKg, unit).toLocaleString(locale, {
      maximumFractionDigits: 1,
    });
  const source =
    estimate &&
    t(
      estimate.source === 'measurement'
        ? 'summaryLastWeight'
        : estimate.source === 'profile'
          ? 'summaryProfileWeight'
          : 'summaryDefaultWeight',
    );
  const hint = automatic ? source + ' · ' + weight + ' ' + unit : undefined;
  const suggested = estimate ? String(estimate.kcal) : '';
  return (
    <View style={[s.row, { borderColor: c.border }]}>
      <View style={s.label}>
        <View style={s.heading}>
          <Icon name="flame" size={19} color={c.accent} />
          <AppText style={[s.title, { color: c.text }]}>{heading}</AppText>
        </View>
        {hint && <AppText style={[s.hint, { color: c.muted }]}>{hint}</AppText>}
        {!automatic && estimate && (
          <Pressable
            testID="summary-restore-estimate"
            accessibilityRole="button"
            accessibilityLabel={t('summaryUseEstimate')}
            accessibilityValue={{ text: suggested + ' kcal' }}
            disabled={locked}
            style={s.restore}
            hitSlop={6}
            onPress={() => {
              input.current?.blur();
              onChange('');
            }}
          >
            <Icon name="refresh-cw" size={13} color={c.accent} />
            <AppText style={[s.hint, { color: c.accent }]}>
              {t('summaryUseEstimate')}
            </AppText>
          </Pressable>
        )}
      </View>
      <Pressable
        accessible={false}
        disabled={locked}
        onPress={() => input.current?.focus()}
        style={[
          s.amount,
          {
            backgroundColor: c.soft,
            borderColor: focused ? c.accent : 'transparent',
          },
        ]}
      >
        {automatic && (
          <AppText style={[s.approx, { color: c.accent }]}>≈</AppText>
        )}
        <TextInput
          ref={input}
          accessibilityLabel={t('summaryCalories')}
          accessibilityHint={hint}
          testID="summary-kcal"
          placeholder={suggested || '—'}
          placeholderTextColor={automatic ? c.accent : c.muted}
          selectionColor={c.accent + '40'}
          cursorColor={c.accent}
          value={automatic && !focused ? suggested : value}
          maxLength={12}
          keyboardType="decimal-pad"
          editable={!locked}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChangeText={onChange}
          style={[s.kcal, { color: c.accent }]}
        />
        <AppText style={[s.unit, { color: c.accent }]}>kcal</AppText>
        <View style={s.edit}>
          <Icon name="pencil" size={14} color={c.accent} />
        </View>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  label: { flexGrow: 1, flexShrink: 1, gap: 3 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  hint: { fontSize: 12, lineHeight: 17, fontWeight: '600', flexShrink: 1 },
  amount: {
    paddingLeft: 9,
    paddingRight: 4,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  approx: { fontSize: 17, fontWeight: '700' },
  kcal: {
    fontFamily: fontFace('800'),
    fontSize: 20,
    textAlign: 'right',
    padding: 0,
    minHeight: 44,
    minWidth: 13,
    maxWidth: 112,
  },
  unit: { fontSize: 13, fontWeight: '700' },
  edit: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 27,
    height: 40,
  },
  restore: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 24,
  },
});
