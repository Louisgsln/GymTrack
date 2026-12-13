import { APP_NAME } from '../../constants/brand';
import type { ShareCardExportPayload } from './ShareCardModal';

export async function shareCardFile({ card, svg }: ShareCardExportPayload) {
  const Sharing = await import('expo-sharing');
  if (await Sharing.isAvailableAsync()) {
    const { File, Paths } = await import('expo-file-system');
    const file = new File(Paths.cache, `${APP_NAME}-${Date.now()}.svg`);
    file.write(svg);
    await Sharing.shareAsync(file.uri, {
      mimeType: 'image/svg+xml',
      UTI: 'public.svg-image',
      dialogTitle: card.title,
    });
    return;
  }
  const { Share } = await import('react-native');
  await Share.share({
    title: card.title,
    message: [
      card.title,
      ...card.stats.map((stat) => stat.label + ' ' + stat.value),
    ].join('\n'),
  });
}
