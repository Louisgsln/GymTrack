import { useEffect, useRef, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { AppText } from '../../components/AppText';
import { CircleAction } from '../../components/mobile';
import { Button, Field, Label, Row } from '../../components/ui';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import { DomainError, reportError } from '../../utils/errors';

export function WorkoutShare({ id, onClose }: { id: string; onClose(): void }) {
  const t = useTranslation();
  const c = useTheme();
  const { workoutSharing } = useServices();
  const locale = usePreferences((s) => s.locale);
  const weightUnit = usePreferences((s) => s.weightUnit);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [includeLoads, setIncludeLoads] = useState(false);
  const [status, setStatus] = useState<
    'idle' | 'pending' | 'error' | 'dismissed'
  >('idle');
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const query = useQuery({
    queryKey: [
      'workoutShare',
      id,
      locale,
      weightUnit,
      includeNotes,
      includeLoads,
    ],
    queryFn: () =>
      workoutSharing.export(id, {
        locale,
        weightUnit,
        includeNotes,
        includeLoads,
      }),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const pending = status === 'pending';
  const share = async () => {
    if (busy.current || !query.data || query.isFetching || query.isError)
      return;
    // Send the exact reviewed snapshot; never regenerate it at confirmation time.
    const content = query.data;
    busy.current = true;
    setStatus('pending');
    try {
      const result = await Share.share(content);
      if (mounted.current)
        setStatus(
          result.action === Share.dismissedAction ? 'dismissed' : 'idle',
        );
    } catch (error) {
      reportError('workout-share', error);
      if (mounted.current) setStatus('error');
    } finally {
      busy.current = false;
    }
  };
  return (
    <View
      style={[styles.box, { backgroundColor: c.soft, borderColor: c.border }]}
    >
      <View style={styles.header}>
        <View style={styles.grow}>
          <Label large>{t('shareWorkout')}</Label>
        </View>
        <CircleAction
          icon="x"
          label={t('closeWorkoutShare')}
          disabled={pending}
          onPress={onClose}
        />
      </View>
      <Label muted>{t('workoutShareReview')}</Label>
      <Row>
        {(
          [
            [
              t('shareIncludeNotes'),
              includeNotes,
              () => {
                setIncludeNotes(!includeNotes);
                setStatus('idle');
              },
            ],
            [
              t('shareIncludeLoads'),
              includeLoads,
              () => {
                setIncludeLoads(!includeLoads);
                setStatus('idle');
              },
            ],
          ] as const
        ).map(([title, selected, onPress]) => (
          <Pressable
            key={title}
            accessibilityRole="button"
            accessibilityLabel={title}
            accessibilityState={{ selected, disabled: pending }}
            disabled={pending}
            onPress={onPress}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: selected ? c.accent : c.surface,
                opacity: pending ? 0.45 : pressed ? 0.75 : 1,
              },
            ]}
          >
            <AppText
              style={{
                color: selected ? c.accentText : c.text,
                fontSize: 13,
                fontWeight: '600',
              }}
            >
              {title}
            </AppText>
          </Pressable>
        ))}
      </Row>
      {query.isFetching && <Label>{t('loading')}</Label>}
      {query.isError && (
        <>
          <Label>
            {t(
              query.error instanceof DomainError &&
                query.error.code === 'SHARE_TOO_LARGE'
                ? 'workoutShareTooLarge'
                : 'error',
            )}
          </Label>
          <Button
            title={t('retry')}
            disabled={pending || query.isFetching}
            onPress={() => {
              void query.refetch();
            }}
          />
        </>
      )}
      {query.data && !query.isError && !query.isFetching && (
        <>
          <Field
            label={t('workoutShareContent')}
            value={query.data.message}
            multiline
            editable={false}
          />
          <Button
            title={t('shareSystem')}
            disabled={pending}
            onPress={() => {
              void share();
            }}
          />
        </>
      )}
      {pending && <Label>{t('workoutSharing')}</Label>}
      {status === 'error' && <Label>{t('workoutShareFailed')}</Label>}
      {status === 'dismissed' && <Label>{t('workoutShareDismissed')}</Label>}
    </View>
  );
}
const styles = StyleSheet.create({
  box: {
    borderRadius: 14,
    padding: 12,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  grow: { flex: 1, minWidth: 0 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    justifyContent: 'center',
  },
});
