import { SvgXml } from 'react-native-svg';

function water(level: number) {
  if (level <= 0) return '';
  // Follow the taper of the inner wall as the surface rises.
  const y = 91 - level * 65;
  const radius = 28.5 + level * 8.5;
  const body = `M${60 - radius} ${y} H${60 + radius} L88.5 91 C88.5 101 31.5 101 31.5 91 Z`;
  const bubbles = [
    [42, 79, 1.8],
    [46, 72, 0.9],
    [75, 65, 1.6],
    [70, 71, 0.8],
    [50, 57, 1.2],
    [45, 50, 2.1],
    [66, 42, 1],
  ] as const;
  return `
    <path d="${body}" fill="url(#waterDepth)"/>
    <path d="${body}" fill="url(#waterEdge)"/>
    <path d="M32 91 Q52 99 88 90 Q87 98 60 98 Q37 98 32 91Z" fill="#CDE6EF" opacity=".45"/>
    ${bubbles
      .filter(([, cy]) => cy > y + 10)
      .map(
        ([cx, cy, r]) =>
          `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#F6FEFF" fill-opacity=".26" stroke="#F6FEFF" stroke-opacity=".65" stroke-width=".55"/>`,
      )
      .join('')}
    <g transform="translate(60 ${y}) scale(${radius / 37} ${0.92 + 0.08 * level})">
      <ellipse rx="37" ry="7.5" fill="url(#waterSurface)" stroke="#E8FBFF" stroke-width=".65"/>
      <path d="M-36 0 Q-27 -6 -10 -4 T16 -3 Q-3 -1 -12 1 T-36 0" fill="#F6FEFF" opacity=".44"/>
      <path d="M-33 3 Q-22 8 2 3 T36 -1 Q36 5 10 7 Q-16 9 -33 3" fill="#53CFEF" opacity=".37"/>
      <path d="M-28 4 Q-20 6 -9 6 M8 5 Q26 1 32 2" fill="none" stroke="#F6FEFF" stroke-width="1.1" stroke-linecap="round"/>
    </g>`;
}

/** The glass is full at the daily goal. The numeric value can still exceed it. */
export function WaterGlass({ fraction }: { fraction: number }) {
  const level = Number.isFinite(fraction)
    ? Math.min(1, Math.max(0, fraction))
    : 0;
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 116">
    <defs>
      <radialGradient id="glassShadow">
        <stop stop-color="#36B8E1" stop-opacity=".85"/>
        <stop offset="60%" stop-color="#70E8FF" stop-opacity=".52"/>
        <stop offset="100%" stop-color="#AAEFFF" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="glassWall">
        <stop stop-color="#53CFEF" stop-opacity=".96"/>
        <stop offset="6%" stop-color="#F6FEFF" stop-opacity=".76"/>
        <stop offset="23%" stop-color="#DAF8FF" stop-opacity=".33"/>
        <stop offset="52%" stop-color="#CDE6EF" stop-opacity=".12"/>
        <stop offset="77%" stop-color="#E8FBFF" stop-opacity=".27"/>
        <stop offset="92%" stop-color="#AAEFFF" stop-opacity=".65"/>
        <stop offset="100%" stop-color="#F6FEFF" stop-opacity=".93"/>
      </linearGradient>
      <linearGradient id="glassBase" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop stop-color="#70E8FF" stop-opacity=".35"/>
        <stop offset="62%" stop-color="#AAEFFF"/>
        <stop offset="80%" stop-color="#F6FEFF"/>
        <stop offset="100%" stop-color="#70E8FF"/>
      </linearGradient>
      <linearGradient id="waterDepth" x1="25%" y1="0%" x2="60%" y2="100%">
        <stop stop-color="#CDE6EF"/>
        <stop offset="42%" stop-color="#70E8FF"/>
        <stop offset="90%" stop-color="#36B8E1"/>
        <stop offset="100%" stop-color="#179CD2"/>
      </linearGradient>
      <linearGradient id="waterEdge">
        <stop stop-color="#36B8E1"/>
        <stop offset="16%" stop-color="#DAF8FF" stop-opacity=".52"/>
        <stop offset="49%" stop-color="#70E8FF" stop-opacity="0"/>
        <stop offset="80%" stop-color="#179CD2" stop-opacity=".49"/>
        <stop offset="93%" stop-color="#53CFEF" stop-opacity=".88"/>
        <stop offset="100%" stop-color="#179CD2"/>
      </linearGradient>
      <linearGradient id="waterSurface" x1="10%" y1="10%" x2="80%" y2="100%">
        <stop stop-color="#AAEFFF"/>
        <stop offset="45%" stop-color="#E8FBFF"/>
        <stop offset="100%" stop-color="#AAEFFF"/>
      </linearGradient>
    </defs>
    <ellipse cx="60" cy="102" rx="57" ry="13" fill="url(#glassShadow)"/>
    <path d="M18 15 C18 1 102 1 102 15 L92 97 C91 112 29 112 28 97Z" fill="url(#glassWall)" stroke="#DAF8FF" stroke-width="1.1"/>
    <ellipse cx="60" cy="96" rx="32" ry="11" fill="url(#glassBase)"/>
    <ellipse cx="60" cy="91" rx="28.5" ry="7.5" fill="#CDE6EF" opacity=".55"/>
    <ellipse cx="60" cy="15" rx="41.5" ry="10.5" fill="#E8FBFF" fill-opacity=".19" stroke="#F6FEFF" stroke-width="1.25"/>
    <ellipse cx="60" cy="15" rx="37.5" ry="7.8" fill="#70E8FF" fill-opacity=".18" stroke="#CDE6EF" stroke-width=".8"/>
    ${water(level)}
    <g fill="#FFFFFF">
      <path d="M23 20 L28 22 L36 94 Q34 95 33 91Z" opacity=".62"/>
      <path d="M31 24 L42 26 L43 84 L38 81Z" opacity=".19"/>
      <path d="M81 25 L87 23 L80 91 L77 94Z" opacity=".17"/>
      <path d="M94 21 L98 19 L88 92 L86 94Z" opacity=".62"/>
    </g>
    <g fill="none" stroke="#F6FEFF" stroke-linecap="round">
      <path d="M19 16 C23 29 97 29 101 16" stroke-width="1.65"/>
      <path d="M26 10 Q37 6 54 6 M79 8 Q89 9 94 12" stroke-width="1.5"/>
      <path d="M22 22 L26 55 M98 26 L93 64" stroke-width="1.15"/>
      <path d="M29 96 Q31 102 47 103 M69 104 Q89 102 91 96" stroke-width="1.5"/>
      <path d="M34 94 Q56 102 85 94" stroke-width=".8" opacity=".67"/>
    </g>
  </svg>`;
  return <SvgXml xml={xml} width="100%" height="100%" accessible={false} />;
}
