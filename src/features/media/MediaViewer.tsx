import { useState } from 'react';
import { Image, Modal, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEvent } from 'expo';
import { Button, Label, Page } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import type { WorkoutMedia, ExerciseMedia } from '../../types/entities';

function Video({ uri }: { uri: string }) {
  const t = useTranslation();
  const player = useVideoPlayer(uri);
  const { status } = useEvent(player, 'statusChange', {
    status: player.status,
  });
  return (
    <>
      {status === 'error' && <Label>{t('mediaReadFailed')}</Label>}
      {status === 'loading' && <Label>{t('loading')}</Label>}
      <VideoView
        player={player}
        nativeControls
        fullscreenOptions={{ enable: true }}
        style={{ width: '100%', height: 320 }}
      />
    </>
  );
}
export function MediaViewer({
  media,
  uri,
  onClose,
}: {
  media: WorkoutMedia | ExerciseMedia;
  uri: string;
  onClose(): void;
}) {
  const t = useTranslation();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <Page>
        <Label large>
          {t(media.kind === 'IMAGE' ? 'mediaPhoto' : 'mediaVideo')}
        </Label>
        <Button title={t('closeMedia')} onPress={onClose} />
        <View key={attempt}>
          {media.kind === 'VIDEO' ? (
            <Video uri={uri} />
          ) : (
            <Image
              source={{ uri }}
              accessibilityLabel={media.caption || t('mediaPhoto')}
              resizeMode="contain"
              style={{ width: '100%', height: 400 }}
              onError={() => setFailed(true)}
            />
          )}
        </View>
        {failed && <Label>{t('mediaReadFailed')}</Label>}
        <Button
          title={t('reloadMedia')}
          secondary
          onPress={() => {
            setFailed(false);
            setAttempt(attempt + 1);
          }}
        />
        <Label>{media.caption}</Label>
      </Page>
    </Modal>
  );
}
