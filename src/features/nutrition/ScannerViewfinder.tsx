import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { palettes } from '../../theme/colors';

function makeGuide(width: number, height: number) {
  const w = Math.min(width * 0.84, 500, height * 0.78);
  const h = Math.min(w * 0.48, height * 0.27);
  const x = (width - w) / 2;
  const center = height * 0.46;
  const y = center - h / 2;
  const right = x + w;
  const bottom = y + h;
  const radius = Math.min(20, h / 5);
  const arm = Math.min(36, h / 2.5);
  // One even-odd path keeps the inside of the frame completely transparent.
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="shade" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#06102A" stop-opacity=".88"/>
        <stop offset="38%" stop-color="#06102A" stop-opacity=".45"/>
        <stop offset="66%" stop-color="#06102A" stop-opacity=".64"/>
        <stop offset="100%" stop-color="#06102A" stop-opacity=".94"/>
      </linearGradient>
      <linearGradient id="beam" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#3476FF" stop-opacity="0"/>
        <stop offset="22%" stop-color="#3476FF"/>
        <stop offset="50%" stop-color="#81C4FF"/>
        <stop offset="78%" stop-color="#3476FF"/>
        <stop offset="100%" stop-color="#3476FF" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <path fill="url(#shade)" fill-rule="evenodd" d="M0 0H${width}V${height}H0Z
      M${x + radius} ${y} Q${x} ${y} ${x} ${y + radius}
      V${bottom - radius} Q${x} ${bottom} ${x + radius} ${bottom}
      H${right - radius} Q${right} ${bottom} ${right} ${bottom - radius}
      V${y + radius} Q${right} ${y} ${right - radius} ${y}Z"/>
    <path stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" fill="none" d="
      M${x} ${y + arm} V${y + radius} Q${x} ${y} ${x + radius} ${y} H${x + arm}
      M${right} ${y + arm} V${y + radius} Q${right} ${y} ${right - radius} ${y} H${right - arm}
      M${x} ${bottom - arm} V${bottom - radius} Q${x} ${bottom} ${x + radius} ${bottom} H${x + arm}
      M${right} ${bottom - arm} V${bottom - radius} Q${right} ${bottom} ${right - radius} ${bottom} H${right - arm}"/>
    <rect x="${x}" y="${center - 3}" width="${w}" height="6" fill="url(#beam)" opacity=".18"/>
    <rect x="${x}" y="${center - 1}" width="${w}" height="2" fill="url(#beam)"/>
  </svg>`;
  return { xml, messageTop: bottom + Math.min(24, height * 0.036) };
}

export function ScannerViewfinder({
  label,
  message,
  error,
}: {
  label: string;
  message: string;
  error: boolean;
}) {
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const guide = useMemo(
    () => (width && height ? makeGuide(width, height) : null),
    [width, height],
  );

  return (
    <View
      testID="scanner-viewfinder"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={({ nativeEvent: { layout } }) => setSize(layout)}
    >
      {guide && (
        <SvgXml
          xml={guide.xml}
          width="100%"
          height="100%"
          accessibilityLabel={label}
        />
      )}
      <View style={[styles.caption, { top: guide?.messageTop ?? '60%' }]}>
        <AppText
          accessibilityRole={error ? 'alert' : undefined}
          accessibilityLiveRegion="polite"
          style={styles.message}
        >
          {message}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  caption: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '92%',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: 'rgba(9, 19, 45, 0.78)',
  },
  message: {
    color: palettes.dark.text,
    textAlign: 'center',
    fontWeight: '700',
    fontSize: 14,
  },
});
