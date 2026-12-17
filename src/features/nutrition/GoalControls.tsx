import { useState, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import type { IconName } from '../../theme/icons';
import { radius } from '../../theme/radius';
import { fontFace } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

export function GoalSection({
  title,
  icon,
  hint,
  children,
}: PropsWithChildren<{ title: string; icon?: IconName; hint?: string }>) {
  const c = useTheme();
  return (
    <View style={s.section}>
      <View style={s.line}>
        {icon && <Icon name={icon} size={19} color={c.accent} />}
        <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>
          {title}
        </Text>
      </View>
      {hint && <Text style={[s.hint, { color: c.muted }]}>{hint}</Text>}
      {children}
    </View>
  );
}

export function GoalChoices<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; shortLabel?: string }[];
  onChange: (value: T) => void;
}) {
  const c = useTheme();
  return (
    <View style={s.field}>
      <Text style={[s.caption, { color: c.muted }]}>{label}</Text>
      <View style={s.choices}>
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              style={({ pressed }) => [
                s.option,
                {
                  backgroundColor: selected ? c.selected : c.raised,
                  borderColor: selected ? c.accent : c.border,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <Text
                style={[s.choiceText, { color: selected ? c.accent : c.text }]}
              >
                {option.shortLabel ?? option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function GoalNumber({
  label,
  shortLabel,
  value,
  onChange,
  unit,
  signed,
  placeholder,
  error,
  locale = 'fr',
}: {
  label: string;
  shortLabel?: string;
  value: string;
  onChange: (value: string) => void;
  unit?: string;
  signed?: boolean;
  locale?: 'fr' | 'en';
  placeholder?: string;
  error?: string;
}) {
  const c = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[s.field, s.number]}>
      <Text style={[s.caption, { color: c.muted }]}>{shortLabel ?? label}</Text>
      <View
        style={[
          s.control,
          {
            backgroundColor: c.raised,
            borderColor: error ? c.danger : focused ? c.accent : c.border,
          },
        ]}
      >
        {signed && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              (locale === 'fr' ? 'Inverser le signe de ' : 'Change sign for ') +
              label
            }
            style={s.sign}
            hitSlop={4}
            onPress={() =>
              onChange(
                value.startsWith('-')
                  ? value.slice(1)
                  : '-' + value.replace(/^\+/, ''),
              )
            }
          >
            <Text style={{ fontWeight: '700', fontSize: 18, color: c.accent }}>
              ±
            </Text>
          </Pressable>
        )}
        <TextInput
          accessibilityLabel={label}
          keyboardType={signed ? 'numeric' : 'decimal-pad'}
          selectTextOnFocus
          returnKeyType="done"
          value={value}
          onChangeText={onChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder ?? '—'}
          placeholderTextColor={c.muted}
          style={[s.input, { color: c.text }]}
        />
        {unit && <Text style={[s.unit, { color: c.muted }]}>{unit}</Text>}
      </View>
      {error && (
        <Text accessibilityRole="alert" style={[s.hint, { color: c.danger }]}>
          {error}
        </Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  section: { gap: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.4,
    flexShrink: 1,
  },
  hint: { fontSize: 13, lineHeight: 18 },
  field: { gap: 6 },
  caption: { fontSize: 14, fontWeight: '600', letterSpacing: -0.2 },
  choices: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  option: {
    minHeight: 44,
    flexGrow: 1,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  choiceText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  number: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 74 },
  control: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    gap: 3,
    paddingHorizontal: 9,
  },
  sign: {
    minHeight: 44,
    width: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -5,
  },
  input: {
    flex: 1,
    padding: 0,
    minWidth: 0,
    minHeight: 44,
    fontFamily: fontFace('700'),
    fontSize: 16,
  },
  unit: { fontSize: 13, flexShrink: 1 },
});
