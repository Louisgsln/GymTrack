import curlPoster from '../../assets/orbit-training/dumbbell-curl.jpg';
import curlThumbnail from '../../assets/orbit-training/dumbbell-curl-thumb.jpg';
import curlVideo from '../../assets/orbit-training/dumbbell-curl.mp4';
import lateralRaisePoster from '../../assets/orbit-training/lateral-raise.jpg';
import lateralRaiseThumbnail from '../../assets/orbit-training/lateral-raise-thumb.jpg';
import lateralRaiseVideo from '../../assets/orbit-training/lateral-raise.mp4';
import shoulderPressPoster from '../../assets/orbit-training/shoulder-press.jpg';
import shoulderPressThumbnail from '../../assets/orbit-training/shoulder-press-thumb.jpg';
import shoulderPressVideo from '../../assets/orbit-training/shoulder-press.mp4';
import hammerCurlPoster from '../../assets/orbit-training/hammer-curl.jpg';
import hammerCurlThumbnail from '../../assets/orbit-training/hammer-curl-thumb.jpg';
import hammerCurlVideo from '../../assets/orbit-training/hammer-curl.mp4';
import alternatingHammerCurlPoster from '../../assets/orbit-training/alternating-hammer-curl.jpg';
import alternatingHammerCurlThumbnail from '../../assets/orbit-training/alternating-hammer-curl-thumb.jpg';
import alternatingHammerCurlVideo from '../../assets/orbit-training/alternating-hammer-curl.mp4';
import frontRaisePoster from '../../assets/orbit-training/front-raise.jpg';
import frontRaiseThumbnail from '../../assets/orbit-training/front-raise-thumb.jpg';
import frontRaiseVideo from '../../assets/orbit-training/front-raise.mp4';
import reverseCurlPoster from '../../assets/orbit-training/reverse-curl.jpg';
import reverseCurlThumbnail from '../../assets/orbit-training/reverse-curl-thumb.jpg';
import reverseCurlVideo from '../../assets/orbit-training/reverse-curl.mp4';
import neutralPressPoster from '../../assets/orbit-training/neutral-press.jpg';
import neutralPressThumbnail from '../../assets/orbit-training/neutral-press-thumb.jpg';
import neutralPressVideo from '../../assets/orbit-training/neutral-press.mp4';
import zottmanCurlPoster from '../../assets/orbit-training/zottman-curl.jpg';
import zottmanCurlThumbnail from '../../assets/orbit-training/zottman-curl-thumb.jpg';
import zottmanCurlVideo from '../../assets/orbit-training/zottman-curl.mp4';
import { catalogClips } from './orbitCatalogClips';

export type ExerciseClip = {
  poster: number;
  thumbnail: number;
  video: number;
  provider: 'Orbit';
  aspectRatio: number;
};

// Keys are canonical names from the original catalogue. A seated, assisted
// or single-arm variation must never inherit a different movement's clip.
const originals = {
  ...catalogClips,
  'Dumbbell Bicep Curl': {
    poster: curlPoster,
    thumbnail: curlThumbnail,
    video: curlVideo,
  },
  'Dumbbell Lateral Raise': {
    poster: lateralRaisePoster,
    thumbnail: lateralRaiseThumbnail,
    video: lateralRaiseVideo,
  },
  'Standing Dumbbell Press': {
    poster: shoulderPressPoster,
    thumbnail: shoulderPressThumbnail,
    video: shoulderPressVideo,
  },
  'Dumbbell Hammer Curl': {
    poster: hammerCurlPoster,
    thumbnail: hammerCurlThumbnail,
    video: hammerCurlVideo,
  },
  'Alternate Hammer Curl': {
    poster: alternatingHammerCurlPoster,
    thumbnail: alternatingHammerCurlThumbnail,
    video: alternatingHammerCurlVideo,
  },
  'Front Dumbbell Raise': {
    poster: frontRaisePoster,
    thumbnail: frontRaiseThumbnail,
    video: frontRaiseVideo,
  },
  'Standing Dumbbell Reverse Curl': {
    poster: reverseCurlPoster,
    thumbnail: reverseCurlThumbnail,
    video: reverseCurlVideo,
  },
  'Standing Palms-In Dumbbell Press': {
    poster: neutralPressPoster,
    thumbnail: neutralPressThumbnail,
    video: neutralPressVideo,
  },
  'Zottman Curl': {
    poster: zottmanCurlPoster,
    thumbnail: zottmanCurlThumbnail,
    video: zottmanCurlVideo,
  },
};

const clips = new Map<string, ExerciseClip>();
for (const [name, media] of Object.entries(originals)) {
  clips.set(name, { ...media, provider: 'Orbit', aspectRatio: 16 / 9 });
}

export const exerciseClips: ReadonlyMap<string, ExerciseClip> = clips;
