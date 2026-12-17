import React, { useMemo, useState } from 'react';
import {
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Icon } from '../../components/Icon';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Label, Row } from '../../components/ui';
import {
  tProgressPhotos,
  type ProgressPhotoMessageKey,
} from '../../i18n/progressPhotos';
import {
  buildPhotoComparison,
  type ProgressPhotoItem,
} from '../../services/progressPhotos';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type { ProgressPhotoPose } from '../../types/planningPhotos';

export type PhotoComparisonMode = 'SIDE_BY_SIDE' | 'SLIDER';

export interface PhotoComparisonViewProps {
  locale: 'fr' | 'en';
  weightUnit?: 'kg' | 'lb';
  discreetMode?: boolean;
  photoA: ProgressPhotoItem;
  photoB: ProgressPhotoItem;
  initialMode?: PhotoComparisonMode;
  initialSliderPercent?: number;
  onClose?: () => void;
}

const KG_TO_LB = 2.2046226218;
const SLIDER_PRESETS = [0, 25, 50, 75, 100] as const;

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function formatWeight(weightKg: number, unit: 'kg' | 'lb'): string {
  const converted = unit === 'lb' ? weightKg * KG_TO_LB : weightKg;
  const rounded = Math.round(converted * 10) / 10;
  return `${rounded} ${unit}`;
}

function formatSignedDelta(deltaKg: number, unit: 'kg' | 'lb'): string {
  const converted = unit === 'lb' ? deltaKg * KG_TO_LB : deltaKg;
  const rounded = Math.round(converted * 10) / 10;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  const prefix = normalized > 0 ? '+' : '';
  return `${prefix}${normalized} ${unit}`;
}

function poseLabel(
  locale: 'fr' | 'en',
  pose: ProgressPhotoPose,
  customLabel?: string,
): string {
  if (pose === 'CUSTOM' && customLabel) return customLabel;
  const key = `progressPhotos.pose.${pose}` as ProgressPhotoMessageKey;
  return tProgressPhotos(locale, key);
}

export function PhotoComparisonView({
  locale,
  weightUnit = 'kg',
  discreetMode = false,
  photoA,
  photoB,
  initialMode = 'SIDE_BY_SIDE',
  initialSliderPercent = 50,
  onClose,
}: PhotoComparisonViewProps) {
  const theme = useTheme();
  const [mode, setMode] = useState<PhotoComparisonMode>(initialMode);
  const [sliderPercent, setSliderPercent] = useState<number>(() =>
    clampPercent(initialSliderPercent),
  );
  const [stageWidth, setStageWidth] = useState<number>(0);

  const handleStageLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent?.layout?.width ?? 0;
    if (nextWidth > 0 && nextWidth !== stageWidth) {
      setStageWidth(nextWidth);
    }
  };

  const panResponder = useMemo(() => {
    if (typeof PanResponder?.create !== 'function') {
      return { panHandlers: {} };
    }
    let dragStartPercent = clampPercent(initialSliderPercent);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        const locationX = event?.nativeEvent?.locationX;
        if (stageWidth > 0 && typeof locationX === 'number') {
          const next = clampPercent((locationX / stageWidth) * 100);
          dragStartPercent = next;
          setSliderPercent(next);
        }
      },
      onPanResponderMove: (_event, gestureState) => {
        if (stageWidth <= 0) return;
        const deltaPercent = (gestureState.dx / stageWidth) * 100;
        const next = clampPercent(dragStartPercent + deltaPercent);
        setSliderPercent(next);
      },
    });
  }, [initialSliderPercent, stageWidth]);

  const comparison = useMemo(
    () => buildPhotoComparison(photoA.photo, photoB.photo),
    [photoA.photo, photoB.photo],
  );

  const beforeItem = comparison.before.id === photoA.photo.id ? photoA : photoB;
  const afterItem = comparison.after.id === photoA.photo.id ? photoA : photoB;

  const daysText =
    comparison.daysElapsed === 0
      ? tProgressPhotos(locale, 'progressPhotos.compare.sameDay')
      : tProgressPhotos(locale, 'progressPhotos.compare.daysElapsed', {
          days: comparison.daysElapsed,
        });

  const weightDeltaText =
    comparison.weightDeltaKg !== null
      ? tProgressPhotos(locale, 'progressPhotos.compare.weightDelta', {
          delta: formatSignedDelta(comparison.weightDeltaKg, weightUnit),
        })
      : tProgressPhotos(locale, 'progressPhotos.compare.weightUnavailable');

  return (
    <View style={styles.container}>
      <Card>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Label large>
              {tProgressPhotos(locale, 'progressPhotos.compare.title')}
            </Label>
            <Label muted>
              {`${comparison.before.diaryDate} → ${comparison.after.diaryDate} · ${daysText}`}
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

        <Text style={[styles.deltaText, { color: theme.text }]}>
          {weightDeltaText}
        </Text>

        <Row>
          <Button
            title={tProgressPhotos(
              locale,
              'progressPhotos.compare.mode.SIDE_BY_SIDE',
            )}
            selected={mode === 'SIDE_BY_SIDE'}
            secondary={mode !== 'SIDE_BY_SIDE'}
            onPress={() => setMode('SIDE_BY_SIDE')}
          />
          <Button
            title={tProgressPhotos(
              locale,
              'progressPhotos.compare.mode.SLIDER',
            )}
            selected={mode === 'SLIDER'}
            secondary={mode !== 'SLIDER'}
            onPress={() => setMode('SLIDER')}
          />
          {onClose ? (
            <Button
              title={tProgressPhotos(locale, 'progressPhotos.compare.close')}
              secondary
              onPress={onClose}
            />
          ) : null}
        </Row>
      </Card>

      {mode === 'SIDE_BY_SIDE' ? (
        <View style={styles.sideBySideRow}>
          {[
            {
              key: 'before',
              badge: tProgressPhotos(locale, 'progressPhotos.compare.before'),
              item: beforeItem,
            },
            {
              key: 'after',
              badge: tProgressPhotos(locale, 'progressPhotos.compare.after'),
              item: afterItem,
            },
          ].map(({ key, badge, item }) => (
            <View
              key={key}
              style={[
                styles.photoPanel,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.panelBadge, { color: theme.accent }]}>
                {badge}
              </Text>
              {item.localUri ? (
                <View style={styles.imageWrapper}>
                  <Image
                    testID={`photo-comparison-${key}-image`}
                    accessibilityLabel={`${badge} · ${item.photo.diaryDate}`}
                    source={{ uri: item.localUri }}
                    blurRadius={discreetMode ? 24 : 0}
                    resizeMode="cover"
                    style={[
                      styles.sideBySideImage,
                      {
                        backgroundColor: theme.raised,
                        opacity: discreetMode ? 0.35 : 1,
                      },
                    ]}
                  />
                  {discreetMode ? (
                    <View
                      testID={`photo-comparison-blur-${key}`}
                      pointerEvents="none"
                      style={[
                        styles.discreetOverlay,
                        { backgroundColor: theme.raised },
                      ]}
                    >
                      <Text
                        style={[
                          styles.discreetOverlayText,
                          { color: theme.text },
                        ]}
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
                    styles.missingPlaceholder,
                    { backgroundColor: theme.raised },
                  ]}
                >
                  <Label muted>
                    {tProgressPhotos(locale, 'progressPhotos.missingLocalFile')}
                  </Label>
                </View>
              )}
              <Label>{item.photo.diaryDate}</Label>
              <Label muted>
                {poseLabel(locale, item.photo.pose, item.photo.customPoseLabel)}
              </Label>
              {item.photo.weightKgSnapshot != null ? (
                <Label muted>
                  {formatWeight(item.photo.weightKgSnapshot, weightUnit)}
                </Label>
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <Card>
          <View
            testID="photo-comparison-slider-stage"
            onLayout={handleStageLayout}
            {...panResponder.panHandlers}
            style={[
              styles.sliderStage,
              {
                backgroundColor: theme.raised,
                borderColor: theme.border,
              },
            ]}
          >
            {afterItem.localUri ? (
              <Image
                testID="photo-comparison-after-image"
                accessibilityLabel={`${tProgressPhotos(locale, 'progressPhotos.compare.after')} · ${afterItem.photo.diaryDate}`}
                source={{ uri: afterItem.localUri }}
                blurRadius={discreetMode ? 24 : 0}
                resizeMode="cover"
                style={[
                  styles.sliderFullImage,
                  discreetMode ? { opacity: 0.35 } : null,
                ]}
              />
            ) : (
              <View style={styles.sliderMissingLayer}>
                <Label muted>
                  {tProgressPhotos(locale, 'progressPhotos.missingLocalFile')}
                </Label>
              </View>
            )}

            <View
              testID="photo-comparison-slider-overlay"
              style={[styles.sliderOverlay, { width: `${sliderPercent}%` }]}
            >
              {beforeItem.localUri ? (
                <Image
                  testID="photo-comparison-before-image"
                  accessibilityLabel={`${tProgressPhotos(locale, 'progressPhotos.compare.before')} · ${beforeItem.photo.diaryDate}`}
                  source={{ uri: beforeItem.localUri }}
                  blurRadius={discreetMode ? 24 : 0}
                  resizeMode="cover"
                  style={[
                    styles.sliderFullImage,
                    stageWidth > 0 ? { width: stageWidth } : null,
                    discreetMode ? { opacity: 0.35 } : null,
                  ]}
                />
              ) : (
                <View
                  style={[
                    styles.sliderMissingLayer,
                    stageWidth > 0 ? { width: stageWidth } : null,
                  ]}
                >
                  <Label muted>
                    {tProgressPhotos(locale, 'progressPhotos.missingLocalFile')}
                  </Label>
                </View>
              )}
            </View>

            {discreetMode ? (
              <View
                testID="photo-comparison-slider-blur"
                pointerEvents="none"
                style={[
                  styles.discreetOverlay,
                  { backgroundColor: theme.raised },
                ]}
              >
                <Text
                  style={[styles.discreetOverlayText, { color: theme.text }]}
                >
                  {locale === 'fr'
                    ? 'Mode discret actif · Photo floutée'
                    : 'Discreet mode active · Photo blurred'}
                </Text>
              </View>
            ) : null}

            <View
              pointerEvents="none"
              style={[
                styles.sliderDivider,
                { left: `${sliderPercent}%`, backgroundColor: theme.accent },
              ]}
            >
              <View
                style={[
                  styles.sliderHandle,
                  {
                    backgroundColor: theme.accent,
                    borderColor: theme.surface,
                  },
                ]}
              >
                <Icon name="grip-lines" color={theme.accentText} size={18} />
              </View>
            </View>
          </View>

          <View style={styles.sliderMetaRow}>
            <Label muted>
              {`${tProgressPhotos(locale, 'progressPhotos.compare.before')}: ${beforeItem.photo.diaryDate}`}
            </Label>
            <Label muted>
              {`${tProgressPhotos(locale, 'progressPhotos.compare.after')}: ${afterItem.photo.diaryDate}`}
            </Label>
          </View>

          <Label>
            {tProgressPhotos(locale, 'progressPhotos.compare.sliderPosition', {
              percent: sliderPercent,
            })}
          </Label>

          <Row>
            <Button
              title={tProgressPhotos(
                locale,
                'progressPhotos.compare.sliderDecrease',
              )}
              secondary
              disabled={sliderPercent <= 0}
              onPress={() =>
                setSliderPercent((prev) => clampPercent(prev - 10))
              }
            />
            <Button
              title={tProgressPhotos(
                locale,
                'progressPhotos.compare.sliderIncrease',
              )}
              secondary
              disabled={sliderPercent >= 100}
              onPress={() =>
                setSliderPercent((prev) => clampPercent(prev + 10))
              }
            />
          </Row>

          <Row>
            {SLIDER_PRESETS.map((preset) => {
              const selected = sliderPercent === preset;
              const label = tProgressPhotos(
                locale,
                'progressPhotos.compare.sliderPreset',
                { percent: preset },
              );
              return (
                <Pressable
                  key={preset}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected }}
                  onPress={() => setSliderPercent(preset)}
                  style={[
                    styles.presetChip,
                    {
                      backgroundColor: selected ? theme.accent : theme.raised,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: selected ? theme.accentText : theme.text,
                      fontSize: typography.caption,
                      fontWeight: '600',
                    }}
                  >
                    {`${preset}%`}
                  </Text>
                </Pressable>
              );
            })}
          </Row>
        </Card>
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
  deltaText: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  sideBySideRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  photoPanel: {
    flex: 1,
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  panelBadge: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  sideBySideImage: {
    width: '100%',
    height: 220,
    borderRadius: radius.sm,
  },
  imageWrapper: {
    position: 'relative',
    width: '100%',
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  discreetOverlay: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    top: '40%',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discreetOverlayText: {
    fontSize: typography.caption,
    fontWeight: '600',
    textAlign: 'center',
  },
  missingPlaceholder: {
    width: '100%',
    height: 220,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm,
  },
  sliderStage: {
    width: '100%',
    height: 280,
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  sliderFullImage: {
    width: '100%',
    height: 280,
  },
  sliderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  sliderMissingLayer: {
    width: '100%',
    height: 280,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  sliderDivider: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sliderHandle: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    transform: [{ rotate: '90deg' }],
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sliderMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  presetChip: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
