import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { router, useIsFocused } from 'expo-router';
import { WeeklyPlan } from './WeeklyPlan';
import { PlanningHeader } from '../routines/PlanningHeader';
import { CircleAction, MenuRow, Sheet } from '../../components/mobile';
import { AppText } from '../../components/AppText';
import { usePreferences } from '../../store/preferences';
import { tMineral } from '../../i18n/mineralCopy';
import { Button, Card, Field, Label } from '../../components/ui';
import { ReorderButtons } from '../../components/ReorderButtons';
import { useProgram, useScheduleLabels } from '../../hooks/usePrograms';
import { useRoutines } from '../../hooks/useRoutines';
import { useTraining } from '../../hooks/useTraining';
import { useAction } from '../../hooks/useAction';
import { useTranslation } from '../../i18n/useTranslation';
import { useTheme } from '../../theme/useTheme';
import { radius } from '../../theme/radius';
import { inset } from '../../theme/surfaces';
export function ProgramEditor({
  id,
  onClose,
}: {
  id: string;
  onClose(): void;
}) {
  const isFocused = useIsFocused();
  const t = useTranslation();
  const c = useTheme();
  const { programs, data, isError, refetch } = useProgram(id);
  const {
    routines,
    data: available,
    isError: optionsError,
    refetch: retryOptions,
  } = useRoutines();
  const { data: training } = useTraining();
  const scheduleQuery = useQuery({
    queryKey: ['programs', id, 'schedule'],
    queryFn: () => programs.getScheduleSettings(id),
    enabled: Boolean(data),
  });
  const schedule = scheduleQuery.data ?? {
    mode: 'WEEKLY' as const,
    deloadWeek: false,
    nextRotationIndex: 0,
  };
  const { run, retry, pending, error } = useAction();
  const [valid, setValid] = useState(true);
  const [search, setSearch] = useState('');
  const [menuId, setMenuId] = useState<string | null>(null);
  const selected = data?.entries.find((entry) => entry.item.id === menuId);
  const locale = usePreferences((s) => s.locale);
  const scheduledDays = useScheduleLabels('item', { programId: id });
  const runRef = useRef(run);
  const programsRef = useRef(programs);
  const idRef = useRef(id);
  useLayoutEffect(() => {
    runRef.current = run;
    programsRef.current = programs;
    idRef.current = id;
  }, [id, programs, run]);
  const debounceTimers = useRef<
    Partial<Record<'name' | 'notes', ReturnType<typeof setTimeout>>>
  >({});
  const pendingEdits = useRef<{ name?: string; notes?: string }>({});
  const cancelDebounced = useCallback((field: 'name' | 'notes') => {
    const timer = debounceTimers.current[field];
    if (timer !== undefined) {
      clearTimeout(timer);
      delete debounceTimers.current[field];
    }
    delete pendingEdits.current[field];
  }, []);
  const flushField = useCallback((field: 'name' | 'notes') => {
    const timer = debounceTimers.current[field];
    if (timer !== undefined) {
      clearTimeout(timer);
      delete debounceTimers.current[field];
    }
    if (field === 'name' && pendingEdits.current.name !== undefined) {
      const name = pendingEdits.current.name;
      delete pendingEdits.current.name;
      const programId = idRef.current;
      void runRef.current(
        () => programsRef.current.update(programId, { name }),
        'program-name',
      );
    } else if (field === 'notes' && pendingEdits.current.notes !== undefined) {
      const notes = pendingEdits.current.notes;
      delete pendingEdits.current.notes;
      const programId = idRef.current;
      void runRef.current(
        () => programsRef.current.update(programId, { notes }),
        'program-notes',
      );
    }
  }, []);
  const flushAll = useCallback(() => {
    flushField('name');
    flushField('notes');
  }, [flushField]);
  const scheduleSave = useCallback((field: 'name' | 'notes', value: string) => {
    const existing = debounceTimers.current[field];
    if (existing !== undefined) clearTimeout(existing);
    pendingEdits.current[field] = value;
    debounceTimers.current[field] = setTimeout(() => {
      delete debounceTimers.current[field];
      const latest = pendingEdits.current[field];
      if (latest !== undefined) {
        delete pendingEdits.current[field];
        const programId = idRef.current;
        void runRef.current(
          () =>
            programsRef.current.update(
              programId,
              field === 'name' ? { name: latest } : { notes: latest },
            ),
          field === 'name' ? 'program-name' : 'program-notes',
        );
      }
    }, 300);
  }, []);
  useEffect(() => () => flushAll(), [flushAll]);
  const handleClose = useCallback(() => {
    flushAll();
    onClose();
  }, [flushAll, onClose]);
  if (!data)
    return (
      <Card>
        <Label>{t(isError ? 'error' : 'loading')}</Label>
        {isError && (
          <Button
            title={t('retry')}
            onPress={() => {
              void refetch();
            }}
          />
        )}
        <Button title={t('close')} secondary onPress={onClose} />
      </Card>
    );
  return (
    <>
      <View style={styles.header}>
        <PlanningHeader
          title={t('editProgram')}
          onBack={handleClose}
          disabled={pending || !valid}
        />
        <Label muted>
          {t(
            error
              ? 'error'
              : pending
                ? 'saving'
                : valid
                  ? 'saved'
                  : 'validation',
          )}
        </Label>
      </View>
      <Card>
        <Field
          label={t('programName')}
          defaultValue={data.program.name}
          maxLength={160}
          onChangeText={(name) => {
            const isValid = !!name.trim();
            setValid(isValid);
            if (isValid) scheduleSave('name', name);
            else cancelDebounced('name');
          }}
          onBlur={() => flushField('name')}
        />
        <Field
          label={t('programNotes')}
          defaultValue={data.program.notes}
          maxLength={10000}
          multiline
          onChangeText={(notes) => {
            scheduleSave('notes', notes);
          }}
          onBlur={() => flushField('notes')}
        />
      </Card>
      <Card>
        <View testID="program-schedule-settings" style={styles.scheduleSection}>
          <Label large>{t('programScheduleMode')}</Label>
          <View style={[styles.segmented, { backgroundColor: c.soft }]}>
            {(
              [
                ['WEEKLY', 'programModeWeekly', 'program-mode-weekly'],
                ['ROTATION', 'programModeRotation', 'program-mode-rotation'],
              ] as const
            ).map(([modeValue, labelKey, testId]) => {
              const active = schedule.mode === modeValue;
              return (
                <Pressable
                  key={modeValue}
                  testID={testId}
                  accessibilityRole="button"
                  accessibilityLabel={t(labelKey)}
                  accessibilityState={{
                    selected: active,
                    disabled: pending || error || !valid,
                  }}
                  disabled={pending || error || !valid}
                  onPress={() => {
                    void run(async () => {
                      await programs.setScheduleSettings(id, {
                        mode: modeValue,
                      });
                    }, 'program-schedule-mode');
                  }}
                  style={({ pressed }) => [
                    styles.segment,
                    {
                      backgroundColor: active ? c.accent : 'transparent',
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}
                >
                  <AppText
                    style={{
                      color: active ? c.accentText : c.text,
                      fontSize: 13,
                      fontWeight: '700',
                      textAlign: 'center',
                    }}
                  >
                    {t(labelKey)}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <Pressable
            testID="program-deload-toggle"
            accessibilityRole="button"
            accessibilityLabel={t('programDeloadWeek')}
            accessibilityState={{
              selected: schedule.deloadWeek,
              disabled: pending || error || !valid,
            }}
            disabled={pending || error || !valid}
            onPress={() => {
              void run(async () => {
                await programs.setScheduleSettings(id, {
                  deloadWeek: !schedule.deloadWeek,
                });
              }, 'program-deload-toggle');
            }}
            style={({ pressed }) => [
              styles.deloadPill,
              {
                backgroundColor: schedule.deloadWeek ? c.accent : c.soft,
                borderColor: schedule.deloadWeek ? c.accent : c.border,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <AppText
              style={{
                color: schedule.deloadWeek ? c.accentText : c.text,
                fontSize: 13,
                fontWeight: '700',
              }}
            >
              {t('programDeloadWeek')}
            </AppText>
          </Pressable>
          {schedule.deloadWeek && <Label muted>{t('programDeloadHint')}</Label>}
          {schedule.mode === 'ROTATION' &&
            data.entries.length > 0 &&
            (() => {
              const total = data.entries.length;
              const nextIdx =
                ((schedule.nextRotationIndex % total) + total) % total;
              const nextEntry = data.entries[nextIdx]!;
              return (
                <View
                  testID="program-rotation-next"
                  style={[inset(c), styles.rotationBox]}
                >
                  <Label muted>
                    {`${t('programNextInRotation')} · ${nextIdx + 1}/${total}`}
                  </Label>
                  <AppText style={[styles.name, { color: c.text }]}>
                    {nextEntry.routine.name}
                  </AppText>
                  <View style={styles.rotationActions}>
                    <Button
                      title={t('programStartNextRotation')}
                      disabled={
                        pending ||
                        error ||
                        !valid ||
                        !training ||
                        !!training.active
                      }
                      onPress={() => {
                        void run(async () => {
                          const detail = await routines.detail(
                            nextEntry.routine.id,
                          );
                          if (
                            !detail.exercises.length ||
                            detail.exercises.some((e) => !e.sets.length)
                          ) {
                            Alert.alert(t('routineEmpty'));
                            return;
                          }
                          await programs.startNextRotation(id);
                          router.navigate('/train');
                        }, 'start-rotation-next');
                      }}
                    />
                    {total > 1 && (
                      <Button
                        title={t('programSkipRotation')}
                        secondary
                        disabled={pending || error || !valid}
                        onPress={() => {
                          void run(async () => {
                            await programs.advanceRotation(id, 1);
                          }, 'skip-rotation-next');
                        }}
                      />
                    )}
                  </View>
                </View>
              );
            })()}
        </View>
      </Card>
      {data.entries.length > 0 && schedule.mode === 'WEEKLY' && (
        <WeeklyPlan
          programId={id}
          isFocused={isFocused}
          disabled={pending || error || !valid}
        />
      )}
      {training?.active && (
        <Card>
          <Label>{t('activeExists')}</Label>
          <Button
            title={t('resume')}
            onPress={() => router.navigate('/train')}
          />
        </Card>
      )}
      {data.entries.length > 0 && (
        <Card>
          <Label large>{tMineral(locale, 'mineral.week.members')}</Label>
          {data.entries.map(({ item, routine }) => (
            <View
              key={item.id}
              style={[styles.entryBox, { borderColor: c.border }]}
            >
              <View style={styles.copy}>
                <AppText style={[styles.name, { color: c.text }]}>
                  {routine.name}
                </AppText>
                <AppText
                  style={[
                    styles.days,
                    { color: scheduledDays.has(item.id) ? c.accent : c.muted },
                  ]}
                >
                  {scheduledDays.get(item.id) ??
                    tMineral(locale, 'mineral.week.unplanned')}
                </AppText>
              </View>
              <CircleAction
                icon="play"
                primary
                label={`${t('startRoutine')} · ${routine.name}`}
                disabled={
                  pending || error || !valid || !training || !!training.active
                }
                onPress={() => {
                  void run(async () => {
                    const detail = await routines.detail(routine.id);
                    if (
                      !detail.exercises.length ||
                      detail.exercises.some((e) => !e.sets.length)
                    ) {
                      Alert.alert(t('routineEmpty'));
                      return;
                    }
                    await programs.startEntry(item.id);
                    router.navigate('/train');
                  }, `start-program-entry-${item.id}`);
                }}
              />
              <CircleAction
                icon="ellipsis"
                label={`${t('routineActions')} · ${routine.name}`}
                disabled={pending}
                onPress={() => setMenuId(item.id)}
              />
            </View>
          ))}
          <Label muted>{t('programLinkedRoutines')}</Label>
        </Card>
      )}
      <Sheet
        visible={!!selected}
        onClose={() => setMenuId(null)}
        title={selected?.routine.name ?? t('routineActions')}
      >
        {selected && (
          <>
            {data.entries.length > 1 && (
              <ReorderButtons
                id={selected.item.id}
                ids={data.entries.map((e) => e.item.id)}
                disabled={pending}
                onReorder={(ids) => {
                  setMenuId(null);
                  void run(
                    () => programs.reorderRoutines(id, ids),
                    'program-routine-order',
                  );
                }}
              />
            )}
            <MenuRow
              icon="x"
              destructive
              label={t('removeProgramRoutine')}
              disabled={pending}
              onPress={() => {
                setMenuId(null);
                void run(() => programs.removeRoutine(selected.item.id));
              }}
            />
          </>
        )}
      </Sheet>
      <Card>
        <Label large>{t('addProgramRoutine')}</Label>
        {!!available?.length && (
          <Field
            label={t('findProgramRoutine')}
            value={search}
            onChangeText={setSearch}
          />
        )}
        {!available ? (
          <>
            <Label>{t(optionsError ? 'error' : 'loading')}</Label>
            {optionsError && (
              <Button
                title={t('retry')}
                onPress={() => {
                  void retryOptions();
                }}
              />
            )}
          </>
        ) : !available.length ? (
          <>
            <Label muted>{t('programNeedsRoutines')}</Label>
            <Button
              title={t('routines')}
              secondary
              onPress={() => router.navigate('/plan')}
            />
          </>
        ) : (
          <View>
            {available
              .filter((r) =>
                r.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
              )
              .map((r) => (
                <MenuRow
                  key={r.id}
                  icon="plus"
                  selected={false}
                  label={r.name}
                  accessibilityLabel={`${t('addProgramRoutine')} · ${r.name}`}
                  disabled={pending}
                  onPress={() => {
                    void run(() => programs.addRoutine(id, r.id));
                  }}
                />
              ))}
          </View>
        )}
      </Card>
      {error && (
        <Button
          title={t('retry')}
          disabled={pending}
          onPress={() => {
            void retry();
          }}
        />
      )}
      <Button
        title={t('close')}
        secondary
        disabled={pending || error || !valid}
        onPress={handleClose}
      />
    </>
  );
}
const styles = StyleSheet.create({
  header: { gap: 4 },
  copy: { flex: 1, gap: 4 },
  name: { fontWeight: '700', fontSize: 16, letterSpacing: -0.3 },
  days: { fontWeight: '600', fontSize: 13 },
  entryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 4,
    gap: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  scheduleSection: {
    gap: 10,
  },
  segmented: {
    flexDirection: 'row',
    borderRadius: radius.md,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.sm,
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  deloadPill: {
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rotationBox: {
    padding: 12,
    gap: 8,
  },
  rotationActions: {
    gap: 8,
  },
});
