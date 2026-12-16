import { Circle, G, Path, Rect, SvgXml } from 'react-native-svg';
import { cimeLogo, type CimeLogoLayout } from '../../theme/cimeLogo';
import { palettes } from '../../theme/colors';
import anatomy from '../statistics/anatomy.json';
import { Caption } from './StoryCaption';

export function StickerLogo({
  x,
  y,
  width,
  darkInk,
  left = false,
  layout = 'horizontal',
}: {
  x: number;
  y: number;
  width: number;
  darkInk: boolean;
  left?: boolean;
  layout?: CimeLogoLayout;
}) {
  const logo = cimeLogo(layout, darkInk);
  const height = (width * logo.height) / logo.width;
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${logo.width} ${logo.height}">${logo.art}</svg>`;
  return (
    <G x={left ? x : x - width / 2} y={y - height / 2}>
      <SvgXml xml={xml} width={width} height={height} accessible={false} />
    </G>
  );
}

// Keep the date legible on the lower arc by reversing the rotation there.
function ArcLetters({
  text,
  color,
  bottom = false,
}: {
  text: string;
  color: string;
  bottom?: boolean;
}) {
  const letters = Array.from(text.toUpperCase());
  const span = Math.min(bottom ? 125 : 158, letters.length * 10);
  const step = span / letters.length;
  const direction = bottom ? -1 : 1;
  return (
    <G x={540} y={352}>
      {letters.map((letter, index) =>
        letter === ' ' ? null : (
          <G
            key={index}
            rotation={(index - (letters.length - 1) / 2) * step * direction}
          >
            <Caption
              x={0}
              y={-247 * direction + 17}
              size={Math.min(50, step * 5.2)}
              color={color}
            >
              {letter}
            </Caption>
          </G>
        ),
      )}
    </G>
  );
}

export function Seal({
  title,
  date,
  color,
  accent,
  darkInk,
}: {
  darkInk: boolean;
  title: string;
  date: string;
  color: string;
  accent: string;
}) {
  return (
    <G>
      <Circle
        cx={540}
        cy={352}
        r={319}
        fill="none"
        stroke={accent}
        strokeWidth={4}
        strokeOpacity={0.8}
      />
      <ArcLetters text={title} color={color} />
      <ArcLetters text={date} color={color} bottom />
      <Circle cx={296} cy={390} r={10} fill={accent} />
      <Circle cx={784} cy={390} r={10} fill={accent} />
      <StickerLogo
        x={540}
        y={352}
        width={311}
        darkInk={darkInk}
        layout="vertical"
      />
    </G>
  );
}

export function Barbell({ color, accent }: { color: string; accent: string }) {
  return (
    <G x={540} y={160}>
      <Rect x={-195} y={-5} width={390} height={10} rx={5} fill={accent} />
      {[-1, 1].map((side) => (
        <G key={side} fill={color}>
          <Rect x={side * 118 - 13} y={-67} width={26} height={134} rx={13} />
          <Rect x={side * 157 - 11} y={-45} width={22} height={90} rx={11} />
        </G>
      ))}
    </G>
  );
}

// Group the sixty marks into two paths.
function dialMarks(major: boolean) {
  return Array.from({ length: 60 }, (_, i) => {
    if ((i % 5 === 0) !== major) return '';
    const angle = (Math.PI * i) / 30;
    const point = (r: number) =>
      Math.round(540 + r * Math.cos(angle)) +
      ' ' +
      Math.round(350 + r * Math.sin(angle));
    return 'M' + point(305) + 'L' + point(major ? 265 : 287);
  }).join('');
}
const hourMarks = dialMarks(true);
const minuteMarks = dialMarks(false);
export function Dial({ color, accent }: { color: string; accent: string }) {
  return (
    <G strokeLinecap="round" fill="none">
      <Path d={hourMarks} stroke={accent} strokeWidth={9} />
      <Path
        d={minuteMarks}
        stroke={color}
        strokeWidth={4}
        strokeOpacity={0.6}
      />
      <G
        transform="translate(502 134) scale(3.1667)"
        stroke={accent}
        strokeWidth={1.8}
      >
        <Path d="M10 2H14M12 14L15 11" />
        <Circle cx={12} cy={14} r={8} />
      </G>
    </G>
  );
}

export function StickerMuscles({
  active,
  darkInk,
}: {
  active: string[];
  darkInk: boolean;
}) {
  const base = darkInk ? '#4D849B' : '#E8FBFF';
  return (
    <G>
      {([anatomy.front, anatomy.back] as const).map((side, index) => (
        <G
          key={index}
          transform={`translate(${21 + index * 227} 100) scale(1.983)`}
        >
          <Path
            d={side.outline}
            fill={base}
            fillOpacity={darkInk ? 0.23 : 0.38}
            stroke={base}
            strokeOpacity={0.84}
            strokeWidth={1.6}
          />
          {side.muscles.map((m) => {
            const selected = active.includes(m.id);
            return (
              <G
                key={m.id}
                fill={
                  selected
                    ? darkInk
                      ? palettes.light.primary
                      : '#70E8FF'
                    : base
                }
                fillOpacity={selected ? 1 : 0.45}
              >
                {m.paths.map((path, i) => (
                  <Path
                    key={i}
                    d={path.d}
                    transform={'transform' in path ? path.transform : undefined}
                  />
                ))}
              </G>
            );
          })}
        </G>
      ))}
    </G>
  );
}
