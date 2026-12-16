import { SvgXml } from 'react-native-svg';

// Keeping the knit and laces in compound paths makes the illustration a
// small, fixed number of native drawing elements regardless of pixel density.
const mesh = Array.from({ length: 10 }, (_, row) => {
  const y = 47 + row * 2.7;
  const start = 29 + (row % 2) * 2;
  return Array.from({ length: 33 }, (_, i) => {
    const x = start + i * 4;
    if (y < 0.34 * x + 17 || y > 0.26 * x + 52 || (x > 118 && y < 59))
      return '';
    return `M${x} ${y.toFixed(1)}l1.4 -0.75`;
  }).join('');
}).join('');

const laces =
  'M65 38q3-7 11-7M73 41q3-6 10-6M81 44q3-6 10-5M89 47q3-6 10-4M97 50q3-5 10-3M105 53q3-4 10-2';

const shoe = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 128">
  <defs>
    <radialGradient id="shoeShadow">
      <stop offset="0" stop-color="#53CFEF" stop-opacity=".46"/>
      <stop offset="1" stop-color="#36B8E1" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="shoeKnit" x1="20%" y1="0%" x2="10%" y2="100%">
      <stop offset="0" stop-color="#E8FBFF"/>
      <stop offset=".23" stop-color="#CDE6EF"/>
      <stop offset=".48" stop-color="#70E8FF"/>
      <stop offset=".76" stop-color="#36B8E1"/>
      <stop offset="1" stop-color="#00689E"/>
    </linearGradient>
    <linearGradient id="shoeCounter" x1="0%" y1="0%" x2="100%" y2="80%">
      <stop offset="0" stop-color="#CDE6EF"/>
      <stop offset=".22" stop-color="#70E8FF"/>
      <stop offset=".56" stop-color="#179CD2"/>
      <stop offset=".79" stop-color="#00689E"/>
      <stop offset="1" stop-color="#70E8FF"/>
    </linearGradient>
    <linearGradient id="shoeFoam" x1="0%" y1="0%" x2="7%" y2="100%">
      <stop offset="0" stop-color="#FFFFFF"/>
      <stop offset=".27" stop-color="#F6FEFF"/>
      <stop offset=".53" stop-color="#DAF8FF"/>
      <stop offset=".72" stop-color="#F6FEFF"/>
      <stop offset="1" stop-color="#AAEFFF"/>
    </linearGradient>
    <linearGradient id="shoeEdge" x1="0%" y1="0%" x2="100%" y2="20%">
      <stop offset="0" stop-color="#70E8FF"/>
      <stop offset=".22" stop-color="#E8FBFF"/>
      <stop offset=".45" stop-color="#FFFFFF"/>
      <stop offset=".7" stop-color="#E8FBFF"/>
      <stop offset="1" stop-color="#AAEFFF"/>
    </linearGradient>
  </defs>
  <ellipse cx="106" cy="117" rx="66" ry="9" fill="url(#shoeShadow)"/>
  <g transform="rotate(17 90 65)" stroke-linejoin="round" stroke-linecap="round">
    <path d="M27 34Q18 32 17 27Q16 22 22 25L31 30" fill="#36B8E1" stroke="#DAF8FF" stroke-width="1.4"/>
    <path d="M13 68Q13 60 18 51Q22 45 21 32Q21 23 30 26L45 33L61 33L58 23Q59 17 67 18Q71 18 82 32Q102 46 120 51C143 54 164 55 168 67L165 76L109 85L37 78Z" fill="url(#shoeKnit)" stroke="#CDE6EF" stroke-width=".8"/>
    <path d="M23 32Q22 24 30 27C43 32 41 36 62 32L68 38C51 49 36 44 23 32" fill="#00689E" stroke="#AAEFFF" stroke-width="2"/>
    <path d="M28 31C47 40 49 35 62 35L65 38Q48 48 28 31" fill="#0C4059"/>
    <path d="M22 30C40 46 46 46 62 38Q67 36 71 38" stroke="#E8FBFF" stroke-width="2" fill="none"/>
    <path d="M27 38Q42 55 62 42" stroke="#36B8E1" stroke-width="2.5" fill="none"/>
    <path d="M62 36L58 23Q58 20 64 19L72 22L83 34L116 51L104 57Z" fill="url(#shoeCounter)"/>
    <path d="M61 23L67 29L74 28" stroke="#AAEFFF" stroke-width="3" fill="none"/>
    <path d="${mesh}" stroke="#DAF8FF" stroke-width=".8" opacity=".35" transform="translate(0 .72)" fill="none"/>
    <path d="${mesh}" stroke="#00689E" stroke-width="1.2" opacity=".34" fill="none"/>
    <path d="M14 65C20 52 33 49 43 54L83 73L63 77Z" fill="url(#shoeCounter)"/>
    <path d="M16 58Q31 54 46 60L71 73C51 69 36 59 14 64" fill="#007FC9"/>
    <path d="M15 61Q33 57 57 68" fill="none" stroke="#AAEFFF" stroke-width="1.6"/>
    <path d="M16 55Q28 42 46 51L77 66L61 48L78 46L107 75L97 76L73 56L87 75Q42 49 16 55" fill="url(#shoeCounter)"/>
    <path d="M20 52Q34 43 48 52L77 66L62 47M77 46L107 75" stroke="#CDE6EF" fill="none" stroke-width="1.25"/>
    <path d="M61 38L108 54L122 54L104 61L72 47Q60 45 61 38" fill="#007FC9"/>
    <path d="M64 39Q83 48 110 56" stroke="#70E8FF" stroke-width="6" fill="none"/>
    <path d="${laces}" stroke="#00689E" stroke-width="5.6" fill="none"/>
    <path d="${laces}" stroke="#DAF8FF" stroke-width="3.3" fill="none"/>
    <path d="${laces}" stroke="#F6FEFF" stroke-width="1.3" transform="translate(-.6 -.7)" fill="none"/>
    <path d="M115 51C130 55 152 53 164 62C151 58 135 59 121 57Z" fill="#E8FBFF" opacity=".75"/>
    <path d="M125 54Q138 56 143 58M116 54Q111 56 109 59" stroke="#F6FEFF" stroke-width="1.1" fill="none"/>
    <path d="M165 63Q144 64 128 74L148 76L168 68Z" fill="url(#shoeCounter)"/>
    <path d="M11 75Q12 91 45 95L56 94C86 90 85 104 127 98Q157 94 171 76L169 68L83 78Z" fill="#007FC9" stroke="#AAEFFF"/>
    <path d="M8 65C15 61 41 67 58 71C78 76 86 70 106 73C137 76 158 69 168 65Q176 66 172 75Q158 92 126 95C102 98 98 93 73 91C52 89 36 95 17 85Q6 80 8 65Z" fill="url(#shoeFoam)" stroke="#F6FEFF" stroke-width=".8"/>
    <path d="M9 65C36 64 57 77 83 73C104 70 125 82 167 66Q149 80 118 80C98 80 95 77 73 79Q27 77 9 65" fill="url(#shoeEdge)"/>
    <path d="M11 65Q23 64 52 70Q70 75 82 73C106 70 130 82 166 66" fill="none" stroke="#FFFFFF" stroke-width="2.2"/>
    <path d="M9 70Q20 78 46 79L67 81C38 85 18 82 10 77Z" fill="#53CFEF" opacity=".8"/>
    <path d="M14 75Q30 81 53 80Q22 80 14 75" fill="#F6FEFF"/>
    <path d="M12 80C31 90 46 76 85 84C124 92 142 87 169 77Q153 89 125 94Q104 96 87 92Q69 88 47 91Q26 92 12 80" fill="url(#shoeEdge)"/>
    <path d="M43 84C89 76 108 105 165 80C109 110 89 81 43 84" fill="#53CFEF"/>
    <path d="M84 79C115 85 133 86 157 76C139 87 114 87 84 79" fill="#FFFFFF"/>
    <path d="M22 89l16 4M43 94h9M95 97l10 1M110 99l16-1M132 97l13-4M152 90l7-4" stroke="#70E8FF" stroke-width="2.7" fill="none"/>
  </g>
</svg>`;

export function TrainingShoe() {
  return <SvgXml xml={shoe} width="100%" height="100%" accessible={false} />;
}
