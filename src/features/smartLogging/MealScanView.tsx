import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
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
      <Card>
        <Label large>{t('smartLogging.mealScan.title')}</Label>
        <Label muted>{t('smartLogging.mealScan.subtitle')}</Label>

        <View
          style={[
            styles.noticeBanner,
            { backgroundColor: c.raised, borderColor: c.border },
          ]}
        >
          <Text style={[styles.noticeText, { color: c.text }]}>
            {t('smartLogging.common.estimateWarning')}
          </Text>
        </View>

        {showConfigRequired ? (
          <View
            style={[
              styles.noticeBanner,
              { backgroundColor: c.raised, borderColor: c.danger },
            ]}
          >
            <Text style={[styles.noticeText, { color: c.danger }]}>
              {t('smartLogging.mealScan.configRequiredNotice')}
            </Text>
          </View>
        ) : (
          <Label muted>
            {t('smartLogging.mealScan.providerReady', { name: provider.name })}
          </Label>
        )}

        {proposal?.providerStatus === 'OFFLINE' ? (
          <Text style={[styles.noticeText, { color: c.danger }]}>
            {t('smartLogging.common.providerOffline')}
          </Text>
        ) : null}
        {proposal?.providerStatus === 'UNAVAILABLE' ? (
          <Text style={[styles.noticeText, { color: c.danger }]}>
            {t('smartLogging.common.providerUnavailable')}
          </Text>
        ) : null}

        <View
          style={[
            styles.privacyBox,
            { backgroundColor: c.background, borderColor: c.border },
          ]}
        >
          <Button
            title={t('smartLogging.mealScan.keepImageToggle')}
            secondary={!keepExplicit}
            selected={keepExplicit}
            disabled={busy}
            onPress={() => setKeepExplicit((prev) => !prev)}
          />
          <Label muted>
            {keepExplicit
              ? t('smartLogging.mealScan.keepImageOn')
              : t('smartLogging.mealScan.keepImageOff')}
          </Label>
          <Label muted>
            {keepExplicit
              ? t('smartLogging.mealScan.tempImageKeepActiveNote')
              : t('smartLogging.mealScan.tempImageAutoDeleteNote')}
          </Label>
        </View>

        <Row>
          <Button
            title={
              proposal
                ? t('smartLogging.mealScan.rescanButton')
                : t('smartLogging.mealScan.scanButton')
            }
            disabled={busy || !onPickOrScanPhoto}
            onPress={() => void handleScan()}
          />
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

        {proposal ? (
          <Label muted>
            {proposal.tempImagePurged
              ? t('smartLogging.mealScan.tempImagePurgedNotice')
              : proposal.tempImageKeptExplicitly
                ? t('smartLogging.mealScan.tempImageKeptNotice')
                : ''}
          </Label>
        ) : null}
      </Card>

      {proposal ? (
        <Card>
          <Label large>{t('smartLogging.common.reviewTitle')}</Label>

          {items.length === 0 ? (
            <Label muted>{t('smartLogging.common.emptyProposal')}</Label>
          ) : (
            items.map((item) => {
              const macros = nutrientsToNutrientValues(item.nutrients);
              const hasMacros = Object.keys(item.nutrients).length > 0;
              return (
                <View
                  key={item.itemId}
                  style={[
                    styles.itemBox,
                    {
                      backgroundColor: c.background,
                      borderColor: item.selected ? c.accent : c.border,
                      opacity: item.selected ? 1 : 0.6,
                    },
                  ]}
                >
                  <Row>
                    <Text style={[styles.itemName, { color: c.text }]}>
                      {item.foodName}
                    </Text>
                    <Text style={[styles.badge, { color: c.muted }]}>
                      {t(confidenceMessageKey(item.confidenceLabel))}
                    </Text>
                    <Text style={[styles.badge, { color: c.muted }]}>
                      {item.matchedFoodId
                        ? t('smartLogging.common.matchedBadge')
                        : t('smartLogging.common.unmatchedBadge')}
                    </Text>
                    {item.isEstimate ? (
                      <Text style={[styles.badge, { color: c.muted }]}>
                        {t('smartLogging.common.estimateBadge')}
                      </Text>
                    ) : null}
                    <Text style={[styles.badge, { color: c.muted }]}>
                      {item.selected
                        ? t('smartLogging.common.includedTag')
                        : t('smartLogging.common.excludedTag')}
                    </Text>
                  </Row>

                  <Row>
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
                    <Label muted>
                      {t('smartLogging.common.unitValue', { unit: item.unit })}
                    </Label>
                    {item.estimatedGrams !== undefined ? (
                      <Label muted>
                        {t('smartLogging.common.estimatedGrams', {
                          grams: formatNumber(item.estimatedGrams),
                        })}
                      </Label>
                    ) : null}
                  </Row>

                  {itemErrors[item.itemId] ? (
                    <Text style={[styles.errorText, { color: c.danger }]}>
                      {itemErrors[item.itemId]}
                    </Text>
                  ) : null}

                  <Label muted>
                    {hasMacros
                      ? t('smartLogging.common.itemMacros', {
                          kcal: formatNumber(macros.calories),
                          protein: formatNumber(macros.proteinG),
                          carbs: formatNumber(macros.carbsG),
                          fat: formatNumber(macros.fatG),
                        })
                      : t('smartLogging.common.unmatchedMacros')}
                  </Label>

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
            })
          )}

          <Text style={[styles.totalText, { color: c.text }]}>
            {t('smartLogging.common.totalSummary', {
              count: selectedItems.length,
              kcal: formatNumber(totalValues.calories),
              protein: formatNumber(totalValues.proteinG),
              carbs: formatNumber(totalValues.carbsG),
              fat: formatNumber(totalValues.fatG),
            })}
          </Text>

          {actionError ? (
            <Text style={[styles.errorText, { color: c.danger }]}>
              {actionError}
            </Text>
          ) : null}

          {confirmedCount !== null ? (
            <Text style={[styles.successText, { color: c.accent }]}>
              {t('smartLogging.common.confirmedSuccess', {
                count: confirmedCount,
              })}
            </Text>
          ) : null}

          <Button
            title={t('smartLogging.common.confirmAndLog')}
            disabled={
              busy ||
              selectedItems.length === 0 ||
              Object.keys(itemErrors).length > 0 ||
              !onConfirmLog
            }
            onPress={() => void handleConfirm()}
          />
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  noticeBanner: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  noticeText: {
    fontSize: typography.caption,
    fontWeight: '500',
  },
  privacyBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  itemBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
  itemName: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  badge: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  totalText: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  successText: {
    fontSize: typography.body,
    fontWeight: '700',
  },
});
