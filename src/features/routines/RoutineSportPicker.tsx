import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Sheet } from '../../components/mobile';
import { BrandPhoto } from '../../components/BrandArt';
import { usePreferences } from '../../store/preferences';
import { inset } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import type { RoutineSport } from './RoutineSportsPager';

export function RoutineSportPicker({
  canCreateStrength,
  canCreateRun,
  onChoose,
  onClose,
}: {
  canCreateStrength: boolean;
  canCreateRun: boolean;
  onChoose: (sport: RoutineSport) => void;
  onClose: () => void;
}) {
  const c = useTheme();
  const fr = usePreferences((s) => s.locale === 'fr');
  const [next, setNext] = useState<RoutineSport | null>(null);
  function choose(sport: RoutineSport) {
    // iOS must finish dismissing this modal before presenting the editor.
    if (Platform.OS === 'ios') setNext(sport);
    else onChoose(sport);
  }
  return (
    <Sheet
      title={fr ? 'Quel sport ?' : 'Which sport?'}
      visible={!next}
      onClose={onClose}
      onDismiss={next ? () => onChoose(next) : undefined}
    >
      <View style={s.choices}>
        {(['strength', 'running'] as const).map((sport) => {
          const running = sport === 'running';
          const label = running ? 'Running' : fr ? 'Musculation' : 'Strength';
          const disabled = running ? !canCreateRun : !canCreateStrength;
          return (
            <Pressable
              key={sport}
              testID={`routine-create-${sport}`}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() => choose(sport)}
              style={({ pressed }) => [
                s.choice,
                inset(c),
                {
                  opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
                },
              ]}
            >
              <View style={s.art}>
                <BrandPhoto
                  scene={running ? 'run' : 'strength'}
                  width="100%"
                  style={s.photo}
                />
              </View>
              <AppText
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[s.label, { color: c.text }]}
              >
                {label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  choices: { flexDirection: 'row', gap: 12, paddingVertical: 4 },
  choice: {
    flex: 1,
    alignItems: 'center',
    overflow: 'hidden',
    paddingBottom: 16,
    gap: 5,
  },
  art: {
    width: '100%',
    aspectRatio: 1.65,
    overflow: 'hidden',
    marginBottom: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photo: { borderRadius: 0, height: '130%', aspectRatio: undefined },
  label: {
    paddingHorizontal: 6,
    fontWeight: '700',
    fontSize: 17,
    letterSpacing: -0.4,
  },
});
