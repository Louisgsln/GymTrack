import { SvgXml } from 'react-native-svg';

// Retain the stopwatch silhouette at thumbnail sizes.
const stopwatch = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>
    <linearGradient id="bezel" x1="14%" y1="0%" x2="70%" y2="100%">
      <stop stop-color="#E8FBFF"/><stop offset=".4" stop-color="#70E8FF"/><stop offset="1" stop-color="#007FC9"/>
    </linearGradient>
  </defs>
  <g transform="rotate(12 50 54)">
    <path d="M50 18V8M43 7h14M75 25l5-6" fill="none" stroke="#007FC9" stroke-width="7" stroke-linecap="round"/>
    <circle cx="50" cy="55" r="37" fill="#061A2A" stroke="url(#bezel)" stroke-width="6"/>
    <circle cx="50" cy="55" r="29" fill="none" stroke="#A3BDCB" stroke-width="3" stroke-dasharray="1.5 6.09"/>
    <path d="M50 26a29 29 0 0 1 24 45" stroke="#70E8FF" stroke-linecap="round" stroke-width="4" fill="none"/>
    <path d="M50 55l13-17" stroke="#E8FBFF" stroke-linecap="round" stroke-width="4"/>
    <circle cx="50" cy="55" r="4" fill="#70E8FF"/>
  </g>
</svg>`;

export function RunningArt() {
  return (
    <SvgXml xml={stopwatch} width="100%" height="100%" accessible={false} />
  );
}
