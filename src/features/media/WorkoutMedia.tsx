import { Fragment, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTheme } from '../../theme/useTheme';
import { Button, Card, Field, Label } from '../../components/ui';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import { DomainError, reportError } from '../../utils/errors';
import { MediaViewer } from './MediaViewer';
import type { MessageKey } from '../../i18n/messages';

export function WorkoutMedia({
  workoutId,
  disabled = false,
  compact = false,
  hideWhenEmpty = false,
  onPendingChange,
}: {
  workoutId: string;
  compact?: boolean;
  disabled?: boolean;
  hideWhenEmpty?: boolean;
  onPendingChange?(value: boolean): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const services = useServices();
  const mediaService = services.workoutMedia;
  const client = useQueryClient();
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [viewed, setViewed] = useState<string | null>(null);
  const lastAction = useRef<(() => Promise<unknown>) | null>(null);
  const query = useQuery<Awaited<ReturnType<typeof mediaService.list>>>({
    queryKey: ['workoutMedia', workoutId],
    queryFn: () => mediaService.list(workoutId),
  });
  const run = async (action: () => Promise<unknown>) => {
    if (busy.current || disabled) return;
    busy.current = true;
    onPendingChange?.(true);
    setPending(true);
    setError(null);
    lastAction.current = action;
    try {
      await action();
      lastAction.current = null;
    } catch (cause) {
      reportError('workout-media', cause);
      const code = cause instanceof DomainError ? cause.code : null;
      setError(
        code === 'MEDIA_TOO_LARGE'
          ? 'mediaTooLarge'
          : code === 'MEDIA_UNSUPPORTED'
            ? 'mediaUnsupported'
            : code === 'MEDIA_CLEANUP_PENDING'
              ? 'mediaCleanupPending'
              : 'mediaActionFailed',
      );
    } finally {
      await client.invalidateQueries({
        queryKey: ['workoutMedia', workoutId],
      });
      setPending(false);
      busy.current = false;
      onPendingChange?.(false);
    }
  };
  const selected = query.data?.items.find((row) => row.media.id === viewed);
  const addMedia = () => {
    void run(() => mediaService.select(workoutId));
  };

  const isEmptyClean =
    !pending &&
    !error &&
    !query.isError &&
    !query.isPending &&
    !query.data?.recoveryFailed &&
    !query.data?.cleanupPending &&
    (query.data?.items.length ?? 0) === 0;

  if (hideWhenEmpty && !compact && isEmptyClean) {
    return (
      <Pressable
        testID={`workout-media-add-discreet-${workoutId}`}
        accessibilityRole="button"
        accessibilityLabel={t('addWorkoutMedia')}
        disabled={disabled}
        onPress={addMedia}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 50,
          gap: 10,
          paddingVertical: 6,
          opacity: disabled ? 0.45 : pressed ? 0.65 : 1,
        })}
      >
        <Icon name="photo" color={c.accent} size={19} />
        <AppText
          style={{
            flex: 1,
            fontSize: 15,
            fontWeight: '600',
            letterSpacing: -0.3,
            color: c.text,
          }}
        >
          {t('historyMedia')}
        </AppText>
        <Icon name="plus" color={c.accent} size={19} />
      </Pressable>
    );
  }

  const Container = compact ? Fragment : Card;
  return (
    <Container>
      {compact ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('addWorkoutMedia')}
          accessibilityHint={t('mediaLocalHelp')}
          disabled={pending || disabled}
          onPress={addMedia}
          style={({ pressed }) => ({
            flexDirection: 'row',
            gap: 8,
            minHeight: 54,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderColor: c.border,
            paddingTop: 9,
            alignItems: 'center',
            opacity: pending || disabled ? 0.45 : pressed ? 0.65 : 1,
          })}
        >
          <Icon name="photo" color={c.accent} size={19} />
          <View style={{ flex: 1, gap: 3 }}>
            <AppText style={{ fontWeight: '700', fontSize: 15, color: c.text }}>
              {t('summaryMedia')}
            </AppText>
            <AppText style={{ fontSize: 13, color: c.muted }}>
              {t('summaryMediaLocal')}
            </AppText>
          </View>
          <Icon name="plus" color={c.accent} size={21} />
        </Pressable>
      ) : (
        <>
          <Label large>{t('workoutMedia')}</Label>
          <Label muted>{t('mediaLocalHelp')}</Label>
          <Button
            title={t('addWorkoutMedia')}
            disabled={pending || disabled}
            onPress={addMedia}
          />
        </>
      )}
      {pending && <Label>{t('saving')}</Label>}
      {error && (
        <>
          <Label>{t(error)}</Label>
          <Button
            title={t('retryMediaAction')}
            disabled={pending || disabled}
            onPress={() => {
              if (lastAction.current) void run(lastAction.current);
            }}
          />
        </>
      )}
      {query.isError && (
        <>
          <Label>{t('error')}</Label>
          <Button
            title={t('retryMediaRead')}
            disabled={pending || disabled}
            onPress={() => {
              void query.refetch();
            }}
          />
        </>
      )}
      {query.isPending && <Label>{t('loading')}</Label>}
      {query.data?.recoveryFailed && <Label>{t('mediaRecoveryFailed')}</Label>}
      {!!query.data?.cleanupPending && (
        <>
          <Label>{t('mediaCleanupPending')}</Label>
          <Button
            title={t('retryMediaRead')}
            disabled={pending || disabled}
            onPress={() => {
              void query.refetch();
            }}
          />
        </>
      )}
      {!compact && query.data?.items.length === 0 && (
        <Label muted>{t('noWorkoutMedia')}</Label>
      )}
      {query.data?.items.map(({ media, uri }, index) => (
        <Card key={media.id}>
          <Label>{`${index + 1} · ${t(media.kind === 'IMAGE' ? 'mediaPhoto' : 'mediaVideo')} · ${Math.ceil(media.sizeBytes / 1024)} ${t('mediaSizeUnit')}`}</Label>
          {uri ? (
            <Button
              title={`${t('openMedia')} · ${index + 1}`}
              secondary
              disabled={pending || disabled}
              onPress={() => setViewed(media.id)}
            />
          ) : (
            <Label>{t('mediaMissing')}</Label>
          )}
          <Caption
            id={media.id}
            caption={media.caption}
            disabled={pending || disabled}
            save={(caption) => {
              void run(() => mediaService.caption(media.id, caption));
            }}
          />
          <Button
            title={`${t('removeMedia')} · ${index + 1}`}
            secondary
            disabled={pending || disabled}
            onPress={() =>
              Alert.alert(t('removeMedia'), t('removeMediaBody'), [
                { text: t('cancel'), style: 'cancel' },
                {
                  text: t('remove'),
                  style: 'destructive',
                  onPress: () => {
                    setViewed(null);
                    void run(() => mediaService.remove(media.id));
                  },
                },
              ])
            }
          />
        </Card>
      ))}
      {selected?.uri && (
        <MediaViewer
          key={selected.media.id}
          media={selected.media}
          uri={selected.uri}
          onClose={() => setViewed(null)}
        />
      )}
    </Container>
  );
}
function Caption({
  id,
  caption,
  disabled,
  save,
}: {
  id: string;
  caption: string;
  disabled: boolean;
  save(text: string): void;
}) {
  const t = useTranslation();
  const [draft, setDraft] = useState(caption);
  return (
    <>
      <Field
        label={t('mediaCaption')}
        nativeID={`media-caption-${id}`}
        value={draft}
        multiline
        maxLength={2000}
        editable={!disabled}
        onChangeText={setDraft}
      />
      <Button
        title={t('saveMediaCaption')}
        secondary
        disabled={disabled || draft === caption}
        onPress={() => save(draft)}
      />
    </>
  );
}
