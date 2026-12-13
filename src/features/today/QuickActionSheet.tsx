import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Sheet } from '../../components/mobile';
import { Label } from '../../components/ui';
import { tMineral } from '../../i18n/mineralCopy';
import { tToday } from '../../i18n/today';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type { TodayQuickAction, TodayQuickActionId } from './model';

export interface QuickActionSheetProps {
  visible: boolean;
  actions: readonly TodayQuickAction[];
  locale?: 'fr' | 'en';
  onSelectAction: (actionId: TodayQuickActionId) => void;
  onScanBarcode?: () => void;
  onClose: () => void;
}

/**
 * Contextual `+` quick action sheet (§9).
 * Renders prioritized actions (including 1-tap barcode scanning) inside the shared `<Sheet>`.
 */
export function QuickActionSheet({
  visible,
  actions,
  locale = 'fr',
  onSelectAction,
  onScanBarcode,
  onClose,
}: QuickActionSheetProps) {
  const c = useTheme();

  const [closingForScan, setClosingForScan] = useState(false);
  const openScanner = () => {
    if (onScanBarcode) {
      onScanBarcode();
      return;
    }
    void import('expo-router')
      .then(({ router }) => {
        router.push('/diary?action=barcode');
      })
      .catch(() => {});
  };

  const handleScanBarcode = () => {
    if (closingForScan) return;
    if (Platform.OS === 'ios') setClosingForScan(true);
    onClose();
    if (Platform.OS !== 'ios') openScanner();
  };

  const barcodeLabel = tMineral(
    locale,
    'mineral.quickAction.scanBarcode.label',
  );
  const barcodeSubtitle = tMineral(
    locale,
    'mineral.quickAction.scanBarcode.subtitle',
  );

  const renderBarcodeRow = () => (
    <Pressable
      key="SCAN_BARCODE"
      testID="quick-action-SCAN_BARCODE"
      accessibilityRole="button"
      accessibilityLabel={barcodeLabel}
      accessibilityHint={barcodeSubtitle}
      onPress={handleScanBarcode}
      style={({ pressed }) => [
        styles.actionRow,
        {
          backgroundColor: c.soft,
          borderColor: c.border,
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      <Text style={[styles.actionLabel, { color: c.accent }]}>
        {barcodeLabel}
      </Text>
      <Text style={[styles.actionSubtitle, { color: c.muted }]}>
        {barcodeSubtitle}
      </Text>
    </Pressable>
  );

  const logFoodIndex = actions.findIndex((action) => action.id === 'LOG_FOOD');

  return (
    <Sheet
      title={tToday(locale, 'today.quickSheet.title')}
      visible={visible}
      onClose={onClose}
      onDismiss={
        closingForScan
          ? () => {
              setClosingForScan(false);
              openScanner();
            }
          : undefined
      }
    >
      <Label muted>{tToday(locale, 'today.quickSheet.subtitle')}</Label>
      <View style={styles.list}>
        {actions.map((action, index) => {
          const label = tToday(locale, action.labelKey, action.params);
          const subtitle = tToday(locale, action.subtitleKey, action.params);
          const emphasized = Boolean(action.emphasized);

          return (
            <View key={action.id} style={styles.actionGroup}>
              <Pressable
                testID={`quick-action-${action.id}`}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityHint={subtitle}
                onPress={() => onSelectAction(action.id)}
                style={({ pressed }) => [
                  styles.actionRow,
                  {
                    backgroundColor: emphasized ? c.accent : c.surface,
                    borderColor: emphasized ? c.accent : c.border,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.actionLabel,
                    { color: emphasized ? c.accentText : c.text },
                  ]}
                >
                  {label}
                </Text>
                <Text
                  style={[
                    styles.actionSubtitle,
                    { color: emphasized ? c.accentText : c.muted },
                  ]}
                >
                  {subtitle}
                </Text>
              </Pressable>
              {index === logFoodIndex ? renderBarcodeRow() : null}
            </View>
          );
        })}
        {logFoodIndex === -1 ? renderBarcodeRow() : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.sm,
  },
  actionGroup: {
    gap: spacing.sm,
  },
  actionRow: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
    minHeight: 56,
    justifyContent: 'center',
    gap: spacing.xs,
  },
  actionLabel: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  actionSubtitle: {
    fontSize: typography.caption,
  },
});
