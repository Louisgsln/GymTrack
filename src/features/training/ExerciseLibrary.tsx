import { TaxonomyPicker } from './TaxonomyPicker';
import { muscles, equipment, taxonomyLabel } from './taxonomy';
import { usePreferences } from '../../store/preferences';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as RN from 'react-native';
import { Image, Pressable, View } from 'react-native';
import { CircleAction } from '../../components/mobile';
import { AppText } from '../../components/AppText';
import { useTheme } from '../../theme/useTheme';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import { exerciseTypes, type Exercise } from '../../types/entities';
import type { TrainingService } from '../../services/training';
import { ExerciseDetailsButton } from './ExerciseDetails';
import {
  emptyExerciseFilters,
  filterExercises,
  normalizeExerciseSearch,
  type ExerciseFilters,
} from './exerciseSearch';
import {
  searchWgerExercises,
  type WgerExerciseResult,
  type WgerSearchStatus,
} from './wgerProvider';

export type ExerciseLibraryProps = {
  exercises: Exercise[];
  training: TrainingService;
  onAddMany(ids: string[], requestId: string): Promise<unknown>;
  onAddedSingle?(): void;
  run(action: () => Promise<unknown>, key?: string): Promise<boolean>;
  pending: boolean;
  onOpenDetails?(exercise: Exercise): void;
  filters?: ExerciseFilters;
  onFiltersChange?(next: ExerciseFilters): void;
};

export function ExerciseLibrary({
  exercises,
  training,
  onAddMany,
  onAddedSingle,
  run,
  pending,
  onOpenDetails,
  filters: controlledFilters,
  onFiltersChange,
}: ExerciseLibraryProps) {
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const c = useTheme();
  const { exerciseMedia } = useServices();
  const [internalFilters, setInternalFilters] = useState(emptyExerciseFilters);
  const filters = controlledFilters ?? internalFilters;
  const setFilters = (
    updater: ExerciseFilters | ((prev: ExerciseFilters) => ExerciseFilters),
  ) => {
    const next = typeof updater === 'function' ? updater(filters) : updater;
    if (onFiltersChange) onFiltersChange(next);
    else setInternalFilters(next);
  };
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  const [multiple, setMultiple] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [lastAdded, setLastAdded] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [failedSubmit, setFailedSubmit] = useState(false);
  const [failedThumbnails, setFailedThumbnails] = useState<
    Record<string, string>
  >({});
  const [wgerLoading, setWgerLoading] = useState(false);
  const [wgerStatus, setWgerStatus] = useState<WgerSearchStatus | null>(null);
  const [wgerResults, setWgerResults] = useState<WgerExerciseResult[]>([]);
  const [wgerImportedIds, setWgerImportedIds] = useState<number[]>([]);
  const [wgerSearchedTerm, setWgerSearchedTerm] = useState('');
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const query = useQuery({
    queryKey: ['exerciseLibrary', training.library.ownerId],
    queryFn: () => training.library.state(),
  });
  const locked = pending || submitted;
  const state = useMemo(
    () => query.data ?? { favorites: [], recent: {} },
    [query.data],
  );
  const results = useMemo(
    () => filterExercises(exercises, filters, state),
    [exercises, filters, state],
  );
  const lastPage = Math.max(0, Math.ceil(results.length / 30) - 1);
  const visiblePage = Math.min(page, lastPage);
  const visibleExercises = useMemo(
    () => results.slice(visiblePage * 30, (visiblePage + 1) * 30),
    [results, visiblePage],
  );
  const visibleIds = useMemo(
    () => visibleExercises.map((e) => e.id),
    [visibleExercises],
  );
  const thumbnailsQuery = useQuery({
    queryKey: ['exerciseMediaBatch', training.library.ownerId, visibleIds],
    enabled: visibleIds.length > 0,
    queryFn: async (): Promise<Record<string, string | null>> => {
      const idsWithImages = await training.exerciseIdsWithImages(visibleIds);
      if (!idsWithImages.length) return {};
      const entries = await Promise.all(
        idsWithImages.map(async (id) => {
          const listed = await exerciseMedia.list(id);
          const photo = listed.items.find(
            (item) => item.media.kind === 'IMAGE' && item.uri,
          );
          return [id, photo?.uri ?? null] as const;
        }),
      );
      return Object.fromEntries(entries);
    },
  });
  const thumbnails = thumbnailsQuery.data ?? {};
  const localNormalizedNames = useMemo(
    () => new Set(exercises.map((e) => normalizeExerciseSearch(e.name))),
    [exercises],
  );
  const filter = (patch: Partial<ExerciseFilters>) => {
    setFilters((value) => ({ ...value, ...patch }));
    setPage(0);
    if (patch.search !== undefined && patch.search !== wgerSearchedTerm) {
      setWgerStatus(null);
      setWgerResults([]);
    }
  };
  const submit = useCallback(
    (ids: string[], isSingle: boolean) => {
      if (busy.current || locked || !ids.length) return;
      const requestId = training.newExerciseId();
      setSubmitted(true);
      setFailedSubmit(false);
      void run(async () => {
        if (busy.current) return;
        busy.current = true;
        try {
          await onAddMany(ids, requestId);
          if (mounted.current) {
            setLastAdded(ids);
            setSelected([]);
            setFailedSubmit(false);
            if (isSingle) onAddedSingle?.();
          }
        } catch (cause) {
          if (mounted.current) setFailedSubmit(true);
          throw cause;
        } finally {
          busy.current = false;
          if (mounted.current) setSubmitted(false);
        }
      });
    },
    [locked, training, run, onAddMany, onAddedSingle],
  );
  const handleExerciseAction = useCallback(
    (exercise: Exercise) => {
      if (multiple) {
        if (selected.length >= 100 && !selected.includes(exercise.id)) return;
        setSelected((ids) =>
          ids.includes(exercise.id)
            ? ids.filter((id) => id !== exercise.id)
            : [...ids, exercise.id],
        );
        setFailedSubmit(false);
      } else {
        submit([exercise.id], true);
      }
    },
    [multiple, selected, submit],
  );
  const runWgerSearch = async () => {
    const term = filters.search.trim();
    if (term.length < 2 || wgerLoading) return;
    setWgerLoading(true);
    setWgerSearchedTerm(term);
    try {
      const outcome = await searchWgerExercises(term, { locale });
      if (!mounted.current) return;
      setWgerStatus(outcome.status);
      setWgerResults(outcome.items);
    } finally {
      if (mounted.current) setWgerLoading(false);
    }
  };
  const importWgerExercise = (item: WgerExerciseResult) => {
    if (busy.current || locked) return;
    setSubmitted(true);
    void run(async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        await training.createExercise(item.definition);
        if (mounted.current) {
          setWgerImportedIds((prev) =>
            prev.includes(item.wgerId) ? prev : [...prev, item.wgerId],
          );
        }
      } finally {
        busy.current = false;
        if (mounted.current) setSubmitted(false);
      }
    });
  };

  const renderExerciseRow = (exercise: Exercise) => {
    const isFavorite = state.favorites.includes(exercise.id);
    const isPicked = (multiple ? selected : lastAdded).includes(exercise.id);
    const actionDisabled =
      locked ||
      (multiple && selected.length >= 100 && !selected.includes(exercise.id));
    const uri = thumbnails[exercise.id] ?? null;
    const failedUri = failedThumbnails[exercise.id];
    const imageFailed = Boolean(uri && failedUri === uri);
    return (
      <View
        key={exercise.id}
        style={{
          paddingVertical: 8,
          gap: 5,
          borderBottomWidth: 1,
          borderColor: c.border,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={exercise.name}
            accessibilityState={{ disabled: actionDisabled }}
            disabled={actionDisabled}
            onPress={() => handleExerciseAction(exercise)}
            style={({ pressed }) => ({
              flex: 1,
              minWidth: 0,
              minHeight: 44,
              justifyContent: 'center',
              gap: 3,
              paddingRight: 4,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <AppText
              numberOfLines={2}
              style={{ fontWeight: '600', color: c.text, fontSize: 15 }}
            >
              {exercise.name}
            </AppText>
            <AppText numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>
              {taxonomyLabel(muscles, exercise.primaryMuscle, locale)} ·{' '}
              {taxonomyLabel(equipment, exercise.equipment, locale)}
            </AppText>
          </Pressable>
          <CircleAction
            icon="star"
            primary={isFavorite}
            selected={isFavorite}
            label={`${t(isFavorite ? 'removeExerciseFavorite' : 'addExerciseFavorite')} · ${exercise.name}`}
            disabled={locked || !query.data || query.isError}
            onPress={() => {
              const enabled = !isFavorite;
              void run(() =>
                training.library.setFavorite(exercise.id, enabled),
              );
            }}
          />
          <ExerciseDetailsButton
            compact
            exercise={exercise}
            disabled={locked}
            onOpen={onOpenDetails}
          />
          <CircleAction
            icon={isPicked ? 'check' : 'plus'}
            primary={isPicked}
            label={`${t(multiple ? 'selectExercise' : 'addExercise')} · ${exercise.name}`}
            selected={multiple ? selected.includes(exercise.id) : undefined}
            disabled={actionDisabled}
            onPress={() => handleExerciseAction(exercise)}
          />
        </View>
        {lastAdded.includes(exercise.id) && (
          <AppText
            accessibilityLiveRegion="polite"
            style={{ color: c.accent, fontSize: 13 }}
          >
            {locale === 'fr' ? 'Exercice ajouté' : 'Exercise added'}
          </AppText>
        )}
        {uri && !imageFailed ? (
          <Image
            source={{ uri }}
            style={{ width: 72, height: 72, borderRadius: 8 }}
            resizeMode="cover"
            accessibilityLabel={`${t('exerciseThumbnail')} · ${exercise.name}`}
            onError={() =>
              setFailedThumbnails((prev) => ({ ...prev, [exercise.id]: uri }))
            }
          />
        ) : thumbnailsQuery.isError || imageFailed ? (
          <>
            <Label muted>{t('thumbnailUnavailable')}</Label>
            <Button
              title={`${t('retryThumbnail')} · ${exercise.name}`}
              secondary
              onPress={() => {
                setFailedThumbnails((prev) => {
                  const next = { ...prev };
                  delete next[exercise.id];
                  return next;
                });
                void thumbnailsQuery.refetch();
              }}
            />
          </>
        ) : null}
      </View>
    );
  };

  const FlatListComponent = 'FlatList' in RN ? RN.FlatList : undefined;

  return (
    <>
      <Label>{t('library')}</Label>
      {query.isPending && <Label muted>{t('loading')}</Label>}
      <Field
        testID="exercise-search"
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
              setWgerStatus(null);
              setWgerResults([]);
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
          setFailedSubmit(false);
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
              onPress={() => {
                setSelected((ids) => ids.filter((value) => value !== id));
                setFailedSubmit(false);
              }}
            />
          ))}
          <Button
            title={t('clearExerciseSelection')}
            secondary
            disabled={locked || !selected.length}
            onPress={() => {
              setSelected([]);
              setFailedSubmit(false);
            }}
          />
          <Button
            title={`${t('addSelectedExercises')} · ${selected.length}`}
            disabled={locked || !selected.length}
            onPress={() => submit([...selected], false)}
          />
        </Card>
      )}
      {(submitted || failedSubmit) && (
        <Label>{pending ? t('saving') : t('exerciseSelectionRetry')}</Label>
      )}
      <Label muted>{`${t('exerciseResults')} · ${results.length}`}</Label>
      {!results.length ? (
        <Label muted>
          {t(exercises.length ? 'noMatchingExercises' : 'noExercises')}
        </Label>
      ) : FlatListComponent ? (
        <FlatListComponent
          data={visibleExercises}
          keyExtractor={(item: Exercise) => item.id}
          renderItem={({ item }: { item: Exercise }) => renderExerciseRow(item)}
          scrollEnabled={false}
          removeClippedSubviews={false}
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={5}
        />
      ) : (
        visibleExercises.map((exercise) => renderExerciseRow(exercise))
      )}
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
      {filters.search.trim().length >= 2 && (
        <Card>
          <Label>{t('wgerResultsTitle')}</Label>
          <Button
            title={wgerLoading ? t('wgerSearching') : t('wgerSearchButton')}
            secondary
            disabled={locked || wgerLoading}
            onPress={() => {
              void runWgerSearch();
            }}
          />
          {wgerStatus === 'offline' && <Label muted>{t('wgerOffline')}</Label>}
          {wgerStatus === 'timeout' && <Label muted>{t('wgerTimeout')}</Label>}
          {wgerStatus === 'error' && <Label muted>{t('wgerError')}</Label>}
          {wgerStatus === 'ok' && wgerResults.length === 0 && (
            <Label muted>{t('wgerNoResults')}</Label>
          )}
          {wgerResults.map((item) => {
            const alreadyLocal =
              wgerImportedIds.includes(item.wgerId) ||
              localNormalizedNames.has(normalizeExerciseSearch(item.name));
            return (
              <View
                key={`${item.wgerId}-${item.name}`}
                style={{
                  paddingVertical: 6,
                  borderTopWidth: 1,
                  borderColor: c.border,
                  gap: 4,
                }}
              >
                <AppText
                  style={{ fontWeight: '600', color: c.text, fontSize: 15 }}
                >
                  {item.name}
                </AppText>
                <AppText style={{ color: c.muted, fontSize: 13 }}>
                  {taxonomyLabel(
                    muscles,
                    item.definition.primaryMuscle,
                    locale,
                  )}{' '}
                  ·{' '}
                  {taxonomyLabel(equipment, item.definition.equipment, locale)}
                </AppText>
                {alreadyLocal ? (
                  <Label muted>
                    {wgerImportedIds.includes(item.wgerId)
                      ? t('wgerImported')
                      : t('wgerAlreadyInLibrary')}
                  </Label>
                ) : (
                  <Button
                    title={`${t('wgerImport')} · ${item.name}`}
                    secondary
                    disabled={locked}
                    onPress={() => importWgerExercise(item)}
                  />
                )}
              </View>
            );
          })}
        </Card>
      )}
    </>
  );
}
