import { memo } from 'react';
import {
  Image,
  StyleSheet,
  View,
  type DimensionValue,
  type ImageStyle,
  type StyleProp,
} from 'react-native';
import { SvgXml } from 'react-native-svg';
import lake from '../../assets/images/cime-lake.webp';
import lakeLight from '../../assets/images/cime-lake-light.webp';
import strength from '../../assets/images/cime-strength.webp';
import strengthLight from '../../assets/images/cime-strength-light.webp';
import run from '../../assets/images/cime-run.webp';
import runLight from '../../assets/images/cime-run-light.webp';
import nutrition from '../../assets/images/cime-nutrition.webp';
import nutritionLight from '../../assets/images/cime-nutrition-light.webp';
import security from '../../assets/images/cime-security.webp';
import securityLight from '../../assets/images/cime-security-light.webp';
import identity from '../../assets/images/cime-identity.webp';
import identityLight from '../../assets/images/cime-identity-light.webp';
import metrics from '../../assets/images/cime-metrics.webp';
import metricsLight from '../../assets/images/cime-metrics-light.webp';
import goals from '../../assets/images/cime-goals.webp';
import goalsLight from '../../assets/images/cime-goals-light.webp';
import summit from '../../assets/images/cime-summit.webp';
import summitLight from '../../assets/images/cime-summit-light.webp';
import { palettes } from '../theme/colors';
import { useTheme } from '../theme/useTheme';

const darkPhotos = {
  lake,
  strength,
  run,
  nutrition,
  security,
  identity,
  metrics,
  goals,
  summit,
};

const lightPhotos = {
  lake: lakeLight,
  strength: strengthLight,
  run: runLight,
  nutrition: nutritionLight,
  security: securityLight,
  identity: identityLight,
  metrics: metricsLight,
  goals: goalsLight,
  summit: summitLight,
};

type Scene = keyof typeof darkPhotos;

export function BrandPhoto({
  scene,
  width,
  maxWidth,
  style,
}: {
  scene: Scene;
  width: DimensionValue;
  maxWidth?: number;
  style?: StyleProp<ImageStyle>;
}) {
  const c = useTheme();
  const dark = c === palettes.dark;
  return (
    <Image
      source={dark ? darkPhotos[scene] : lightPhotos[scene]}
      accessible={false}
      resizeMode="cover"
      resizeMethod="resize"
      style={[
        s.photo,
        { width, maxWidth, backgroundColor: c.background },
        style,
      ]}
    />
  );
}

/** The light fades into the page color below the artwork, even on tall screens. */
export const StudioLight = memo(function StudioLight({
  height = 540,
}: {
  height?: DimensionValue;
}) {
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
              <stop stop-color="${dark ? '#0D293C' : '#E8FBFF'}"/>
              <stop offset=".48" stop-color="${dark ? '#114059' : '#C6EFF7'}"/>
              <stop offset="1" stop-color="${c.background}"/>
            </linearGradient>
            <radialGradient id="softbox" cx="20%" cy="35%" r="70%">
              <stop stop-color="${dark ? '#061A2A' : '#FFFFFF'}"/>
              <stop offset="1" stop-color="${c.background}" stop-opacity="0"/>
            </radialGradient>
          </defs>
          <path fill="url(#studio)" d="M0 0h400v500H0z"/>
          <path fill="url(#softbox)" d="M0 0h400v500H0z"/>
        </svg>`}
      />
    </View>
  );
});

const s = StyleSheet.create({
  light: { position: 'absolute', left: 0, right: 0, top: 0 },
  photo: {
    alignSelf: 'center',
    aspectRatio: 1,
    borderRadius: 20,
  },
});

const darkRidge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 140" preserveAspectRatio="none">
  <defs>
    <linearGradient id="sky" x1="0%" y1="50%" x2="100%" y2="10%">
      <stop stop-color="#0D293C"/>
      <stop offset=".62" stop-color="#074A70"/>
      <stop offset="1" stop-color="#007FC9"/>
    </linearGradient>
    <linearGradient id="ice" x1="0%" y1="100%" x2="0%" y2="0%">
      <stop stop-color="#061A2A" stop-opacity=".7"/>
      <stop offset="1" stop-color="#70E8FF" stop-opacity=".24"/>
    </linearGradient>
  </defs>
  <rect width="360" height="140" fill="url(#sky)"/>
  <path d="M75 140 175 68 207 89 288 22 360 89V140Z" fill="url(#ice)"/>
  <path d="M115 140 222 57 257 87 312 39 360 71V140Z" fill="url(#ice)"/>
  <path d="m115 140 107-83 35 30 55-48 48 32" stroke="#70E8FF" stroke-opacity=".42" fill="none"/>
  <path d="M180 140 293 71 313 88 360 56V140Z" fill="#061A2A" opacity=".38"/>
</svg>`;

const lightRidge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 140" preserveAspectRatio="none">
  <defs>
    <linearGradient id="skyFrost" x1="0%" y1="50%" x2="100%" y2="10%">
      <stop stop-color="#FFFFFF"/>
      <stop offset=".55" stop-color="#D9F4FC"/>
      <stop offset="1" stop-color="#A6E3F7"/>
    </linearGradient>
    <linearGradient id="iceFrost" x1="0%" y1="100%" x2="0%" y2="0%">
      <stop stop-color="#00689E" stop-opacity=".18"/>
      <stop offset="1" stop-color="#0095D6" stop-opacity=".06"/>
    </linearGradient>
  </defs>
  <rect width="360" height="140" fill="url(#skyFrost)"/>
  <path d="M75 140 175 68 207 89 288 22 360 89V140Z" fill="url(#iceFrost)"/>
  <path d="M115 140 222 57 257 87 312 39 360 71V140Z" fill="url(#iceFrost)"/>
  <path d="m115 140 107-83 35 30 55-48 48 32" stroke="#00689E" stroke-opacity=".28" fill="none"/>
  <path d="M180 140 293 71 313 88 360 56V140Z" fill="#00689E" opacity=".10"/>
</svg>`;

export const RidgeBackdrop = memo(function RidgeBackdrop() {
  const c = useTheme();
  return (
    <SvgXml
      xml={c === palettes.dark ? darkRidge : lightRidge}
      width="100%"
      height="100%"
      accessible={false}
    />
  );
});
