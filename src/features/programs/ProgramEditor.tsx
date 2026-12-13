import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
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
export function ProgramEditor({
  id,
  onClose,
}: {
  id: string;
  onClose(): void;
}) {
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
  const { run, retry, pending, error } = useAction();
  const [valid, setValid] = useState(true);
  const [search, setSearch] = useState('');
  const [menuId, setMenuId] = useState<string | null>(null);
  const selected = data?.entries.find((entry) => entry.item.id === menuId);
  const locale = usePreferences((s) => s.locale);
  const scheduledDays = useScheduleLabels('item');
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
          onBack={onClose}
          disabled={pending || error || !valid}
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
            setValid(!!name.trim());
            if (name.trim())
              void run(() => programs.update(id, { name }), 'program-name');
          }}
        />
        <Field
          label={t('programNotes')}
          defaultValue={data.program.notes}
          maxLength={10000}
          multiline
          onChangeText={(notes) => {
            void run(() => programs.update(id, { notes }), 'program-notes');
          }}
        />
      </Card>
      {data.entries.length > 0 && (
        <WeeklyPlan programId={id} disabled={pending || error || !valid} />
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
        onPress={onClose}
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
});
