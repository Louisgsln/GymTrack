import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

// A single soft highlight along the top edge, shared by both timer states.
const glass = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 60" preserveAspectRatio="none">
  <defs>
    <linearGradient id="restBlue" x2="95%" y2="45%">
      <stop stop-color="#1D45DF"/>
      <stop offset=".46" stop-color="#235BFA"/>
      <stop offset="1" stop-color="#204DF4"/>
    </linearGradient>
    <linearGradient id="restDepth" x2="0%" y2="100%">
      <stop stop-color="#8DC9FF" stop-opacity=".16"/>
      <stop offset=".24" stop-color="#669CFF" stop-opacity="0"/>
      <stop offset="1" stop-color="#0B2CB2" stop-opacity=".22"/>
    </linearGradient>
    <radialGradient id="restSheen">
      <stop stop-color="#88E8FF" stop-opacity=".48"/>
      <stop offset=".45" stop-color="#4DBBFF" stop-opacity=".25"/>
      <stop offset="1" stop-color="#348BFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="360" height="60" fill="url(#restBlue)"/>
  <rect width="360" height="60" fill="url(#restDepth)"/>
  <ellipse cx="153" cy="-4" rx="112" ry="31" fill="url(#restSheen)"/>
</svg>`;

export const RestBarGlass = memo(function RestBarGlass() {
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID="rest-bar-glass"
    >
      <SvgXml xml={glass} width="100%" height="100%" accessible={false} />
    </View>
  );
});
