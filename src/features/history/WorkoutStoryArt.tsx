import { useImperativeHandle, useRef, type Ref } from 'react';
import { PixelRatio, Platform } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { StickerLogo } from './StickerShapes';
import { Caption } from './StoryCaption';
import { WorkoutSticker } from './WorkoutSticker';
import { findSticker, type StoryVariant } from './workoutStickers';
import type { WorkoutStoryData } from './workoutStickerData';
export type { WorkoutStoryData } from './workoutStickerData';
export type { StoryVariant } from './workoutStickers';

export interface ArtworkHandle {
  png(): Promise<string>;
}

const white = '#E8FBFF';
const ink = '#061A2A';
const cyan = '#70E8FF';
const blue = '#007FC9';

function Metrics({
  data,
  y,
  color = white,
  accent = cyan,
}: {
  data: WorkoutStoryData;
  y: number;
  color?: string;
  accent?: string;
}) {
  const values = [
    data.exercises,
    data.sets,
    ...(data.volume ? [data.volume] : []),
  ];
  const step = data.volume ? 310 : 330;
  return (
    <G y={y}>
      {values.map((text, index) => {
        const x = 540 + (index - (values.length - 1) / 2) * step;
        return (
          <G key={index}>
            {index > 0 && (
              <Circle cx={x - step / 2} cy={-15} r={8} fill={accent} />
            )}
            <Caption x={x} y={0} size={49} width={step - 36} color={color}>
              {text}
            </Caption>
          </G>
        );
      })}
    </G>
  );
}

interface DesignProps {
  data: WorkoutStoryData;
  darkInk: boolean;
}

function Summit({ data, darkInk }: DesignProps) {
  const color = darkInk ? ink : white;
  const accent = darkInk ? blue : cyan;
  return (
    <G>
      <Defs>
        <LinearGradient id="summit" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0" stopColor={blue} />
          <Stop offset="0.57" stopColor="#0A3854" />
          <Stop offset="1" stopColor={ink} />
        </LinearGradient>
      </Defs>
      <StickerLogo x={540} y={80} width={330} darkInk={darkInk} />
      <Caption y={209} size={83} width={880} color={color}>
        {data.title}
      </Caption>
      <Path
        d="M37 457L316 292L463 362L652 241L850 369L920 333L1043 423V618Q1043 657 1004 657H76Q37 657 37 618Z"
        fill="url(#summit)"
      />
      <Path
        d="M37 457L316 292L218 399L272 377L197 439ZM316 292L463 362L652 241L557 382L596 369L556 431L501 397L459 416ZM850 369L920 333L892 374L925 366L874 416Z"
        fill={cyan}
        opacity={0.28}
      />
      <Path
        d="M37 457L316 292L463 362L652 241L850 369L920 333L1043 423"
        stroke={cyan}
        strokeWidth={6}
        strokeLinejoin="round"
        fill="none"
      />
      <Caption y={585} size={216} width={880} color={white} tracking={-0.03}>
        {data.duration}
      </Caption>
      <Metrics data={data} y={753} color={color} accent={accent} />
      <Caption y={838} size={39} color={color} weight="400">
        {data.date.toUpperCase()}
      </Caption>
    </G>
  );
}

const barcode = [
  6, 3, 2, 2, 8, 2, 4, 3, 2, 6, 9, 2, 3, 8, 3, 2, 4, 9, 6, 3, 3, 6, 3, 8, 5, 4,
  2, 8, 9, 2, 4, 2, 6,
];
function Ticket({ data }: { data: WorkoutStoryData }) {
  return (
    <G transform="rotate(-4 540 450)">
      <Path
        d="M80 137Q80 89 128 89H952Q1000 89 1000 137V536A38 38 0 0 0 1000 612V763Q1000 811 952 811H128Q80 811 80 763V612A38 38 0 0 0 80 536Z"
        fill={white}
      />
      <Path d="M80 203V137Q80 89 128 89H952Q1000 89 1000 137V203Z" fill={ink} />
      <StickerLogo x={139} y={146} width={313} darkInk={false} left />
      <Caption x={946} y={164} size={40} width={485} align="end">
        {data.date.toUpperCase()}
      </Caption>
      <Caption y={307} size={76} width={816} color={ink}>
        {data.title}
      </Caption>
      <Caption y={501} size={199} width={828} color={ink}>
        {data.duration}
      </Caption>
      <Path
        d="M147 574H933"
        stroke="#87BFCE"
        strokeDasharray="17 15"
        strokeWidth={4}
      />
      <Metrics data={data} y={680} color={ink} accent={blue} />
      <G fill={ink}>
        {barcode.map((width, index) => (
          <Rect
            key={index}
            x={347 + 12 * index}
            y={731}
            width={width}
            height={38}
          />
        ))}
      </G>
    </G>
  );
}

function Minimal({ data, darkInk }: DesignProps) {
  const color = darkInk ? ink : white;
  return (
    <G>
      <StickerLogo x={540} y={126} width={331} darkInk={darkInk} />
      <Caption y={286} size={81} width={925} color={color}>
        {data.title}
      </Caption>
      <Caption y={508} size={236} width={940} color={color}>
        {data.duration}
      </Caption>
      <Path d="M126 579H954" stroke={color} strokeWidth={4} />
      <Metrics data={data} y={680} color={color} accent={color} />
      <Caption y={790} size={43} weight="400" color={color}>
        {data.date.toUpperCase()}
      </Caption>
    </G>
  );
}

interface Props {
  ref: Ref<ArtworkHandle>;
  data: WorkoutStoryData;
  variant: StoryVariant;
  darkInk: boolean;
}

export function WorkoutStoryArt({ ref, data, variant, darkInk }: Props) {
  const svg = useRef<Svg>(null);
  const sticker = findSticker(variant);
  const width = sticker ? 1200 : 1080;
  const height = sticker
    ? Math.round((width * sticker.box[3]) / sticker.box[2])
    : 900;
  const viewBox = sticker ? sticker.box.join(' ') : `0 0 ${width} ${height}`;

  useImperativeHandle(
    ref,
    () => ({
      png: () =>
        new Promise<string>((resolve, reject) => {
          const node = svg.current;
          if (!node) return reject(new Error('Missing workout preview'));
          // UIKit renders in points at the screen scale. Android takes pixels.
          const scale = Platform.OS === 'ios' ? PixelRatio.get() : 1;
          const timeout = setTimeout(
            () => reject(new Error('PNG rendering timed out')),
            12000,
          );
          try {
            node.toDataURL(
              (png) => {
                clearTimeout(timeout);
                if (!png) reject(new Error('Empty workout preview'));
                else resolve(png.replace(/\s/g, ''));
              },
              {
                width: Math.round(width / scale),
                height: Math.round(height / scale),
              },
            );
          } catch (error) {
            clearTimeout(timeout);
            reject(error);
          }
        }),
    }),
    [width, height],
  );

  const Classic =
    variant === 'cime' ? Summit : variant === 'ticket' ? Ticket : Minimal;
  return (
    <Svg
      ref={svg}
      width="100%"
      height="100%"
      viewBox={viewBox}
      accessible={false}
    >
      {sticker ? (
        <WorkoutSticker variant={sticker.id} data={data} darkInk={darkInk} />
      ) : (
        <Classic data={data} darkInk={darkInk} />
      )}
    </Svg>
  );
}
