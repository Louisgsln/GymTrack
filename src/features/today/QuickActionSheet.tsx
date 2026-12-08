import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Label } from '../../components/ui';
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
 * Renders prioritized actions with localized FR/EN labels, subtitles, and accessible dispatch.
 */
export function QuickActionSheet({
  visible,
  actions,
  locale = 'fr',
  onSelectAction,
  onClose,
}: QuickActionSheetProps) {
  const c = useTheme();

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { backgroundColor: c.surface, borderColor: c.border },
          ]}
        >
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <Label large>{tToday(locale, 'today.quickSheet.title')}</Label>
              <Label muted>{tToday(locale, 'today.quickSheet.subtitle')}</Label>
            </View>
            <Button
              title={tToday(locale, 'today.quickSheet.close')}
              secondary
              onPress={onClose}
            />
          </View>

          <ScrollView contentContainerStyle={styles.list}>
            {actions.map((action) => {
              const label = tToday(locale, action.labelKey, action.params);
              const subtitle = tToday(
                locale,
                action.subtitleKey,
                action.params,
              );
              const emphasized = Boolean(action.emphasized);

              return (
                <Pressable
                  key={action.id}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityHint={subtitle}
                  onPress={() => onSelectAction(action.id)}
                  style={({ pressed }) => [
                    styles.actionRow,
                    {
                      backgroundColor: emphasized ? c.accent : c.raised,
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
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  sheet: {
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
    maxHeight: '85%',
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  headerCopy: {
    flexShrink: 1,
    gap: spacing.xs,
  },
  list: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  actionRow: {
    borderRadius: radius.sm,
    borderWidth: 1,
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
