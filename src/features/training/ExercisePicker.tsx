import { TaxonomyPicker } from './TaxonomyPicker';
import { parseExerciseAliases } from './aliases';
import {
  muscles,
  equipment as equipmentOptions,
  taxonomyValue,
  taxonomyLabel,
} from './taxonomy';
import { usePreferences } from '../../store/preferences';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { exerciseTypes, type Exercise } from '../../types/entities';
import { parseSecondaryMuscles } from './muscles';
import { ExerciseDetails } from './ExerciseDetails';
import { ExerciseLibrary, type ExerciseLibraryProps } from './ExerciseLibrary';
import { emptyExerciseFilters, type ExerciseFilters } from './exerciseSearch';

export function ExercisePicker(props: ExerciseLibraryProps) {
  const { training, run, pending, inModal = false } = props;
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const [createOpen, setCreateOpen] = useState(false);
  const [filters, setFilters] = useState<ExerciseFilters>(emptyExerciseFilters);
  const [name, setName] = useState('');
  const [aliases, setAliases] = useState('');
  const parsedAliases = parseExerciseAliases(aliases, name);
  const [muscle, setMuscle] = useState('');
  const [secondary, setSecondary] = useState('');
  const parsedSecondary = parseSecondaryMuscles(secondary, muscle);
  const [equipment, setEquipment] = useState('');
  const [rest, setRest] = useState('90');
  const [trackingType, setTrackingType] =
    useState<Exercise['trackingType']>('WEIGHT_REPS');
  const [instructions, setInstructions] = useState('');
  const [created, setCreated] = useState<Exercise | null>(null);
  const creating = useRef(false);
  const addingCreated = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [submitted, setSubmitted] = useState(false);
  const requestId = useRef<string | null>(null);
  const locked = pending || submitted;
  const activeDetails = created;
  const closeDetails = () => {
    setCreated(null);
  };
  const addCreatedExercise = () => {
    if (!activeDetails || addingCreated.current || locked) return;
    addingCreated.current = true;
    const exerciseId = activeDetails.id;
    const addRequestId = training.newExerciseId();
    void run(async () => {
      try {
        await props.onAddMany([exerciseId], addRequestId);
        if (mounted.current) {
          setCreated(null);
          setCreateOpen(false);
          props.onAddedSingle?.();
        }
      } finally {
        addingCreated.current = false;
      }
    }, `add-created-${exerciseId}`);
  };
  if (inModal && activeDetails) {
    return (
      <ScrollView
        testID="exercise-picker-modal-content"
        contentContainerStyle={{ paddingBottom: 22, gap: 10 }}
        keyboardShouldPersistTaps="handled"
      >
        <ExerciseDetails
          inline
          exercise={activeDetails}
          onClose={closeDetails}
        />
        <Button
          testID="add-created-exercise"
          title={t('addCreatedExercise')}
          disabled={locked}
          onPress={addCreatedExercise}
        />
      </ScrollView>
    );
  }
  const content = (
    <>
      {!createOpen ? (
        <ExerciseLibrary
          {...props}
          onCreate={() => setCreateOpen(true)}
          filters={filters}
          onFiltersChange={setFilters}
        />
      ) : (
        <>
          <Button
            secondary
            title={t('library')}
            disabled={locked}
            onPress={() => setCreateOpen(false)}
          />
          <Label muted>{t('exerciseHelp')}</Label>
          <Field
            label={t('exerciseName')}
            editable={!locked}
            value={name}
            onChangeText={setName}
            maxLength={120}
          />
          <Field
            label={t('exerciseAliases')}
            value={aliases}
            editable={!locked}
            onChangeText={setAliases}
            multiline
            maxLength={2500}
          />
          <Label muted>{t('exerciseAliasesHelp')}</Label>
          {!parsedAliases.success && <Label>{t('validation')}</Label>}
          <Field
            label={t('muscle')}
            editable={!locked}
            value={muscle}
            onChangeText={setMuscle}
            maxLength={80}
          />
          <TaxonomyPicker
            title={t('choosePrimaryMuscle')}
            entries={muscles}
            selected={[muscle]}
            disabled={locked}
            onSelect={(id) => setMuscle(taxonomyLabel(muscles, id, locale))}
          />
          <Field
            label={t('equipment')}
            editable={!locked}
            value={equipment}
            onChangeText={setEquipment}
            maxLength={80}
          />
          <TaxonomyPicker
            title={t('chooseEquipment')}
            entries={equipmentOptions}
            selected={[equipment]}
            disabled={locked}
            onSelect={(id) =>
              setEquipment(taxonomyLabel(equipmentOptions, id, locale))
            }
          />
          <Field
            label={t('secondaryMuscles')}
            editable={!locked}
            value={secondary}
            onChangeText={setSecondary}
            multiline
            maxLength={1000}
          />
          <TaxonomyPicker
            title={t('chooseSecondaryMuscles')}
            entries={muscles.filter(
              (entry) => entry.id !== taxonomyValue(muscles, muscle),
            )}
            selected={parsedSecondary.success ? parsedSecondary.data : []}
            disabled={locked || !parsedSecondary.success}
            onSelect={(id) => {
              if (!parsedSecondary.success) return;
              const next = parsedSecondary.data.includes(id)
                ? parsedSecondary.data.filter((value) => value !== id)
                : [...parsedSecondary.data, id];
              setSecondary(
                next
                  .map((value) => taxonomyLabel(muscles, value, locale))
                  .join(', '),
              );
            }}
          />
          <Label muted>{t('secondaryMusclesHelp')}</Label>
          {!parsedSecondary.success && <Label>{t('validation')}</Label>}
          <Field
            label={t('restSeconds')}
            editable={!locked}
            value={rest}
            onChangeText={setRest}
            keyboardType="number-pad"
            maxLength={4}
          />
          <Label>{t('exerciseTracking')}</Label>
          <Row>
            {exerciseTypes.map((type) => (
              <Button
                key={type}
                title={t(type)}
                selected={type === trackingType}
                secondary={type !== trackingType}
                disabled={locked}
                onPress={() => setTrackingType(type)}
              />
            ))}
          </Row>
          <Field
            label={t('exerciseInstructions')}
            value={instructions}
            onChangeText={setInstructions}
            editable={!locked}
            multiline
            maxLength={5000}
          />
          <Button
            title={t('createExercise')}
            disabled={
              locked ||
              !name.trim() ||
              !parsedAliases.success ||
              !muscle.trim() ||
              !parsedSecondary.success ||
              !equipment.trim() ||
              !/^\d+$/.test(rest) ||
              Number(rest) > 3600
            }
            onPress={() => {
              if (
                !parsedSecondary.success ||
                !parsedAliases.success ||
                creating.current
              )
                return;
              requestId.current ??= training.newExerciseId();
              const id = requestId.current;
              void run(async () => {
                if (creating.current) return;
                creating.current = true;
                if (mounted.current) setSubmitted(true);
                try {
                  const exercise = await training.createExercise(
                    {
                      name,
                      aliases: parsedAliases.data,
                      source: 'CUSTOM',
                      primaryMuscle: taxonomyValue(muscles, muscle),
                      secondaryMuscles: parsedSecondary.data,
                      equipment: taxonomyValue(equipmentOptions, equipment),
                      trackingType,
                      instructions,
                      defaultRestSeconds: Number(rest),
                    },
                    id,
                  );
                  if (mounted.current) {
                    setName('');
                    setAliases('');
                    setSecondary('');
                    setInstructions('');
                    requestId.current = null;
                    setCreated(exercise);
                  }
                } finally {
                  creating.current = false;
                  if (mounted.current) setSubmitted(false);
                }
              });
            }}
          />
        </>
      )}
      {!inModal && activeDetails && (
        <ExerciseDetails
          exercise={activeDetails}
          onClose={closeDetails}
          onAdd={addCreatedExercise}
          disabled={locked}
        />
      )}
    </>
  );
  if (inModal) {
    if (createOpen)
      return (
        <ScrollView
          testID="exercise-picker-modal-content"
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ gap: 10, paddingBottom: 24 }}
        >
          {content}
        </ScrollView>
      );
    return (
      <View testID="exercise-picker-modal-content" style={{ flex: 1 }}>
        {content}
      </View>
    );
  }
  return <Card>{content}</Card>;
}
