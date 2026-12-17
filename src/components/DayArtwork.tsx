import { memo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import lake from '../../assets/images/cime-lake.webp';

// One shared mountain scene for rest days, strength sessions and runs.
export const DayArtwork = memo(function DayArtwork({ tint }: { tint: string }) {
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID="today-day-art"
    >
      <Image
        source={lake}
        accessible={false}
        style={styles.scene}
        resizeMode="cover"
      />
      <SvgXml
        style={StyleSheet.absoluteFill}
        accessible={false}
        width="100%"
        height="100%"
        xml={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 260" preserveAspectRatio="none">
        <defs><linearGradient id="tint">
          <stop offset=".38" stop-color="${tint}"/>
          <stop offset=".49" stop-color="${tint}" stop-opacity=".86"/>
          <stop offset=".64" stop-color="${tint}" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="skyline" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset=".09" stop-color="${tint}"/>
          <stop offset=".30" stop-color="${tint}" stop-opacity="0"/>
        </linearGradient></defs>
        <rect width="360" height="260" fill="url(#skyline)"/>
        <rect width="360" height="260" fill="url(#tint)"/>
      </svg>`}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  scene: {
    position: 'absolute',
    width: '60%',
    height: '92%',
    right: '-5%',
    top: '8%',
  },
});
