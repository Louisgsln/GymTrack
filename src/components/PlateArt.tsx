import { Image, StyleSheet, View, type DimensionValue } from 'react-native';
import { SvgXml } from 'react-native-svg';
import plates from '../../assets/images/orbit-plates.png';
import progress from '../../assets/images/orbit-progress.png';
import stack from '../../assets/images/orbit-stack.png';
import side from '../../assets/images/orbit-side.png';
import { palettes } from '../theme/colors';
import { useTheme } from '../theme/useTheme';

/** The light fades into the page color below the artwork, even on tall screens. */
export function StudioLight({ height = 540 }: { height?: DimensionValue }) {
  const c = useTheme();
  const dark = c === palettes.dark;
  return (
    <View pointerEvents="none" style={[s.light, { height }]}>
      <SvgXml
        width="100%"
        height="100%"
        accessible={false}
        xml={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500" preserveAspectRatio="none">
          <defs>
            <linearGradient id="studio" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop stop-color="${dark ? '#101F46' : '#E4ECFF'}"/>
              <stop offset=".48" stop-color="${dark ? '#193772' : '#D2E1FF'}"/>
              <stop offset="1" stop-color="${c.background}"/>
            </linearGradient>
            <radialGradient id="softbox" cx="20%" cy="35%" r="70%">
              <stop stop-color="${dark ? '#0A1735' : '#FFFFFF'}"/>
              <stop offset="1" stop-color="${c.background}" stop-opacity="0"/>
            </radialGradient>
          </defs>
          <path fill="url(#studio)" d="M0 0h400v500H0z"/>
          <path fill="url(#softbox)" d="M0 0h400v500H0z"/>
        </svg>`}
      />
    </View>
  );
}

const views = { plates, progress, stack, side };

/** Transparent glass plates stay separate from the text area at any font size. */
export function PlateStack({
  width,
  maxWidth,
  pose = 'plates',
}: {
  width: DimensionValue;
  maxWidth?: number;
  pose?: keyof typeof views;
}) {
  return (
    <View
      style={[s.plates, { width, maxWidth }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SvgXml
        width="100%"
        height="100%"
        style={StyleSheet.absoluteFill}
        accessible={false}
        xml={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 214">
          <defs>
            <radialGradient id="floor">
              <stop stop-color="#2146C5" stop-opacity=".38"/>
              <stop offset="1" stop-color="#234FED" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="bounce">
              <stop stop-color="#D2FFFF" stop-opacity=".95"/>
              <stop offset=".4" stop-color="#49D8FF" stop-opacity=".56"/>
              <stop offset="1" stop-color="#49BBFF" stop-opacity="0"/>
            </radialGradient>
          </defs>
          <ellipse cx="100" cy="197" rx="98" ry="15" fill="url(#floor)"/>
          <ellipse cx="${pose === 'progress' ? 65 : pose === 'plates' ? 131 : 100}" cy="197" rx="56" ry="9" fill="url(#bounce)"/>
        </svg>`}
      />
      <Image
        source={views[pose]}
        accessible={false}
        style={[s.art, pose === 'side' && s.side]}
        resizeMode="contain"
      />
    </View>
  );
}

const s = StyleSheet.create({
  light: { position: 'absolute', left: 0, right: 0, top: 0 },
  plates: { aspectRatio: 200 / 214, alignSelf: 'center' },
  art: { width: '100%', height: '89%' },
  side: { width: '100%', height: '98%' },
});
