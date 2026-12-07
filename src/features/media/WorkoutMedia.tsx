import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Field, Label } from '../../components/ui';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import { DomainError, reportError } from '../../utils/errors';
import { MediaViewer } from './MediaViewer';
import type { MessageKey } from '../../i18n/messages';

export function WorkoutMedia({
  workoutId,
  disabled = false,
  onPendingChange,
}: {
  workoutId: string;
  disabled?: boolean;
  onPendingChange?(value: boolean): void;
}) {
  return (
    <Attachments
      parentId={workoutId}
      scope="workout"
      disabled={disabled}
      onPendingChange={onPendingChange}
    />
  );
}
export function ExerciseMedia({
  exerciseId,
  onPendingChange,
}: {
  exerciseId: string;
  onPendingChange?(value: boolean): void;
}) {
  return (
    <Attachments
      parentId={exerciseId}
      scope="exercise"
      onPendingChange={onPendingChange}
    />
  );
}
function Attachments({
  parentId,
  scope,
  disabled = false,
  onPendingChange,
}: {
  parentId: string;
  scope: 'workout' | 'exercise';
  disabled?: boolean;
  onPendingChange?(value: boolean): void;
}) {
  const t = useTranslation();
  const services = useServices();
  const mediaService =
    scope === 'workout' ? services.workoutMedia : services.exerciseMedia;
  const client = useQueryClient();
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [viewed, setViewed] = useState<string | null>(null);
  const lastAction = useRef<(() => Promise<unknown>) | null>(null);
  const query = useQuery<Awaited<ReturnType<typeof mediaService.list>>>({
    queryKey: [
      scope === 'workout' ? 'workoutMedia' : 'exerciseMedia',
      parentId,
    ],
    queryFn: () => mediaService.list(parentId),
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
      reportError(`${scope}-media`, cause);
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
        queryKey: [
          scope === 'workout' ? 'workoutMedia' : 'exerciseMedia',
          parentId,
        ],
      });
      setPending(false);
      busy.current = false;
      onPendingChange?.(false);
    }
  };
  const selected = query.data?.items.find((row) => row.media.id === viewed);
  return (
    <Card>
      <Label large>
        {t(scope === 'workout' ? 'workoutMedia' : 'exerciseMedia')}
      </Label>
      <Label muted>{t('mediaLocalHelp')}</Label>
      <Button
        title={t('addWorkoutMedia')}
        disabled={pending || disabled}
        onPress={() => {
          void run(() => mediaService.select(parentId));
        }}
      />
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
      {query.data?.items.length === 0 && (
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
    </Card>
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
