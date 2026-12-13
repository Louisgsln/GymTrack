import { useEffect, useState } from 'react';
import { Circle } from 'react-native-svg';
import {
  restArcDrawing,
  restFraction,
  type RestArcProps,
} from './restProgress';

// Web fallback. Metro uses RestProgressArc.native.tsx on iOS and Android.
export function RestProgressArc({ arc, interval, length }: RestArcProps) {
  const [frameMs, setFrameMs] = useState(() => Date.now());
  useEffect(() => {
    const draw = () => {
      const now = Date.now();
      setFrameMs(now);
      if (now < interval.endMs) frame = requestAnimationFrame(draw);
    };
    let frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [interval.endMs]);
  const fraction = restFraction(interval, frameMs);
  return <Circle {...arc} {...restArcDrawing(length, fraction)} />;
}
