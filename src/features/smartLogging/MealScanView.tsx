import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Button, Field, Row } from '../../components/ui';
import {
  tSmartLogging,
  type SmartLoggingMessageKey,
} from '../../i18n/smartLogging';
import {
  rescaleSmartLogItemQuantity,
  unconfiguredMealVisionProvider,
  type MealVisionProvider,
  type SmartLogReviewItem,
} from '../../providers/smartLogging';
import type { MealScanProposalResult } from '../../services/mealScan';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { iconTile, inset, panel, selectedSurface } from '../../theme/surfaces';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { nutrientsToNutrientValues } from '../../types/nutrition';
import { nutrientTotals } from '../nutrition/calculations';

export interface MealScanConfirmPayload {
  proposal: MealScanProposalResult;
  editedItems: SmartLogReviewItem[];
  diaryDate: string;
  mealSlotId?: string | null;
  mealName?: string;
  confirmed: true;
  requestId: string;
}

export interface MealScanViewProps {
  locale?: 'fr' | 'en';
  diaryDate: string;
  mealSlotId?: string | null;
  mealName?: string;
  provider?: MealVisionProvider;
  initialProposal?: MealScanProposalResult | null;
  onPickOrScanPhoto?: (options: {
    keepExplicit: boolean;
    diaryDate: string;
    mealSlotId?: string | null;
  }) => Promise<MealScanProposalResult | null> | MealScanProposalResult | null;
  onConfirmLog?: (payload: MealScanConfirmPayload) => Promise<void> | void;
  onRetry?: () => Promise<void> | void;
  onCancel?: () => void;
}

function formatNumber(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function initQuantityDrafts(
  items: readonly SmartLogReviewItem[],
): Record<string, string> {
  const drafts: Record<string, string> = {};
  for (const item of items) {
    drafts[item.itemId] = String(item.quantity);
  }
  return drafts;
}

function confidenceMessageKey(
  label: SmartLogReviewItem['confidenceLabel'],
): SmartLoggingMessageKey {
  if (label === 'HIGH') return 'smartLogging.common.confidence.HIGH';
  if (label === 'MEDIUM') return 'smartLogging.common.confidence.MEDIUM';
  return 'smartLogging.common.confidence.LOW';
}

export function MealScanView({
  locale = 'fr',
  diaryDate,
  mealSlotId = null,
  mealName,
  provider = unconfiguredMealVisionProvider,
  initialProposal = null,
  onPickOrScanPhoto,
  onConfirmLog,
  onRetry,
  onCancel,
}: MealScanViewProps) {
  const c = useTheme();
  const t = (
    key: SmartLoggingMessageKey,
    params?: Record<string, string | number>,
  ) => tSmartLogging(locale, key, params);

  const [keepExplicit, setKeepExplicit] = useState(false);
  const [proposal, setProposal] = useState<MealScanProposalResult | null>(
    initialProposal,
  );
  const [items, setItems] = useState<SmartLogReviewItem[]>(
    initialProposal ? [...initialProposal.items] : [],
  );
  const [quantityDrafts, setQuantityDrafts] = useState<Record<string, string>>(
    () => (initialProposal ? initQuantityDrafts(initialProposal.items) : {}),
  );
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmedCount, setConfirmedCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const lockRef = useRef(false);
  const confirmCounterRef = useRef(0);

  const selectedItems = useMemo(
    () => items.filter((item) => item.selected),
    [items],
  );

  const totalValues = useMemo(() => {
    const totals = nutrientTotals(selectedItems.map((item) => item.nutrients));
    return nutrientsToNutrientValues(totals);
  }, [selectedItems]);

  const showConfigRequired =
    !provider.isConfigured() || proposal?.providerStatus === 'CONFIG_REQUIRED';

  const runLocked = async (work: () => Promise<void>) => {
    if (lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    setActionError(null);
    try {
      await work();
    } catch {
      setActionError(t('smartLogging.common.errorGeneric'));
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  };

  const applyProposal = (next: MealScanProposalResult | null) => {
    setProposal(next);
    const nextItems = next ? [...next.items] : [];
    setItems(nextItems);
    setQuantityDrafts(initQuantityDrafts(nextItems));
    setItemErrors({});
    setConfirmedCount(null);
  };

  const handleScan = async () => {
    if (!onPickOrScanPhoto) return;
    await runLocked(async () => {
      const next = await onPickOrScanPhoto({
        keepExplicit,
        diaryDate,
        mealSlotId,
      });
      if (next) {
        applyProposal(next);
      }
    });
  };

  const handleRetry = async () => {
    await runLocked(async () => {
      setConfirmedCount(null);
      if (onRetry) {
        await onRetry();
        return;
      }
      if (onPickOrScanPhoto) {
        const next = await onPickOrScanPhoto({
          keepExplicit,
          diaryDate,
          mealSlotId,
        });
        if (next) {
          applyProposal(next);
        }
      } else {
        applyProposal(null);
      }
    });
  };

  const handleToggleItem = (itemId: string) => {
    setConfirmedCount(null);
    setActionError(null);
    setItems((prev) =>
      prev.map((item) =>
        item.itemId === itemId ? { ...item, selected: !item.selected } : item,
      ),
    );
  };

  const handleRemoveItem = (itemId: string) => {
    setConfirmedCount(null);
    setActionError(null);
    setItems((prev) => prev.filter((item) => item.itemId !== itemId));
    setQuantityDrafts((prev) => {
      const copy = { ...prev };
      delete copy[itemId];
      return copy;
    });
    setItemErrors((prev) => {
      const copy = { ...prev };
      delete copy[itemId];
      return copy;
    });
  };

  const handleQuantityChange = (itemId: string, text: string) => {
    setQuantityDrafts((prev) => ({ ...prev, [itemId]: text }));
    const normalized = text.trim().replace(',', '.');
    const parsed = Number(normalized);
    if (!normalized || !Number.isFinite(parsed) || parsed <= 0) {
      setItemErrors((prev) => ({
        ...prev,
        [itemId]: t('smartLogging.common.invalidQuantityError'),
      }));
      return;
    }
    setItemErrors((prev) => {
      const copy = { ...prev };
      delete copy[itemId];
      return copy;
    });
    setConfirmedCount(null);
    setItems((prev) =>
      prev.map((item) =>
        item.itemId === itemId
          ? rescaleSmartLogItemQuantity(item, parsed)
          : item,
      ),
    );
  };

  const handleConfirm = async () => {
    if (!proposal) return;
    if (selectedItems.length === 0) {
      setActionError(t('smartLogging.common.emptySelectionError'));
      return;
    }
    if (Object.keys(itemErrors).length > 0) {
      setActionError(t('smartLogging.common.invalidQuantityError'));
      return;
    }
    if (!onConfirmLog) return;

    await runLocked(async () => {
      confirmCounterRef.current += 1;
      const requestId = `${proposal.proposalId}-confirm-${confirmCounterRef.current}`;
      await onConfirmLog({
        proposal,
        editedItems: items,
        diaryDate,
        mealSlotId,
        mealName,
        confirmed: true,
        requestId,
      });
      setConfirmedCount(selectedItems.length);
    });
  };

  return (
    <View style={styles.container}>
      {/* Hero Scan Card */}
      <View style={[styles.card, panel(c)]}>
        <View style={styles.heroHeader}>
          <View style={iconTile(c, 44)}>
            <Icon name="camera" size={22} color={c.accent} />
          </View>
          <View style={styles.heroTitleBlock}>
            <Text style={[styles.heroTitle, { color: c.text }]}>
              {t('smartLogging.mealScan.title')}
            </Text>
            <Text style={[styles.heroSubtitle, { color: c.muted }]}>
              {t('smartLogging.mealScan.subtitle')}
            </Text>
          </View>
        </View>

        {/* Status Pill / Config Notice */}
        {showConfigRequired ? (
          <View
            style={[
              styles.alertStrip,
              {
                backgroundColor: c.raised,
                borderColor: c.danger,
              },
            ]}
          >
            <Icon name="info" size={16} color={c.danger} />
            <Text style={[styles.noticeText, { color: c.danger, flex: 1 }]}>
              {t('smartLogging.mealScan.configRequiredNotice')}
            </Text>
          </View>
        ) : (
          <View style={[styles.statusPill, inset(c)]}>
            <View style={[styles.statusDot, { backgroundColor: c.success }]} />
            <Text style={[styles.statusText, { color: c.muted }]}>
              {t('smartLogging.mealScan.providerReady', {
                name: provider.name,
              })}
            </Text>
          </View>
        )}

        {/* Estimate notice */}
        <View
          style={[
            styles.infoStrip,
            { backgroundColor: c.raised, borderColor: c.edge },
          ]}
        >
          <Icon name="info" size={15} color={c.accent} />
          <Text style={[styles.noticeText, { color: c.muted, flex: 1 }]}>
            {t('smartLogging.common.estimateWarning')}
          </Text>
        </View>

        {proposal?.providerStatus === 'OFFLINE' ? (
          <View
            style={[
              styles.alertStrip,
              { backgroundColor: c.raised, borderColor: c.danger },
            ]}
          >
            <Text style={[styles.noticeText, { color: c.danger }]}>
              {t('smartLogging.common.providerOffline')}
            </Text>
          </View>
        ) : null}
        {proposal?.providerStatus === 'UNAVAILABLE' ? (
          <View
            style={[
              styles.alertStrip,
              { backgroundColor: c.raised, borderColor: c.danger },
            ]}
          >
            <Text style={[styles.noticeText, { color: c.danger }]}>
              {t('smartLogging.common.providerUnavailable')}
            </Text>
          </View>
        ) : null}

        {/* Privacy Opt-In Strip */}
        <View
          style={[
            styles.privacyBox,
            { backgroundColor: c.raised, borderColor: c.border },
          ]}
        >
          <View style={styles.privacyHeader}>
            <Icon name="lock" size={15} color={c.muted} />
            <Text style={[styles.privacyStatus, { color: c.text, flex: 1 }]}>
              {keepExplicit
                ? t('smartLogging.mealScan.keepImageOn')
                : t('smartLogging.mealScan.keepImageOff')}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('smartLogging.mealScan.keepImageToggle')}
              accessibilityState={{ disabled: busy, selected: keepExplicit }}
              disabled={busy}
              onPress={() => setKeepExplicit((prev) => !prev)}
              style={({ pressed }) => [
                styles.togglePill,
                keepExplicit
                  ? selectedSurface(c)
                  : {
                      backgroundColor: c.surface,
                      borderColor: c.edge,
                      borderWidth: 1,
                    },
                (pressed || busy) && { opacity: 0.72 },
              ]}
            >
              <Text
                style={[
                  styles.togglePillText,
                  { color: keepExplicit ? c.accent : c.muted },
                ]}
              >
                {t('smartLogging.mealScan.keepImageToggle')}
              </Text>
            </Pressable>
          </View>
          <Text style={[styles.privacyHint, { color: c.muted }]}>
            {keepExplicit
              ? t('smartLogging.mealScan.tempImageKeepActiveNote')
              : t('smartLogging.mealScan.tempImageAutoDeleteNote')}
          </Text>
        </View>

        {/* Primary Action Bar */}
        <View style={styles.actionsColumn}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              proposal
                ? t('smartLogging.mealScan.rescanButton')
                : t('smartLogging.mealScan.scanButton')
            }
            accessibilityState={{ disabled: busy || !onPickOrScanPhoto }}
            disabled={busy || !onPickOrScanPhoto}
            onPress={() => void handleScan()}
            style={({ pressed }) => [
              styles.primaryCta,
              {
                backgroundColor: c.primary,
                opacity: busy || !onPickOrScanPhoto ? 0.55 : pressed ? 0.85 : 1,
              },
            ]}
          >
            <Icon name="camera" size={19} color={c.onPrimary} />
            <Text style={[styles.primaryCtaText, { color: c.onPrimary }]}>
              {busy
                ? locale === 'fr'
                  ? 'Analyse en cours…'
                  : 'Analyzing…'
                : proposal
                  ? t('smartLogging.mealScan.rescanButton')
                  : t('smartLogging.mealScan.scanButton')}
            </Text>
          </Pressable>

          {proposal || onRetry || onCancel ? (
            <Row>
              {proposal || onRetry ? (
                <Button
                  title={t('smartLogging.common.retry')}
                  secondary
                  disabled={busy}
                  onPress={() => void handleRetry()}
                />
              ) : null}
              {onCancel ? (
                <Button
                  title={t('smartLogging.common.cancel')}
                  secondary
                  disabled={busy}
                  onPress={onCancel}
                />
              ) : null}
            </Row>
          ) : null}
        </View>

        {proposal &&
        (proposal.tempImagePurged || proposal.tempImageKeptExplicitly) ? (
          <View style={styles.purgeRow}>
            <Icon name="check" size={14} color={c.success} />
            <Text style={[styles.privacyHint, { color: c.muted, flex: 1 }]}>
              {proposal.tempImagePurged
                ? t('smartLogging.mealScan.tempImagePurgedNotice')
                : t('smartLogging.mealScan.tempImageKeptNotice')}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Review & Confirmation Panel */}
      {proposal ? (
        <View style={[styles.card, panel(c)]}>
          <View style={styles.reviewHeader}>
            <Text style={[styles.reviewTitle, { color: c.text }]}>
              {t('smartLogging.common.reviewTitle')}
            </Text>
            {mealName ? (
              <View style={[styles.slotBadge, selectedSurface(c)]}>
                <Text style={[styles.slotBadgeText, { color: c.accent }]}>
                  {mealName}
                </Text>
              </View>
            ) : null}
          </View>

          {items.length === 0 ? (
            <View style={[styles.emptyBox, inset(c)]}>
              <Text style={[styles.noticeText, { color: c.muted }]}>
                {t('smartLogging.common.emptyProposal')}
              </Text>
            </View>
          ) : (
            <View style={styles.itemsList}>
              {items.map((item) => {
                const macros = nutrientsToNutrientValues(item.nutrients);
                const hasMacros = Object.keys(item.nutrients).length > 0;
                const confidenceTone =
                  item.confidenceLabel === 'HIGH'
                    ? c.success
                    : item.confidenceLabel === 'MEDIUM'
                      ? c.warning
                      : c.muted;

                return (
                  <View
                    key={item.itemId}
                    style={[
                      styles.itemBox,
                      {
                        backgroundColor: c.raised,
                        borderColor: item.selected ? c.accent : c.border,
                        opacity: item.selected ? 1 : 0.56,
                      },
                    ]}
                  >
                    <View style={styles.itemHeaderRow}>
                      <Text
                        style={[styles.itemName, { color: c.text, flex: 1 }]}
                      >
                        {item.foodName}
                      </Text>
                      {hasMacros ? (
                        <Text style={[styles.itemKcal, { color: c.text }]}>
                          {`${formatNumber(macros.calories)} kcal`}
                        </Text>
                      ) : null}
                    </View>

                    {/* Micro Badges */}
                    <View style={styles.badgesRow}>
                      <View
                        style={[
                          styles.microPill,
                          {
                            backgroundColor: c.surface,
                            borderColor: c.edge,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.miniDot,
                            { backgroundColor: confidenceTone },
                          ]}
                        />
                        <Text
                          style={[styles.badgeText, { color: confidenceTone }]}
                        >
                          {t(confidenceMessageKey(item.confidenceLabel))}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.microPill,
                          {
                            backgroundColor: c.surface,
                            borderColor: c.edge,
                          },
                        ]}
                      >
                        <Text style={[styles.badgeText, { color: c.muted }]}>
                          {item.matchedFoodId
                            ? t('smartLogging.common.matchedBadge')
                            : t('smartLogging.common.unmatchedBadge')}
                        </Text>
                      </View>
                      {item.isEstimate ? (
                        <View
                          style={[
                            styles.microPill,
                            {
                              backgroundColor: c.surface,
                              borderColor: c.edge,
                            },
                          ]}
                        >
                          <Text style={[styles.badgeText, { color: c.muted }]}>
                            {t('smartLogging.common.estimateBadge')}
                          </Text>
                        </View>
                      ) : null}
                      <View
                        style={[
                          styles.microPill,
                          {
                            backgroundColor: item.selected
                              ? c.selected
                              : c.surface,
                            borderColor: item.selected ? c.accent : c.edge,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            { color: item.selected ? c.accent : c.muted },
                          ]}
                        >
                          {item.selected
                            ? t('smartLogging.common.includedTag')
                            : t('smartLogging.common.excludedTag')}
                        </Text>
                      </View>
                    </View>

                    {/* Quantity + Unit */}
                    <View style={styles.qtyRow}>
                      <View style={styles.qtyFieldWrap}>
                        <Field
                          label={t('smartLogging.common.quantityForItem', {
                            name: item.foodName,
                          })}
                          value={
                            quantityDrafts[item.itemId] ?? String(item.quantity)
                          }
                          onChangeText={(value) =>
                            handleQuantityChange(item.itemId, value)
                          }
                          keyboardType="decimal-pad"
                        />
                      </View>
                      <View style={styles.unitMeta}>
                        <Text style={[styles.unitText, { color: c.text }]}>
                          {t('smartLogging.common.unitValue', {
                            unit: item.unit,
                          })}
                        </Text>
                        {item.estimatedGrams !== undefined ? (
                          <Text style={[styles.unitSub, { color: c.muted }]}>
                            {t('smartLogging.common.estimatedGrams', {
                              grams: formatNumber(item.estimatedGrams),
                            })}
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    {itemErrors[item.itemId] ? (
                      <Text style={[styles.errorText, { color: c.danger }]}>
                        {itemErrors[item.itemId]}
                      </Text>
                    ) : null}

                    {/* Cime Macro Dots Row */}
                    {hasMacros ? (
                      <View style={styles.macroRow}>
                        <View style={styles.macroPill}>
                          <View
                            style={[
                              styles.macroDot,
                              { backgroundColor: c.protein },
                            ]}
                          />
                          <Text style={[styles.macroLabel, { color: c.muted }]}>
                            {`P ${formatNumber(macros.proteinG)} g`}
                          </Text>
                        </View>
                        <View style={styles.macroPill}>
                          <View
                            style={[
                              styles.macroDot,
                              { backgroundColor: c.carbs },
                            ]}
                          />
                          <Text style={[styles.macroLabel, { color: c.muted }]}>
                            {`G ${formatNumber(macros.carbsG)} g`}
                          </Text>
                        </View>
                        <View style={styles.macroPill}>
                          <View
                            style={[
                              styles.macroDot,
                              { backgroundColor: c.fat },
                            ]}
                          />
                          <Text style={[styles.macroLabel, { color: c.muted }]}>
                            {`L ${formatNumber(macros.fatG)} g`}
                          </Text>
                        </View>
                      </View>
                    ) : (
                      <Text style={[styles.noticeText, { color: c.muted }]}>
                        {t('smartLogging.common.unmatchedMacros')}
                      </Text>
                    )}

                    {/* Item Actions */}
                    <Row>
                      <Button
                        title={
                          item.selected
                            ? t('smartLogging.common.excludeItem', {
                                name: item.foodName,
                              })
                            : t('smartLogging.common.includeItem', {
                                name: item.foodName,
                              })
                        }
                        secondary
                        disabled={busy}
                        onPress={() => handleToggleItem(item.itemId)}
                      />
                      <Button
                        title={t('smartLogging.common.removeItem', {
                          name: item.foodName,
                        })}
                        secondary
                        disabled={busy}
                        onPress={() => handleRemoveItem(item.itemId)}
                      />
                    </Row>
                  </View>
                );
              })}
            </View>
          )}

          {/* Cime Macro Summary Footer */}
          <View
            style={[
              styles.summaryBox,
              { backgroundColor: c.raised, borderColor: c.edge },
            ]}
          >
            <Text style={[styles.totalText, { color: c.text }]}>
              {t('smartLogging.common.totalSummary', {
                count: selectedItems.length,
                kcal: formatNumber(totalValues.calories),
                protein: formatNumber(totalValues.proteinG),
                carbs: formatNumber(totalValues.carbsG),
                fat: formatNumber(totalValues.fatG),
              })}
            </Text>
            <View style={styles.macroRow}>
              <View style={styles.macroPill}>
                <View
                  style={[styles.macroDot, { backgroundColor: c.protein }]}
                />
                <Text style={[styles.macroLabel, { color: c.muted }]}>
                  {`P ${formatNumber(totalValues.proteinG)} g`}
                </Text>
              </View>
              <View style={styles.macroPill}>
                <View style={[styles.macroDot, { backgroundColor: c.carbs }]} />
                <Text style={[styles.macroLabel, { color: c.muted }]}>
                  {`G ${formatNumber(totalValues.carbsG)} g`}
                </Text>
              </View>
              <View style={styles.macroPill}>
                <View style={[styles.macroDot, { backgroundColor: c.fat }]} />
                <Text style={[styles.macroLabel, { color: c.muted }]}>
                  {`L ${formatNumber(totalValues.fatG)} g`}
                </Text>
              </View>
            </View>
          </View>

          {actionError ? (
            <Text style={[styles.errorText, { color: c.danger }]}>
              {actionError}
            </Text>
          ) : null}

          {confirmedCount !== null ? (
            <View
              style={[
                styles.successBanner,
                { backgroundColor: c.raised, borderColor: c.success },
              ]}
            >
              <Icon name="check" size={16} color={c.success} />
              <Text style={[styles.successText, { color: c.success }]}>
                {t('smartLogging.common.confirmedSuccess', {
                  count: confirmedCount,
                })}
              </Text>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('smartLogging.common.confirmAndLog')}
            accessibilityState={{
              disabled:
                busy ||
                selectedItems.length === 0 ||
                Object.keys(itemErrors).length > 0 ||
                !onConfirmLog,
            }}
            disabled={
              busy ||
              selectedItems.length === 0 ||
              Object.keys(itemErrors).length > 0 ||
              !onConfirmLog
            }
            onPress={() => void handleConfirm()}
            style={({ pressed }) => [
              styles.primaryCta,
              {
                backgroundColor: c.primary,
                opacity:
                  busy ||
                  selectedItems.length === 0 ||
                  Object.keys(itemErrors).length > 0 ||
                  !onConfirmLog
                    ? 0.45
                    : pressed
                      ? 0.85
                      : 1,
              },
            ]}
          >
            <Icon name="check" size={18} color={c.onPrimary} />
            <Text style={[styles.primaryCtaText, { color: c.onPrimary }]}>
              {t('smartLogging.common.confirmAndLog')}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  card: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  heroTitleBlock: {
    flex: 1,
    gap: 2,
  },
  heroTitle: {
    fontSize: typography.heading,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  heroSubtitle: {
    fontSize: typography.caption,
    lineHeight: 19,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontSize: typography.micro,
    fontWeight: '600',
  },
  infoStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  alertStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  noticeText: {
    fontSize: typography.caption,
    lineHeight: 18,
    fontWeight: '500',
  },
  privacyBox: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 6,
  },
  privacyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  privacyStatus: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  privacyHint: {
    fontSize: typography.micro,
    lineHeight: 16,
  },
  togglePill: {
    minHeight: 32,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  togglePillText: {
    fontSize: typography.micro,
    fontWeight: '700',
  },
  actionsColumn: {
    gap: spacing.sm,
  },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
  },
  primaryCtaText: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  purgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  reviewTitle: {
    fontSize: typography.heading,
    fontWeight: '700',
    letterSpacing: -0.4,
    flex: 1,
  },
  slotBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  slotBadgeText: {
    fontSize: typography.micro,
    fontWeight: '700',
  },
  emptyBox: {
    padding: spacing.md,
  },
  itemsList: {
    gap: spacing.sm,
  },
  itemBox: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  itemHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  itemName: {
    fontSize: typography.cardTitle,
    fontWeight: '700',
  },
  itemKcal: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  microPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  miniDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  badgeText: {
    fontSize: typography.micro,
    fontWeight: '600',
  },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.md,
  },
  qtyFieldWrap: {
    flex: 1,
  },
  unitMeta: {
    paddingBottom: 10,
    alignItems: 'flex-end',
    gap: 2,
  },
  unitText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  unitSub: {
    fontSize: typography.micro,
  },
  macroRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'center',
  },
  macroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  macroDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  macroLabel: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  summaryBox: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 8,
  },
  totalText: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  successText: {
    fontSize: typography.caption,
    fontWeight: '700',
    flex: 1,
  },
});
