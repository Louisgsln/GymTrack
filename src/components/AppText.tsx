import {
  Text,
  type StyleProp,
  type TextProps,
  type TextStyle,
} from 'react-native';
import { fontFace, splitMeasurements } from '../theme/typography';

function weightFrom(style: StyleProp<TextStyle>): TextStyle['fontWeight'] {
  if (Array.isArray(style)) {
    for (let i = style.length - 1; i >= 0; i--) {
      const weight = weightFrom(style[i]);
      if (weight !== undefined) return weight;
    }
  } else if (style && typeof style === 'object' && 'fontWeight' in style) {
    return style.fontWeight;
  }
}

/** Real text nodes preserve selection, accessibility and system font scaling. */
export function AppText({ children, style, ...props }: TextProps) {
  const weight = weightFrom(style);
  const label =
    typeof children === 'number' || typeof children === 'string'
      ? String(children)
      : Array.isArray(children) &&
          children.every((v) => ['string', 'number'].includes(typeof v))
        ? children.join('')
        : undefined;
  const runs = label === undefined ? [] : splitMeasurements(label);
  const numeric = runs.length === 1 && runs[0]!.numeric;
  const base = {
    fontFamily: fontFace(weight, numeric),
    fontWeight: 'normal' as const,
  };
  return (
    <Text {...props} style={[style, base]}>
      {runs.length > 1
        ? runs.map((run, i) =>
            run.numeric ? (
              <Text
                key={i}
                style={{
                  fontFamily: fontFace(weight, true),
                  fontVariant: ['tabular-nums'],
                }}
              >
                {run.text}
              </Text>
            ) : (
              run.text
            ),
          )
        : children}
    </Text>
  );
}
