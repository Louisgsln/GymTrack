import { EmptyArtwork } from '../../components/EmptyArtwork';
import React, { useMemo, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import {
  tProgressPhotos,
  type ProgressPhotoMessageKey,
} from '../../i18n/progressPhotos';
import type { ProgressPhotoItem } from '../../services/progressPhotos';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  progressPhotoPoses,
  type ProgressPhotoPose,
} from '../../types/planningPhotos';
import { PhotoComparisonView } from './PhotoComparisonView';

export type ProgressPhotoPoseFilter = 'ALL' | ProgressPhotoPose;

export interface AddProgressPhotoFormPayload {
  diaryDate: string;
  pose: ProgressPhotoPose;
  customPoseLabel?: string;
  weightKgSnapshot?: number;
  note?: string;
}

export interface ProgressPhotosViewProps {
  locale: 'fr' | 'en';
  weightUnit?: 'kg' | 'lb';
  defaultDate: string;
  items: readonly ProgressPhotoItem[];
  isSubmitting?: boolean;
  onAddPhoto(input: AddProgressPhotoFormPayload): Promise<void> | void;
  onDeletePhoto(photoId: string): Promise<void> | void;
}

const KG_TO_LB = 2.2046226218;
const LB_TO_KG = 0.45359237;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const POSE_FILTERS: readonly ProgressPhotoPoseFilter[] = [
  'ALL',
  ...progressPhotoPoses,
];

function formatWeight(weightKg: number, unit: 'kg' | 'lb'): string {
  const value = unit === 'lb' ? weightKg * KG_TO_LB : weightKg;
  const rounded = Math.round(value * 10) / 10;
  return `${rounded} ${unit}`;
}

function parseLocaleDecimal(raw: string): number {
  return Number(raw.trim().replace(',', '.'));
}

function getPoseLabel(
  locale: 'fr' | 'en',
  pose: ProgressPhotoPose,
  customPoseLabel?: string,
): string {
  if (pose === 'CUSTOM' && customPoseLabel) return customPoseLabel;
  const key = `progressPhotos.pose.${pose}` as ProgressPhotoMessageKey;
  return tProgressPhotos(locale, key);
}

function getFilterLabel(
  locale: 'fr' | 'en',
  filter: ProgressPhotoPoseFilter,
): string {
  if (filter === 'ALL') {
    return tProgressPhotos(locale, 'progressPhotos.filter.ALL');
  }
  const key = `progressPhotos.pose.${filter}` as ProgressPhotoMessageKey;
  return tProgressPhotos(locale, key);
}

export function ProgressPhotosView({
  locale,
  weightUnit = 'kg',
  defaultDate,
  items,
  isSubmitting = false,
  onAddPhoto,
  onDeletePhoto,
}: ProgressPhotosViewProps) {
  const theme = useTheme();

  const [poseFilter, setPoseFilter] = useState<ProgressPhotoPoseFilter>('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [formPose, setFormPose] = useState<ProgressPhotoPose>('FRONT');
  const [customPoseLabel, setCustomPoseLabel] = useState('');
  const [diaryDate, setDiaryDate] = useState(defaultDate);
  const [weightInput, setWeightInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittingLocal, setSubmittingLocal] = useState(false);

  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);

  const itemsById = useMemo(
    () => new Map(items.map((item) => [item.photo.id, item])),
    [items],
  );

  const validSelectedItems = useMemo(
    () =>
      selectedIds
        .map((id) => itemsById.get(id))
        .filter((item): item is ProgressPhotoItem => item !== undefined),
    [selectedIds, itemsById],
  );

  const filteredItems = useMemo(
    () =>
      poseFilter === 'ALL'
        ? items
        : items.filter((item) => item.photo.pose === poseFilter),
    [items, poseFilter],
  );

  const busy = isSubmitting || submittingLocal;

  const toggleSelectForCompare = (photoId: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(photoId)) {
        return prev.filter((id) => id !== photoId);
      }
      if (prev.length >= 2) {
        return [prev[1]!, photoId];
      }
      return [...prev, photoId];
    });
  };

  const handleSubmitAdd = async () => {
    setFormError(null);
    const trimmedDate = diaryDate.trim();
    if (!ISO_DATE_PATTERN.test(trimmedDate)) {
      setFormError(tProgressPhotos(locale, 'progressPhotos.add.invalidDate'));
      return;
    }

    let weightKgSnapshot: number | undefined;
    if (weightInput.trim().length > 0) {
      const parsed = parseLocaleDecimal(weightInput);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setFormError(
          tProgressPhotos(locale, 'progressPhotos.add.invalidWeight'),
        );
        return;
      }
      const inKg =
        weightUnit === 'lb'
          ? Math.round(parsed * LB_TO_KG * 100) / 100
          : parsed;
      if (inKg < 10 || inKg > 500) {
        setFormError(
          tProgressPhotos(locale, 'progressPhotos.add.invalidWeight'),
        );
        return;
      }
      weightKgSnapshot = inKg;
    }

    const trimmedCustom =
      formPose === 'CUSTOM' ? customPoseLabel.trim() : undefined;
    const trimmedNote = noteInput.trim();

    setSubmittingLocal(true);
    try {
      await onAddPhoto({
        diaryDate: trimmedDate,
        pose: formPose,
        customPoseLabel:
          trimmedCustom && trimmedCustom.length > 0 ? trimmedCustom : undefined,
        weightKgSnapshot,
        note: trimmedNote.length > 0 ? trimmedNote : undefined,
      });
      setCustomPoseLabel('');
      setWeightInput('');
      setNoteInput('');
      setFormOpen(false);
    } catch {
      setFormError(tProgressPhotos(locale, 'progressPhotos.add.error'));
    } finally {
      setSubmittingLocal(false);
    }
  };

  const handleConfirmDelete = async (photoId: string) => {
    await onDeletePhoto(photoId);
    setPendingDeleteId(null);
    setSelectedIds((prev) => prev.filter((id) => id !== photoId));
  };

  if (comparing && validSelectedItems.length === 2) {
    return (
      <PhotoComparisonView
        locale={locale}
        weightUnit={weightUnit}
        photoA={validSelectedItems[0]!}
        photoB={validSelectedItems[1]!}
        onClose={() => setComparing(false)}
      />
    );
  }

  return (
    <View style={styles.container}>
      <Card>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Label large>
              {tProgressPhotos(locale, 'progressPhotos.title')}
            </Label>
            <Label muted>
              {tProgressPhotos(locale, 'progressPhotos.subtitle')}
            </Label>
          </View>
          <View
            accessibilityLabel={tProgressPhotos(
              locale,
              'progressPhotos.privacyBadge',
            )}
            style={[
              styles.privacyBadge,
              {
                backgroundColor: theme.raised,
                borderColor: theme.border,
              },
            ]}
          >
            <Text style={[styles.privacyBadgeText, { color: theme.accent }]}>
              {tProgressPhotos(locale, 'progressPhotos.privacyBadge')}
            </Text>
          </View>
        </View>

        <Text style={[styles.privacyNote, { color: theme.muted }]}>
          {tProgressPhotos(locale, 'progressPhotos.privacyNote')}
        </Text>

        <Row>
          <Button
            title={tProgressPhotos(
              locale,
              formOpen
                ? 'progressPhotos.add.close'
                : 'progressPhotos.add.toggle',
            )}
            secondary={formOpen}
            onPress={() => {
              setFormError(null);
              setFormOpen((open) => !open);
            }}
          />
          {validSelectedItems.length === 2 ? (
            <Button
              title={tProgressPhotos(locale, 'progressPhotos.openCompare')}
              onPress={() => setComparing(true)}
            />
          ) : null}
          {validSelectedItems.length > 0 ? (
            <Button
              title={tProgressPhotos(locale, 'progressPhotos.clearSelection')}
              secondary
              onPress={() => setSelectedIds([])}
            />
          ) : null}
        </Row>

        {validSelectedItems.length < 2 && items.length >= 2 ? (
          <Label muted>
            {tProgressPhotos(locale, 'progressPhotos.selectionHint')}
          </Label>
        ) : null}
      </Card>

      {formOpen ? (
        <Card>
          <Label muted>
            {tProgressPhotos(locale, 'progressPhotos.add.poseLabel')}
          </Label>
          <Row>
            {progressPhotoPoses.map((pose) => {
              const label = getPoseLabel(locale, pose);
              return (
                <Button
                  key={pose}
                  title={`${tProgressPhotos(locale, 'progressPhotos.add.poseLabel')}: ${label}`}
                  selected={formPose === pose}
                  secondary={formPose !== pose}
                  onPress={() => setFormPose(pose)}
                />
              );
            })}
          </Row>

          {formPose === 'CUSTOM' ? (
            <Field
              label={tProgressPhotos(
                locale,
                'progressPhotos.add.customPoseLabel',
              )}
              placeholder={tProgressPhotos(
                locale,
                'progressPhotos.add.customPosePlaceholder',
              )}
              value={customPoseLabel}
              onChangeText={setCustomPoseLabel}
            />
          ) : null}

          <Field
            label={tProgressPhotos(locale, 'progressPhotos.add.dateLabel')}
            value={diaryDate}
            onChangeText={setDiaryDate}
          />

          <Field
            label={tProgressPhotos(locale, 'progressPhotos.add.weightLabel', {
              unit: weightUnit,
            })}
            placeholder={tProgressPhotos(
              locale,
              'progressPhotos.add.weightPlaceholder',
            )}
            keyboardType="decimal-pad"
            value={weightInput}
            onChangeText={setWeightInput}
          />

          <Field
            label={tProgressPhotos(locale, 'progressPhotos.add.noteLabel')}
            placeholder={tProgressPhotos(
              locale,
              'progressPhotos.add.notePlaceholder',
            )}
            value={noteInput}
            onChangeText={setNoteInput}
          />

          {formError ? (
            <Text style={[styles.errorText, { color: theme.danger }]}>
              {formError}
            </Text>
          ) : null}

          <Button
            title={tProgressPhotos(
              locale,
              busy
                ? 'progressPhotos.add.saving'
                : 'progressPhotos.add.pickAndSave',
            )}
            disabled={busy}
            onPress={() => {
              void handleSubmitAdd();
            }}
          />
        </Card>
      ) : null}

      <Card>
        <Label muted>
          {tProgressPhotos(locale, 'progressPhotos.filterLabel')}
        </Label>
        <Row>
          {POSE_FILTERS.map((filter) => (
            <Button
              key={filter}
              title={getFilterLabel(locale, filter)}
              selected={poseFilter === filter}
              secondary={poseFilter !== filter}
              onPress={() => setPoseFilter(filter)}
            />
          ))}
        </Row>
        <Label muted>
          {tProgressPhotos(locale, 'progressPhotos.count', {
            count: filteredItems.length,
          })}
        </Label>
      </Card>

      {filteredItems.length === 0 ? (
        <Card>
          <EmptyArtwork kind="photo">
            <Label muted>
              {tProgressPhotos(locale, 'progressPhotos.empty')}
            </Label>
          </EmptyArtwork>
        </Card>
      ) : (
        filteredItems.map((item) => {
          const selectionIndex = validSelectedItems.findIndex(
            (selected) => selected.photo.id === item.photo.id,
          );
          const isSelected = selectionIndex >= 0;
          const slotLabel = selectionIndex === 0 ? 'A' : 'B';
          const isConfirmingDelete = pendingDeleteId === item.photo.id;
          const poseText = getPoseLabel(
            locale,
            item.photo.pose,
            item.photo.customPoseLabel,
          );

          return (
            <Card key={item.photo.id}>
              <View style={styles.cardHeader}>
                <View style={styles.headerText}>
                  <Label>{`${item.photo.diaryDate} · ${poseText}`}</Label>
                  {item.photo.weightKgSnapshot != null ? (
                    <Label muted>
                      {formatWeight(item.photo.weightKgSnapshot, weightUnit)}
                    </Label>
                  ) : null}
                </View>
                <View
                  style={[
                    styles.privacyBadge,
                    {
                      backgroundColor: theme.raised,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[styles.privacyBadgeText, { color: theme.accent }]}
                  >
                    {tProgressPhotos(locale, 'progressPhotos.privacyBadge')}
                  </Text>
                </View>
              </View>

              {item.localUri ? (
                <Image
                  accessibilityLabel={`${item.photo.diaryDate} · ${poseText}`}
                  source={{ uri: item.localUri }}
                  resizeMode="cover"
                  style={[styles.thumbnail, { backgroundColor: theme.raised }]}
                />
              ) : (
                <View
                  style={[
                    styles.missingThumbnail,
                    { backgroundColor: theme.raised },
                  ]}
                >
                  <Label muted>
                    {tProgressPhotos(locale, 'progressPhotos.missingLocalFile')}
                  </Label>
                </View>
              )}

              {item.photo.note ? <Label muted>{item.photo.note}</Label> : null}

              <Row>
                <Button
                  title={
                    isSelected
                      ? `${tProgressPhotos(
                          locale,
                          'progressPhotos.selectedForCompare',
                          { slot: slotLabel },
                        )} · ${item.photo.diaryDate}`
                      : `${tProgressPhotos(
                          locale,
                          'progressPhotos.selectForCompare',
                        )} · ${item.photo.diaryDate}`
                  }
                  selected={isSelected}
                  secondary={!isSelected}
                  onPress={() => toggleSelectForCompare(item.photo.id)}
                />
                {!isConfirmingDelete ? (
                  <Button
                    title={`${tProgressPhotos(
                      locale,
                      'progressPhotos.delete.request',
                    )} · ${item.photo.diaryDate}`}
                    secondary
                    onPress={() => setPendingDeleteId(item.photo.id)}
                  />
                ) : null}
              </Row>

              {isConfirmingDelete ? (
                <View
                  style={[
                    styles.deleteConfirmBox,
                    {
                      backgroundColor: theme.raised,
                      borderColor: theme.danger,
                    },
                  ]}
                >
                  <Text style={[styles.errorText, { color: theme.danger }]}>
                    {tProgressPhotos(
                      locale,
                      'progressPhotos.delete.confirmPrompt',
                    )}
                  </Text>
                  <Row>
                    <Button
                      title={tProgressPhotos(
                        locale,
                        'progressPhotos.delete.confirm',
                      )}
                      onPress={() => {
                        void handleConfirmDelete(item.photo.id);
                      }}
                    />
                    <Button
                      title={tProgressPhotos(
                        locale,
                        'progressPhotos.delete.cancel',
                      )}
                      secondary
                      onPress={() => setPendingDeleteId(null)}
                    />
                  </Row>
                </View>
              ) : null}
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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerText: {
    flex: 1,
    gap: spacing.xs,
  },
  privacyBadge: {
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  privacyBadgeText: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  privacyNote: {
    fontSize: typography.caption,
  },
  thumbnail: {
    width: '100%',
    height: 220,
    borderRadius: radius.sm,
  },
  missingThumbnail: {
    width: '100%',
    height: 120,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  deleteConfirmBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
});
