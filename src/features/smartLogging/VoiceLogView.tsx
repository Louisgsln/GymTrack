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
  unconfiguredSpeechProvider,
  type SmartLogReviewItem,
  type SpeechProvider,
} from '../../providers/smartLogging';
import type { VoiceLogProposalResult } from '../../services/voiceLogging';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { nutrientsToNutrientValues } from '../../types/nutrition';
import { nutrientTotals } from '../nutrition/calculations';

export interface VoiceLogConfirmPayload {
  proposal: VoiceLogProposalResult;
  editedItems: SmartLogReviewItem[];
  diaryDate: string;
  mealSlotId?: string | null;
  mealName?: string;
  confirmed: true;
  requestId: string;
}

export interface VoiceLogViewProps {
  locale?: 'fr' | 'en';
  diaryDate: string;
  mealSlotId?: string | null;
  mealName?: string;
  speechProvider?: SpeechProvider;
  initialTranscript?: string;
  initialProposal?: VoiceLogProposalResult | null;
  onRecordVoice?: (options: {
    locale: 'fr' | 'en';
    diaryDate: string;
    mealSlotId?: string | null;
  }) => Promise<VoiceLogProposalResult | null> | VoiceLogProposalResult | null;
  onParseTranscript?: (
    transcript: string,
  ) => Promise<VoiceLogProposalResult | null> | VoiceLogProposalResult | null;
  onConfirmLog?: (payload: VoiceLogConfirmPayload) => Promise<void> | void;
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

export function VoiceLogView({
  locale = 'fr',
  diaryDate,
  mealSlotId = null,
  mealName,
  speechProvider = unconfiguredSpeechProvider,
  initialTranscript = '',
  initialProposal = null,
  onRecordVoice,
  onParseTranscript,
  onConfirmLog,
  onRetry,
  onCancel,
}: VoiceLogViewProps) {
  const c = useTheme();
  const t = (
    key: SmartLoggingMessageKey,
    params?: Record<string, string | number>,
  ) => tSmartLogging(locale, key, params);

  const [transcript, setTranscript] = useState(
    initialProposal?.rawTranscript || initialTranscript,
  );
  const [proposal, setProposal] = useState<VoiceLogProposalResult | null>(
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
    !speechProvider.isConfigured() ||
    proposal?.speechStatus === 'CONFIG_REQUIRED' ||
    proposal?.providerStatus === 'CONFIG_REQUIRED';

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

  const applyProposal = (next: VoiceLogProposalResult | null) => {
    setProposal(next);
    const nextItems = next ? [...next.items] : [];
    setItems(nextItems);
    setQuantityDrafts(initQuantityDrafts(nextItems));
    setItemErrors({});
    setConfirmedCount(null);
    if (next && next.rawTranscript) {
      setTranscript(next.rawTranscript);
    }
  };

  const handleRecordVoice = async () => {
    if (!onRecordVoice) return;
    await runLocked(async () => {
      const next = await onRecordVoice({
        locale,
        diaryDate,
        mealSlotId,
      });
      if (next) {
        applyProposal(next);
      }
    });
  };

  const handleParseText = async () => {
    const cleaned = transcript.trim();
    if (!cleaned) {
      setActionError(t('smartLogging.voiceLog.emptyTranscriptError'));
      return;
    }
    if (!onParseTranscript) return;
    await runLocked(async () => {
      const next = await onParseTranscript(cleaned);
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
      if (transcript.trim() && onParseTranscript) {
        const next = await onParseTranscript(transcript.trim());
        if (next) {
          applyProposal(next);
        }
        return;
      }
      applyProposal(null);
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
        <Label large>{t('smartLogging.voiceLog.title')}</Label>
        <Label muted>{t('smartLogging.voiceLog.subtitle')}</Label>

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
              {t('smartLogging.voiceLog.configRequiredNotice')}
            </Text>
          </View>
        ) : (
          <Label muted>
            {t('smartLogging.voiceLog.providerReady', {
              name: speechProvider.name,
            })}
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

        <Field
          label={t('smartLogging.voiceLog.transcriptLabel')}
          placeholder={t('smartLogging.voiceLog.transcriptPlaceholder')}
          value={transcript}
          onChangeText={(value) => {
            setTranscript(value);
            setActionError(null);
          }}
          multiline
        />

        <Row>
          {onRecordVoice ? (
            <Button
              title={t('smartLogging.voiceLog.recordButton')}
              secondary={!speechProvider.isConfigured()}
              disabled={busy}
              onPress={() => void handleRecordVoice()}
            />
          ) : null}
          <Button
            title={t('smartLogging.voiceLog.parseButton')}
            disabled={busy || !onParseTranscript}
            onPress={() => void handleParseText()}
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

        {actionError && !proposal ? (
          <Text style={[styles.errorText, { color: c.danger }]}>
            {actionError}
          </Text>
        ) : null}
      </Card>

      {proposal ? (
        <Card>
          <Label large>{t('smartLogging.common.reviewTitle')}</Label>

          {proposal.rawTranscript ? (
            <View
              style={[
                styles.transcriptBox,
                { backgroundColor: c.background, borderColor: c.border },
              ]}
            >
              <Label muted>
                {t('smartLogging.voiceLog.rawTranscriptTitle')}
              </Label>
              <Text style={[styles.transcriptText, { color: c.text }]}>
                {proposal.rawTranscript}
              </Text>
            </View>
          ) : null}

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
  transcriptBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  transcriptText: {
    fontSize: typography.body,
    fontWeight: '500',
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
