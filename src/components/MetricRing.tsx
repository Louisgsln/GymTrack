import { memo } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { AppText } from './AppText';
import { useTheme } from '../theme/useTheme';

export const MetricRing = memo(function MetricRing({
  percent,
}: {
  percent: number;
}) {
  const c = useTheme();
  if (!Number.isFinite(percent)) return null;
  const radius = 48,
    length = 2 * Math.PI * radius;
  const fraction = Math.max(0, Math.min(100, percent)) / 100;
  const angle = 2 * Math.PI * fraction;
  const label = Math.round(percent);
  return (
    <View
      accessible
      accessibilityLabel={label + ' %'}
      style={{
        width: '29%',
        minWidth: 74,
        maxWidth: 92,
        aspectRatio: 1,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 110 110"
        style={{ position: 'absolute' }}
        accessible={false}
      >
        <Circle
          cx={55}
          cy={55}
          r={radius}
          fill="none"
          stroke={c.soft}
          strokeWidth={10}
        />
        {fraction > 0 && (
          <>
            <Circle
              cx={55}
              cy={55}
              r={radius}
              fill="none"
              stroke={c.accent}
              strokeWidth={10}
              strokeLinecap="round"
              strokeDasharray={[length, length]}
              strokeDashoffset={length * (1 - fraction)}
              rotation={-90}
              origin="55,55"
            />
            <Circle
              cx={55 + radius * Math.sin(angle)}
              cy={55 - radius * Math.cos(angle)}
              r={2.5}
              fill={c.surface}
            />
          </>
        )}
      </Svg>
      <AppText
        adjustsFontSizeToFit
        numberOfLines={1}
        style={{
          maxWidth: '73%',
          fontWeight: '800',
          fontSize: 22,
          letterSpacing: -0.9,
          color: c.text,
        }}
      >
        {label}
        <AppText style={{ fontWeight: '700', fontSize: 15, color: c.text }}>
          {' '}
          %
        </AppText>
      </AppText>
    </View>
  );
});
