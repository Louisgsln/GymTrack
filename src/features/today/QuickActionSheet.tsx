import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import type { IconName } from '../../theme/icons';
import { Sheet } from '../../components/mobile';
import { Label } from '../../components/ui';
import { tMineral } from '../../i18n/mineralCopy';
import { tToday } from '../../i18n/today';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { iconTile } from '../../theme/surfaces';
import type { TodayQuickAction, TodayQuickActionId } from './model';

const actionIcons = {
  RESUME_WORKOUT: 'play',
  START_WORKOUT: 'dumbbell',
  PLAN_RUN: 'runner',
  LOG_FOOD: 'utensils',
  QUICK_ADD: 'zap',
  LOG_WATER: 'droplets',
  LOG_WEIGHT: 'scale',
  LOG_ACTIVITY: 'activity',
  COMPLETE_DAY: 'check',
  REOPEN_DAY: 'refresh-cw',
  SCAN_BARCODE: 'scan-barcode',
} satisfies Record<TodayQuickActionId | 'SCAN_BARCODE', IconName>;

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

  const renderAction = (
    id: keyof typeof actionIcons,
    label: string,
    subtitle: string,
    emphasized = false,
  ) => (
    <Pressable
      testID={'quick-action-' + id}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={subtitle}
      onPress={
        id === 'SCAN_BARCODE' ? handleScanBarcode : () => onSelectAction(id)
      }
      style={({ pressed }) => [
        styles.actionRow,
        {
          backgroundColor: emphasized ? c.primary : c.raised,
          borderColor: emphasized ? c.primary : c.edge,
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      <View
        style={[
          iconTile(c, 38),
          emphasized && {
            backgroundColor: c.onPrimary,
            borderColor: c.onPrimary,
          },
        ]}
      >
        <Icon
          name={actionIcons[id]}
          size={21}
          color={emphasized ? c.primary : c.accent}
        />
      </View>
      <View style={styles.copy}>
        <Text
          style={[
            styles.actionLabel,
            { color: emphasized ? c.onPrimary : c.text },
          ]}
        >
          {label}
        </Text>
        <Text
          style={[
            styles.actionSubtitle,
            { color: emphasized ? c.onPrimary : c.muted },
          ]}
        >
          {subtitle}
        </Text>
      </View>
    </Pressable>
  );

  const barcode = renderAction('SCAN_BARCODE', barcodeLabel, barcodeSubtitle);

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
              {renderAction(action.id, label, subtitle, emphasized)}
              {index === logFoodIndex ? barcode : null}
            </View>
          );
        })}
        {logFoodIndex === -1 ? barcode : null}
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
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    minHeight: 56,
  },
  copy: { flex: 1, gap: 2 },
  actionLabel: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  actionSubtitle: {
    fontSize: typography.caption,
  },
});
