import { SvgXml } from 'react-native-svg';

const deck = `M40 52.6 193 8.4C213 2.7 235.8 9.7 244.2 24.2L308.8 135.8
  C317.2 150.2 305.3 167.8 282.2 175L104.8 230
  C81.7 237.2 58.8 230.1 53.6 214.2L13.4 91.8C8.2 75.9 20.1 58.3 40 52.6Z`;

// Each pad has its own tangent plane on the foreshortened glass.
function electrode(matrix: string) {
  return `<g transform="matrix(${matrix})">
    <rect x="-26" y="-35" width="52" height="73" rx="18" fill="#00689E" opacity=".58"/>
    <rect x="-25" y="-35" width="50" height="70" rx="17" fill="url(#metal)" stroke="url(#rim)" stroke-width="2"/>
    <rect x="-22.8" y="-32.8" width="45.6" height="65.6" rx="14.8" fill="none" stroke="#F6FEFF" stroke-opacity=".68"/>
    <path d="M-21 -18Q-21 -31 -8 -31H9" stroke="#FFF" stroke-width="1.8" stroke-linecap="round" fill="none"/>
  </g>`;
}

const scale = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 280">
  <defs>
    <radialGradient id="shadow">
      <stop stop-color="#075777" stop-opacity=".42"/>
      <stop offset=".54" stop-color="#179CD2" stop-opacity=".2"/>
      <stop offset="1" stop-color="#53CFEF" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="halo">
      <stop stop-color="#AAEFFF" stop-opacity=".64"/>
      <stop offset="1" stop-color="#AAEFFF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="side">
      <stop stop-color="#00689E"/>
      <stop offset=".12" stop-color="#36B8E1"/>
      <stop offset=".17" stop-color="#AAEFFF"/>
      <stop offset=".215" stop-color="#E8FBFF"/>
      <stop offset=".26" stop-color="#36B8E1"/>
      <stop offset=".34" stop-color="#00689E"/>
      <stop offset=".75" stop-color="#0C4059"/>
      <stop offset=".91" stop-color="#007FC9"/>
      <stop offset=".975" stop-color="#70E8FF"/>
      <stop offset="1" stop-color="#00689E"/>
    </linearGradient>
    <linearGradient id="rim" x1="0%" y1="0%" x2="46%" y2="100%">
      <stop stop-color="#FFFFFF"/>
      <stop offset=".25" stop-color="#E8FBFF"/>
      <stop offset=".51" stop-color="#53CFEF"/>
      <stop offset=".73" stop-color="#FFFFFF"/>
      <stop offset="1" stop-color="#CDE6EF"/>
    </linearGradient>
    <linearGradient id="glass" x1="21%" y1="0%" x2="66%" y2="100%">
      <stop stop-color="#DAF8FF"/>
      <stop offset=".22" stop-color="#70E8FF"/>
      <stop offset=".51" stop-color="#36B8E1"/>
      <stop offset=".8" stop-color="#007FC9"/>
      <stop offset="1" stop-color="#70E8FF"/>
    </linearGradient>
    <linearGradient id="reflection" x1="0%" y1="0%" x2="100%" y2="34%">
      <stop stop-color="#FFFFFF" stop-opacity=".64"/>
      <stop offset=".52" stop-color="#F6FEFF" stop-opacity=".21"/>
      <stop offset="1" stop-color="#E8FBFF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="metal" x1="0%" y1="12%" x2="100%" y2="55%">
      <stop stop-color="#F6FEFF"/>
      <stop offset=".23" stop-color="#FFFFFF"/>
      <stop offset=".39" stop-color="#F6FEFF"/>
      <stop offset=".62" stop-color="#CDE6EF"/>
      <stop offset=".75" stop-color="#E8FBFF"/>
      <stop offset=".91" stop-color="#FFFFFF"/>
      <stop offset="1" stop-color="#DAF8FF"/>
    </linearGradient>
    <linearGradient id="display" x1="10%" y1="0%" x2="80%" y2="100%">
      <stop stop-color="#007FC9"/>
      <stop offset=".5" stop-color="#0C4059"/>
      <stop offset="1" stop-color="#0D293C"/>
    </linearGradient>
    <clipPath id="surface"><path d="${deck}"/></clipPath>
  </defs>
  <ellipse cx="160" cy="142" rx="160" ry="138" fill="url(#halo)"/>
  <ellipse cx="161" cy="232" rx="143" ry="38" transform="rotate(-7 161 232)" fill="url(#shadow)"/>
  <ellipse cx="111" cy="249" rx="85" ry="24" fill="url(#shadow)"/>
  <path d="M12.4 81V98Q12.4 104 15 112L54 229C60 247 83 255 106 248L282 193
    Q311 184 311.4 164V143L229 34 31 84Z" fill="url(#side)" stroke="#70E8FF" stroke-width="1.3"/>
  <path d="M17 112 55 226Q65 256 106 244L283 189Q306 182 310 168"
    fill="none" stroke="#DAF8FF" stroke-width="1.3" opacity=".5"/>
  <path d="${deck}" transform="translate(0 6)" fill="#007FC9" stroke="url(#rim)" stroke-width="2"/>
  <path d="${deck}" fill="url(#glass)" stroke="url(#rim)" stroke-width="3"/>
  <g clip-path="url(#surface)">
    <ellipse cx="66" cy="201" rx="113" ry="75" fill="url(#halo)"/>
    <path d="M0 0H178L52 207 0 221Z" fill="url(#reflection)"/>
    <path d="M197 0H232L82 240H54Z" fill="url(#reflection)" opacity=".42"/>
    <path d="M266 0H320V200H130Z" fill="url(#reflection)" opacity=".23"/>
    <path d="${deck}" transform="matrix(.965 0 0 .965 5.5 4.2)" fill="none"
      stroke="#F6FEFF" stroke-opacity=".57" stroke-width="1.4"/>
  </g>
  <path d="M14 79Q18 61 43 54L171 17M65 225Q80 235 105 227L147 214"
    fill="none" stroke="#FFF" stroke-linecap="round" stroke-width="2.7" opacity=".85"/>
  <g transform="matrix(.959 -.28 .321 .717 127.5 55.1)">
    <rect x="-37" y="-15" width="74" height="30" rx="8" fill="url(#display)" stroke="url(#rim)" stroke-width="2"/>
    <path d="M-34 7V-7Q-34 -12 -28 -12H13L-5 12H-28Q-33 12 -34 7Z" fill="#DAF8FF" opacity=".17"/>
    <path d="M-29 -11H15" stroke="#F6FEFF" stroke-opacity=".46" stroke-linecap="round" stroke-width="1.6"/>
  </g>
  ${electrode('.98 -.29 .274 .737 65.2 100.2')}
  ${electrode('.98 -.29 .367 .696 210.9 57.1')}
  ${electrode('1.048 -.32 .274 .737 95.1 180.7')}
  ${electrode('1.048 -.32 .367 .696 251 133.1')}
</svg>`;

export function ScaleArt() {
  return <SvgXml xml={scale} width="100%" height="100%" accessible={false} />;
}
