import { palettes } from './colors';

type Palette = (typeof palettes)[keyof typeof palettes];

export const isDarkPalette = (c: Palette) => c === palettes.dark;

export const cardShadow = (c: Palette) => ({
  boxShadow: isDarkPalette(c)
    ? '0 10px 28px rgba(0, 8, 18, 0.34), 0 1px 0 rgba(173, 240, 255, 0.06) inset'
    : '0 8px 24px rgba(6, 70, 99, 0.08), 0 2px 6px rgba(6, 70, 99, 0.04)',
});

export const softShadow = (c: Palette) => ({
  boxShadow: isDarkPalette(c)
    ? '0 6px 16px rgba(0, 8, 18, 0.28)'
    : '0 4px 14px rgba(6, 70, 99, 0.07)',
});

export const heroShadow = (c: Palette) => ({
  boxShadow: isDarkPalette(c)
    ? '0 18px 42px rgba(0, 8, 18, 0.50), 0 1px 0 rgba(189, 249, 255, 0.14) inset'
    : '0 16px 38px rgba(0, 92, 138, 0.16), 0 4px 12px rgba(6, 70, 99, 0.07)',
});

export const ctaShadow = (c: Palette) => ({
  boxShadow: isDarkPalette(c)
    ? '0 8px 24px rgba(112, 232, 255, 0.24)'
    : '0 8px 22px rgba(0, 104, 158, 0.24)',
});

export const shadows = { card: { shadowOpacity: 0, elevation: 0 } };
