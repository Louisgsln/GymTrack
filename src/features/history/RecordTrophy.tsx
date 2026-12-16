import { SvgXml } from 'react-native-svg';

const trophy = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="trophyGlass" x1="0%" y1="0%" x2="95%" y2="65%">
      <stop stop-color="#70E8FF"/>
      <stop offset=".34" stop-color="#19BCE5"/>
      <stop offset=".7" stop-color="#007FC9"/>
      <stop offset="1" stop-color="#063C61"/>
    </linearGradient>
    <linearGradient id="trophyEdge" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop stop-color="#A6F0FF"/>
      <stop offset=".42" stop-color="#17ABDD"/>
      <stop offset="1" stop-color="#007FC9"/>
    </linearGradient>
  </defs>
  <ellipse cx="32" cy="58" rx="21" ry="3" fill="#007FC9" opacity=".14"/>
  <path d="M17 13H6C6 25 12 30 22 31M47 13H58C58 25 52 30 42 31"
    fill="none" stroke="url(#trophyEdge)" stroke-width="5" stroke-linejoin="round"/>
  <path d="M28 37Q29 46 22 49H42Q35 46 36 37Z" fill="url(#trophyGlass)"/>
  <rect x="17" y="48" width="30" height="10" rx="3" fill="url(#trophyGlass)"/>
  <path d="M20 49H44" stroke="#70E8FF" stroke-width="2" stroke-linecap="round"/>
  <rect x="25" y="52" width="14" height="3" rx="1.5" fill="#E8FBFF"/>
  <path d="M13 8C14 31 21 41 32 41S50 31 51 8Z" fill="url(#trophyGlass)"/>
  <path d="M17 12Q18 29 26 35Q21 27 22 13Z" fill="#C3F7FF" opacity=".42"/>
  <path d="M48 13Q46 35 34 39Q44 34 45 13Z" fill="#70E8FF" opacity=".48"/>
  <ellipse cx="32" cy="8" rx="19" ry="4" fill="#A6F0FF"/>
  <ellipse cx="32" cy="8" rx="16" ry="2.3" fill="#007FC9"/>
  <path d="M32 15L35 21L42 22L37 27L38 34L32 30.5L26 34L27 27L22 22L29 21Z"
    fill="#E8FBFF" stroke="#E8FBFF" stroke-width=".6" stroke-linejoin="round"/>
</svg>`;

export function RecordTrophy({ size = 52 }: { size?: number }) {
  return <SvgXml xml={trophy} width={size} height={size} accessible={false} />;
}
