import { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { AppText } from '../../components/AppText';
import { CircleAction, Group, MenuRow, Sheet } from '../../components/mobile';
import { Button, Field, Label, Row } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { ReorderButtons } from '../../components/ReorderButtons';
import { useRoutines, useRoutineSummaries } from '../../hooks/useRoutines';
import { useTraining } from '../../hooks/useTraining';
import { useAction } from '../../hooks/useAction';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import { useTheme } from '../../theme/useTheme';
import { useScheduleOverview } from '../../hooks/usePrograms';
import { ElapsedClock } from '../training/ElapsedClock';
import { tMineral } from '../../i18n/mineralCopy';
import { usePreferences } from '../../store/preferences';
import { PlanningHeader, backFromPlan } from './PlanningHeader';
import { PlanningLink } from './PlanningLink';
import { RoutineActions } from './RoutineActions';
import { RoutineCard } from './RoutineCard';
import { RoutineWeek } from './RoutineWeek';
import { FolderOrganizer } from './FolderOrganizer';
export function RoutineLibrary({
  onEdit,
  onImport,
  onShare,
  selectedFolder,
  onSelectFolder,
}: {
  onEdit(id: string): void;
  onImport(): void;
  onShare(id: string): void;
  selectedFolder: string | null;
  onSelectFolder(id: string | null): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 380;
  const locale = usePreferences((s) => s.locale);
  const { labels: scheduledDays, week } = useScheduleOverview('routine');
  const daily = scheduledDays.size === 1 && week.every((day) => day.planned);
  const {
    routines,
    data: allRoutines,
    folders,
    isError,
    refetch,
  } = useRoutines();
  const folder = folders?.find((f) => f.id === selectedFolder);
  const folderId = folder?.id ?? null;
  const data = allRoutines?.filter((r) => r.folderId === folderId);
  const { data: training } = useTraining();
  const { workoutTemplates } = useServices();
  const { run, retry, pending, error, clearError } = useAction();
  const [dialog, setDialog] = useState<'create' | 'folders' | null>(null);
  const [name, setName] = useState('');
  const [page, setPage] = useState(0);
  const [menuRoutineId, setMenuRoutineId] = useState<string | null>(null);
  const pageSize = 20;
  const currentPage = Math.min(
    page,
    Math.max(0, Math.ceil((data?.length ?? 0) / pageSize) - 1),
  );
  const menuRoutine = data?.find((r) => r.id === menuRoutineId) ?? null;
  const visible =
    data?.slice(currentPage * pageSize, (currentPage + 1) * pageSize) ?? [];
  const { data: summaries } = useRoutineSummaries(visible.map((r) => r.id));
  const exercises = useMemo(
    () =>
      new Map(training?.exercises.map((exercise) => [exercise.id, exercise])),
    [training?.exercises],
  );
  const openPlanning = () => router.navigate('/plan/programs');
  function startRoutine(id: string) {
    void run(async () => {
      const detail = await routines.detail(id);
      if (
        !detail.exercises.length ||
        detail.exercises.some((e) => !e.sets.length)
      ) {
        Alert.alert(t('routineEmpty'));
        return;
      }
      await workoutTemplates.startRoutine(id);
      router.navigate('/train');
    });
  }
  function createRoutine() {
    if (pending || !name.trim()) return;
    void run(async () => {
      const created = await routines.create(name.trim(), folderId);
      setName('');
      setDialog(null);
      onEdit(created.id);
    }, 'create-routine');
  }
  return (
    <>
      <PlanningHeader
        title={t('routines')}
        onBack={backFromPlan}
        disabled={pending}
      >
        <CircleAction
          icon="folder"
          label={t('organizeFolders')}
          disabled={pending || !folders || !allRoutines}
          onPress={() => setDialog('folders')}
        />
      </PlanningHeader>
      {!!allRoutines?.length && (
        <RoutineWeek week={week} onPress={openPlanning} />
      )}
      {folders && folders.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.folders}
        >
          {[null, ...folders].map((folder) => {
            const selected = folderId === (folder?.id ?? null);
            const label = folder?.name ?? t('unfiledRoutines');
            return (
              <Pressable
                key={folder?.id ?? 'root'}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ disabled: pending, selected }}
                disabled={pending}
                onPress={() => {
                  onSelectFolder(folder?.id ?? null);
                  setPage(0);
                }}
                style={({ pressed }) => [
                  styles.pill,
                  {
                    backgroundColor: selected ? c.accent : c.soft,
                    opacity: pending ? 0.45 : pressed ? 0.7 : 1,
                  },
                ]}
              >
                <AppText
                  numberOfLines={1}
                  style={{
                    color: selected ? c.accentText : c.text,
                    fontSize: 14,
                    fontWeight: '600',
                  }}
                >
                  {label}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {training?.active && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('resume')}
          accessibilityValue={{ text: training.active.title }}
          accessibilityHint={t('activeExists')}
          onPress={() => router.navigate('/train')}
          style={({ pressed }) => [
            styles.resume,
            { backgroundColor: pressed ? c.raised : c.surface },
          ]}
        >
          <View style={[styles.indicator, { backgroundColor: c.success }]} />
          <View style={styles.resumeTitle}>
            <View style={styles.resumeTime}>
              <AppText style={[styles.resumeLabel, { color: c.success }]}>
                {locale === 'fr' ? 'En cours' : 'In progress'}
              </AppText>
              <ElapsedClock
                startedAt={training.active.startedAt}
                style={[styles.resumeLabel, { color: c.success }]}
              />
            </View>
            <AppText
              numberOfLines={2}
              style={[styles.workout, { color: c.text }]}
            >
              {training.active.title}
            </AppText>
          </View>
          <View style={[styles.resumeButton, { backgroundColor: c.primary }]}>
            <Icon name="play" filled size={15} color={c.onPrimary} />
            <AppText style={[styles.resumeText, { color: c.onPrimary }]}>
              {locale === 'fr' ? 'Reprendre' : 'Resume'}
            </AppText>
          </View>
        </Pressable>
      )}
      {data && (
        <RoutineActions
          empty={!data.length}
          compact={compact}
          inFolder={!!folder || !!allRoutines?.length}
          disabled={pending}
          onCreate={() => setDialog('create')}
          onImport={onImport}
        />
      )}
      {error && !dialog && (
        <>
          <Label>{t('error')}</Label>
          <Button
            title={t('retry')}
            disabled={pending}
            onPress={() => {
              void retry();
            }}
          />
        </>
      )}
      {!data ? (
        <>
          <Label>{t(isError ? 'error' : 'loading')}</Label>
          {isError && (
            <Button
              title={t('retry')}
              onPress={() => {
                void refetch();
              }}
            />
          )}
        </>
      ) : (
        !!visible.length && (
          <View style={styles.list}>
            {visible.map((routine) => {
              const summary = summaries?.[routine.id];
              const first = summary?.exerciseIds[0];
              return (
                <RoutineCard
                  key={routine.id}
                  routine={routine}
                  compact={compact}
                  summary={summary}
                  cover={first ? exercises.get(first) : undefined}
                  days={
                    daily && scheduledDays.has(routine.id)
                      ? locale === 'fr'
                        ? 'Tous les jours'
                        : 'Every day'
                      : scheduledDays.get(routine.id)
                  }
                  pending={pending}
                  canStart={!!training && !training.active}
                  onOptions={() => setMenuRoutineId(routine.id)}
                  onEdit={() => onEdit(routine.id)}
                  onStart={() => startRoutine(routine.id)}
                />
              );
            })}
          </View>
        )
      )}
      {data && data.length > pageSize && (
        <Row>
          <Button
            title={t('previous')}
            secondary
            disabled={currentPage === 0}
            onPress={() => setPage(currentPage - 1)}
          />
          <Button
            title={t('next')}
            secondary
            disabled={(currentPage + 1) * pageSize >= data.length}
            onPress={() => setPage(currentPage + 1)}
          />
        </Row>
      )}
      {allRoutines?.length === 0 && (
        <PlanningLink program onPress={openPlanning} />
      )}
      <Sheet
        keyboardAware
        title={tMineral(locale, 'mineral.train.newRoutine')}
        visible={dialog === 'create'}
        onClose={() => {
          if (pending) return;
          setName('');
          clearError('create-routine');
          setDialog(null);
        }}
      >
        {folder && (
          <Label muted>
            {tMineral(locale, 'mineral.train.folderLabel')} · {folder.name}
          </Label>
        )}
        <Field
          autoFocus
          returnKeyType="done"
          onSubmitEditing={createRoutine}
          editable={!pending}
          label={t('routineName')}
          value={name}
          onChangeText={setName}
          placeholder={tMineral(locale, 'mineral.train.nameHint')}
          maxLength={160}
        />
        {error && <Label>{t('error')}</Label>}
        <Button
          title={tMineral(locale, 'mineral.train.create')}
          disabled={pending || !name.trim()}
          onPress={createRoutine}
        />
      </Sheet>
      <Sheet
        keyboardAware
        title={t('organizeFolders')}
        visible={dialog === 'folders'}
        onClose={() => setDialog(null)}
      >
        {error && <Label>{t('error')}</Label>}
        {folders && allRoutines && (
          <FolderOrganizer
            folders={folders}
            routines={allRoutines}
            {...{ run, pending }}
          />
        )}
      </Sheet>
      <Sheet
        title={menuRoutine?.name ?? t('routineActions')}
        visible={!!menuRoutine}
        onClose={() => setMenuRoutineId(null)}
      >
        {menuRoutine && data && (
          <>
            <Group>
              <MenuRow
                icon="pencil"
                label={t('editRoutine')}
                disabled={pending}
                onPress={() => {
                  setMenuRoutineId(null);
                  onEdit(menuRoutine.id);
                }}
              />
              <MenuRow
                icon="layers"
                label={t('duplicate')}
                disabled={pending}
                onPress={() => {
                  const target = menuRoutine;
                  setMenuRoutineId(null);
                  void run(() =>
                    routines.duplicate(
                      target.id,
                      `${target.name.slice(0, 140)} · ${t('routineCopied')}`,
                    ),
                  );
                }}
              />
              <MenuRow
                icon="share-2"
                label={t('shareRoutine')}
                disabled={pending}
                onPress={() => {
                  const targetId = menuRoutine.id;
                  setMenuRoutineId(null);
                  onShare(targetId);
                }}
              />
              <MenuRow
                icon="x"
                label={t('remove')}
                destructive
                disabled={pending}
                onPress={() => {
                  const targetId = menuRoutine.id;
                  setMenuRoutineId(null);
                  Alert.alert(t('deleteRoutine'), t('deleteRoutineBody'), [
                    { text: t('cancel'), style: 'cancel' },
                    {
                      text: t('remove'),
                      style: 'destructive',
                      onPress: () => {
                        void run(() => routines.remove(targetId));
                      },
                    },
                  ]);
                }}
              />
            </Group>
            <ReorderButtons
              ids={data.map((r) => r.id)}
              id={menuRoutine.id}
              disabled={pending}
              onReorder={(ids) => {
                void run(() => routines.reorder(ids, folderId));
              }}
            />
          </>
        )}
      </Sheet>
    </>
  );
}
const styles = StyleSheet.create({
  resume: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    paddingLeft: 17,
    paddingRight: 12,
    paddingVertical: 11,
    borderRadius: 22,
  },
  indicator: { width: 8, height: 8, borderRadius: 4 },
  resumeTitle: { flex: 1, gap: 2 },
  resumeTime: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 7,
    alignItems: 'center',
  },
  resumeLabel: { fontWeight: '700', fontSize: 13 },
  workout: { fontSize: 17, fontWeight: '800', letterSpacing: -0.45 },
  resumeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 13,
    borderRadius: 25,
    maxWidth: '52%',
  },
  resumeText: { flexShrink: 1, fontSize: 14, fontWeight: '700' },
  list: { gap: 12 },
  folders: { gap: 8 },
  pill: {
    maxWidth: 240,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
