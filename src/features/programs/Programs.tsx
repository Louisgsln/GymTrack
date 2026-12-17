import { useState } from 'react';
import { router } from 'expo-router';
import { useRoutines } from '../../hooks/useRoutines';
import { Alert, StyleSheet, View, Pressable } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTheme } from '../../theme/useTheme';
import { panel } from '../../theme/surfaces';
import { usePreferences, useTrainingInterest } from '../../store/preferences';
import { tMineral } from '../../i18n/mineralCopy';
import { PlannerArt } from '../routines/PlannerArt';
import { PlanningHeader } from '../routines/PlanningHeader';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { ReorderButtons } from '../../components/ReorderButtons';
import { useProgramWeek, usePrograms } from '../../hooks/usePrograms';
import { useAction } from '../../hooks/useAction';
import { useTranslation } from '../../i18n/useTranslation';
import {
  CircleAction,
  MenuRow,
  Group,
  Sheet,
  SectionTitle,
} from '../../components/mobile';
import { WeeklyPlan } from './WeeklyPlan';
import { RunningLink } from '../running/RunningLink';
import { ProgramEditor } from './ProgramEditor';
export function Programs({
  onClose,
  initialDay,
}: {
  onClose(): void;
  initialDay?: number;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [day, setDay] = useState(initialDay);
  return selected ? (
    <ProgramEditor id={selected} onClose={() => setSelected(null)} />
  ) : (
    <ProgramLibrary
      initialDay={day}
      onEdit={(id) => {
        setDay(undefined);
        setSelected(id);
      }}
      onClose={onClose}
    />
  );
}
function ProgramLibrary({
  initialDay,
  onEdit,
  onClose,
}: {
  initialDay?: number;
  onEdit(id: string): void;
  onClose(): void;
}) {
  const t = useTranslation();
  const mixed = useTrainingInterest() === 'both';
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const { data: week } = useProgramWeek({ allPrograms: true });
  useProgramWeek(true);
  const [menuId, setMenuId] = useState<string | null>(null);
  const { programs, data, isError, refetch } = usePrograms();
  const library = useRoutines();
  const { run, retry, pending, error, clearError } = useAction();
  const selected = data?.find((p) => p.id === menuId);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [page, setPage] = useState(0);
  const size = 20;
  const current = Math.min(
    page,
    Math.max(0, Math.ceil((data?.length ?? 0) / size) - 1),
  );
  return (
    <>
      <PlanningHeader
        title={t('programs')}
        onBack={onClose}
        disabled={pending}
      />
      {data &&
        (library.data ? (
          library.data.length ? (
            <WeeklyPlan
              initialDay={initialDay}
              disabled={pending}
              library={{ routines: library.data, programs: data }}
            />
          ) : (
            <Card>
              <View style={styles.intro}>
                <PlannerArt size={111} program />
                <AppText style={[styles.title, { color: c.text }]}>
                  {tMineral(locale, 'mineral.week.first')}
                </AppText>
                <AppText style={[styles.hint, { color: c.muted }]}>
                  {tMineral(locale, 'mineral.week.firstHint')}
                </AppText>
              </View>
              <Button
                title={t('routines')}
                onPress={() => router.navigate('/plan')}
              />
            </Card>
          )
        ) : library.isError ? (
          <Button
            title={t('retry')}
            secondary
            onPress={() => void library.refetch()}
          />
        ) : (
          <Label muted>{t('loading')}</Label>
        ))}
      {mixed && (
        <RunningLink
          locale={locale}
          onPress={() => router.navigate('/running')}
        />
      )}
      {!!data?.length && (
        <View style={styles.section}>
          <View style={styles.copy}>
            <SectionTitle>
              {tMineral(locale, 'mineral.week.groups')}
            </SectionTitle>
            <AppText style={[styles.detail, { color: c.muted }]}>
              {tMineral(locale, 'mineral.week.groupHint')}
            </AppText>
          </View>
          <CircleAction
            icon="plus"
            label={t('createProgram')}
            disabled={pending}
            onPress={() => setCreating(true)}
          />
        </View>
      )}
      {data?.length === 0 && !!library.data?.length && (
        <Button
          secondary
          title={t('createProgram')}
          disabled={pending}
          onPress={() => setCreating(true)}
        />
      )}
      <Sheet
        keyboardAware
        title={t('createProgram')}
        visible={creating}
        onClose={() => {
          if (pending) return;
          setCreating(false);
          setName('');
          clearError('create-program');
        }}
      >
        <Label muted>{t('programHelp')}</Label>
        <Field
          autoFocus
          label={t('programName')}
          value={name}
          onChangeText={setName}
          maxLength={160}
          editable={!pending}
        />
        {error && <Label>{t('error')}</Label>}
        <Button
          title={tMineral(locale, 'mineral.train.create')}
          disabled={pending || !name.trim()}
          onPress={() => {
            void run(async () => {
              const created = await programs.create(name.trim());
              setCreating(false);
              setName('');
              onEdit(created.id);
            }, 'create-program');
          }}
        />
      </Sheet>
      {!data ? (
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
        </Card>
      ) : (
        data.slice(current * size, (current + 1) * size).map((program) => {
          const count = week?.filter((e) => e.program.id === program.id).length;
          const detail =
            count === undefined
              ? t('openProgram')
              : count
                ? count +
                  ' ' +
                  tMineral(
                    locale,
                    count === 1 ? 'mineral.train.single' : 'mineral.train.many',
                  )
                : t('emptyProgram');
          return (
            <View style={[panel(c), styles.program]} key={program.id}>
              <Pressable
                accessibilityRole="button"
                disabled={pending}
                accessibilityLabel={t('openProgram') + ' · ' + program.name}
                accessibilityHint={detail}
                style={({ pressed }) => [
                  styles.edit,
                  { opacity: pressed ? 0.66 : 1 },
                ]}
                onPress={() => onEdit(program.id)}
              >
                <PlannerArt program size={58} />
                <View style={styles.copy}>
                  <AppText
                    numberOfLines={2}
                    style={[styles.name, { color: c.text }]}
                  >
                    {program.name}
                  </AppText>
                  <AppText style={[styles.detail, { color: c.muted }]}>
                    {detail}
                  </AppText>
                  {!!program.notes && (
                    <AppText
                      numberOfLines={2}
                      style={[styles.detail, { color: c.muted }]}
                    >
                      {program.notes}
                    </AppText>
                  )}
                </View>
                <Icon name="chevron-right" color={c.muted} size={17} />
              </Pressable>
              <CircleAction
                icon="ellipsis"
                disabled={pending}
                label={t('programActions') + ' · ' + program.name}
                onPress={() => setMenuId(program.id)}
              />
            </View>
          );
        })
      )}
      <Sheet
        title={selected?.name ?? t('programActions')}
        visible={!!selected}
        onClose={() => setMenuId(null)}
      >
        {selected && data && (
          <>
            <Group>
              <MenuRow
                label={t('duplicate')}
                icon="layers"
                disabled={pending}
                onPress={() => {
                  setMenuId(null);
                  void run(() =>
                    programs.duplicate(
                      selected.id,
                      selected.name.slice(0, 140) + ' · ' + t('routineCopied'),
                    ),
                  );
                }}
              />
              <MenuRow
                label={t('deleteProgram')}
                accessibilityLabel={t('deleteProgram') + ' · ' + selected.name}
                icon="x"
                destructive
                disabled={pending}
                onPress={() =>
                  Alert.alert(t('deleteProgram'), t('deleteProgramBody'), [
                    { text: t('cancel'), style: 'cancel' },
                    {
                      text: t('remove'),
                      style: 'destructive',
                      onPress: () => {
                        setMenuId(null);
                        void run(() => programs.remove(selected.id));
                      },
                    },
                  ])
                }
              />
            </Group>
            {data.length > 1 && (
              <ReorderButtons
                id={selected.id}
                ids={data.map((p) => p.id)}
                disabled={pending}
                onReorder={(ids) => {
                  void run(() => programs.reorder(ids), 'program-order');
                }}
              />
            )}
          </>
        )}
      </Sheet>
      {data && data.length > size && (
        <Row>
          <Button
            title={t('previous')}
            secondary
            disabled={pending || current === 0}
            onPress={() => setPage(current - 1)}
          />
          <Button
            title={t('next')}
            secondary
            disabled={pending || (current + 1) * size >= data.length}
            onPress={() => setPage(current + 1)}
          />
        </Row>
      )}
      {error && !creating && (
        <Card>
          <Label>{t('error')}</Label>
          <Button
            title={t('retry')}
            disabled={pending}
            onPress={() => {
              void retry();
            }}
          />
        </Card>
      )}
    </>
  );
}
const styles = StyleSheet.create({
  intro: { alignItems: 'center', gap: 9 },
  section: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 3,
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.65,
    textAlign: 'center',
  },
  hint: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginBottom: 8 },
  program: {
    paddingRight: 12,
    gap: 9,
    flexDirection: 'row',
    alignItems: 'center',
  },
  edit: {
    flex: 1,
    paddingVertical: 11,
    paddingLeft: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  copy: { flex: 1, gap: 4 },
  name: { fontSize: 17, fontWeight: '700', letterSpacing: -0.45 },
  detail: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
});
