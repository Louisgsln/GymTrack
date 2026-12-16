import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

// The artwork is independent of the selected sport. The two halves of the
// tilted ring sit behind and in front of the sphere respectively.
const orbit = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 290">
  <defs>
    <radialGradient id="halo">
      <stop stop-color="#3680FF" stop-opacity=".85"/>
      <stop offset=".62" stop-color="#2069FF" stop-opacity=".36"/>
      <stop offset="1" stop-color="#3484FF" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glass" cx="30%" cy="17%" r="89%">
      <stop stop-color="#C2F6FF"/>
      <stop offset=".13" stop-color="#61C6FF"/>
      <stop offset=".36" stop-color="#3283FF"/>
      <stop offset=".64" stop-color="#1D45F0"/>
      <stop offset=".86" stop-color="#071E9D"/>
      <stop offset=".95" stop-color="#0B4CE0"/>
      <stop offset="1" stop-color="#4CD6FF"/>
    </radialGradient>
    <linearGradient id="shine" x1="20%" y1="0%" x2="65%" y2="100%">
      <stop stop-color="#F8FFFF" stop-opacity=".9"/>
      <stop offset=".28" stop-color="#8BDCFF" stop-opacity=".56"/>
      <stop offset=".8" stop-color="#5378FF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="belt" x1="0%" y1="0%" x2="94%" y2="40%">
      <stop stop-color="#1047EF"/>
      <stop offset=".22" stop-color="#1999FF"/>
      <stop offset=".5" stop-color="#51EAFF"/>
      <stop offset=".72" stop-color="#DDFEFF"/>
      <stop offset="1" stop-color="#4388FF"/>
    </linearGradient>
    <linearGradient id="edge">
      <stop stop-color="#77B1FF" stop-opacity=".22"/>
      <stop offset=".26" stop-color="#E9FFFF"/>
      <stop offset=".7" stop-color="#56C5FF"/>
      <stop offset="1" stop-color="#99D9FF" stop-opacity=".18"/>
    </linearGradient>
    <radialGradient id="glint">
      <stop stop-color="#F8FFFF"/>
      <stop offset=".2" stop-color="#93EDFF" stop-opacity=".93"/>
      <stop offset="1" stop-color="#16C7FF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <ellipse cx="149" cy="147" rx="149" ry="144" fill="url(#halo)"/>
  <g transform="rotate(-32 149 147)">
    <ellipse cx="149" cy="147" rx="166" ry="64" fill="none" stroke="#77AEFF" stroke-opacity=".48" stroke-width="1"/>
    <ellipse cx="149" cy="147" rx="146" ry="54" fill="none" stroke="url(#edge)" stroke-width="1.5"/>
    <path d="M22 147a127 41 0 0 1 254 0" fill="none" stroke="#387CFF" stroke-width="8"/>
    <path d="M22 147a127 41 0 0 1 254 0" fill="none" stroke="url(#edge)" stroke-width="3"/>
  </g>
  <circle cx="149" cy="147" r="85" fill="url(#glass)" stroke="url(#edge)" stroke-width="1.5"/>
  <path d="M69 157C68 102 111 60 162 65C185 67 205 81 210 96C222 133 105 189 69 157Z" fill="url(#shine)"/>
  <path d="M77 106C96 73 135 54 175 67C133 61 101 79 77 106Z" fill="#F2FFFF" opacity=".92"/>
  <path d="M115 216C177 237 225 180 230 133C228 203 158 245 115 216Z" fill="#0C25CC" opacity=".55"/>
  <g transform="rotate(-32 149 147)">
    <path d="M69 177C111 190 190 187 228 177L224 185C186 200 113 201 78 190Z" fill="#041177" opacity=".38"/>
    <path d="M22 147a127 41 0 0 0 254 0" stroke="url(#belt)" stroke-width="8" fill="none"/>
    <path d="M20 147a129 38 0 0 0 258 0" stroke="#B6F9FF" stroke-width="1.5" fill="none"/>
    <path d="M3 147a146 54 0 0 0 292 0" fill="none" stroke="url(#edge)" stroke-width="1.3"/>
    <ellipse cx="186" cy="186" rx="39" ry="12" fill="url(#glint)"/>
    <circle cx="187" cy="186" r="2.7" fill="#FFFFFF"/>
    <circle cx="65" cy="191" r="8" fill="url(#glass)" stroke="#77E3FF" stroke-width=".8"/>
  </g>
  <circle cx="81" cy="54" r="4.3" fill="url(#glass)" stroke="#A2D9FF" stroke-width=".9"/>
  <circle cx="194" cy="250" r="3" fill="#A4DBFF"/>
</svg>`;

export function DayArtwork({ tint }: { tint: string }) {
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID="today-day-art"
    >
      <View style={styles.orbit}>
        <SvgXml xml={orbit} width="100%" height="100%" accessible={false} />
      </View>
      <SvgXml
        style={StyleSheet.absoluteFill}
        accessible={false}
        width="100%"
        height="100%"
        xml={`<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
        <defs><linearGradient id="tint">
          <stop offset=".39" stop-color="${tint}"/>
          <stop offset=".52" stop-color="${tint}" stop-opacity=".86"/>
          <stop offset=".68" stop-color="${tint}" stop-opacity="0"/>
        </linearGradient></defs>
        <rect width="100%" height="100%" fill="url(#tint)"/>
      </svg>`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  orbit: {
    position: 'absolute',
    width: '72%',
    height: '100%',
    right: '-14%',
    top: '6%',
  },
});
