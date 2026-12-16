import { Pressable, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { iconPaths, type IconName } from '../theme/icons';
import { useTheme } from '../theme/useTheme';
import { AppText } from './AppText';

export function Icon({
  name,
  color,
  size = 21,
  filled = false,
}: {
  name: IconName;
  color: string;
  size?: number;
  filled?: boolean;
}) {
  const xml =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="' +
    (filled ? color : 'none') +
    '" stroke="' +
    color +
    '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    iconPaths[name].replaceAll('currentColor', color) +
    '</svg>';
  return <SvgXml xml={xml} width={size} height={size} accessible={false} />;
}
export function IconButton({
  name,
  label,
  onPress,
  badge,
  disabled = false,
  color,
  backgroundColor,
  borderColor,
  size = 21,
  selected,
  testID,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
  badge?: number;
  disabled?: boolean;
  color?: string;
  backgroundColor?: string;
  borderColor?: string;
  size?: number;
  selected?: boolean;
  testID?: string;
}) {
  const c = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        opacity: disabled ? 0.45 : pressed && backgroundColor ? 0.8 : 1,
        minWidth: 44,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 10,
        backgroundColor: backgroundColor ?? (pressed ? c.soft : 'transparent'),
        ...(borderColor ? { borderWidth: 1, borderColor } : {}),
      })}
    >
      <Icon name={name} color={color ?? c.text} size={size} />
      {badge !== undefined && badge > 0 && (
        <View
          style={{
            position: 'absolute',
            right: 0,
            top: 0,
            borderRadius: 10,
            paddingHorizontal: 3,
            backgroundColor: c.accent,
          }}
        >
          <AppText
            style={{ fontSize: 10, fontWeight: '700', color: c.accentText }}
          >
            {badge > 99 ? '99+' : badge}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}
