import { memo } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { palettes } from '../theme/colors';
import { AppText } from './AppText';
import { useTheme } from '../theme/useTheme';

export const MetricRing = memo(function MetricRing({
  percent,
}: {
  percent: number;
}) {
  const c = useTheme();
  const dark = c === palettes.dark;
  if (!Number.isFinite(percent)) return null;
  const radius = 46,
    length = 2 * Math.PI * radius;
  const fraction = Math.max(0, Math.min(100, percent)) / 100;
  const angle = 2 * Math.PI * fraction;
  const label = Math.round(percent);
  const gradId = dark ? 'ringGlacierDark' : 'ringGlacierLight';
  const trackColor = dark
    ? 'rgba(112, 232, 255, 0.14)'
    : 'rgba(0, 104, 158, 0.12)';
  const stop0 = dark ? '#BDF9FF' : '#00A4DB';
  const stop1 = dark ? '#70E8FF' : '#007FC9';
  const stop2 = dark ? '#199FE4' : '#004E7A';
  const dotX = (56 + radius * Math.sin(angle)).toFixed(2);
  const dotY = (56 - radius * Math.cos(angle)).toFixed(2);
  const dashOffset = (length * (1 - fraction)).toFixed(2);
  const lenStr = length.toFixed(2);
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112">
    <defs>
      <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${stop0}"/>
        <stop offset="55%" stop-color="${stop1}"/>
        <stop offset="100%" stop-color="${stop2}"/>
      </linearGradient>
    </defs>
    <circle cx="56" cy="56" r="${radius}" fill="none" stroke="${trackColor}" stroke-width="11"/>
    ${
      fraction > 0
        ? `<circle cx="56" cy="56" r="${radius}" fill="none" stroke="url(#${gradId})" stroke-width="11" stroke-linecap="round" stroke-dasharray="${lenStr} ${lenStr}" stroke-dashoffset="${dashOffset}" transform="rotate(-90 56 56)"/>
           <circle cx="${dotX}" cy="${dotY}" r="2.8" fill="${c.surface}"/>`
        : ''
    }
  </svg>`;
  return (
    <View
      accessible
      accessibilityLabel={label + ' %'}
      style={{
        width: '30%',
        minWidth: 78,
        maxWidth: 96,
        aspectRatio: 1,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <SvgXml
        xml={xml}
        width="100%"
        height="100%"
        style={{ position: 'absolute' }}
        accessible={false}
      />
      <AppText
        adjustsFontSizeToFit
        numberOfLines={1}
        style={{
          maxWidth: '72%',
          fontWeight: '800',
          fontSize: 22,
          letterSpacing: -0.9,
          color: c.text,
        }}
      >
        {label}
        <AppText style={{ fontWeight: '700', fontSize: 14, color: c.muted }}>
          {' '}
          %
        </AppText>
      </AppText>
    </View>
  );
});
