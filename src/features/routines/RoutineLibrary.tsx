import { memo, useCallback, useMemo, useState } from 'react';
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
import { panel } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { useScheduleOverview } from '../../hooks/usePrograms';
import { ElapsedClock } from '../training/ElapsedClock';
import { tMineral } from '../../i18n/mineralCopy';
import { usePreferences, useTrainingInterest } from '../../store/preferences';
import { useDiaryDates } from '../nutrition/useDiaryDates';
import { useRunSessions, useRunUnit } from '../running/useRuns';
import { plansForDates } from '../running/runPlan';
import { RunRoutineCard } from './RunRoutineCard';
import { RunRoutineSheet, type RunRoutinePanel } from './RunRoutineSheet';
import { PlanningHeader, backFromPlan } from './PlanningHeader';
import { PlanningLink } from './PlanningLink';
import {
  RoutineAction,
  RoutineActions,
  EmptyRoutineLibrary,
} from './RoutineActions';
import { RoutineSportsPager, type RoutineSport } from './RoutineSportsPager';
import { RoutineSportPicker } from './RoutineSportPicker';
import type { RoutineSummary } from '../../repositories/routines';
import type { Exercise, Routine } from '../../types/entities';
import { RoutineCard } from './RoutineCard';
import { RoutineWeek } from './RoutineWeek';
import { FolderOrganizer } from './FolderOrganizer';

const RoutineLibraryItem = memo(function RoutineLibraryItem({
  routine,
  compact,
  summary,
  cover,
  days,
  pending,
  canStart,
  onOptions,
  onEdit,
  onStart,
}: {
  routine: Routine;
  compact: boolean;
  summary?: RoutineSummary;
  cover?: Exercise;
  days?: string;
  pending: boolean;
  canStart: boolean;
  onOptions(id: string): void;
  onEdit(id: string): void;
  onStart(id: string): void;
}) {
  const handleOptions = useCallback(
    () => onOptions(routine.id),
    [onOptions, routine.id],
  );
  const handleEdit = useCallback(
    () => onEdit(routine.id),
    [onEdit, routine.id],
  );
  const handleStart = useCallback(
    () => onStart(routine.id),
    [onStart, routine.id],
  );
  return (
    <RoutineCard
      routine={routine}
      compact={compact}
      summary={summary}
      cover={cover}
      days={days}
      pending={pending}
      canStart={canStart}
      onOptions={handleOptions}
      onEdit={handleEdit}
      onStart={handleStart}
    />
  );
});

function useSessionPage<T>(items: readonly T[] | undefined) {
  const t = useTranslation();
  const [page, setPage] = useState(0);
  const size = 20;
  const count = Math.ceil((items?.length ?? 0) / size);
  const current = Math.max(0, Math.min(page, count - 1));
  return {
    visible: items?.slice(current * size, (current + 1) * size) ?? [],
    reset: () => setPage(0),
    controls: count > 1 && (
      <Row>
        <Button
          title={t('previous')}
          secondary
          disabled={current === 0}
          onPress={() => setPage(current - 1)}
        />
        <Button
          title={t('next')}
          secondary
          disabled={current === count - 1}
          onPress={() => setPage(current + 1)}
        />
      </Row>
    ),
  };
}

export function RoutineLibrary({
  sport,
  onSportChange,
  onEdit,
  onImport,
  onShare,
  selectedFolder,
  onSelectFolder,
}: {
  sport: RoutineSport;
  onSportChange(sport: RoutineSport): void;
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
  const daily =
    scheduledDays.size === 1 && week.every((day) => day.strength > 0);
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
  const { workoutTemplates, healthProgress } = useServices();
  const mixed = useTrainingInterest() === 'both';
  const { resolvedToday: today } = useDiaryDates();
  const planning = useRunSessions(healthProgress, today, mixed);
  const runUnit = useRunUnit(healthProgress, mixed);
  const [runPanel, setRunPanel] = useState<RunRoutinePanel | null>(null);
  const showRun = mixed && sport === 'running';
  const runs = useSessionPage(planning.schedule.data?.templates);
  const weekOverview = useMemo(() => {
    const dates = planning.days.map((day) => day.date);
    const plans =
      mixed && planning.schedule.data
        ? plansForDates(planning.schedule.data, dates)
        : [];
    return week.map((day, i) => ({
      ...day,
      runs: plans.filter((plan) => plan.date === dates[i]).length,
      today: dates[i] === today,
    }));
  }, [week, planning.days, planning.schedule.data, mixed, today]);
  const routinesPage = useSessionPage(data);
  const { run, retry, pending, error, clearError } = useAction();
  const [dialog, setDialog] = useState<'sport' | 'create' | 'folders' | null>(
    null,
  );
  const [name, setName] = useState('');
  const [menuRoutineId, setMenuRoutineId] = useState<string | null>(null);
  const menuRoutine = data?.find((r) => r.id === menuRoutineId) ?? null;
  const { visible } = routinesPage;
  const { data: summaries } = useRoutineSummaries(visible.map((r) => r.id));
  const exercises = useMemo(
    () =>
      new Map(training?.exercises.map((exercise) => [exercise.id, exercise])),
    [training?.exercises],
  );
  const openPlanning = () => router.navigate('/plan/programs');
  const handleOptionsRoutine = useCallback((id: string) => {
    setMenuRoutineId(id);
  }, []);
  const startRoutine = useCallback(
    (id: string) => {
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
    },
    [routines, run, t, workoutTemplates],
  );
  function createRoutine() {
    if (pending || !name.trim()) return;
    void run(async () => {
      const created = await routines.create(name.trim(), folderId);
      setName('');
      setDialog(null);
      if (mixed) onSportChange('strength');
      onEdit(created.id);
    }, 'create-routine');
  }
  const strength = (
    <>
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
                  routinesPage.reset();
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
            panel(c),
            pressed && { backgroundColor: c.raised },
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
      {data && !mixed && (
        <RoutineActions
          empty={!data.length}
          compact={compact}
          inFolder={!!folder || !!allRoutines?.length}
          disabled={pending}
          onCreate={() => setDialog('create')}
          onImport={onImport}
        />
      )}
      {mixed && data && !data.length && (
        <EmptyRoutineLibrary inFolder={!!folder || !!allRoutines?.length} />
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
                <RoutineLibraryItem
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
                  onOptions={handleOptionsRoutine}
                  onEdit={onEdit}
                  onStart={startRoutine}
                />
              );
            })}
          </View>
        )
      )}
      {routinesPage.controls}
      {!mixed && allRoutines && !allRoutines.length && (
        <PlanningLink program onPress={openPlanning} />
      )}
    </>
  );
  const running = mixed && (
    <>
      {planning.schedule.isError ? (
        <MenuRow
          icon="refresh-cw"
          label={t('retry')}
          detail={
            locale === 'fr'
              ? 'Impossible de charger les séances de course.'
              : 'Could not load running sessions.'
          }
          onPress={() => void planning.schedule.refetch()}
        />
      ) : !planning.schedule.data ? (
        <Label>{t('loading')}</Label>
      ) : !runs.visible.length ? (
        <EmptyRoutineLibrary running />
      ) : (
        <View style={styles.list}>
          {runs.visible.map((template) => {
            const labels = week.filter((_, index) =>
              planning.days[index]?.selected.some(
                (session) => session.id === template.id,
              ),
            );
            return (
              <RunRoutineCard
                key={template.id}
                template={template}
                unit={runUnit.data ?? 'km'}
                days={labels.map((day) => day.name).join(' · ')}
                compact={compact}
                pending={pending || !runUnit.isFetched}
                onEdit={() => setRunPanel({ kind: 'edit', template })}
                onOptions={() => setRunPanel({ kind: 'options', template })}
                onPlan={() => setRunPanel({ kind: 'week', template })}
              />
            );
          })}
        </View>
      )}
      {runs.controls}
    </>
  );
  return (
    <>
      <PlanningHeader
        title={t('routines')}
        onBack={backFromPlan}
        disabled={pending}
      >
        {showRun ? (
          <View style={styles.reservedTools} />
        ) : (
          <View style={styles.tools}>
            {mixed && (
              <CircleAction
                label={t('importRoutine')}
                icon="download"
                disabled={pending}
                onPress={onImport}
              />
            )}
            <CircleAction
              icon="folder"
              label={t('organizeFolders')}
              disabled={pending || !folders || !allRoutines}
              onPress={() => setDialog('folders')}
            />
          </View>
        )}
      </PlanningHeader>
      {(mixed || !!allRoutines?.length) && (
        <RoutineWeek week={weekOverview} onPress={openPlanning} />
      )}
      {mixed ? (
        <>
          <RoutineAction
            stacked
            testID="routine-create-open"
            label={t('createRoutine')}
            icon="plus"
            disabled={pending}
            onPress={() => setDialog('sport')}
          />
          <RoutineSportsPager
            sport={sport}
            onChange={onSportChange}
            strength={strength}
            running={running}
          />
        </>
      ) : (
        strength
      )}
      {mixed && dialog === 'sport' && (
        <RoutineSportPicker
          canCreateStrength={!!data}
          canCreateRun={!!planning.schedule.data && runUnit.isFetched}
          onClose={() => setDialog(null)}
          onChoose={(choice) => {
            if (choice === 'strength') setDialog('create');
            else {
              setDialog(null);
              setRunPanel({ kind: 'edit' });
            }
          }}
        />
      )}
      {mixed && runPanel && (
        <RunRoutineSheet
          panel={runPanel}
          planning={planning}
          today={today}
          locale={locale}
          unit={runUnit.data ?? 'km'}
          onChange={(next) =>
            setRunPanel((current) => (current === runPanel ? next : current))
          }
          onCreated={(template) => {
            runs.reset();
            onSportChange('running');
            setRunPanel({ kind: 'week', template });
          }}
        />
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
    borderRadius: radius.md,
    maxWidth: '52%',
  },
  resumeText: { flexShrink: 1, fontSize: 14, fontWeight: '700' },
  list: { gap: 12 },
  tools: { flexDirection: 'row', gap: 6 },
  reservedTools: { width: 44 * 2 + 6 },
  folders: { gap: 8 },
  pill: {
    maxWidth: 240,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
