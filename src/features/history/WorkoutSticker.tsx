import { Circle, Ellipse, G, Image, Path, Rect } from 'react-native-svg';
import stack from '../../../assets/images/orbit-stack.png';
import discs from '../../../assets/images/orbit-progress.png';
import { fr, en } from '../../i18n/messages';
import { palettes } from '../../theme/colors';
import { Icon } from '../../components/Icon';
import { Caption } from './StoryCaption';
import { RecordTrophy } from './RecordTrophy';
import {
  Barbell,
  Dial,
  Seal,
  StickerLogo,
  StickerMuscles,
} from './StickerShapes';
import type { WorkoutStoryData } from './workoutStickerData';
import type { Sticker } from './workoutStickers';

interface Props {
  variant: Sticker['id'];
  data: WorkoutStoryData;
  darkInk: boolean;
}

// The preview and exported PNG use the same drawing and filtered workout data.
export function WorkoutSticker({ variant, data, darkInk }: Props) {
  const color = darkInk ? palettes.light.text : '#FFFFFF';
  const sub = darkInk ? '#334A72' : '#D8E6FF';
  const accent = darkInk ? palettes.light.primary : palettes.dark.accent;
  const bright = darkInk ? palettes.light.primary : '#87D9FF';
  const hair = darkInk ? '#658BCB' : '#ADCEFF';
  const t = data.locale === 'en' ? en : fr;
  const { duration, volume, sets, date, title, highlight } = data;
  const setLabel = data.setCount === 1 ? t.set : t.summarySetCount;
  const exerciseLabel =
    data.exerciseCount === 1 ? t.stickerExercise : t.stickerExercises;
  const setCount = String(data.setCount ?? 0);
  const exerciseCount = String(data.exerciseCount ?? 0);
  const finalValue = volume ?? exerciseCount;
  const finalLabel = volume ? t.stickerVolume : exerciseLabel;
  const metrics = [
    { icon: 'timer', value: duration, label: t.elapsed },
    { icon: 'layers', value: setCount, label: setLabel },
    {
      icon: volume ? 'dumbbell' : 'activity',
      value: finalValue,
      label: finalLabel,
    },
  ] as const;
  const stats = [duration, volume ?? sets].join('   ·   ');
  const brand = (x: number, y: number, size: number, left = false) => (
    <StickerLogo x={x} y={y} size={size} color={color} left={left} />
  );
  const rule = (d: string) => (
    <Path
      d={d}
      stroke={hair}
      strokeOpacity={0.72}
      strokeWidth={3}
      fill="none"
    />
  );

  switch (variant) {
    case 'essentiel':
      return (
        <G>
          {brand(540, 172, 78)}
          {metrics.map(({ value, label }, i) => {
            const x = [211, 523, 847][i]!;
            return (
              <G key={label}>
                <Caption
                  x={x}
                  y={379}
                  size={102}
                  width={i === 1 ? 227 : 348}
                  color={color}
                  tracking={-0.04}
                >
                  {value}
                </Caption>
                <Caption
                  x={x}
                  y={460}
                  size={49}
                  width={325}
                  weight="600"
                  color={sub}
                >
                  {label}
                </Caption>
              </G>
            );
          })}
          {rule('M390 294V460 M660 294V460')}
        </G>
      );
    case 'satellite':
      return (
        <G>
          <G transform="translate(540 320) rotate(-14)">
            <Ellipse
              rx={500}
              ry={219}
              stroke={accent}
              fill="none"
              strokeWidth={7}
            />
            <Circle cx={400} cy={-131} r={22} fill={bright} />
          </G>
          <Caption
            y={duration.length > 5 ? 370 : 407}
            size={238}
            width={660}
            color={color}
            tracking={-0.044}
          >
            {duration}
          </Caption>
          {brand(543, 652, 62)}
        </G>
      );
    case 'volume': {
      const match = volume?.match(/^(.+?)\s+(kg|lb)$/);
      const number = match?.[1] ?? volume ?? setCount;
      const unit = match?.[2];
      return (
        <G>
          {brand(99, 183, 64, true)}
          <Caption
            x={84}
            y={405}
            size={218}
            width={unit ? 396 : 550}
            align="start"
            tracking={-0.05}
            color={color}
          >
            {number}
          </Caption>
          {unit && (
            <Caption
              x={number.length <= 2 ? 97 + number.length * 125 : 504}
              y={405}
              size={101}
              width={150}
              weight="700"
              color={accent}
              align="start"
            >
              {unit}
            </Caption>
          )}
          <Caption
            x={97}
            y={505}
            size={60}
            width={550}
            weight="600"
            color={sub}
            align="start"
          >
            {volume ? t.stickerTotalVolume : t.completedSets}
          </Caption>
          <Image href={stack} x={676} y={140} width={365} height={365} />
        </G>
      );
    }
    case 'journal':
      return (
        <G>
          <Rect
            x={44}
            y={176}
            width={232}
            height={284}
            rx={64}
            fill="none"
            stroke={accent}
            strokeWidth={7}
          />
          <Caption
            x={160}
            y={267}
            size={50}
            width={202}
            tracking={0.08}
            color={bright}
            weight="700"
          >
            {data.weekday ?? ''}
          </Caption>
          <Caption x={160} y={400} size={136} width={202} color={color}>
            {data.day ?? ''}
          </Caption>
          {brand(344, 202, 58, true)}
          <Caption
            x={340}
            y={342}
            size={117}
            width={690}
            align="start"
            tracking={-0.045}
            color={color}
          >
            {title}
          </Caption>
          <Caption
            x={343}
            y={450}
            size={68}
            width={690}
            align="start"
            color={sub}
            weight="700"
          >
            {stats}
          </Caption>
        </G>
      );
    case 'seal':
      return (
        <Seal
          title={t.sharedWorkout}
          date={date}
          color={color}
          accent={bright}
        />
      );
    case 'series':
      return (
        <G>
          <Barbell color={color} accent={accent} />
          <Caption
            y={407}
            size={187}
            width={952}
            color={color}
            tracking={-0.04}
          >
            {highlight?.value || sets}
          </Caption>
          <Caption y={550} size={64} width={956} color={color} weight="600">
            {highlight?.name || title}
          </Caption>
        </G>
      );
    case 'duo':
      return (
        <G>
          <Caption
            x={74}
            y={281}
            size={165}
            width={452}
            align="start"
            tracking={-0.05}
            color={color}
          >
            {duration}
          </Caption>
          <Caption
            x={79}
            y={363}
            size={54}
            align="start"
            weight="600"
            color={sub}
          >
            {t.elapsed}
          </Caption>
          <Path
            d="M639 144L431 554"
            strokeWidth={7}
            strokeLinecap="round"
            stroke={accent}
          />
          <Caption
            x={993}
            y={378}
            size={54}
            width={370}
            align="end"
            weight="600"
            color={sub}
          >
            {volume ? t.stickerVolume : setLabel}
          </Caption>
          <Caption
            x={1007}
            y={525}
            size={146}
            width={500}
            align="end"
            tracking={-0.05}
            color={color}
          >
            {volume ?? setCount}
          </Caption>
          {brand(80, 511, 61, true)}
        </G>
      );
    case 'records': {
      const count = data.recordCount ?? 0;
      const caption =
        count + ' ' + (count === 1 ? t.stickerRecord : t.stickerRecordPlural);
      return (
        <G>
          <G x={25} y={139}>
            <RecordTrophy size={326} />
          </G>
          {brand(383, 184, 59, true)}
          <Caption
            x={375}
            y={338}
            size={141}
            width={657}
            color={color}
            align="start"
            tracking={-0.03}
          >
            {caption}
          </Caption>
          <Caption
            x={382}
            y={435}
            size={56}
            width={648}
            color={sub}
            weight="600"
            align="start"
          >
            {volume ? date : t.stickerReps + ' · ' + date}
          </Caption>
        </G>
      );
    }
    case 'dial':
      return (
        <G>
          <Dial color={color} accent={bright} />
          <Caption
            y={duration.length > 5 ? 364 : 384}
            size={145}
            width={471}
            color={color}
            tracking={-0.05}
          >
            {duration}
          </Caption>
          <Caption y={472} size={42} tracking={0.16} weight="700" color={sub}>
            {t.elapsed.toUpperCase()}
          </Caption>
          {brand(540, 545, 45)}
        </G>
      );
    case 'muscles': {
      const label = data.bodyLabel ?? title;
      const split = label.lastIndexOf(' ');
      return (
        <G>
          <StickerMuscles active={data.muscles ?? []} darkInk={darkInk} />
          {brand(513, 202, 59, true)}
          {(split > 0
            ? [label.slice(0, split), label.slice(split + 1)]
            : [label]
          ).map((line, i) => (
            <Caption
              key={i}
              x={510}
              y={split > 0 ? 334 + i * 105 : 397}
              size={103}
              width={525}
              color={color}
              tracking={-0.04}
              align="start"
            >
              {line}
            </Caption>
          ))}
          <Caption
            x={511}
            y={547}
            size={54}
            width={524}
            color={sub}
            weight="700"
            align="start"
          >
            {stats}
          </Caption>
        </G>
      );
    }
    case 'done':
      return (
        <G>
          <Rect
            x={36}
            y={219}
            width={1008}
            height={188}
            rx={94}
            fill="none"
            stroke={color}
            strokeWidth={5}
            strokeOpacity={0.9}
          />
          <Circle cx={136} cy={313} r={62} fill={palettes.light.primary} />
          <Path
            d="M106 313L127 334L166 293"
            stroke="#FFFFFF"
            strokeWidth={10}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <Caption
            x={239}
            y={346}
            size={90}
            width={775}
            color={color}
            align="start"
            tracking={-0.03}
          >
            {t.sharedWorkout}
          </Caption>
          {brand(540, 508, 61)}
        </G>
      );
    case 'summary':
      return (
        <G>
          {brand(145, 84, 66, true)}
          {metrics.map(({ value, label, icon }, i) => {
            const y = 232 + i * 154;
            return (
              <G key={label}>
                <G x={145} y={y - 53}>
                  <Icon name={icon} color={bright} size={63} />
                </G>
                <Caption
                  x={247}
                  y={y}
                  size={62}
                  width={321}
                  align="start"
                  color={sub}
                  weight="600"
                >
                  {label}
                </Caption>
                <Caption
                  x={946}
                  y={y + 9}
                  size={89}
                  width={350}
                  align="end"
                  color={color}
                  tracking={-0.04}
                >
                  {value}
                </Caption>
                {i < 2 && rule('M145 ' + (y + 57) + 'H946')}
              </G>
            );
          })}
        </G>
      );
    case 'sprint':
      return (
        <G>
          {brand(146, 132, 67, true)}
          <G transform="matrix(1 0 -0.194 1 599 330)">
            {[-484, -445, -406].map((x, i) => (
              <Rect
                key={x}
                x={x}
                y={-105}
                width={24}
                height={201}
                rx={7}
                fill={i === 2 ? bright : accent}
                opacity={0.44 + i * 0.27}
              />
            ))}
            <Caption
              x={0}
              y={duration.length > 5 ? 53 : 96}
              size={285}
              width={747}
              color={color}
              tracking={-0.046}
            >
              {duration}
            </Caption>
          </G>
          <Caption
            x={920}
            y={535}
            size={55}
            width={820}
            color={color}
            align="end"
            weight="700"
          >
            {sets + '   ·   ' + (volume ?? data.exercises)}
          </Caption>
        </G>
      );
    case 'plates':
      return (
        <G>
          <Ellipse
            cx={540}
            cy={261}
            rx={321}
            ry={106}
            transform="rotate(-19 540 261)"
            stroke={accent}
            strokeWidth={4}
            fill="none"
          />
          <Circle cx={240} cy={377} r={11} fill={bright} />
          <Image href={discs} x={343} y={46} width={403} height={403} />
          <Caption y={559} size={97} color={color} width={860} tracking={-0.04}>
            {title}
          </Caption>
          <Caption y={646} size={52} width={876} weight="700" color={sub}>
            {[duration, sets, volume].filter(Boolean).join('   ·   ')}
          </Caption>
        </G>
      );
    case 'signature':
      return (
        <G>
          {brand(540, 277, 172)}
          {rule('M134 391H489 M591 391H946')}
          <Path
            d="M540 358Q543 387 570 391Q543 395 540 424Q537 395 510 391Q537 387 540 358Z"
            fill={bright}
          />
          <Caption
            y={519}
            size={54}
            color={color}
            tracking={0.147}
            weight="700"
          >
            {(data.longDate ?? date).toUpperCase()}
          </Caption>
        </G>
      );
  }
}
