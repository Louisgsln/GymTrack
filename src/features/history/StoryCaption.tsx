import { Text } from 'react-native-svg';
import { fontFace } from '../../theme/typography';

export function Caption({
  children,
  y,
  x = 540,
  size,
  width = 900,
  color = '#FFFFFF',
  weight = '800',
  align = 'middle',
  tracking = 0,
}: {
  children: string;
  tracking?: number;
  x?: number;
  y: number;
  size: number;
  width?: number;
  color?: string;
  weight?: '600' | '700' | '800';
  align?: 'middle' | 'start' | 'end';
}) {
  const chars = Array.from(children.trim().replace(/\s+/gu, ' '));
  const value =
    chars.length > 32 ? chars.slice(0, 31).join('') + '…' : chars.join('');
  // Keep long names and localized numbers inside the printable area.
  const length = Array.from(value).reduce(
    (total, ch) =>
      total +
      (/[ilI1. :’]/.test(ch)
        ? 0.36
        : /[a-zà-ÿ\d]/.test(ch)
          ? 0.64
          : /[A-Z]/.test(ch)
            ? 0.79
            : 1.05),
    0,
  );
  const fontSize = Math.min(
    size,
    width /
      Math.max(
        1,
        length +
          (chars.length > 32 ? 32 : chars.length) * Math.max(0, tracking),
      ),
  );
  // Android converts glyphs to paths. Even-odd fill preserves the counters
  // in Manrope letters such as the "b" in Orbit and the "g" in kg.
  return (
    <Text
      x={x}
      y={y}
      textAnchor={align}
      fill={color}
      fillRule="evenodd"
      fontFamily={fontFace(weight)}
      fontWeight={weight}
      fontSize={fontSize}
      letterSpacing={fontSize * tracking}
    >
      {value}
    </Text>
  );
}
