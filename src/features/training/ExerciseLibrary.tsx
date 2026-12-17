import { TaxonomyPicker } from './TaxonomyPicker';
import { muscles, equipment, taxonomyLabel, taxonomyValue } from './taxonomy';
import { usePreferences } from '../../store/preferences';
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as RN from 'react-native';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Icon } from '../../components/Icon';
import { ExercisePhoto } from './ExercisePhoto';
import { ExerciseToolbar } from './ExerciseToolbar';
import { AppText } from '../../components/AppText';
import { radius } from '../../theme/radius';
import { iconTile } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import { exerciseTypes, type Exercise } from '../../types/entities';
import type { TrainingService } from '../../services/training';
import { ExerciseDetails } from './ExerciseDetails';
import {
  emptyExerciseFilters,
  buildExerciseIndex,
  matchExerciseIndex,
  exerciseDisplayName,
  normalizeExerciseSearch,
  type ExerciseFilters,
} from './exerciseSearch';
import {
  searchWgerExercises,
  type WgerExerciseResult,
  type WgerSearchStatus,
} from './wgerProvider';

import type { MachineModel } from '../../data/machineModels';

export type ExerciseLibraryProps = {
  exercises: Exercise[];
  training: TrainingService;
  onAddMany(ids: string[], requestId: string): Promise<unknown>;
  onAddedSingle?(): void;
  onAddedMultiple?(): void;
  onCreate?(): void;
  inModal?: boolean;
  allowMultiple?: boolean;
  run(action: () => Promise<unknown>, key?: string): Promise<boolean>;
  pending: boolean;
  filters?: ExerciseFilters;
  onFiltersChange?(next: ExerciseFilters): void;
  availableEquipment?: readonly string[];
};

const exerciseKeyExtractor = (item: Exercise) => item.id;

type ExerciseRowProps = {
  exercise: Exercise;
  index: number;
  locale: 'fr' | 'en';
  favorite: boolean;
  isPicked: boolean;
  wasLastAdded: boolean;
  selectedPosition: number | undefined;
  multiple: boolean;
  actionDisabled: boolean;
  favoriteDisabled: boolean;
  uri: string | undefined;
  imageFailed: boolean;
  thumbnailError: boolean;
  model: MachineModel | undefined;
  machineBrandFilter: string | undefined;
  onOpenDetails: (exercise: Exercise) => void;
  onAction: (exercise: Exercise) => void;
  onToggleFavorite: (exerciseId: string, nextFavorite: boolean) => void;
  onThumbnailError: (exerciseId: string, uri: string) => void;
  onRetryThumbnail: (exerciseId: string) => void;
};

const ExerciseRow = memo(function ExerciseRow({
  exercise,
  index,
  locale,
  favorite,
  isPicked,
  wasLastAdded,
  selectedPosition,
  multiple,
  actionDisabled,
  favoriteDisabled,
  uri,
  imageFailed,
  thumbnailError,
  model,
  machineBrandFilter,
  onOpenDetails,
  onAction,
  onToggleFavorite,
  onThumbnailError,
  onRetryThumbnail,
}: ExerciseRowProps) {
  const t = useTranslation();
  const c = useTheme();
  const name = exerciseDisplayName(exercise, locale);
  const actionLabel =
    t(multiple ? 'selectExercise' : 'addExercise') + ' · ' + name;
  const handlePhotoError = useCallback(() => {
    if (uri) onThumbnailError(exercise.id, uri);
  }, [exercise.id, onThumbnailError, uri]);
  return (
    <View>
      <View style={[s.row, { borderColor: c.border }]}>
        <Pressable
          testID={'exercise-view-' + index}
          accessibilityRole="button"
          accessibilityLabel={
            multiple ? name : t('exerciseDetails') + ' · ' + name
          }
          accessibilityHint={
            model ? model.brand + ' · ' + model.model : undefined
          }
          accessibilityState={{
            disabled: actionDisabled,
            selected: multiple ? isPicked : undefined,
          }}
          disabled={actionDisabled}
          onPress={() => {
            if (multiple) return onAction(exercise);
            if ('Keyboard' in RN) RN.Keyboard.dismiss();
            onOpenDetails(exercise);
          }}
          style={({ pressed }) => [s.main, { opacity: pressed ? 0.7 : 1 }]}
        >
          <ExercisePhoto
            exercise={exercise}
            size={57}
            label={t('exerciseThumbnail') + ' · ' + name}
            uri={imageFailed ? undefined : uri}
            onError={handlePhotoError}
          />
          <View style={s.body}>
            <AppText numberOfLines={3} style={[s.name, { color: c.text }]}>
              {name}
            </AppText>
            {model && (
              <AppText style={[s.meta, { fontWeight: '600', color: c.accent }]}>
                {machineBrandFilter === model.brand
                  ? model.model
                  : model.brand + ' · ' + model.model}
              </AppText>
            )}
            <AppText numberOfLines={2} style={[s.meta, { color: c.muted }]}>
              {taxonomyLabel(muscles, exercise.primaryMuscle, locale)} ·{' '}
              {taxonomyLabel(equipment, exercise.equipment, locale)}
            </AppText>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            t(favorite ? 'removeExerciseFavorite' : 'addExerciseFavorite') +
            ' · ' +
            name
          }
          disabled={favoriteDisabled}
          accessibilityState={{ selected: favorite }}
          onPress={() => onToggleFavorite(exercise.id, !favorite)}
          style={({ pressed }) => [s.favorite, { opacity: pressed ? 0.55 : 1 }]}
        >
          <Icon
            name="star"
            size={19}
            color={favorite ? c.accent : c.muted}
            filled={favorite}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          accessibilityState={{
            disabled: actionDisabled,
            selected: multiple ? isPicked : undefined,
          }}
          disabled={actionDisabled}
          onPress={() => onAction(exercise)}
          style={({ pressed }) => [
            s.add,
            { opacity: actionDisabled ? 0.45 : pressed ? 0.6 : 1 },
          ]}
        >
          <View
            style={[
              iconTile(c, 36),
              isPicked && {
                backgroundColor: c.primary,
                borderColor: c.primary,
              },
            ]}
          >
            {isPicked && multiple && selectedPosition !== undefined ? (
              <AppText style={[s.number, { color: c.onPrimary }]}>
                {selectedPosition + 1}
              </AppText>
            ) : (
              <Icon
                name={isPicked ? 'check' : 'plus'}
                size={20}
                color={isPicked ? c.onPrimary : c.accent}
              />
            )}
          </View>
        </Pressable>
      </View>
      {wasLastAdded && (
        <AppText
          accessibilityLiveRegion="polite"
          style={{ color: c.accent, fontSize: 13 }}
        >
          {locale === 'fr' ? 'Exercice ajouté' : 'Exercise added'}
        </AppText>
      )}
      {exercise.source !== 'GYMTRACK' && (imageFailed || thumbnailError) && (
        <>
          <Label muted>{t('thumbnailUnavailable')}</Label>
          <Button
            title={`${t('retryThumbnail')} · ${exercise.name}`}
            secondary
            onPress={() => onRetryThumbnail(exercise.id)}
          />
        </>
      )}
    </View>
  );
});

export function ExerciseLibrary({
  exercises,
  training,
  onAddMany,
  onAddedSingle,
  onAddedMultiple,
  run,
  pending,
  inModal = false,
  allowMultiple = true,
  onCreate,
  filters: controlledFilters,
  onFiltersChange,
  availableEquipment: availableEquipmentProp,
}: ExerciseLibraryProps) {
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const c = useTheme();
  const { exerciseMedia, authSync } = useServices();
  const [internalFilters, setInternalFilters] = useState(emptyExerciseFilters);
  const [myEquipmentOnly, setMyEquipmentOnly] = useState(false);
  const filters = controlledFilters ?? internalFilters;
  const setFilters = (
    updater: ExerciseFilters | ((prev: ExerciseFilters) => ExerciseFilters),
  ) => {
    const next = typeof updater === 'function' ? updater(filters) : updater;
    if (onFiltersChange) onFiltersChange(next);
    else setInternalFilters(next);
  };
  const [details, setDetails] = useState<Exercise | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  const [multipleState, setMultiple] = useState(false);
  const multiple = allowMultiple && multipleState;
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
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const query = useQuery({
    queryKey: ['exerciseLibrary', training.library.ownerId],
    queryFn: () => training.library.state(),
  });
  const profileQuery = useQuery({
    queryKey: ['userProfile', authSync?.ownerId ?? training.library.ownerId],
    enabled:
      availableEquipmentProp === undefined &&
      typeof authSync?.getUserProfile === 'function',
    queryFn: () => authSync.getUserProfile(),
  });
  const userEquipmentIds = useMemo(() => {
    const raw =
      availableEquipmentProp ?? profileQuery.data?.availableEquipment ?? [];
    return [
      ...new Set(
        raw
          .map((item) => taxonomyValue(equipment, item))
          .filter((id) => id.length > 0),
      ),
    ];
  }, [availableEquipmentProp, profileQuery.data?.availableEquipment]);
  const userEquipmentSet = useMemo(
    () => new Set(userEquipmentIds),
    [userEquipmentIds],
  );
  const locked = pending || submitted;
  const state = useMemo(
    () => query.data ?? { favorites: [], recent: {} },
    [query.data],
  );
  const index = useMemo(
    () => buildExerciseIndex(exercises, locale),
    [exercises, locale],
  );
  const deferredSearch = useDeferredValue(filters.search);
  const deferredFilters = useMemo(
    () =>
      deferredSearch === filters.search
        ? filters
        : { ...filters, search: deferredSearch },
    [deferredSearch, filters],
  );
  const matches = useMemo(() => {
    const base = matchExerciseIndex(index, deferredFilters, state);
    if (!myEquipmentOnly || userEquipmentSet.size === 0) return base;
    return base.filter((item) =>
      userEquipmentSet.has(taxonomyValue(equipment, item.exercise.equipment)),
    );
  }, [index, deferredFilters, state, myEquipmentOnly, userEquipmentSet]);
  const results = useMemo(() => matches.map((m) => m.exercise), [matches]);
  const lastPage = Math.max(0, Math.ceil(results.length / 30) - 1);
  const visiblePage = Math.min(page, lastPage);
  const visibleExercises = useMemo(
    () => results.slice(0, (visiblePage + 1) * 30),
    [results, visiblePage],
  );
  // The Cime catalogue always uses the thumbnail from its 3D demo.
  const personalIds = useMemo(
    () => exercises.filter((e) => e.source !== 'GYMTRACK').map((e) => e.id),
    [exercises],
  );
  const thumbnailsQuery = useQuery({
    queryKey: ['exerciseMediaBatch', training.library.ownerId, personalIds],
    enabled: personalIds.length > 0,
    queryFn: async (): Promise<Record<string, string | null>> => {
      const idsWithImages: string[] = [];
      // Keep SQLite parameter lists bounded even for large personal libraries.
      for (let i = 0; i < personalIds.length; i += 400)
        idsWithImages.push(
          ...(await training.exerciseIdsWithImages(
            personalIds.slice(i, i + 400),
          )),
        );
      if (!idsWithImages.length) return {};
      if (typeof exerciseMedia.listFirstImagesByParent === 'function') {
        const batched =
          await exerciseMedia.listFirstImagesByParent(idsWithImages);
        return Object.fromEntries(
          idsWithImages.map((id) => [id, batched[id] ?? null]),
        );
      }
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
  const thumbnails = useMemo(
    () => thumbnailsQuery.data ?? {},
    [thumbnailsQuery.data],
  );
  const favoriteSet = useMemo(
    () => new Set(state.favorites),
    [state.favorites],
  );
  const selectedIndexMap = useMemo(
    () => new Map(selected.map((id, idx) => [id, idx])),
    [selected],
  );
  const lastAddedSet = useMemo(() => new Set(lastAdded), [lastAdded]);
  const exercisesById = useMemo(
    () => new Map(exercises.map((e) => [e.id, e])),
    [exercises],
  );
  const matchModelById = useMemo(() => {
    const map = new Map<string, MachineModel>();
    for (const match of matches) {
      if (match.model) map.set(match.exercise.id, match.model);
    }
    return map;
  }, [matches]);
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
            else onAddedMultiple?.();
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
    [locked, training, run, onAddMany, onAddedSingle, onAddedMultiple],
  );
  const handleExerciseAction = useCallback(
    (exercise: Exercise) => {
      if (multiple) {
        setSelected((ids) => {
          if (ids.includes(exercise.id)) {
            return ids.filter((id) => id !== exercise.id);
          }
          if (ids.length >= 100) return ids;
          return [...ids, exercise.id];
        });
        setFailedSubmit(false);
      } else {
        submit([exercise.id], true);
      }
    },
    [multiple, submit],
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

  const FlatListComponent = 'FlatList' in RN ? RN.FlatList : undefined;
  const listRef = useRef<RN.FlatList<Exercise>>(null);
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [filters]);

  const detail = details && (
    <ExerciseDetails
      exercise={details}
      machine={matches.find((m) => m.exercise.id === details.id)?.model}
      inline
      onClose={() => setDetails(null)}
      onAdd={() => {
        handleExerciseAction(details);
        setDetails(null);
      }}
      disabled={locked}
    />
  );

  const handleOpenDetails = useCallback((exercise: Exercise) => {
    setDetails(exercise);
  }, []);
  const handleToggleFavorite = useCallback(
    (exerciseId: string, nextFavorite: boolean) => {
      void run(() => training.library.setFavorite(exerciseId, nextFavorite));
    },
    [run, training],
  );
  const handleThumbnailError = useCallback(
    (exerciseId: string, uri: string) => {
      setFailedThumbnails((prev) =>
        prev[exerciseId] === uri ? prev : { ...prev, [exerciseId]: uri },
      );
    },
    [],
  );
  const refetchThumbnails = thumbnailsQuery.refetch;
  const handleRetryThumbnail = useCallback(
    (exerciseId: string) => {
      setFailedThumbnails((prev) => {
        const next = { ...prev };
        delete next[exerciseId];
        return next;
      });
      void refetchThumbnails();
    },
    [refetchThumbnails],
  );
  const favoriteDisabled = locked || !query.data || query.isError;
  const atSelectionLimit = multiple && selected.length >= 100;
  const renderExerciseRow = useCallback(
    (exercise: Exercise, idx: number) => {
      const favorite = favoriteSet.has(exercise.id);
      const selectedPosition = selectedIndexMap.get(exercise.id);
      const wasLastAdded = lastAddedSet.has(exercise.id);
      const isPicked = multiple ? selectedPosition !== undefined : wasLastAdded;
      const actionDisabled = locked || (atSelectionLimit && !isPicked);
      const uri = thumbnails[exercise.id] ?? undefined;
      const imageFailed = Boolean(uri && failedThumbnails[exercise.id] === uri);
      const model = matchModelById.get(exercise.id);
      return (
        <ExerciseRow
          key={exercise.id}
          exercise={exercise}
          index={idx}
          locale={locale}
          favorite={favorite}
          isPicked={isPicked}
          wasLastAdded={wasLastAdded}
          selectedPosition={selectedPosition}
          multiple={multiple}
          actionDisabled={actionDisabled}
          favoriteDisabled={favoriteDisabled}
          uri={uri}
          imageFailed={imageFailed}
          thumbnailError={thumbnailsQuery.isError}
          model={model}
          machineBrandFilter={filters.machineBrand}
          onOpenDetails={handleOpenDetails}
          onAction={handleExerciseAction}
          onToggleFavorite={handleToggleFavorite}
          onThumbnailError={handleThumbnailError}
          onRetryThumbnail={handleRetryThumbnail}
        />
      );
    },
    [
      atSelectionLimit,
      failedThumbnails,
      favoriteDisabled,
      favoriteSet,
      filters.machineBrand,
      handleExerciseAction,
      handleOpenDetails,
      handleRetryThumbnail,
      handleThumbnailError,
      handleToggleFavorite,
      lastAddedSet,
      locale,
      locked,
      matchModelById,
      multiple,
      selectedIndexMap,
      thumbnails,
      thumbnailsQuery.isError,
    ],
  );
  const renderFlatListItem = useCallback(
    ({ item, index: idx }: { item: Exercise; index: number }) =>
      renderExerciseRow(item, idx),
    [renderExerciseRow],
  );
  if (detail && !inModal) return detail;
  const onlineResults = filters.search.trim().length >= 2 && (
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
            <AppText style={{ fontWeight: '600', color: c.text, fontSize: 15 }}>
              {item.name}
            </AppText>
            <AppText style={{ color: c.muted, fontSize: 13 }}>
              {taxonomyLabel(muscles, item.definition.primaryMuscle, locale)} ·{' '}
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
  );
  const more = visiblePage < lastPage;
  const next = () => setPage(visiblePage + 1);
  const footer = (
    <View style={s.finish}>
      {more ? (
        <Button secondary title={t('nextExercisePage')} onPress={next} />
      ) : (
        onlineResults
      )}
    </View>
  );
  // Keep the list mounted under the inline detail so returning from a demo
  // preserves both the scroll offset and the accumulated pages.
  const library = (
    <View
      style={[s.content, inModal && s.stretch, details && s.hidden]}
      pointerEvents={details ? 'none' : 'auto'}
      accessibilityElementsHidden={!!details}
      importantForAccessibility={details ? 'no-hide-descendants' : 'auto'}
    >
      <ExerciseToolbar
        filters={filters}
        filter={filter}
        expanded={expanded}
        toggleFilters={() => setExpanded(!expanded)}
        multiple={multiple}
        allowMultiple={allowMultiple}
        toggleMultiple={() => {
          if (!allowMultiple) return;
          setMultiple(!multipleState);
          setSelected([]);
          setFailedSubmit(false);
        }}
        count={results.length}
        disabled={locked}
        unavailable={!query.data || query.isError}
        onCreate={onCreate}
      />
      {userEquipmentIds.length > 0 && (
        <View style={s.equipmentBar}>
          <Pressable
            testID="exercise-filter-my-equipment"
            accessibilityRole="button"
            accessibilityLabel={
              locale === 'fr' ? 'Mon matériel' : 'My equipment'
            }
            accessibilityState={{
              selected: myEquipmentOnly,
              disabled: locked,
            }}
            disabled={locked}
            onPress={() => {
              setMyEquipmentOnly((prev) => !prev);
              setPage(0);
            }}
            style={({ pressed }) => [
              s.equipmentChip,
              {
                backgroundColor: myEquipmentOnly ? c.primary : c.soft,
                opacity: locked ? 0.45 : pressed ? 0.72 : 1,
              },
            ]}
          >
            <Icon
              name="dumbbell"
              size={15}
              color={myEquipmentOnly ? c.onPrimary : c.accent}
            />
            <AppText
              style={[
                s.equipmentChipLabel,
                { color: myEquipmentOnly ? c.onPrimary : c.text },
              ]}
            >
              {locale === 'fr' ? 'Mon matériel' : 'My equipment'} (
              {userEquipmentIds.length})
            </AppText>
          </Pressable>
        </View>
      )}
      {expanded && (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={[s.panel, { backgroundColor: c.background }]}
          contentContainerStyle={s.panelBody}
        >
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
              setExpanded(false);
              setFilters(emptyExerciseFilters);
              setMyEquipmentOnly(false);
              setPage(0);
              setWgerStatus(null);
              setWgerResults([]);
            }}
          />

          <Button
            title={locale === 'fr' ? 'Afficher les résultats' : 'Show results'}
            onPress={() => setExpanded(false)}
          />
        </ScrollView>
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

      {(submitted || failedSubmit) && (
        <Label>{pending ? t('saving') : t('exerciseSelectionRetry')}</Label>
      )}
      {!results.length ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={s.finish}
        >
          <Label muted>
            {t(exercises.length ? 'noMatchingExercises' : 'noExercises')}
          </Label>
          {onlineResults}
        </ScrollView>
      ) : FlatListComponent ? (
        <FlatListComponent
          ref={listRef}
          data={visibleExercises}
          keyExtractor={exerciseKeyExtractor}
          renderItem={renderFlatListItem}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={
            'Platform' in RN && RN.Platform?.OS === 'android'
          }
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          scrollEnabled={inModal}
          showsVerticalScrollIndicator={false}
          onEndReached={inModal && more ? next : undefined}
          onEndReachedThreshold={0.65}
          ListFooterComponent={footer}
          style={inModal ? s.stretch : undefined}
        />
      ) : (
        <>
          {visibleExercises.map(renderExerciseRow)}
          {footer}
        </>
      )}
      {multiple && (
        <View style={[s.selection, { borderTopColor: c.border }]}>
          <View style={s.tools}>
            <ScrollView
              horizontal
              keyboardShouldPersistTaps="handled"
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.picks}
            >
              {!selected.length && (
                <Label muted>{t('selectedExercises')} · 0/100</Label>
              )}
              {selected.map((id, index) => {
                const ex = exercisesById.get(id);
                const name = ex ? exerciseDisplayName(ex, locale) : id;
                return (
                  <Pressable
                    key={id}
                    accessibilityRole="button"
                    accessibilityLabel={[
                      t('deselectExercise'),
                      index + 1,
                      name,
                    ].join(' · ')}
                    disabled={locked}
                    onPress={() => {
                      setSelected((ids) => ids.filter((value) => value !== id));
                      setFailedSubmit(false);
                    }}
                    style={[s.pick, { backgroundColor: c.soft }]}
                  >
                    <AppText style={[s.meta, { color: c.text }]}>
                      {index + 1} · {name}
                    </AppText>
                    <Icon name="x" size={15} color={c.muted} />
                  </Pressable>
                );
              })}
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('clearExerciseSelection')}
              disabled={locked || !selected.length}
              style={s.clear}
              onPress={() => {
                setSelected([]);
                setFailedSubmit(false);
              }}
            >
              <AppText style={[s.meta, { color: c.accent }]}>
                {locale === 'fr' ? 'Vider' : 'Clear'}
              </AppText>
            </Pressable>
          </View>
          <Button
            title={t('addSelectedExercises') + ' · ' + selected.length}
            disabled={locked || !selected.length}
            onPress={() => submit([...selected], false)}
          />
        </View>
      )}
    </View>
  );
  if (!inModal) return library;
  return (
    <View style={s.stretch}>
      {library}
      {detail && (
        <ScrollView
          style={s.overlay}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={s.detail}
        >
          {detail}
        </ScrollView>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  hidden: { opacity: 0 },
  overlay: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 },
  content: { gap: 8 },
  stretch: { flex: 1 },
  detail: { paddingBottom: 26 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  body: { flex: 1, gap: 5 },
  name: {
    fontWeight: '700',
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.32,
  },
  meta: { fontWeight: '500', fontSize: 12, lineHeight: 16 },
  favorite: {
    width: 40,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  add: {
    width: 42,
    minHeight: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  number: { fontSize: 14, fontWeight: '800' },
  panel: { maxHeight: 224, flexShrink: 1, borderRadius: radius.md },
  panelBody: { gap: 9, padding: 12 },
  finish: { gap: 10, paddingBottom: 16 },
  selection: { paddingBottom: 10, gap: 6, borderTopWidth: 1 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  picks: { gap: 7, alignItems: 'center' },
  pick: {
    minHeight: 36,
    borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 6,
  },
  clear: { minHeight: 42, justifyContent: 'center' },
  equipmentBar: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  equipmentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.md,
    paddingHorizontal: 13,
    minHeight: 36,
  },
  equipmentChipLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
});
