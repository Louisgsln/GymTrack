import { SvgXml } from 'react-native-svg';

// Both formats share the same blue acrylic edges, paper stack and steel binding.
const steel = `<linearGradient id="steel" x1="0%" y1="0%" x2="0%" y2="100%">
  <stop stop-color="#f8ffff"/><stop offset=".18" stop-color="#91addd"/><stop offset=".42" stop-color="#fafcff"/><stop offset=".7" stop-color="#92a9d8"/><stop offset="1" stop-color="#3b539a"/>
</linearGradient>`;
function planner(calendar: boolean) {
  const cover = calendar
    ? ['#e1e9ff', '#a5abff', '#7868ed', '#4433bb']
    : ['#8ae5ff', '#317aff', '#1645f5', '#0828a5'];
  const hinge = calendar
    ? [53, 97]
        .map(
          (x) =>
            `<circle cx="${x + 1}" cy="46" r="5.6" fill="#262580"/><rect x="${x - 3.5}" y="22" width="8" height="27" rx="4" fill="url(#steel)" stroke="#d7efff" stroke-width=".8"/>`,
        )
        .join('')
    : [47, 66, 85, 104]
        .map(
          (y) =>
            `<circle cx="41" cy="${y + 1}" r="5" fill="#09227e"/><rect x="22" y="${y - 3.5}" width="22" height="7.5" rx="3.75" fill="url(#steel)" stroke="#e6fcff" stroke-width=".6"/>`,
        )
        .join('');
  const symbol = calendar
    ? `<path d="M32 58h86" stroke="#f6fbff" stroke-width="2" opacity=".8"/>
    ${[46, 65, 84, 103].map((x) => [72, 91].map((y) => `<rect x="${x - 5.8}" y="${y - 5.8}" width="11.6" height="11.6" rx="3.5" fill="#fff" opacity="${x === 84 && y === 91 ? '.2' : '.9'}"/>`).join('')).join('')}
    <path d="m78 90 5 5 9-11" stroke="white" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="4"/>`
    : `<g transform="translate(79 75) rotate(-23)" fill="#effaff">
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
      <linearGradient id="paper" x2="100%" y2="15%"><stop stop-color="#6275af"/><stop offset=".15" stop-color="#c1d9ff"/><stop offset=".76" stop-color="#f9feff"/><stop offset="1" stop-color="#7e9be3"/></linearGradient>
      <linearGradient id="edge" x2="85%" y2="90%"><stop stop-color="white"/><stop offset=".52" stop-color="#98f1ff"/><stop offset=".75" stop-color="#658fff"/><stop offset="1" stop-color="#d8efff"/></linearGradient>
      <radialGradient id="shadow"><stop stop-color="#0728aa" stop-opacity=".54"/><stop offset="1" stop-color="#031259" stop-opacity="0"/></radialGradient>
    </defs>
    <ellipse cx="79" cy="139" rx="64" ry="11" fill="url(#shadow)"/>
    <g transform="rotate(${calendar ? 9 : -12} 77 77)">
      <rect x="35" y="${y + 11}" width="90" height="${h + 1}" rx="14" fill="${cover[3]}" stroke="${cover[1]}" stroke-width="1.5"/>
      <rect x="33" y="${y + 6}" width="89" height="${h + 2}" rx="12" fill="url(#paper)"/>
      <rect x="32" y="${y + 3}" width="89" height="${h + 2}" rx="12" fill="url(#paper)" stroke="#e5f5ff" stroke-width=".8"/>
      <rect x="30" y="${y + 3}" width="90" height="${h}" rx="13" fill="${cover[3]}"/>
      <rect x="29" y="${y}" width="90" height="${h}" rx="13" fill="url(#cover)" stroke="url(#edge)" stroke-width="1.8"/>
      <rect x="32" y="${y + 3}" width="84" height="${h - 6}" rx="11" stroke="#c3efff" opacity=".35"/>
      <path d="M31 ${y + 14}q0-12 12-12h63q10 0 11 11L31 ${y + h * 0.66}Z" fill="#e1ffff" opacity=".13"/>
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
