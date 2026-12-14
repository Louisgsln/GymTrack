import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { useTheme } from '../../theme/useTheme';
import { GoalBackdrop } from './SportsProfile';

export function ProfileSegments<T extends string>({
  options,
  value,
  label,
  onSelect,
  disabled,
  vertical,
  compact,
}: {
  options: readonly T[];
  value?: T;
  label?: (option: T) => string;
  onSelect(option: T): void;
  disabled: boolean;
  vertical?: boolean;
  compact?: boolean;
}) {
  const c = useTheme();
  return (
    <View
      style={[
        s.segmented,
        { backgroundColor: c.raised },
        vertical && s.vertical,
      ]}
    >
      {options.map((option) => {
        const selected = value === option;
        const title = label?.(option) ?? option;
        return (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityLabel={title}
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => onSelect(option)}
            style={({ pressed }) => [
              s.option,
              compact && s.compact,
              !vertical && options.length === 2 && s.equal,
              { opacity: disabled ? 0.55 : pressed ? 0.75 : 1 },
              selected && { backgroundColor: c.primary },
            ]}
          >
            {selected && <GoalBackdrop />}
            <Text
              style={[
                s.optionLabel,
                { color: selected ? c.onPrimary : c.text },
              ]}
            >
              {title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  segmented: { flexDirection: 'row', borderRadius: 18, padding: 4 },
  vertical: { flexDirection: 'column' },
  compact: { minHeight: 40 },
  equal: { flexBasis: 0 },
  option: {
    borderRadius: 15,
    minHeight: 44,
    padding: 7,
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  optionLabel: { fontSize: 14, fontWeight: '600', letterSpacing: -0.3 },
});
