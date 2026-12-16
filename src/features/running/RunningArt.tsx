import { Image, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import stopwatch from '../../../assets/images/orbit-stopwatch.png';

const reflection = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>
    <radialGradient id="light">
      <stop stop-color="#ABF8FF" stop-opacity=".85"/>
      <stop offset=".35" stop-color="#37CEFE" stop-opacity=".52"/>
      <stop offset="1" stop-color="#1747EE" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <ellipse cx="48" cy="95" rx="33" ry="4.5" fill="url(#light)"/>
</svg>`;

export function RunningArt() {
  return (
    <View
      pointerEvents="none"
      style={s.art}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SvgXml
        xml={reflection}
        width="100%"
        height="100%"
        style={StyleSheet.absoluteFill}
        accessible={false}
      />
      <Image
        source={stopwatch}
        style={s.watch}
        resizeMode="contain"
        resizeMethod="resize"
        accessible={false}
      />
    </View>
  );
}

const s = StyleSheet.create({
  art: { width: '100%', height: '100%' },
  watch: { width: '100%', height: '96%' },
});
