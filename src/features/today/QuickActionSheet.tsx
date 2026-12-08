import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Sheet } from '../../components/mobile';
import { Label } from '../../components/ui';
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
  onClose: () => void;
}

/**
 * Contextual `+` quick action sheet (§9).
 * Renders prioritized actions inside the shared Minéral `<Sheet>` with backdrop close and safe area.
 */
export function QuickActionSheet({
  visible,
  actions,
  locale = 'fr',
  onSelectAction,
  onClose,
}: QuickActionSheetProps) {
  const c = useTheme();

  return (
    <Sheet
      title={tToday(locale, 'today.quickSheet.title')}
      visible={visible}
      onClose={onClose}
    >
      <Label muted>{tToday(locale, 'today.quickSheet.subtitle')}</Label>
      <View style={styles.list}>
        {actions.map((action) => {
          const label = tToday(locale, action.labelKey, action.params);
          const subtitle = tToday(locale, action.subtitleKey, action.params);
          const emphasized = Boolean(action.emphasized);

          return (
            <Pressable
              key={action.id}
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
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: {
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
