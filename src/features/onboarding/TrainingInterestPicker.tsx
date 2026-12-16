import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tOnboarding } from '../../i18n/onboarding';
import { inset, selectedSurface } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import {
  trainingInterestSchema,
  type TrainingInterest,
} from '../../types/authSync';

interface Props {
  locale: 'fr' | 'en';
  value: TrainingInterest;
  disabled: boolean;
  onSelect: (value: TrainingInterest) => void;
}

export function TrainingInterestPicker({
  locale,
  value,
  disabled,
  onSelect,
}: Props) {
  const c = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 330;
  const title = tOnboarding(locale, 'onboarding.field.trainingInterest');
  return (
    <View style={s.group}>
      <Text style={[s.title, { color: c.text }]}>{title}</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={title}
        style={[s.choices, !stacked && s.row]}
      >
        {trainingInterestSchema.options.map((option) => {
          const checked = option === value;
          const label = tOnboarding(locale, `onboarding.interest.${option}`);
          const color = c.accent;
          return (
            <Pressable
              key={option}
              testID={`onboarding-interest-${option}`}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ checked, disabled }}
              disabled={disabled}
              onPress={() => {
                if (!checked) onSelect(option);
              }}
              style={({ pressed }) => [
                s.choice,
                stacked ? s.wide : s.tile,
                {
                  ...inset(c),
                  borderWidth: 1,
                  borderColor: c.edge,
                  ...(checked && selectedSurface(c)),
                  opacity: disabled ? 0.66 : pressed ? 0.78 : 1,
                },
              ]}
            >
              <View style={s.row}>
                {option !== 'running' && (
                  <Icon name="dumbbell" size={22} color={color} />
                )}
                {option !== 'strength' && (
                  <Icon name="runner" size={22} color={color} />
                )}
              </View>
              <Text
                style={[
                  s.label,
                  stacked && s.wideLabel,
                  { color: checked ? c.accent : c.text },
                ]}
                numberOfLines={stacked ? undefined : 1}
                adjustsFontSizeToFit={!stacked}
                minimumFontScale={0.8}
              >
                {label}
              </Text>
              {checked && (
                <View style={!stacked && s.tick}>
                  <Icon name="check" size={stacked ? 18 : 13} color={color} />
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  group: { gap: 10 },
  title: { fontSize: 17, fontWeight: '700', letterSpacing: -0.5 },
  choices: { gap: 7 },
  row: { flexDirection: 'row' },
  choice: { alignItems: 'center', paddingVertical: 12 },
  tile: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 3,
    justifyContent: 'center',
    gap: 7,
  },
  wide: { flexDirection: 'row', minHeight: 48, paddingHorizontal: 14, gap: 12 },
  label: { fontSize: 13, letterSpacing: -0.35, fontWeight: '700' },
  wideLabel: { flex: 1, fontSize: 15 },
  tick: { position: 'absolute', right: 4, top: 4 },
});
