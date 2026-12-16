import type { ViewStyle } from 'react-native';
import type { palettes } from './colors';
import { radius } from './radius';

type Palette = (typeof palettes)[keyof typeof palettes];

// Keep all four edges identical. On iOS a per-side color moves the border
// behind the content, so filled rows can cover the rounded corners.
export const panel = (c: Palette) =>
  ({
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.edge,
  }) satisfies ViewStyle;

export const inset = (c: Palette) =>
  ({
    backgroundColor: c.raised,
    borderRadius: radius.md,
  }) satisfies ViewStyle;

export const iconTile = (c: Palette, size = 40) =>
  ({
    width: size,
    height: size,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Math.round(size * 0.31),
    backgroundColor: c.iconSurface,
    borderColor: c.iconEdge,
    borderWidth: 1,
  }) satisfies ViewStyle;

export const selectedSurface = (c: Palette) =>
  ({
    backgroundColor: c.selected,
    borderColor: c.accent,
    borderWidth: 1,
  }) satisfies ViewStyle;
