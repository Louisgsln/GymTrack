import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tOnboarding } from '../../i18n/onboarding';
import { radius } from '../../theme/radius';
import { iconTile, inset, selectedSurface } from '../../theme/surfaces';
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
          const iconColor = checked ? c.accent : c.muted;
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
                  opacity: disabled ? 0.6 : pressed ? 0.78 : 1,
                },
              ]}
            >
              <View
                style={[
                  iconTile(c, 42),
                  {
                    borderRadius: 13,
                    ...(checked && {
                      backgroundColor: c.primary + '22',
                      borderColor: c.accent,
                    }),
                  },
                ]}
              >
                <View style={s.iconCluster}>
                  {option !== 'running' && (
                    <Icon
                      name="dumbbell"
                      size={option === 'both' ? 16 : 20}
                      color={iconColor}
                    />
                  )}
                  {option !== 'strength' && (
                    <Icon
                      name="runner"
                      size={option === 'both' ? 16 : 20}
                      color={iconColor}
                    />
                  )}
                </View>
              </View>
              <Text
                style={[
                  s.label,
                  stacked && s.wideLabel,
                  { color: checked ? c.accent : c.text },
                ]}
                numberOfLines={stacked ? undefined : 1}
                adjustsFontSizeToFit={!stacked}
                minimumFontScale={0.78}
              >
                {label}
              </Text>
              {checked && (
                <View
                  style={[
                    !stacked && s.tick,
                    s.checkDisc,
                    { backgroundColor: c.primary },
                  ]}
                >
                  <Icon name="check" size={11} color={c.onPrimary} />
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
  title: { fontSize: 15, fontWeight: '800', letterSpacing: -0.3 },
  choices: { gap: 8 },
  row: { flexDirection: 'row' },
  iconCluster: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  choice: { alignItems: 'center', borderRadius: radius.lg },
  tile: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 14,
    paddingHorizontal: 6,
    justifyContent: 'center',
    gap: 8,
  },
  wide: {
    flexDirection: 'row',
    minHeight: 58,
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 12,
  },
  label: { fontSize: 13, letterSpacing: -0.25, fontWeight: '700' },
  wideLabel: { flex: 1, fontSize: 15 },
  tick: { position: 'absolute', right: 7, top: 7 },
  checkDisc: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
