import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { SectionTitle } from '../../components/mobile';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { ReorderButtons } from '../../components/ReorderButtons';
import { useProgram } from '../../hooks/usePrograms';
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
        <SectionTitle>{t('editProgram')}</SectionTitle>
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
      <Label muted>{t('programLinkedRoutines')}</Label>
      {!data.entries.length && <Label muted>{t('emptyProgram')}</Label>}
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
          {data.entries.map(({ item, routine }, index) => (
            <View
              key={item.id}
              style={[
                styles.entryBox,
                { backgroundColor: c.soft, borderColor: c.border },
              ]}
            >
              <Label large>{`${index + 1}. ${routine.name}`}</Label>
              <Row>
                <Button
                  title={`${t('startRoutine')} · ${index + 1}`}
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
                <ReorderButtons
                  id={item.id}
                  ids={data.entries.map((e) => e.item.id)}
                  disabled={pending}
                  onReorder={(ids) => {
                    void run(
                      () => programs.reorderRoutines(id, ids),
                      'program-routine-order',
                    );
                  }}
                />
                <Button
                  secondary
                  title={`${t('removeProgramRoutine')} · ${index + 1}`}
                  disabled={pending}
                  onPress={() => {
                    void run(() => programs.removeRoutine(item.id));
                  }}
                />
              </Row>
            </View>
          ))}
        </Card>
      )}
      <Card>
        <Label large>{t('addProgramRoutine')}</Label>
        <Field
          label={t('findProgramRoutine')}
          value={search}
          onChangeText={setSearch}
        />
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
          <Label muted>{t('programNeedsRoutines')}</Label>
        ) : (
          <Row>
            {available
              .filter((r) =>
                r.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
              )
              .map((r) => (
                <Button
                  key={r.id}
                  secondary
                  title={`${t('addProgramRoutine')} · ${r.name}`}
                  disabled={pending}
                  onPress={() => {
                    void run(() => programs.addRoutine(id, r.id));
                  }}
                />
              ))}
          </Row>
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
  entryBox: {
    borderRadius: 14,
    padding: 12,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
