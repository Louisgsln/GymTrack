import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Sheet } from '../../components/mobile';
import { Button, Label } from '../../components/ui';
import { useAction } from '../../hooks/useAction';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { exerciseDisplayName } from '../training/exerciseSearch';
import { GroupEditor } from '../training/GroupEditor';
import { ExerciseOrderList } from './ExerciseOrderList';
import type { RoutineDetail } from './model';

export function ExerciseOrderSheet({
  data,
  onClose,
  onSave,
}: {
  data: RoutineDetail;
  onClose(): void;
  onSave(ids: string[]): Promise<void>;
}) {
  const c = useTheme();
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const fr = locale === 'fr';
  const id = data.routine.id;
  const { run, pending, error, retry, clearError } = useAction([
    ['routines', id],
    ['routineShare', id],
  ]);
  const [groups, setGroups] = useState(false);
  const [draft, setDraft] = useState<RoutineDetail['exercises'] | null>(null);
  const rows = draft ?? data.exercises;
  const changed = rows.some(
    ({ item }, index) => item.id !== data.exercises[index]?.item.id,
  );
  const save = async () => {
    if (pending || !changed) return;
    if (await run(() => onSave(rows.map(({ item }) => item.id)), 'order'))
      onClose();
  };
  return (
    <Sheet
      title={t('organizeExercises')}
      visible
      fixedBody="fit"
      onClose={() => {
        if (!pending) onClose();
      }}
    >
      <View style={[s.tabs, { backgroundColor: c.background }]}>
        {[false, true].map((isGroupTab) => {
          const label = isGroupTab ? 'Supersets' : fr ? 'Ordre' : 'Order';
          const selected = groups === isGroupTab;
          const disabled = pending || (isGroupTab && changed) || error;
          return (
            <Pressable
              key={label}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              onPress={() => setGroups(isGroupTab)}
              style={({ pressed }) => [
                s.tab,
                {
                  backgroundColor: selected ? c.raised : 'transparent',
                  opacity: !selected && disabled ? 0.5 : pressed ? 0.7 : 1,
                },
              ]}
            >
              <AppText
                style={[s.tabLabel, { color: selected ? c.accent : c.muted }]}
              >
                {label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      {groups ? (
        <ScrollView
          style={s.groups}
          contentContainerStyle={s.body}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {error && (
            <Button
              title={t('retry')}
              disabled={pending}
              onPress={() => void retry()}
            />
          )}
          <GroupEditor
            inModal
            parent={{ routineId: id }}
            items={data.exercises.map(({ item, exercise }) => ({
              ...item,
              name: exerciseDisplayName(exercise, locale),
            }))}
            groups={data.groups}
            run={run}
            pending={pending}
          />
        </ScrollView>
      ) : (
        <>
          <AppText style={[s.hint, { color: c.muted }]}>
            {fr
              ? 'Glissez les poignées pour changer l’ordre.'
              : 'Drag the handles to reorder exercises.'}
            {data.groups.length > 0 &&
              (fr
                ? ' En dehors du groupe, vous déplacez tout le superset.'
                : 'Dragging outside a superset moves the whole group.')}
          </AppText>
          <ExerciseOrderList
            rows={rows}
            disabled={pending}
            onOrder={(next) => {
              if (error) clearError('order');
              setDraft(
                next.every(
                  ({ item }, i) => item.id === data.exercises[i]?.item.id,
                )
                  ? null
                  : next,
              );
            }}
          />
          {error && <Label>{t('error')}</Label>}
          <Button
            testID="exercise-order-save"
            title={
              pending
                ? t('saving')
                : error
                  ? t('retry')
                  : fr
                    ? 'Enregistrer l’ordre'
                    : 'Save order'
            }
            disabled={!changed || pending}
            onPress={() => void save()}
          />
        </>
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  tabs: { flexDirection: 'row', borderRadius: radius.md, padding: 4, gap: 4 },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  tabLabel: { fontWeight: '700', fontSize: 14 },
  groups: { flexGrow: 0, flexShrink: 1 },
  body: { gap: 10 },
  hint: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    paddingHorizontal: 2,
  },
});
