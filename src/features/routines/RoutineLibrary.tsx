import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { AppText } from '../../components/AppText';
import {
  CircleAction,
  Group,
  MenuRow,
  SectionTitle,
  Sheet,
} from '../../components/mobile';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { ReorderButtons } from '../../components/ReorderButtons';
import { useRoutines } from '../../hooks/useRoutines';
import { useTraining } from '../../hooks/useTraining';
import { useAction } from '../../hooks/useAction';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import { useTheme } from '../../theme/useTheme';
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
  const {
    routines,
    data: allRoutines,
    folders,
    isError,
    refetch,
  } = useRoutines();
  const folderId = folders?.some((f) => f.id === selectedFolder)
    ? selectedFolder
    : null;
  const data = allRoutines?.filter((r) => r.folderId === folderId);
  const { data: training } = useTraining();
  const { workoutTemplates } = useServices();
  const { run, retry, pending, error } = useAction();
  const [name, setName] = useState('');
  const [page, setPage] = useState(0);
  const [menuRoutineId, setMenuRoutineId] = useState<string | null>(null);
  const pageSize = 20;
  const currentPage = Math.min(
    page,
    Math.max(0, Math.ceil((data?.length ?? 0) / pageSize) - 1),
  );
  const menuRoutine = data?.find((r) => r.id === menuRoutineId) ?? null;
  return (
    <>
      <SectionTitle>{t('routines')}</SectionTitle>
      {folders && allRoutines && (
        <>
          <Row>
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
          </Row>
          <FolderOrganizer
            folders={folders}
            routines={allRoutines}
            {...{ run, pending }}
          />
        </>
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
      <Card>
        <Field
          label={t('routineName')}
          value={name}
          onChangeText={setName}
          maxLength={160}
        />
        <Row>
          <Button
            title={t('createRoutine')}
            disabled={pending || !name.trim()}
            onPress={() => {
              void run(async () => {
                const created = await routines.create(name, folderId);
                setName('');
                onEdit(created.id);
              });
            }}
          />
          <Button
            title={t('importRoutine')}
            secondary
            disabled={pending}
            onPress={onImport}
          />
        </Row>
      </Card>
      {error && (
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
      ) : data.length === 0 ? (
        <Label muted>{t('noRoutines')}</Label>
      ) : (
        data
          .slice(currentPage * pageSize, (currentPage + 1) * pageSize)
          .map((routine) => (
            <Card key={routine.id}>
              <View style={styles.cardHeader}>
                <View style={styles.cardTitle}>
                  <Label large>{routine.name}</Label>
                  {!!routine.notes && <Label muted>{routine.notes}</Label>}
                </View>
                <CircleAction
                  icon="ellipsis"
                  label={`${t('routineActions')} · ${routine.name}`}
                  disabled={pending}
                  onPress={() => setMenuRoutineId(routine.id)}
                />
              </View>
              <Row>
                <Button
                  title={t('startRoutine')}
                  disabled={pending || !!training?.active || !training}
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
                      await workoutTemplates.startRoutine(routine.id);
                      router.navigate('/train');
                    });
                  }}
                />
                <Button
                  title={t('editRoutine')}
                  secondary
                  disabled={pending}
                  onPress={() => onEdit(routine.id)}
                />
              </Row>
            </Card>
          ))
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
      <Sheet
        title={menuRoutine?.name ?? t('routineActions')}
        visible={!!menuRoutine}
        onClose={() => setMenuRoutineId(null)}
      >
        {menuRoutine && data && (
          <>
            <Group>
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
  pill: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardTitle: { flex: 1, minWidth: 0, gap: 4 },
});
