import { useImperativeHandle, useRef, type Ref } from 'react';
import { PixelRatio, Platform } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { APP_NAME } from '../../constants/brand';
import { Caption } from './StoryCaption';
import { StoryClock } from './StoryClock';
import { WorkoutSticker } from './WorkoutSticker';
import { findSticker, type StoryVariant } from './workoutStickers';
import type { WorkoutStoryData } from './workoutStickerData';
export type { WorkoutStoryData } from './workoutStickerData';
export type { StoryVariant } from './workoutStickers';

export interface ArtworkHandle {
  png(): Promise<string>;
}

const white = '#FFFFFF';
const ink = '#101E44';
const cyan = '#77F5FF';
const blue = '#204DF4';

function Brand({ color = white }: { color?: string }) {
  return (
    <G>
      <G
        transform="translate(459 0)"
        stroke={color}
        fill="none"
        strokeWidth={11}
      >
        {[0, 120, 240].map((angle) => (
          <Path
            key={angle}
            rotation={angle}
            d="M-25 -5C-9 -46 9 -46 25 -5C30 7 12 13 0 0"
          />
        ))}
      </G>
      <Caption x={582} y={17} size={49} color={color}>
        {APP_NAME.toUpperCase()}
      </Caption>
    </G>
  );
}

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

const star = 'M0 -46Q4 -5 39 0Q5 4 0 46Q-5 5 -39 0Q-5 -5 0 -46Z';
interface DesignProps {
  data: WorkoutStoryData;
  darkInk: boolean;
}

function Orbit({ data, darkInk }: DesignProps) {
  const color = darkInk ? ink : white;
  const accent = darkInk ? blue : cyan;
  return (
    <G>
      <Defs>
        <LinearGradient id="ice" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0" stopColor={white} />
          <Stop offset="0.62" stopColor="#F4FFFF" />
          <Stop offset="1" stopColor="#A6DFFF" />
        </LinearGradient>
        <LinearGradient id="ring" x1="0%" y1="0%" x2="95%" y2="20%">
          <Stop offset="0" stopColor="#B3FAFF" />
          <Stop offset="0.27" stopColor="#54DCFF" />
          <Stop offset="0.52" stopColor="#257BFF" />
          <Stop offset="0.76" stopColor="#5174FF" />
          <Stop offset="1" stopColor="#8BF5FF" />
        </LinearGradient>
      </Defs>
      <G y={82}>
        <Brand color={color} />
      </G>
      <Caption y={205} size={83} width={830} color={color}>
        {data.title}
      </Caption>
      <G transform="translate(540 445) rotate(-13)" fill="none">
        <Ellipse rx={509} ry={144} stroke="#244CFC" strokeWidth={31} />
        <Ellipse rx={511} ry={150} stroke="url(#ring)" strokeWidth={16} />
        <Ellipse rx={495} ry={172} stroke="#89CEFF" strokeWidth={3} />
      </G>
      <StoryClock time={data.duration} />
      <Path d={star} fill={color} transform="translate(945 237) scale(1.35)" />
      <Path
        d={star}
        fill={accent}
        transform="translate(1004 188) scale(0.55)"
      />
      <Path d={star} fill={accent} transform="translate(139 640) scale(1.1)" />
      <Path d={star} fill={color} transform="translate(86 697) scale(0.55)" />
      <Metrics data={data} y={750} color={color} accent={accent} />
      <Caption y={838} size={39} color={darkInk ? ink : '#D7EBFF'} weight="700">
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
        fill="#F6FAFF"
      />
      <Path
        d="M80 203V137Q80 89 128 89H952Q1000 89 1000 137V203Z"
        fill={blue}
      />
      <G transform="translate(-255 148) scale(0.92)">
        <Brand />
      </G>
      <Caption x={946} y={164} size={40} width={485} align="end">
        {data.date.toUpperCase()}
      </Caption>
      <Caption y={307} size={76} width={816} color={ink}>
        {data.title}
      </Caption>
      <Caption y={501} size={199} width={828} color={blue}>
        {data.duration}
      </Caption>
      <Path
        d="M147 574H933"
        stroke="#96AADD"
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
      <G y={126}>
        <Brand color={color} />
      </G>
      <Caption y={286} size={81} width={925} color={color}>
        {data.title}
      </Caption>
      <Caption y={508} size={236} width={940} color={color}>
        {data.duration}
      </Caption>
      <Path d="M126 579H954" stroke={color} strokeWidth={4} />
      <Metrics data={data} y={680} color={color} accent={color} />
      <Caption y={790} size={43} weight="600" color={color}>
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
    variant === 'orbit' ? Orbit : variant === 'ticket' ? Ticket : Minimal;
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
