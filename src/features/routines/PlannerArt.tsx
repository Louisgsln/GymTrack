import { SvgXml } from 'react-native-svg';

// Both formats share the same blue acrylic edges, paper stack and steel binding.
const steel = `<linearGradient id="steel" x1="0%" y1="0%" x2="0%" y2="100%">
  <stop stop-color="#FFFFFF"/><stop offset=".18" stop-color="#CDE6EF"/><stop offset=".42" stop-color="#FFFFFF"/><stop offset=".7" stop-color="#CDE6EF"/><stop offset="1" stop-color="#179CD2"/>
</linearGradient>`;
function planner(calendar: boolean) {
  const cover = calendar
    ? ['#F6FEFF', '#DAF8FF', '#70E8FF', '#179CD2']
    : ['#DAF8FF', '#70E8FF', '#36B8E1', '#00689E'];
  const hinge = calendar
    ? [53, 97]
        .map(
          (x) =>
            `<circle cx="${x + 1}" cy="46" r="5.6" fill="#00689E"/><rect x="${x - 3.5}" y="22" width="8" height="27" rx="4" fill="url(#steel)" stroke="#F6FEFF" stroke-width=".8"/>`,
        )
        .join('')
    : [47, 66, 85, 104]
        .map(
          (y) =>
            `<circle cx="41" cy="${y + 1}" r="5" fill="#075777"/><rect x="22" y="${y - 3.5}" width="22" height="7.5" rx="3.75" fill="url(#steel)" stroke="#F6FEFF" stroke-width=".6"/>`,
        )
        .join('');
  const symbol = calendar
    ? `<path d="M32 58h86" stroke="#FFFFFF" stroke-width="2" opacity=".8"/>
    ${[46, 65, 84, 103].map((x) => [72, 91].map((y) => `<rect x="${x - 5.8}" y="${y - 5.8}" width="11.6" height="11.6" rx="3.5" fill="#fff" opacity="${x === 84 && y === 91 ? '.2' : '.9'}"/>`).join('')).join('')}
    <path d="m78 90 5 5 9-11" stroke="white" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="4"/>`
    : `<g transform="translate(79 75) rotate(-23)" fill="#FFFFFF">
      <rect x="-24" y="-3.5" width="48" height="7" rx="3"/>
      <rect x="-17" y="-16" width="7.8" height="32" rx="3.3"/><rect x="9.2" y="-16" width="7.8" height="32" rx="3.3"/>
      <rect x="-25" y="-10" width="5.8" height="20" rx="2.9"/><rect x="19.2" y="-10" width="5.8" height="20" rx="2.9"/>
    </g>`;
  const y = calendar ? 33 : 22;
  const h = calendar ? 77 : 101;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 154 154" fill="none">
    <defs>
      ${steel}
      <linearGradient id="cover" x1="20%" y1="0%" x2="65%" y2="100%">
        <stop stop-color="${cover[0]}"/><stop offset=".36" stop-color="${cover[1]}"/><stop offset=".72" stop-color="${cover[2]}"/><stop offset="1" stop-color="${cover[3]}"/>
      </linearGradient>
      <linearGradient id="paper" x2="100%" y2="15%"><stop stop-color="#53CFEF"/><stop offset=".15" stop-color="#E8FBFF"/><stop offset=".76" stop-color="#FFFFFF"/><stop offset="1" stop-color="#AAEFFF"/></linearGradient>
      <linearGradient id="edge" x2="85%" y2="90%"><stop stop-color="white"/><stop offset=".52" stop-color="#E8FBFF"/><stop offset=".75" stop-color="#AAEFFF"/><stop offset="1" stop-color="#F6FEFF"/></linearGradient>
      <radialGradient id="shadow"><stop stop-color="#00689E" stop-opacity=".54"/><stop offset="1" stop-color="#0C4059" stop-opacity="0"/></radialGradient>
    </defs>
    <ellipse cx="79" cy="139" rx="64" ry="11" fill="url(#shadow)"/>
    <g transform="rotate(${calendar ? 9 : -12} 77 77)">
      <rect x="35" y="${y + 11}" width="90" height="${h + 1}" rx="14" fill="${cover[3]}" stroke="${cover[1]}" stroke-width="1.5"/>
      <rect x="33" y="${y + 6}" width="89" height="${h + 2}" rx="12" fill="url(#paper)"/>
      <rect x="32" y="${y + 3}" width="89" height="${h + 2}" rx="12" fill="url(#paper)" stroke="#F6FEFF" stroke-width=".8"/>
      <rect x="30" y="${y + 3}" width="90" height="${h}" rx="13" fill="${cover[3]}"/>
      <rect x="29" y="${y}" width="90" height="${h}" rx="13" fill="url(#cover)" stroke="url(#edge)" stroke-width="1.8"/>
      <rect x="32" y="${y + 3}" width="84" height="${h - 6}" rx="11" stroke="#F6FEFF" opacity=".35"/>
      <path d="M31 ${y + 14}q0-12 12-12h63q10 0 11 11L31 ${y + h * 0.66}Z" fill="#F6FEFF" opacity=".13"/>
      ${hinge}${symbol}
    </g>
  </svg>`;
}
const journal = planner(false);
const calendar = planner(true);
export function PlannerArt({
  size,
  program = false,
}: {
  size: number | '100%';
  program?: boolean;
}) {
  return (
    <SvgXml
      xml={program ? calendar : journal}
      width={size}
      height={size}
      accessible={false}
    />
  );
}
