import { memo } from 'react';
import { Pressable, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { iconPaths, type IconName } from '../theme/icons';
import { radius } from '../theme/radius';
import { useTheme } from '../theme/useTheme';
import { AppText } from './AppText';

const MAX_ICON_XML_CACHE_SIZE = 512;
const iconXmlCache = new Map<string, string>();

const MemoSvgXml = memo(function MemoSvgXml({
  xml,
  width,
  height,
}: {
  xml: string;
  width: number;
  height: number;
}) {
  return <SvgXml xml={xml} width={width} height={height} accessible={false} />;
});

export function getIconSvgXml(
  name: IconName,
  color: string,
  filled = false,
): string {
  const key = `${name}|${color}|${filled ? 1 : 0}`;
  const cached = iconXmlCache.get(key);
  if (cached !== undefined) return cached;
  const xml =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="' +
    (filled ? color : 'none') +
    '" stroke="' +
    color +
    '" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
    iconPaths[name].replaceAll('currentColor', color) +
    '</svg>';
  if (iconXmlCache.size >= MAX_ICON_XML_CACHE_SIZE) {
    iconXmlCache.clear();
  }
  iconXmlCache.set(key, xml);
  return xml;
}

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
  const xml = getIconSvgXml(name, color, filled);
  return <MemoSvgXml xml={xml} width={size} height={size} />;
}
export function IconButton({
  name,
  label,
  onPress,
  onPressIn,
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
  onPressIn?: () => void;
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
  // Keep the touch target generous without making adjacent controls touch.
  const quiet = name === 'ellipsis' || name === 'trash';
  const framed = !quiet || selected;
  const side = Math.max(34, size + 12);
  const ink = color ?? (quiet && !selected ? c.muted : c.accent);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPressIn={onPressIn}
      onPress={onPress}
      style={({ pressed }) => ({
        opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
        minWidth: 44,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
      })}
    >
      <View
        style={{
          minWidth: side,
          minHeight: side,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: radius.sm,
          backgroundColor:
            backgroundColor ??
            (selected ? c.selected : framed ? c.iconSurface : 'transparent'),
          borderWidth: 1,
          borderColor:
            borderColor ??
            (selected
              ? c.accent
              : framed && !backgroundColor
                ? c.iconEdge
                : 'transparent'),
        }}
      >
        <Icon name={name} color={ink} size={size} />
      </View>
      {badge !== undefined && badge > 0 && (
        <View
          style={{
            position: 'absolute',
            right: 0,
            top: 0,
            minWidth: 18,
            minHeight: 18,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: radius.pill,
            paddingHorizontal: 4,
            borderWidth: 1,
            borderColor: c.surface,
            backgroundColor: c.primary,
          }}
        >
          <AppText
            style={{
              fontSize: 10,
              lineHeight: 14,
              fontWeight: '700',
              color: c.onPrimary,
            }}
          >
            {badge > 99 ? '99+' : badge}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}
