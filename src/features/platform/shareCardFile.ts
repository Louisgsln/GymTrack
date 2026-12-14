import { APP_NAME } from '../../constants/brand';
import {
  renderShareCardSvg,
  resolveActiveShareCardTheme,
  type ShareCardData,
  type ShareCardThemeMode,
} from '../../services/personalization';
import type { ShareCardExportPayload } from './ShareCardModal';

export interface ShareCardPreparedAsset {
  uri: string;
  fileName: string;
  format: 'png' | 'svg';
  mimeType: 'image/png' | 'image/svg+xml';
  UTI: 'public.png' | 'public.svg-image';
  themeMode: ShareCardThemeMode;
}

export interface ShareCardFileOptions {
  themeMode?: ShareCardThemeMode;
  nowMs?: number;
}

function slugifyShareTitle(raw: string): string {
  const slug = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return slug || 'card';
}

export function buildShareCardFileName(
  card: Pick<ShareCardData, 'kind' | 'title'>,
  format: 'png' | 'svg',
  themeMode: ShareCardThemeMode,
  nowMs = Date.now(),
): string {
  const brand = slugifyShareTitle(APP_NAME);
  const kind = card.kind.toLowerCase();
  const titleSlug = slugifyShareTitle(card.title);
  return `${brand}-${kind}-${titleSlug}-${themeMode}-${nowMs}.${format}`;
}

/**
 * Prepare a themed Orbit share card image file (attempting PNG rasterization via
 * `expo-image-manipulator` with a clean Orbit-themed SVG fallback).
 */
export async function prepareShareCardImageAsset(
  payload: ShareCardExportPayload,
  options: ShareCardFileOptions = {},
): Promise<ShareCardPreparedAsset> {
  const themeMode = resolveActiveShareCardTheme(options.themeMode);
  const nowMs = options.nowMs ?? Date.now();
  const themedSvg =
    options.themeMode !== undefined
      ? renderShareCardSvg(payload.card, themeMode)
      : payload.svg.includes(`data-theme="${themeMode}"`)
        ? payload.svg
        : renderShareCardSvg(payload.card, themeMode);

  const { File, Paths } = await import('expo-file-system');
  const svgFileName = buildShareCardFileName(
    payload.card,
    'svg',
    themeMode,
    nowMs,
  );
  const svgFile = new File(Paths.cache, svgFileName);
  svgFile.write(themedSvg);

  // Try rasterizing to PNG so Instagram Stories / WhatsApp / Apple Photos accept the image directly.
  try {
    const manipulator = await import('expo-image-manipulator');
    if (typeof manipulator.manipulateAsync === 'function') {
      const rendered = await manipulator.manipulateAsync(
        svgFile.uri,
        [{ resize: { width: 1200 } }],
        { format: manipulator.SaveFormat.PNG, compress: 1 },
      );
      if (rendered?.uri) {
        return {
          uri: rendered.uri,
          fileName: buildShareCardFileName(
            payload.card,
            'png',
            themeMode,
            nowMs,
          ),
          format: 'png',
          mimeType: 'image/png',
          UTI: 'public.png',
          themeMode,
        };
      }
    }
  } catch {
    // Fallback cleanly to the themed Orbit SVG when native SVG->PNG decoding is unavailable.
  }

  return {
    uri: svgFile.uri,
    fileName: svgFileName,
    format: 'svg',
    mimeType: 'image/svg+xml',
    UTI: 'public.svg-image',
    themeMode,
  };
}

export async function shareCardFile(
  payload: ShareCardExportPayload,
  options: ShareCardFileOptions = {},
): Promise<void> {
  const Sharing = await import('expo-sharing');
  if (await Sharing.isAvailableAsync()) {
    const asset = await prepareShareCardImageAsset(payload, options);
    await Sharing.shareAsync(asset.uri, {
      mimeType: asset.mimeType,
      UTI: asset.UTI,
      dialogTitle: payload.card.title,
    });
    return;
  }
  const { Share } = await import('react-native');
  await Share.share({
    title: payload.card.title,
    message: [
      payload.card.title,
      ...payload.card.stats.map((stat) => stat.label + ' ' + stat.value),
    ].join('\n'),
  });
}
