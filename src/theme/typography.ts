import type { TextStyle } from 'react-native';
export const typography = {
  title: 34,
  heading: 20,
  cardTitle: 16,
  body: 15,
  caption: 13,
  micro: 11,
  metric: 34,
  stat: 26,
};
export function fontFace(
  weight: TextStyle['fontWeight'] = '400',
  numeric = false,
): string {
  const n = weight === 'bold' ? 700 : Number(weight) || 400;
  if (n >= 800) return 'Manrope-ExtraBold';
  if (n >= 700) return 'Manrope-Bold';
  if (n >= 600) return 'Manrope-SemiBold';
  if (n >= 500 || numeric) return 'Manrope-Medium';
  return 'Manrope-Regular';
}
interface TextRun {
  text: string;
  numeric: boolean;
}
const number = /[+−–-]?\d(?:[\d.,:/×+−– \u00a0\u202f-]*\d)?/gu;
const units =
  /^\s*(?:%|(?:kg|lbs?|g|mg|kcal|kJ|ml|l|cm|mm|km|m|h|min|sec|s|oz|ft|bpm|reps?|rép(?:s|étitions)?|pas|steps?|portions?|séries?|sets?|exercices?|exercises?|entrées?|entries)(?![\p{L}\p{N}_]))/iu;
export function splitMeasurements(text: string): TextRun[] {
  if (!/\d/u.test(text)) return [];
  const standalone = /^[\s/×%()+.,:–−-]*$/.test(text.replace(number, ''));
  const runs: TextRun[] = [];
  let start = 0;
  for (const match of text.matchAll(number)) {
    const end = match.index + match[0].length;
    if (
      !standalone &&
      !units.test(text.slice(end)) &&
      !/^\d{1,2}:\d{2}(?::\d{2})?$/.test(match[0])
    )
      continue;
    if (match.index && /[\p{L}\p{N}_]/u.test(text[match.index - 1]!)) continue;
    if (start < match.index)
      runs.push({ text: text.slice(start, match.index), numeric: false });
    runs.push({ text: match[0], numeric: true });
    start = end;
  }
  if (runs.length && start < text.length)
    runs.push({ text: text.slice(start), numeric: false });
  return runs;
}
