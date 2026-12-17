import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../theme/useTheme';

/** Leave space for both sports when the day's sessions exceed the preview. */
export function SessionDots({
  strength,
  runs,
  selected = false,
}: {
  strength: number;
  runs: number;
  selected?: boolean;
}) {
  const c = useTheme();
  const count = Math.min(3, strength + runs);
  const lifts = Math.min(strength, runs ? 2 : 3);
  return (
    <View style={s.dots}>
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          style={[
            s.dot,
            i < lifts && s.strengthMark,
            {
              backgroundColor: selected
                ? c.onPrimary
                : i < lifts
                  ? c.azure
                  : c.accent,
            },
          ]}
        />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  dots: { flexDirection: 'row', gap: 3, height: 5, justifyContent: 'center' },
  dot: { width: 5, height: 5, borderRadius: 3 },
  strengthMark: { width: 9, borderRadius: 2 },
});
