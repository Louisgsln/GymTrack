import { en, fr } from '../../i18n/messages';
import type { WorkoutStoryData } from './workoutStickerData';

// Bounds in the 1080-unit drawing space. A sticker hugs the design, while
// a story centers the same artwork within the portrait safe area.
export const stickers = [
  {
    id: 'essentiel',
    label: 'stickerEssential',
    box: [20, 92, 1040, 426],
  },
  {
    id: 'satellite',
    label: 'stickerSatellite',
    box: [14, 14, 1052, 704],
  },
  {
    id: 'volume',
    label: 'stickerVolume',
    box: [50, 95, 1030, 474],
  },
  {
    id: 'journal',
    label: 'stickerJournal',
    box: [4, 134, 1072, 380],
  },
  { id: 'seal', label: 'stickerSeal', box: [195, 7, 690, 690] },
  {
    id: 'series',
    label: 'stickerSeries',
    box: [14, 52, 1052, 560],
  },
  { id: 'duo', label: 'stickerDuo', box: [26, 94, 1028, 522] },
  {
    id: 'records',
    label: 'stickerRecords',
    box: [10, 102, 1060, 420],
  },
  { id: 'dial', label: 'stickerDial', box: [208, 18, 664, 664] },
  {
    id: 'muscles',
    label: 'stickerMuscles',
    box: [0, 65, 1080, 540],
  },
  { id: 'done', label: 'stickerDone', box: [0, 178, 1080, 404] },
  {
    id: 'summary',
    label: 'stickerSummary',
    box: [90, 14, 920, 600],
  },
  {
    id: 'sprint',
    label: 'stickerSprint',
    box: [34, 60, 1012, 538],
  },
  { id: 'plates', label: 'stickerPlates', box: [70, 8, 940, 696] },
  {
    id: 'signature',
    label: 'stickerSignature',
    box: [44, 136, 992, 438],
  },
] as const;

export type Sticker = (typeof stickers)[number];
export const storyVariants = [
  ...stickers.map(({ id }) => id),
  'cime',
  'ticket',
  'minimal',
] as const;
export type StoryVariant = (typeof storyVariants)[number];

export function findSticker(variant: StoryVariant) {
  return stickers.find((item) => item.id === variant);
}

// Describe only what the selected PNG will contain, including its privacy choices.
export function storyDescription(
  variant: StoryVariant,
  data: WorkoutStoryData,
) {
  const { title, date, duration, exercises, sets, volume, highlight } = data;
  const t = data.locale === 'en' ? en : fr;
  const stats = [duration, volume ?? sets];
  const count = data.recordCount ?? 0;
  const singularRecord = count === 1 || (data.locale !== 'en' && count === 0);
  const captions: Record<StoryVariant, (string | undefined)[]> = {
    essentiel: [duration, sets, volume ?? exercises],
    satellite: [duration],
    volume: [volume ? t.stickerTotalVolume : t.completedSets, volume ?? sets],
    journal: [data.weekday, data.day, title, ...stats],
    seal: [t.sharedWorkout, date],
    series: [highlight?.value || sets, highlight?.name || title],
    duo: stats,
    records: [
      count + ' ' + (singularRecord ? t.stickerRecord : t.stickerRecordPlural),
      volume ? undefined : t.stickerReps,
      date,
    ],
    dial: [t.elapsed, duration],
    muscles: [data.bodyLabel ?? title, ...stats],
    done: [t.sharedWorkout],
    summary: [duration, sets, volume ?? exercises],
    sprint: [duration, sets, volume ?? exercises],
    plates: [title, duration, sets, volume],
    signature: [data.longDate ?? date],
    cime: [title, duration, exercises, sets, volume, date],
    ticket: [date, title, duration, exercises, sets, volume],
    minimal: [title, duration, exercises, sets, volume, date],
  };
  return captions[variant].filter(Boolean).join(', ');
}
