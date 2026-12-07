import { muscles as muscleOptions, taxonomyValue } from './taxonomy';
import { z } from 'zod';

export const normalizeMuscle = (value: string) =>
  value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
export function parseSecondaryMuscles(value: string, primary: string) {
  const muscles = [
    ...new Set(
      value
        .split(/[,;\n]/)
        .map((value) => normalizeMuscle(taxonomyValue(muscleOptions, value))),
    ),
  ].filter(
    (m) => m && m !== normalizeMuscle(taxonomyValue(muscleOptions, primary)),
  );
  return z.array(z.string().min(1).max(80)).safeParse(muscles);
}
