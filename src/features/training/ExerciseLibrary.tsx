import { TaxonomyPicker } from './TaxonomyPicker';
import { muscles, equipment, taxonomyLabel } from './taxonomy';
import { usePreferences } from '../../store/preferences';
import { useRef, useState } from 'react';
import { Image } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import { exerciseTypes, type Exercise } from '../../types/entities';
import type { TrainingService } from '../../services/training';
import { ExerciseDetailsButton } from './ExerciseDetails';
import { emptyExerciseFilters, filterExercises } from './exerciseSearch';

export type ExerciseLibraryProps = {
  exercises: Exercise[];
  training: TrainingService;
  onAddMany(ids: string[], requestId: string): Promise<unknown>;
  run(action: () => Promise<unknown>): Promise<boolean>;
  pending: boolean;
};

function ExerciseThumbnail({ exercise }: { exercise: Exercise }) {
  const t = useTranslation();
  const { exerciseMedia } = useServices();
  const [failed, setFailed] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['exerciseMedia', exercise.id],
    queryFn: () => exerciseMedia.list(exercise.id),
  });
  const photo = query.data?.items.find(
    (item) => item.media.kind === 'IMAGE' && item.uri,
  );
  const uri = photo?.uri;
  return (
    <>
      {uri && failed !== uri ? (
        <Image
          source={{ uri }}
          style={{ width: 72, height: 72, borderRadius: 8 }}
          resizeMode="cover"
          accessibilityLabel={`${t('exerciseThumbnail')} · ${exercise.name}`}
          onError={() => setFailed(uri)}
        />
      ) : (
        <Label muted>
          {query.isError || (uri && failed === uri)
            ? t('thumbnailUnavailable')
            : query.isPending
              ? t('loading')
              : t('noExerciseThumbnail')}
        </Label>
      )}
      {(query.isError || (uri && failed === uri)) && (
        <Button
          title={`${t('retryThumbnail')} · ${exercise.name}`}
          secondary
          onPress={() => {
            setFailed(null);
            void query.refetch();
          }}
        />
      )}
    </>
  );
}

export function ExerciseLibrary({
  exercises,
  training,
  onAddMany,
  run,
  pending,
}: ExerciseLibraryProps) {
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const [filters, setFilters] = useState(emptyExerciseFilters);
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  const [multiple, setMultiple] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const busy = useRef(false);
  const query = useQuery({
    queryKey: ['exerciseLibrary', training.library.ownerId],
    queryFn: () => training.library.state(),
  });
  const locked = pending || submitted;
  const state = query.data ?? { favorites: [], recent: {} };
  const results = filterExercises(exercises, filters, state);
  const lastPage = Math.max(0, Math.ceil(results.length / 30) - 1);
  const visiblePage = Math.min(page, lastPage);
  const filter = (patch: Partial<typeof filters>) => {
    setFilters((value) => ({ ...value, ...patch }));
    setPage(0);
  };
  const submit = (ids: string[]) => {
    if (busy.current || locked || !ids.length) return;
    const requestId = training.newExerciseId();
    setSubmitted(true);
    void run(async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        await onAddMany(ids, requestId);
        setSelected([]);
        setSubmitted(false);
      } finally {
        busy.current = false;
      }
    });
  };
  return (
    <>
      <Label>{t('library')}</Label>
      {query.isPending && <Label muted>{t('loading')}</Label>}
      <Field
        label={t('search')}
        value={filters.search}
        onChangeText={(search) => filter({ search })}
      />
      <Button
        title={t('exerciseFilters')}
        selected={expanded}
        secondary
        onPress={() => setExpanded((value) => !value)}
      />
      {expanded && (
        <Card>
          <Field
            label={t('filterMuscle')}
            value={filters.muscle}
            onChangeText={(muscle) => filter({ muscle })}
          />
          <TaxonomyPicker
            title={t('chooseMuscleFilter')}
            entries={muscles}
            selected={[filters.muscle]}
            onSelect={(muscle) =>
              filter({ muscle: taxonomyLabel(muscles, muscle, locale) })
            }
          />
          <Field
            label={t('filterEquipment')}
            value={filters.equipment}
            onChangeText={(equipment) => filter({ equipment })}
          />
          <TaxonomyPicker
            title={t('chooseEquipmentFilter')}
            entries={equipment}
            selected={[filters.equipment]}
            onSelect={(value) =>
              filter({ equipment: taxonomyLabel(equipment, value, locale) })
            }
          />
          <Row>
            <Button
              title={t('filterFavorites')}
              selected={filters.favorites}
              secondary
              disabled={!query.data || query.isError}
              onPress={() => filter({ favorites: !filters.favorites })}
            />
            <Button
              title={t('filterRecent')}
              selected={filters.recent}
              secondary
              disabled={!query.data || query.isError}
              onPress={() => filter({ recent: !filters.recent })}
            />
            <Button
              title={t('filterCustom')}
              selected={filters.custom}
              secondary
              onPress={() => filter({ custom: !filters.custom })}
            />
          </Row>
          <Label muted>{t('customLibraryHelp')}</Label>
          <Row>
            <Button
              title={t('allExerciseTypes')}
              selected={!filters.trackingType}
              secondary
              onPress={() => filter({ trackingType: '' })}
            />
            {exerciseTypes.map((type) => (
              <Button
                key={type}
                title={`${t('filterExerciseType')} · ${t(type)}`}
                selected={filters.trackingType === type}
                secondary
                onPress={() => filter({ trackingType: type })}
              />
            ))}
          </Row>
          <Button
            title={t('resetExerciseFilters')}
            secondary
            onPress={() => {
              setFilters(emptyExerciseFilters);
              setPage(0);
            }}
          />
        </Card>
      )}
      {query.isError && (
        <>
          <Label>{t('error')}</Label>
          <Button
            title={t('retryExerciseLibrary')}
            secondary
            onPress={() => {
              void query.refetch();
            }}
          />
        </>
      )}
      <Button
        title={t('selectMultipleExercises')}
        secondary
        selected={multiple}
        disabled={locked}
        onPress={() => {
          setMultiple((value) => !value);
          setSelected([]);
        }}
      />
      {multiple && (
        <Card>
          <Label>{`${t('selectedExercises')} · ${selected.length}/100`}</Label>
          {selected.map((id, index) => (
            <Button
              key={id}
              title={`${t('deselectExercise')} · ${index + 1} · ${exercises.find((e) => e.id === id)?.name ?? id}`}
              secondary
              disabled={locked}
              onPress={() =>
                setSelected((ids) => ids.filter((value) => value !== id))
              }
            />
          ))}
          <Button
            title={t('clearExerciseSelection')}
            secondary
            disabled={locked || !selected.length}
            onPress={() => setSelected([])}
          />
          <Button
            title={`${t('addSelectedExercises')} · ${selected.length}`}
            disabled={locked || !selected.length}
            onPress={() => submit([...selected])}
          />
        </Card>
      )}
      {submitted && (
        <Label>{pending ? t('saving') : t('exerciseSelectionRetry')}</Label>
      )}
      <Label muted>{`${t('exerciseResults')} · ${results.length}`}</Label>
      {!results.length && (
        <Label muted>
          {t(exercises.length ? 'noMatchingExercises' : 'noExercises')}
        </Label>
      )}
      {results
        .slice(visiblePage * 30, (visiblePage + 1) * 30)
        .map((exercise) => (
          <Card key={exercise.id}>
            <Label large>{exercise.name}</Label>
            <Label>{`${t('muscle')} · ${taxonomyLabel(muscles, exercise.primaryMuscle, locale)}`}</Label>
            <Label>{`${t('equipment')} · ${taxonomyLabel(equipment, exercise.equipment, locale)}`}</Label>
            <ExerciseThumbnail exercise={exercise} />
            <Button
              title={`${t(state.favorites.includes(exercise.id) ? 'removeExerciseFavorite' : 'addExerciseFavorite')} · ${exercise.name}`}
              secondary
              disabled={locked || !query.data || query.isError}
              onPress={() => {
                const enabled = !state.favorites.includes(exercise.id);
                void run(() =>
                  training.library.setFavorite(exercise.id, enabled),
                );
              }}
            />
            <Button
              title={`${t(multiple ? 'selectExercise' : 'addExercise')} · ${exercise.name}`}
              secondary
              selected={multiple ? selected.includes(exercise.id) : undefined}
              disabled={
                locked ||
                (multiple &&
                  selected.length >= 100 &&
                  !selected.includes(exercise.id))
              }
              onPress={() => {
                if (multiple)
                  setSelected((ids) =>
                    ids.includes(exercise.id)
                      ? ids.filter((id) => id !== exercise.id)
                      : [...ids, exercise.id],
                  );
                else submit([exercise.id]);
              }}
            />
            <ExerciseDetailsButton exercise={exercise} disabled={locked} />
          </Card>
        ))}
      {results.length > 30 && (
        <Row>
          <Button
            title={t('previousExercisePage')}
            secondary
            disabled={visiblePage === 0}
            onPress={() => setPage(visiblePage - 1)}
          />
          <Label>{`${visiblePage + 1}/${lastPage + 1}`}</Label>
          <Button
            title={t('nextExercisePage')}
            secondary
            disabled={visiblePage === lastPage}
            onPress={() => setPage(visiblePage + 1)}
          />
        </Row>
      )}
    </>
  );
}
