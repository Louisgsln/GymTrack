import {
  Text,
  type StyleProp,
  type TextProps,
  type TextStyle,
} from 'react-native';
import { fontFace } from '../theme/typography';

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
  const numeric =
    typeof children === 'number' ||
    (typeof children === 'string' && /^[+−-]?\d[\d\s.,:%/×]*$/.test(children));
  return (
    <Text
      {...props}
      style={[
        { fontVariant: ['tabular-nums'] },
        style,
        { fontFamily: fontFace(weight, numeric), fontWeight: 'normal' },
      ]}
    >
      {children}
    </Text>
  );
}
