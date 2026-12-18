import type { ViewStyle } from 'react-native';
import { palettes } from './colors';
import { radius } from './radius';
import { cardShadow, softShadow } from './shadows';

type Palette = (typeof palettes)[keyof typeof palettes];

// Keep all four edges identical. On iOS a per-side color moves the border
// behind the content, so filled rows can cover the rounded corners.
export const panel = (c: Palette) =>
  ({
    backgroundColor: c.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: c.edge,
    ...cardShadow(c),
  }) satisfies ViewStyle;

export const inset = (c: Palette) =>
  ({
    backgroundColor: c.raised,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor:
      c === palettes.dark
        ? 'rgba(112, 232, 255, 0.07)'
        : 'rgba(0, 104, 158, 0.07)',
  }) satisfies ViewStyle;

export const iconTile = (c: Palette, size = 40) =>
  ({
    width: size,
    height: size,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Math.round(size * 0.34),
    backgroundColor: c.iconSurface,
    borderColor: c === palettes.dark ? 'rgba(112, 232, 255, 0.18)' : c.iconEdge,
    borderWidth: 1,
  }) satisfies ViewStyle;

export const glassPill = (c: Palette) =>
  ({
    backgroundColor:
      c === palettes.dark
        ? 'rgba(13, 41, 60, 0.80)'
        : 'rgba(255, 255, 255, 0.86)',
    borderColor:
      c === palettes.dark
        ? 'rgba(112, 232, 255, 0.20)'
        : 'rgba(0, 104, 158, 0.14)',
    borderWidth: 1,
    borderRadius: radius.pill,
    ...softShadow(c),
  }) satisfies ViewStyle;

export const selectedSurface = (c: Palette) =>
  ({
    backgroundColor: c.selected,
    borderColor: c.accent,
    borderWidth: 1,
  }) satisfies ViewStyle;
