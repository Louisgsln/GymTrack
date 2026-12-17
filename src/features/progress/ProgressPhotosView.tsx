import { EmptyArtwork } from '../../components/EmptyArtwork';
import React, { useEffect, useMemo, useState } from 'react';
import * as ReactNative from 'react-native';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '../../components/Icon';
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
import { isValidDiaryDate } from '../nutrition/diaryOperations';
import { PhotoComparisonView } from './PhotoComparisonView';

export type ProgressPhotoPoseFilter = 'ALL' | ProgressPhotoPose;

export interface AddProgressPhotoFormPayload {
  diaryDate: string;
  pose: ProgressPhotoPose;
  customPoseLabel?: string;
  weightKgSnapshot?: number;
  note?: string;
  captureMode?: 'GALLERY' | 'CAMERA';
}

export interface ProgressPhotosViewProps {
  locale: 'fr' | 'en';
  weightUnit?: 'kg' | 'lb';
  defaultDate: string;
  defaultWeightKg?: number;
  initialDiscreetMode?: boolean;
  initialPrivacyLocked?: boolean;
  initialLockEnabled?: boolean;
  onPrivacyPrefsChange?: (prefs: {
    discreetMode: boolean;
    lockEnabled: boolean;
  }) => Promise<void> | void;
  items: readonly ProgressPhotoItem[];
  isSubmitting?: boolean;
  onAuthenticateUnlock?: () => Promise<boolean> | boolean;
  onAddPhoto(
    input: AddProgressPhotoFormPayload,
  ): Promise<boolean | void> | boolean | void;
  onCapturePhoto?(
    input: AddProgressPhotoFormPayload,
  ): Promise<boolean | void> | boolean | void;
  onDeletePhoto(photoId: string): Promise<void> | void;
}

const KG_TO_LB = 2.2046226218;
const LB_TO_KG = 0.45359237;

const POSE_FILTERS: readonly ProgressPhotoPoseFilter[] = [
  'ALL',
  ...progressPhotoPoses,
];

function formatWeight(weightKg: number, unit: 'kg' | 'lb'): string {
  const value = unit === 'lb' ? weightKg * KG_TO_LB : weightKg;
  const rounded = Math.round(value * 10) / 10;
  return `${rounded} ${unit}`;
}

function formatWeightInputValue(
  weightKg: number | undefined,
  unit: 'kg' | 'lb',
): string {
  if (weightKg === undefined || !Number.isFinite(weightKg) || weightKg <= 0) {
    return '';
  }
  const value = unit === 'lb' ? weightKg * KG_TO_LB : weightKg;
  return String(Math.round(value * 10) / 10);
}

async function authenticateNativeBiometric(
  locale: 'fr' | 'en',
): Promise<boolean> {
  try {
    const expo = await import('expo');
    const localAuth = expo.requireOptionalNativeModule?.<{
      hasHardwareAsync?: () => Promise<boolean>;
      isEnrolledAsync?: () => Promise<boolean>;
      authenticateAsync?: (opts: {
        promptMessage: string;
        fallbackLabel?: string;
      }) => Promise<{ success?: boolean }>;
    }>('ExpoLocalAuthentication');
    if (
      typeof localAuth?.hasHardwareAsync === 'function' &&
      typeof localAuth?.isEnrolledAsync === 'function' &&
      typeof localAuth?.authenticateAsync === 'function'
    ) {
      const [hasHardware, isEnrolled] = await Promise.all([
        localAuth.hasHardwareAsync(),
        localAuth.isEnrolledAsync(),
      ]);
      if (hasHardware && isEnrolled) {
        const res = await localAuth.authenticateAsync({
          promptMessage:
            locale === 'fr'
              ? 'Déverrouiller vos photos de progression privées'
              : 'Unlock your private progress photos',
          fallbackLabel: locale === 'fr' ? 'Code appareil' : 'Passcode',
        });
        return Boolean(res?.success);
      }
    }
  } catch {
    // Module unavailable in Expo Go / Node / test runtimes -> explicit tap fallback
  }
  return true;
}

function parseLocaleDecimal(raw: string): number {
  return Number(raw.trim().replace(',', '.'));
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  date.setUTCDate(date.getUTCDate() + deltaDays);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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
  defaultWeightKg,
  initialDiscreetMode = false,
  initialPrivacyLocked = false,
  initialLockEnabled,
  onPrivacyPrefsChange,
  items,
  isSubmitting = false,
  onAuthenticateUnlock,
  onAddPhoto,
  onCapturePhoto,
  onDeletePhoto,
}: ProgressPhotosViewProps) {
  const theme = useTheme();

  const defaultWeightText = useMemo(
    () => formatWeightInputValue(defaultWeightKg, weightUnit),
    [defaultWeightKg, weightUnit],
  );

  const [poseFilter, setPoseFilter] = useState<ProgressPhotoPoseFilter>('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [formPose, setFormPose] = useState<ProgressPhotoPose>('FRONT');
  const [customPoseLabel, setCustomPoseLabel] = useState('');
  const [diaryDate, setDiaryDate] = useState(defaultDate);
  const [weightInput, setWeightInput] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittingLocal, setSubmittingLocal] = useState(false);

  const [discreetMode, setDiscreetMode] = useState(initialDiscreetMode);
  const [lockEnabled, setLockEnabled] = useState(
    initialLockEnabled ?? initialPrivacyLocked,
  );
  const [privacyLocked, setPrivacyLocked] = useState(
    initialPrivacyLocked || Boolean(initialLockEnabled),
  );
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);

  useEffect(() => {
    if (!lockEnabled) return;
    let sub: { remove?: () => void } | null = null;
    try {
      const appState = ReactNative.AppState;
      if (typeof appState?.addEventListener === 'function') {
        sub = appState.addEventListener('change', (nextState) => {
          if (nextState !== 'active') {
            setPrivacyLocked(true);
            setComparing(false);
          }
        });
      }
    } catch {
      // AppState may be omitted from minimal test mocks of react-native.
    }
    return () => {
      sub?.remove?.();
    };
  }, [lockEnabled]);

  const activeWeightInput = weightInput ?? defaultWeightText;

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

  const handleSubmitAdd = async (mode: 'GALLERY' | 'CAMERA' = 'GALLERY') => {
    setFormError(null);
    const trimmedDate = diaryDate.trim();
    if (!isValidDiaryDate(trimmedDate)) {
      setFormError(tProgressPhotos(locale, 'progressPhotos.add.invalidDate'));
      return;
    }

    let weightKgSnapshot: number | undefined;
    if (activeWeightInput.trim().length > 0) {
      const parsed = parseLocaleDecimal(activeWeightInput);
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
    const payload: AddProgressPhotoFormPayload = {
      diaryDate: trimmedDate,
      pose: formPose,
      customPoseLabel:
        trimmedCustom && trimmedCustom.length > 0 ? trimmedCustom : undefined,
      weightKgSnapshot,
      note: trimmedNote.length > 0 ? trimmedNote : undefined,
    };

    setSubmittingLocal(true);
    try {
      let added: boolean | void;
      if (mode === 'CAMERA') {
        if (onCapturePhoto) {
          added = await onCapturePhoto(payload);
        } else {
          added = await onAddPhoto({ ...payload, captureMode: 'CAMERA' });
        }
      } else {
        added = await onAddPhoto(payload);
      }
      if (added === false) {
        return;
      }
      setCustomPoseLabel('');
      setWeightInput(null);
      setNoteInput('');
      setFormOpen(false);
    } catch {
      setFormError(tProgressPhotos(locale, 'progressPhotos.add.error'));
    } finally {
      setSubmittingLocal(false);
    }
  };

  const handleConfirmDelete = async (photoId: string) => {
    if (busy) return;
    setDeleteError(null);
    setSubmittingLocal(true);
    try {
      await onDeletePhoto(photoId);
      setPendingDeleteId(null);
      setSelectedIds((prev) => prev.filter((id) => id !== photoId));
    } catch {
      setDeleteError(tProgressPhotos(locale, 'progressPhotos.add.error'));
    } finally {
      setSubmittingLocal(false);
    }
  };

  const handleTogglePrivacyLock = async () => {
    setUnlockError(null);
    if (!privacyLocked) {
      setPrivacyLocked(true);
      setLockEnabled(true);
      setComparing(false);
      void onPrivacyPrefsChange?.({ discreetMode, lockEnabled: true });
      return;
    }
    try {
      const ok = onAuthenticateUnlock
        ? await onAuthenticateUnlock()
        : await authenticateNativeBiometric(locale);
      if (ok) {
        setPrivacyLocked(false);
      } else {
        setUnlockError(
          locale === 'fr'
            ? 'Déverrouillage annulé. Vos photos restent protégées.'
            : 'Unlock cancelled. Your photos remain protected.',
        );
      }
    } catch {
      setUnlockError(
        locale === 'fr'
          ? 'Impossible de déverrouiller les photos pour le moment.'
          : 'Unable to unlock photos right now.',
      );
    }
  };

  if (comparing && !privacyLocked && validSelectedItems.length === 2) {
    return (
      <PhotoComparisonView
        locale={locale}
        weightUnit={weightUnit}
        discreetMode={discreetMode}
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
                backgroundColor: theme.iconSurface,
                borderColor: theme.iconEdge,
              },
            ]}
          >
            <Icon name="lock" size={14} color={theme.accent} />
            <Text style={[styles.privacyBadgeText, { color: theme.accent }]}>
              {tProgressPhotos(locale, 'progressPhotos.privacyBadge')}
            </Text>
          </View>
        </View>

        <Text style={[styles.privacyNote, { color: theme.muted }]}>
          {tProgressPhotos(locale, 'progressPhotos.privacyNote')}
        </Text>

        <Row>
          <Pressable
            testID="progress-photos-discreet-toggle"
            accessibilityRole="button"
            accessibilityLabel={
              discreetMode
                ? locale === 'fr'
                  ? 'Afficher les photos'
                  : 'Show photos'
                : locale === 'fr'
                  ? 'Mode discret (flouter)'
                  : 'Discreet mode (blur)'
            }
            accessibilityState={{ selected: discreetMode }}
            onPress={() => {
              setDiscreetMode((prev) => {
                const next = !prev;
                void onPrivacyPrefsChange?.({
                  discreetMode: next,
                  lockEnabled,
                });
                return next;
              });
            }}
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: discreetMode ? theme.soft : theme.raised,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Text
              style={[
                styles.actionBtnText,
                { color: discreetMode ? theme.accent : theme.text },
              ]}
            >
              {discreetMode
                ? locale === 'fr'
                  ? 'Afficher les photos'
                  : 'Show photos'
                : locale === 'fr'
                  ? 'Mode discret (flouter)'
                  : 'Discreet mode (blur)'}
            </Text>
          </Pressable>
          <Pressable
            testID="progress-photos-lock-toggle"
            accessibilityRole="button"
            accessibilityLabel={
              privacyLocked
                ? locale === 'fr'
                  ? 'Déverrouiller les photos'
                  : 'Unlock photos'
                : locale === 'fr'
                  ? 'Verrouiller l’accès privé'
                  : 'Lock private access'
            }
            accessibilityState={{ selected: privacyLocked }}
            onPress={() => {
              void handleTogglePrivacyLock();
            }}
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: privacyLocked ? theme.soft : theme.raised,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Text
              style={[
                styles.actionBtnText,
                { color: privacyLocked ? theme.accent : theme.text },
              ]}
            >
              {privacyLocked
                ? locale === 'fr'
                  ? 'Déverrouiller les photos'
                  : 'Unlock photos'
                : locale === 'fr'
                  ? 'Verrouiller l’accès privé'
                  : 'Lock private access'}
            </Text>
          </Pressable>
        </Row>

        {unlockError ? (
          <Text
            accessibilityRole="alert"
            style={[styles.errorText, { color: theme.danger }]}
          >
            {unlockError}
          </Text>
        ) : null}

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
          {!privacyLocked && validSelectedItems.length === 2 ? (
            <Button
              title={tProgressPhotos(locale, 'progressPhotos.openCompare')}
              onPress={() => setComparing(true)}
            />
          ) : null}
          {!privacyLocked && validSelectedItems.length > 0 ? (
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
              const selected = formPose === pose;
              return (
                <Pressable
                  key={pose}
                  testID={`photo-add-pose-${pose}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${tProgressPhotos(locale, 'progressPhotos.add.poseLabel')}: ${label}`}
                  accessibilityState={{ selected }}
                  onPress={() => setFormPose(pose)}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    {
                      backgroundColor: selected ? theme.soft : theme.raised,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: selected ? theme.accent : theme.text },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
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
          <Row>
            {(
              [
                {
                  id: 'today',
                  label: tProgressPhotos(
                    locale,
                    'progressPhotos.add.quickDate.today',
                  ),
                  value: defaultDate,
                },
                {
                  id: 'yesterday',
                  label: tProgressPhotos(
                    locale,
                    'progressPhotos.add.quickDate.yesterday',
                  ),
                  value: shiftIsoDate(defaultDate, -1),
                },
                {
                  id: 'week-ago',
                  label: tProgressPhotos(
                    locale,
                    'progressPhotos.add.quickDate.weekAgo',
                  ),
                  value: shiftIsoDate(defaultDate, -7),
                },
              ] as const
            ).map((preset) => {
              const selected = diaryDate === preset.value;
              return (
                <Pressable
                  key={preset.id}
                  testID={`photo-date-${preset.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${tProgressPhotos(locale, 'progressPhotos.add.dateLabel')} · ${preset.label}`}
                  accessibilityState={{ selected }}
                  disabled={busy}
                  onPress={() => {
                    setFormError(null);
                    setDiaryDate(preset.value);
                  }}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    {
                      backgroundColor: selected ? theme.soft : theme.raised,
                      opacity: busy ? 0.45 : pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: selected ? theme.accent : theme.text },
                    ]}
                  >
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </Row>

          <Field
            label={tProgressPhotos(locale, 'progressPhotos.add.weightLabel', {
              unit: weightUnit,
            })}
            placeholder={tProgressPhotos(
              locale,
              'progressPhotos.add.weightPlaceholder',
            )}
            keyboardType="decimal-pad"
            value={activeWeightInput}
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

          <Row>
            <Button
              testID="progress-photo-take-camera"
              title={tProgressPhotos(
                locale,
                busy
                  ? 'progressPhotos.add.saving'
                  : 'progressPhotos.add.takePhoto',
              )}
              disabled={busy}
              onPress={() => {
                void handleSubmitAdd('CAMERA');
              }}
            />
            <Button
              testID="progress-photo-pick-gallery"
              title={tProgressPhotos(
                locale,
                busy
                  ? 'progressPhotos.add.saving'
                  : 'progressPhotos.add.pickAndSave',
              )}
              secondary
              disabled={busy}
              onPress={() => {
                void handleSubmitAdd('GALLERY');
              }}
            />
          </Row>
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

      {privacyLocked ? (
        <Card>
          <View
            testID="progress-photos-locked-curtain"
            style={styles.lockedCurtain}
          >
            <Label large>
              {locale === 'fr'
                ? 'Photos de progression verrouillées'
                : 'Progress photos locked'}
            </Label>
            <Label muted>
              {locale === 'fr'
                ? 'Vos photos corporelles sont masquées pour protéger votre vie privée. Déverrouillez pour les consulter ou les comparer.'
                : 'Your body photos are hidden to protect your privacy. Unlock to view or compare them.'}
            </Label>
            <Button
              testID="progress-photos-unlock-cta"
              title={
                locale === 'fr' ? 'Déverrouiller les photos' : 'Unlock photos'
              }
              onPress={() => {
                void handleTogglePrivacyLock();
              }}
            />
          </View>
        </Card>
      ) : filteredItems.length === 0 ? (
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
                      backgroundColor: theme.iconSurface,
                      borderColor: theme.iconEdge,
                    },
                  ]}
                >
                  <Icon name="lock" size={14} color={theme.accent} />
                  <Text
                    style={[styles.privacyBadgeText, { color: theme.accent }]}
                  >
                    {tProgressPhotos(locale, 'progressPhotos.privacyBadge')}
                  </Text>
                </View>
              </View>

              {item.localUri ? (
                <View style={styles.thumbnailWrapper}>
                  <Image
                    testID={`photo-image-${item.photo.id}`}
                    accessibilityLabel={`${item.photo.diaryDate} · ${poseText}`}
                    source={{ uri: item.localUri }}
                    blurRadius={discreetMode ? 24 : 0}
                    resizeMode="cover"
                    style={[
                      styles.thumbnail,
                      {
                        backgroundColor: theme.raised,
                        opacity: discreetMode ? 0.35 : 1,
                      },
                    ]}
                  />
                  {discreetMode ? (
                    <View
                      testID={`photo-blur-overlay-${item.photo.id}`}
                      style={[
                        styles.discreetOverlay,
                        { backgroundColor: theme.raised },
                      ]}
                    >
                      <Text
                        style={[styles.actionBtnText, { color: theme.text }]}
                      >
                        {locale === 'fr'
                          ? 'Mode discret actif · Photo floutée'
                          : 'Discreet mode active · Photo blurred'}
                      </Text>
                    </View>
                  ) : null}
                </View>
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
                <Pressable
                  testID={`photo-compare-${item.photo.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={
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
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => toggleSelectForCompare(item.photo.id)}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    {
                      backgroundColor: isSelected ? theme.soft : theme.raised,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.actionBtnText,
                      { color: isSelected ? theme.accent : theme.text },
                    ]}
                  >
                    {isSelected
                      ? tProgressPhotos(
                          locale,
                          'progressPhotos.selectedForCompare',
                          { slot: slotLabel },
                        )
                      : tProgressPhotos(
                          locale,
                          'progressPhotos.selectForCompare',
                        )}
                  </Text>
                </Pressable>
                {!isConfirmingDelete ? (
                  <Pressable
                    testID={`photo-delete-${item.photo.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${tProgressPhotos(
                      locale,
                      'progressPhotos.delete.request',
                    )} · ${item.photo.diaryDate}`}
                    onPress={() => {
                      setDeleteError(null);
                      setPendingDeleteId(item.photo.id);
                    }}
                    style={({ pressed }) => [
                      styles.actionBtn,
                      {
                        backgroundColor: theme.raised,
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.actionBtnText, { color: theme.danger }]}
                    >
                      {tProgressPhotos(locale, 'progressPhotos.delete.request')}
                    </Text>
                  </Pressable>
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
                  {deleteError ? (
                    <Text
                      accessibilityRole="alert"
                      style={[styles.errorText, { color: theme.danger }]}
                    >
                      {deleteError}
                    </Text>
                  ) : null}
                  <Row>
                    <Button
                      title={tProgressPhotos(
                        locale,
                        'progressPhotos.delete.confirm',
                      )}
                      disabled={busy}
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
                      disabled={busy}
                      onPress={() => {
                        setDeleteError(null);
                        setPendingDeleteId(null);
                      }}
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  privacyBadgeText: {
    flexShrink: 1,
    fontSize: typography.caption,
    fontWeight: '700',
  },
  privacyNote: {
    fontSize: typography.caption,
  },
  thumbnail: {
    width: '100%',
    height: 220,
    borderRadius: radius.md,
  },
  thumbnailWrapper: {
    position: 'relative',
    width: '100%',
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  discreetOverlay: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    top: '40%',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedCurtain: {
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  missingThumbnail: {
    width: '100%',
    height: 120,
    borderRadius: radius.md,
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
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  actionBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    justifyContent: 'center',
  },
  actionBtnText: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
});
