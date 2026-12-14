import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Label, Row } from '../../components/ui';
import { tSync } from '../../i18n/sync';
import { usePreferences } from '../../store/preferences';
import {
  diffConflictPayloads,
  type ResolveSyncConflictInput,
} from '../../sync/conflicts';
import type { SyncConflictRecord } from '../../types/authSync';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

export interface ConflictResolverProps {
  conflicts: readonly SyncConflictRecord[];
  onResolve: (input: ResolveSyncConflictInput) => void | Promise<void>;
  resolvingOperationId?: string | null;
  errorMessage?: string | null;
  locale?: 'fr' | 'en';
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ENTITY_TYPE_LABELS: Record<string, { fr: string; en: string }> = {
  workouts: { fr: 'Séance', en: 'Workout' },
  workout_exercises: { fr: 'Exercice de séance', en: 'Workout exercise' },
  workout_sets: { fr: 'Série', en: 'Workout set' },
  routines: { fr: 'Routine', en: 'Routine' },
  routine_folders: { fr: 'Dossier de routines', en: 'Routine folder' },
  routine_exercises: { fr: 'Exercice de routine', en: 'Routine exercise' },
  routine_sets: { fr: 'Série de routine', en: 'Routine set' },
  training_programs: { fr: 'Programme', en: 'Training program' },
  program_weeks: { fr: 'Semaine de programme', en: 'Program week' },
  program_days: { fr: 'Jour de programme', en: 'Program day' },
  exercises: { fr: 'Exercice', en: 'Exercise' },
  food_diary_entries: { fr: 'Entrée alimentaire', en: 'Food diary entry' },
  food_notes: { fr: 'Note alimentaire', en: 'Food note' },
  user_foods: { fr: 'Aliment personnalisé', en: 'Custom food' },
  meal_slots: { fr: 'Créneau repas', en: 'Meal slot' },
  nutrition_goals: { fr: 'Objectif nutritionnel', en: 'Nutrition goal' },
  recipes: { fr: 'Recette', en: 'Recipe' },
  recipe_ingredients: { fr: 'Ingrédient de recette', en: 'Recipe ingredient' },
  meal_plans: { fr: 'Plan de repas', en: 'Meal plan' },
  meal_plan_items: { fr: 'Repas planifié', en: 'Planned meal' },
  grocery_lists: { fr: 'Liste de courses', en: 'Grocery list' },
  grocery_list_items: { fr: 'Article de courses', en: 'Grocery item' },
  pantry_items: { fr: 'Garde-manger', en: 'Pantry item' },
  weight_entries: { fr: 'Pesée', en: 'Weigh-in' },
  measurement_entries: { fr: 'Mensuration', en: 'Body measurement' },
  measurement_types: { fr: 'Type de mesure', en: 'Measurement type' },
  water_logs: { fr: 'Hydratation', en: 'Water log' },
  water_prefs: { fr: 'Objectif d’hydratation', en: 'Water goal' },
  activity_entries: { fr: 'Activité', en: 'Activity' },
  step_entries: { fr: 'Pas', en: 'Steps' },
  fasting_plans: { fr: 'Protocole de jeûne', en: 'Fasting plan' },
  fasting_logs: { fr: 'Session de jeûne', en: 'Fasting session' },
  progress_photos: { fr: 'Photo de progression', en: 'Progress photo' },
  user_profiles: { fr: 'Profil', en: 'Profile' },
  medication_prefs: { fr: 'Préférences traitement', en: 'Medication settings' },
  medication_logs: { fr: 'Prise de traitement', en: 'Medication log' },
  side_effect_logs: { fr: 'Effet secondaire', en: 'Side effect log' },
  daily_completions: { fr: 'Validation journalière', en: 'Daily check-in' },
  diary_share_permissions: {
    fr: 'Autorisation de partage',
    en: 'Share permission',
  },
  share_links: { fr: 'Lien de partage', en: 'Share link' },
  consent_records: { fr: 'Consentement', en: 'Consent record' },
};

const FIELD_LABELS: Record<string, { fr: string; en: string }> = {
  title: { fr: 'Titre', en: 'Title' },
  name: { fr: 'Nom', en: 'Name' },
  label: { fr: 'Libellé', en: 'Label' },
  notes: { fr: 'Notes', en: 'Notes' },
  note: { fr: 'Note', en: 'Note' },
  status: { fr: 'Statut', en: 'Status' },
  privacy: { fr: 'Confidentialité', en: 'Privacy' },
  diaryDate: { fr: 'Date', en: 'Date' },
  startedAt: { fr: 'Début', en: 'Started at' },
  finishedAt: { fr: 'Fin', en: 'Finished at' },
  weightKg: { fr: 'Poids (kg)', en: 'Weight (kg)' },
  targetWeightKg: { fr: 'Poids cible (kg)', en: 'Target weight (kg)' },
  reps: { fr: 'Répétitions', en: 'Reps' },
  rpe: { fr: 'RPE', en: 'RPE' },
  amountMl: { fr: 'Quantité (ml)', en: 'Amount (ml)' },
  dailyGoalMl: { fr: 'Objectif quotidien (ml)', en: 'Daily goal (ml)' },
  steps: { fr: 'Pas', en: 'Steps' },
  durationMinutes: { fr: 'Durée (min)', en: 'Duration (min)' },
  distanceMeters: { fr: 'Distance (m)', en: 'Distance (m)' },
  caloriesEstimated: { fr: 'Calories estimées', en: 'Estimated calories' },
  targetCalories: { fr: 'Objectif calorique', en: 'Calorie goal' },
  proteinGrams: { fr: 'Protéines (g)', en: 'Protein (g)' },
  carbsGrams: { fr: 'Glucides (g)', en: 'Carbs (g)' },
  fatGrams: { fr: 'Lipides (g)', en: 'Fat (g)' },
  quantity: { fr: 'Quantité', en: 'Quantity' },
  unit: { fr: 'Unité', en: 'Unit' },
  servings: { fr: 'Portions', en: 'Servings' },
  meal: { fr: 'Repas', en: 'Meal' },
  nutrients: { fr: 'Valeurs nutritionnelles', en: 'Nutrition values' },
  foodSnapshot: { fr: 'Aliment', en: 'Food item' },
  displayName: { fr: 'Nom affiché', en: 'Display name' },
  username: { fr: 'Pseudo', en: 'Username' },
  bodyFatPercent: { fr: 'Masse grasse (%)', en: 'Body fat (%)' },
  valueCanonical: { fr: 'Mesure', en: 'Measurement' },
  doseAmount: { fr: 'Dose', en: 'Dose' },
  severity: { fr: 'Intensité', en: 'Severity' },
};

function humanizeIdentifier(raw: string): string {
  const spaced = raw
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim();
  if (!spaced) return raw;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

export function formatConflictEntityType(
  entityType: string,
  locale: 'fr' | 'en',
): string {
  const mapped = ENTITY_TYPE_LABELS[entityType];
  if (mapped) return mapped[locale];
  return humanizeIdentifier(entityType);
}

export function formatConflictFieldName(
  field: string,
  locale: 'fr' | 'en',
): string {
  const mapped = FIELD_LABELS[field];
  if (mapped) return mapped[locale];
  return humanizeIdentifier(field);
}

function resolveConflictTitle(conflict: SyncConflictRecord): string | null {
  const candidates = [conflict.localPayload, conflict.remotePayload];
  const preferredKeys = [
    'title',
    'name',
    'label',
    'displayName',
    'diaryDate',
    'meal',
  ];
  for (const payload of candidates) {
    if (!payload) continue;
    for (const key of preferredKeys) {
      const value = payload[key];
      if (
        typeof value === 'string' &&
        value.trim().length > 0 &&
        !UUID_PATTERN.test(value.trim())
      ) {
        return value.trim().slice(0, 60);
      }
    }
    const snapshot = payload.foodSnapshot;
    if (
      snapshot &&
      typeof snapshot === 'object' &&
      'name' in snapshot &&
      typeof (snapshot as { name?: unknown }).name === 'string'
    ) {
      const foodName = ((snapshot as { name: string }).name ?? '').trim();
      if (foodName) return foodName.slice(0, 60);
    }
  }
  return null;
}

export function formatConflictDiffValue(
  value: unknown,
  locale: 'fr' | 'en',
): string {
  if (value === null || value === undefined || value === '') {
    return tSync(locale, 'sync.conflicts.emptyValue');
  }
  if (typeof value === 'boolean') {
    return locale === 'fr' ? (value ? 'Oui' : 'Non') : value ? 'Yes' : 'No';
  }
  if (typeof value === 'number') {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(
      value,
    );
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (UUID_PATTERN.test(trimmed)) {
      return locale === 'fr' ? 'Référence liée' : 'Linked reference';
    }
    return trimmed;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return tSync(locale, 'sync.conflicts.emptyValue');
    const preview = value
      .slice(0, 4)
      .map((item) => formatConflictDiffValue(item, locale))
      .join(', ');
    return value.length > 4 ? `${preview} (+${value.length - 4})` : preview;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(
      ([, v]) => v !== null && v !== undefined && v !== '',
    );
    if (entries.length === 0) return tSync(locale, 'sync.conflicts.emptyValue');
    const summaryParts = entries.slice(0, 4).map(([k, v]) => {
      if (
        v &&
        typeof v === 'object' &&
        'value' in v &&
        typeof (v as { value?: unknown }).value === 'number'
      ) {
        const unit =
          'unit' in v && typeof (v as { unit?: unknown }).unit === 'string'
            ? ` ${(v as { unit: string }).unit}`
            : '';
        return `${formatConflictFieldName(k, locale)}: ${(v as { value: number }).value}${unit}`;
      }
      return `${formatConflictFieldName(k, locale)}: ${formatConflictDiffValue(v, locale)}`;
    });
    const suffix = entries.length > 4 ? ` (+${entries.length - 4})` : '';
    return `${summaryParts.join(' · ')}${suffix}`;
  }
  return String(value);
}

export function ConflictResolver({
  conflicts,
  onResolve,
  resolvingOperationId = null,
  errorMessage = null,
  locale: localeProp,
}: ConflictResolverProps) {
  const storeLocale = usePreferences((s) => s.locale);
  const locale = localeProp ?? storeLocale;
  const c = useTheme();

  const [mergingId, setMergingId] = useState<string | null>(null);
  const [fieldChoices, setFieldChoices] = useState<
    Record<string, 'local' | 'remote'>
  >({});

  const openMerge = (conflict: SyncConflictRecord) => {
    const diffs = diffConflictPayloads(
      conflict.localPayload,
      conflict.remotePayload,
    );
    const initial: Record<string, 'local' | 'remote'> = {};
    for (const diff of diffs) {
      initial[diff.field] = 'local';
    }
    setFieldChoices(initial);
    setMergingId(conflict.operationId);
  };

  const applyMerge = (conflict: SyncConflictRecord) => {
    if (!conflict.remotePayload) return;
    const merged: Record<string, unknown> = {
      ...conflict.localPayload,
      id: conflict.entityId,
      ownerId: conflict.ownerId,
      revision: conflict.remoteRevision + 1,
    };
    const diffs = diffConflictPayloads(
      conflict.localPayload,
      conflict.remotePayload,
    );
    for (const diff of diffs) {
      const choice = fieldChoices[diff.field] ?? 'local';
      if (choice === 'remote') {
        if (diff.remoteValue === undefined) {
          delete merged[diff.field];
        } else {
          merged[diff.field] = diff.remoteValue;
        }
      }
    }
    setMergingId(null);
    void onResolve({
      operationId: conflict.operationId,
      resolution: 'MERGED',
      mergedPayload: merged,
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Label large>{tSync(locale, 'sync.conflicts.title')}</Label>
        <Label muted>{tSync(locale, 'sync.conflicts.subtitle')}</Label>
      </View>

      {errorMessage ? (
        <Text style={[styles.errorText, { color: c.danger }]}>
          {errorMessage}
        </Text>
      ) : null}

      {conflicts.length === 0 ? (
        <Card>
          <Label muted>{tSync(locale, 'sync.conflicts.empty')}</Label>
        </Card>
      ) : (
        conflicts.map((conflict) => {
          const diffs = diffConflictPayloads(
            conflict.localPayload,
            conflict.remotePayload,
          );
          const isResolving = resolvingOperationId === conflict.operationId;
          const isMerging = mergingId === conflict.operationId;
          const hasRemote = conflict.remotePayload !== null;
          const entityTypeLabel = formatConflictEntityType(
            conflict.entityType,
            locale,
          );
          const itemTitle = resolveConflictTitle(conflict);
          const headingLabel = itemTitle
            ? `${entityTypeLabel} · ${itemTitle}`
            : entityTypeLabel;

          return (
            <Card key={conflict.operationId}>
              <View style={styles.conflictHeader}>
                <Label large>{headingLabel}</Label>
                <Label muted>
                  {tSync(locale, 'sync.conflicts.revisions', {
                    localRev: conflict.localRevision,
                    remoteRev: conflict.remoteRevision,
                  })}
                </Label>
              </View>

              {!hasRemote ? (
                <Label muted>
                  {tSync(locale, 'sync.conflicts.remoteUnavailable')}
                </Label>
              ) : diffs.length === 0 ? (
                <Label muted>
                  {tSync(locale, 'sync.conflicts.noFieldDiff')}
                </Label>
              ) : (
                <View style={styles.diffList}>
                  <Text style={[styles.diffSectionTitle, { color: c.muted }]}>
                    {tSync(locale, 'sync.conflicts.changedFields', {
                      count: diffs.length,
                    })}
                  </Text>
                  {diffs.map((diff) => {
                    const selected = fieldChoices[diff.field] ?? 'local';
                    const fieldLabel = formatConflictFieldName(
                      diff.field,
                      locale,
                    );
                    return (
                      <View
                        key={diff.field}
                        style={[
                          styles.diffRow,
                          {
                            borderColor: c.border,
                            backgroundColor: c.background,
                          },
                        ]}
                      >
                        <Text style={[styles.fieldName, { color: c.text }]}>
                          {fieldLabel}
                        </Text>
                        <Text style={[styles.diffValue, { color: c.text }]}>
                          {tSync(locale, 'sync.conflicts.localValue', {
                            value: formatConflictDiffValue(
                              diff.localValue,
                              locale,
                            ),
                          })}
                        </Text>
                        <Text style={[styles.diffValue, { color: c.muted }]}>
                          {tSync(locale, 'sync.conflicts.remoteValue', {
                            value: formatConflictDiffValue(
                              diff.remoteValue,
                              locale,
                            ),
                          })}
                        </Text>
                        {isMerging ? (
                          <Row>
                            <Button
                              secondary={selected !== 'local'}
                              selected={selected === 'local'}
                              title={tSync(locale, 'sync.conflicts.useLocal', {
                                field: fieldLabel,
                              })}
                              onPress={() =>
                                setFieldChoices((prev) => ({
                                  ...prev,
                                  [diff.field]: 'local',
                                }))
                              }
                            />
                            <Button
                              secondary={selected !== 'remote'}
                              selected={selected === 'remote'}
                              title={tSync(locale, 'sync.conflicts.useRemote', {
                                field: fieldLabel,
                              })}
                              onPress={() =>
                                setFieldChoices((prev) => ({
                                  ...prev,
                                  [diff.field]: 'remote',
                                }))
                              }
                            />
                          </Row>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              )}

              {isMerging ? (
                <View style={styles.mergeActions}>
                  <Label muted>
                    {tSync(locale, 'sync.conflicts.mergeHint')}
                  </Label>
                  <Row>
                    <Button
                      disabled={isResolving || !hasRemote}
                      title={
                        isResolving
                          ? tSync(locale, 'sync.conflicts.resolving')
                          : tSync(locale, 'sync.conflicts.mergeApply')
                      }
                      onPress={() => applyMerge(conflict)}
                    />
                    <Button
                      secondary
                      disabled={isResolving}
                      title={tSync(locale, 'sync.conflicts.mergeCancel')}
                      onPress={() => setMergingId(null)}
                    />
                  </Row>
                </View>
              ) : (
                <Row>
                  <Button
                    disabled={isResolving}
                    title={
                      isResolving
                        ? tSync(locale, 'sync.conflicts.resolving')
                        : tSync(locale, 'sync.conflicts.keepLocal')
                    }
                    onPress={() =>
                      void onResolve({
                        operationId: conflict.operationId,
                        resolution: 'KEEP_LOCAL',
                      })
                    }
                  />
                  <Button
                    secondary
                    disabled={isResolving || !hasRemote}
                    title={tSync(locale, 'sync.conflicts.keepRemote')}
                    onPress={() =>
                      void onResolve({
                        operationId: conflict.operationId,
                        resolution: 'KEEP_REMOTE',
                      })
                    }
                  />
                  <Button
                    secondary
                    disabled={isResolving || !hasRemote}
                    title={tSync(locale, 'sync.conflicts.merge')}
                    onPress={() => openMerge(conflict)}
                  />
                </Row>
              )}
            </Card>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  header: {
    gap: spacing.xs,
  },
  conflictHeader: {
    gap: spacing.xs,
  },
  diffList: {
    gap: spacing.sm,
  },
  diffSectionTitle: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  diffRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  fieldName: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  diffValue: {
    fontSize: typography.caption,
  },
  mergeActions: {
    gap: spacing.sm,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
