import { Circle, G, Image, Path, Rect } from 'react-native-svg';
import accord from '../../../assets/images/orbit-accord.png';
import { APP_NAME } from '../../constants/brand';
import { palettes } from '../../theme/colors';
import anatomy from '../statistics/anatomy.json';
import { Caption } from './StoryCaption';

export function StickerLogo({
  x,
  y,
  size,
  color,
  left = false,
}: {
  x: number;
  y: number;
  size: number;
  color: string;
  left?: boolean;
}) {
  const start = left ? x : x - size * 1.65;
  return (
    <G>
      <Image
        href={accord}
        x={start}
        y={y - size * 0.47}
        width={size * 0.96}
        height={size * 0.96}
      />
      <Caption
        x={start + size * 1.03}
        y={y + size * 0.36}
        size={size}
        color={color}
        align="start"
        tracking={-0.045}
      >
        {APP_NAME}
      </Caption>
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
}: {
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
      <Image href={accord} x={425} y={183} width={230} height={230} />
      <Caption y={508} size={100} color={color} tracking={-0.05}>
        {APP_NAME}
      </Caption>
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
  const base = darkInk ? '#6D85B4' : '#DCE9FF';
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
                      : '#4BC3FF'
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
