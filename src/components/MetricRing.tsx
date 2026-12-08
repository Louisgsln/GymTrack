import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { AppText } from './AppText';
import { useTheme } from '../theme/useTheme';

export function MetricRing({ percent }: { percent: number }) {
  const c = useTheme();
  const radius = 32,
    length = 2 * Math.PI * radius;
  const fraction = Math.max(0, Math.min(100, percent)) / 100;
  return (
    <View
      accessible
      accessibilityLabel={Math.round(percent) + ' %'}
      style={{
        width: 76,
        height: 76,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg
        width={76}
        height={76}
        viewBox="0 0 76 76"
        style={{ position: 'absolute' }}
      >
        <Circle
          cx={38}
          cy={38}
          r={radius}
          fill="none"
          stroke={c.raised}
          strokeWidth={5}
        />
        {fraction > 0 && (
          <Circle
            cx={38}
            cy={38}
            r={radius}
            fill="none"
            stroke={c.accent}
            strokeWidth={5}
            strokeLinecap="round"
            strokeDasharray={[length, length]}
            strokeDashoffset={length * (1 - fraction)}
            rotation={-90}
            origin="38,38"
          />
        )}
      </Svg>
      <AppText style={{ fontWeight: '700', fontSize: 16, color: c.text }}>
        {Math.round(percent) + '%'}
      </AppText>
    </View>
  );
}
