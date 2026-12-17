import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Alert, StyleSheet, TextInput, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { CircleAction, Sheet } from '../../components/mobile';
import { fontFace } from '../../theme/typography';
import { usePreferences } from '../../store/preferences';
import { PlannerArt } from './PlannerArt';
import { RoutineAction } from './RoutineActions';
import { exerciseDisplayName } from '../training/exerciseNames';
import { PlanningHeader } from './PlanningHeader';
import { Button, Card, Label } from '../../components/ui';
import { useRoutine } from '../../hooks/useRoutines';
import { useTraining } from '../../hooks/useTraining';
import { useAction } from '../../hooks/useAction';
import { useTranslation } from '../../i18n/useTranslation';
import { panel } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { RoutineExerciseEditor } from './RoutineExerciseEditor';
import { ExercisePicker } from '../training/ExercisePicker';
import { ExerciseOrderSheet } from './ExerciseOrderSheet';
import { groupLabels } from '../training/supersets';
const glow = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 200" preserveAspectRatio="none">
<defs><radialGradient id="glow"><stop stop-color="#007FC9" stop-opacity=".44"/><stop offset="1" stop-color="#007FC9" stop-opacity="0"/></radialGradient></defs>
<ellipse cx="180" cy="72" rx="162" ry="116" fill="url(#glow)"/>
</svg>`;

export function RoutineEditor({
  id,
  onClose,
  onAppended,
}: {
  id: string;
  onClose(): void;
  onAppended?(): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const french = locale === 'fr';
  const { data, routines, isError, refetch } = useRoutine(id);
  const {
    data: trainingData,
    training,
    isError: trainingError,
    refetch: retryTraining,
  } = useTraining();
  const { run, retry, pending, error } = useAction();
  // Set and group edits leave the exercise library and workout history unchanged.
  const runDetail = (action: () => Promise<unknown>, key?: string) =>
    run(action, key, [
      ['routines', id],
      ['routineShare', id],
    ]);
  const updateRoutine = useCallback(
    (patch: { name: string } | { notes: string }, key: string) =>
      run(() => routines.update(id, patch), key, [
        ['routines'],
        ['routineShare', id],
        ['programs'],
        ['today'],
      ]),
    [id, routines, run],
  );
  const updateRoutineRef = useRef(updateRoutine);
  useLayoutEffect(() => {
    updateRoutineRef.current = updateRoutine;
  }, [updateRoutine]);
  const debounceTimers = useRef<
    Partial<Record<'name' | 'notes', ReturnType<typeof setTimeout>>>
  >({});
  const pendingEdits = useRef<
    Partial<Record<'name' | 'notes', { name: string } | { notes: string }>>
  >({});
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
    const patch = pendingEdits.current[field];
    if (patch !== undefined) {
      delete pendingEdits.current[field];
      void updateRoutineRef.current(patch, field);
    }
  }, []);
  const flushAll = useCallback(() => {
    flushField('name');
    flushField('notes');
  }, [flushField]);
  const scheduleSave = useCallback(
    (field: 'name' | 'notes', patch: { name: string } | { notes: string }) => {
      const existing = debounceTimers.current[field];
      if (existing !== undefined) clearTimeout(existing);
      pendingEdits.current[field] = patch;
      debounceTimers.current[field] = setTimeout(() => {
        delete debounceTimers.current[field];
        const latest = pendingEdits.current[field];
        if (latest !== undefined) {
          delete pendingEdits.current[field];
          void updateRoutineRef.current(latest, field);
        }
      }, 300);
    },
    [],
  );
  useEffect(() => () => flushAll(), [flushAll]);
  const handleClose = useCallback(() => {
    flushAll();
    onClose();
  }, [flushAll, onClose]);
  const [invalid, setInvalid] = useState<Record<string, boolean>>({});
  const [dialog, setDialog] = useState<'picker' | 'order' | null>(null);
  const closeDialog = () => setDialog(null);
  const appended = useRef(false);
  const afterAdd = () => {
    appended.current = true;
    closeDialog();
  };
  const onValidity = useCallback(
    (key: string, valid: boolean) =>
      setInvalid((previous) =>
        previous[key] === !valid ? previous : { ...previous, [key]: !valid },
      ),
    [],
  );
  const blocked = pending || error || Object.values(invalid).some(Boolean);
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
  const exerciseCount = data.exercises.length;
  const setCount = data.exercises.reduce(
    (total, entry) => total + entry.sets.length,
    0,
  );
  const labels = groupLabels(data.exercises.map((entry) => entry.item));
  const groupRest = new Map(
    data.groups.map((group) => [group.id, group.restSeconds]),
  );
  const openPicker = (
    <RoutineAction
      stacked
      label={t('addExercise')}
      testID="routine-add-exercise"
      icon="plus"
      onPress={() => setDialog('picker')}
      disabled={pending || !trainingData}
    />
  );
  return (
    <>
      <PlanningHeader
        title={t('editRoutine')}
        onBack={handleClose}
        disabled={pending || Object.values(invalid).some(Boolean)}
      >
        <CircleAction
          icon="check"
          primary
          label={t('close')}
          disabled={blocked}
          onPress={handleClose}
        />
      </PlanningHeader>
      {error && (
        <Button
          title={t('retry')}
          disabled={pending}
          onPress={() => {
            void retry();
          }}
        />
      )}
      <View style={[styles.identity, panel(c)]}>
        <AppText style={[styles.fieldLabel, { color: c.accent }]}>
          {t('routineName')}
        </AppText>
        <TextInput
          accessibilityLabel={t('routineName')}
          placeholder={t('routineName')}
          defaultValue={data.routine.name}
          style={[styles.name, { color: c.text }]}
          autoCapitalize="sentences"
          placeholderTextColor={c.muted}
          selectTextOnFocus
          maxLength={160}
          onChangeText={(name) => {
            const valid = !!name.trim();
            onValidity('name', valid);
            if (valid) scheduleSave('name', { name });
            else cancelDebounced('name');
          }}
          onBlur={() => flushField('name')}
        />
        <View style={[styles.notes, { borderTopColor: c.border }]}>
          <Icon name="notebook" color={c.muted} size={17} />
          <TextInput
            accessibilityLabel={t('routineNotes')}
            defaultValue={data.routine.notes}
            multiline
            rows={1}
            placeholder={french ? 'Ajouter une note' : 'Add a note'}
            placeholderTextColor={c.muted}
            style={[styles.noteInput, { color: c.text }]}
            maxLength={10000}
            onChangeText={(notes) => {
              scheduleSave('notes', { notes });
            }}
            onBlur={() => flushField('notes')}
          />
        </View>
      </View>
      <View accessibilityLiveRegion="polite" style={styles.status}>
        <Icon
          name={pending ? 'refresh-cw' : blocked ? 'x' : 'check'}
          color={blocked && !pending ? c.danger : c.success}
          size={15}
        />
        <AppText
          style={[
            styles.statusLabel,
            { color: blocked && !pending ? c.danger : c.muted },
          ]}
        >
          {t(
            error
              ? 'error'
              : pending
                ? 'saving'
                : blocked
                  ? 'validation'
                  : 'saved',
          )}
        </AppText>
      </View>
      {exerciseCount === 0 ? (
        <View style={[styles.empty, panel(c)]}>
          <View pointerEvents="none" style={styles.glow}>
            <SvgXml xml={glow} width="100%" height="100%" accessible={false} />
          </View>
          <View style={styles.intro}>
            <PlannerArt size={134} />
            <AppText style={[styles.heading, { color: c.text }]}>
              {french ? 'Composez votre séance' : 'Build your workout'}
            </AppText>
            <AppText style={[styles.copy, { color: c.muted }]}>
              {french
                ? 'Choisissez vos exercices, puis réglez les séries et les temps de repos.'
                : 'Choose your exercises, then adjust the sets and rest times.'}
            </AppText>
          </View>
          {openPicker}
        </View>
      ) : (
        <View style={styles.summary} testID="routine-summary">
          <AppText style={[styles.heading, { color: c.text }]}>
            {exerciseCount}{' '}
            {french
              ? exerciseCount === 1
                ? 'exercice'
                : 'exercices'
              : exerciseCount === 1
                ? 'exercise'
                : 'exercises'}
          </AppText>
          <View style={[styles.setCount, { backgroundColor: c.soft }]}>
            <Icon name="layers" color={c.accent} size={16} />
            <AppText style={[styles.fieldLabel, { color: c.accent }]}>
              {setCount}{' '}
              {french
                ? setCount > 1
                  ? 'séries'
                  : 'série'
                : setCount === 1
                  ? 'set'
                  : 'sets'}
            </AppText>
          </View>
        </View>
      )}
      {!trainingData && trainingError && (
        <Button
          title={t('retry')}
          secondary
          onPress={() => void retryTraining()}
        />
      )}
      {data.exercises.map((entry) => (
        <Card key={entry.item.id}>
          {entry.item.supersetGroupId && (
            <View style={[styles.groupBadge, { backgroundColor: c.soft }]}>
              <Label>{labels[entry.item.id]}</Label>
            </View>
          )}
          <RoutineExerciseEditor
            {...{ entry, routines, pending, onValidity }}
            groupRestSeconds={
              entry.item.supersetGroupId
                ? groupRest.get(entry.item.supersetGroupId)
                : undefined
            }
            run={runDetail}
            onRemove={() =>
              Alert.alert(
                t('removeExercise'),
                entry.item.supersetGroupId
                  ? t('removeGroupedExercise')
                  : exerciseDisplayName(entry.exercise, locale),
                [
                  { text: t('cancel'), style: 'cancel' },
                  {
                    text: t('remove'),
                    style: 'destructive',
                    onPress: () => {
                      void runDetail(async () => {
                        await routines.removeExercise(entry.item.id);
                        for (const set of entry.sets) onValidity(set.id, true);
                      });
                    },
                  },
                ],
              )
            }
          />
        </Card>
      ))}
      {exerciseCount > 0 && (
        <View
          key={data.exercises[exerciseCount - 1]!.item.id}
          testID="routine-exercise-actions"
          style={styles.actions}
          onLayout={() => {
            if (!appended.current) return;
            appended.current = false;
            onAppended?.();
          }}
        >
          <View style={styles.addButton}>{openPicker}</View>
          {exerciseCount > 1 && (
            <CircleAction
              testID="routine-organize-exercises"
              icon="sliders-horizontal"
              label={t('organizeExercises')}
              disabled={pending}
              onPress={() => setDialog('order')}
            />
          )}
        </View>
      )}
      {dialog === 'order' && (
        <ExerciseOrderSheet
          data={data}
          onClose={closeDialog}
          onSave={(ids) => routines.reorderExercises(id, ids)}
        />
      )}
      <Sheet
        title={t('addExercise')}
        fixedBody
        visible={dialog === 'picker'}
        onClose={() => {
          if (!pending) closeDialog();
        }}
      >
        {error && (
          <Button
            title={t('retry')}
            disabled={pending}
            onPress={() => void retry()}
          />
        )}
        {trainingData && (
          <ExercisePicker
            inModal
            exercises={trainingData.exercises}
            training={training}
            run={run}
            pending={pending}
            onAddedSingle={afterAdd}
            onAddedMultiple={afterAdd}
            onAddMany={(ids, requestId) =>
              routines.addExercises(id, ids, requestId)
            }
          />
        )}
      </Sheet>
    </>
  );
}
const styles = StyleSheet.create({
  identity: {
    paddingHorizontal: 18,
    paddingTop: 17,
    paddingBottom: 7,
  },
  fieldLabel: { fontSize: 13, fontWeight: '700' },
  name: {
    fontFamily: fontFace('800'),
    fontSize: 25,
    letterSpacing: -0.8,
    padding: 0,
    minHeight: 46,
    marginBottom: 7,
  },
  notes: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  noteInput: {
    paddingHorizontal: 0,
    paddingVertical: 10,
    flex: 1,
    minHeight: 44,
    fontFamily: fontFace('500'),
    fontSize: 15,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: -6,
    paddingHorizontal: 7,
  },
  statusLabel: { fontSize: 13, fontWeight: '500', flexShrink: 1 },
  empty: {
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 18,
    gap: 22,
  },
  intro: { alignItems: 'center', gap: 7 },
  glow: { position: 'absolute', height: 200, top: 0, left: 0, right: 0 },
  heading: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.6,
    textAlign: 'center',
  },
  copy: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    textAlign: 'center',
    maxWidth: 290,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  addButton: { flex: 1 },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  setCount: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.sm,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  groupBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
});
