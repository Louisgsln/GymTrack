import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { radius } from '../../theme/radius';
import { inset, selectedSurface } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';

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
        inset(c),
        { borderColor: c.edge, borderWidth: 1 },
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
              selected && selectedSurface(c),
            ]}
          >
            <Text
              style={[
                s.optionLabel,
                {
                  color: selected ? c.accent : c.muted,
                  fontWeight: selected ? '800' : '600',
                },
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
  segmented: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: radius.pill,
  },
  vertical: { flexDirection: 'column', borderRadius: radius.md },
  compact: { minHeight: 38 },
  equal: { flexBasis: 0 },
  option: {
    borderRadius: radius.pill,
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  optionLabel: { fontSize: 13, letterSpacing: -0.2 },
});
