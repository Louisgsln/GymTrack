import type { PropsWithChildren, ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from './AppText';
import { Icon } from './Icon';
import type { IconName } from '../theme/icons';
import { useTheme } from '../theme/useTheme';
import { usePreferences } from '../store/preferences';

export function Heading({
  title,
  detail,
  action,
  testID,
}: {
  title: string;
  detail?: string;
  action?: ReactNode;
  testID?: string;
}) {
  const c = useTheme();
  return (
    <View style={s.heading}>
      <View style={s.grow}>
        {detail && (
          <AppText
            style={{
              color: c.muted,
              fontSize: 13,
              fontWeight: '500',
              marginBottom: 3,
            }}
          >
            {detail}
          </AppText>
        )}
        <AppText
          accessibilityRole="header"
          testID={testID}
          style={{
            color: c.text,
            fontSize: 38,
            lineHeight: 44,
            letterSpacing: -1.55,
            fontWeight: '700',
          }}
        >
          {title}
        </AppText>
      </View>
      {action}
    </View>
  );
}
export function CircleAction({
  icon,
  label,
  onPress,
  testID,
  primary = false,
  selected,
  disabled = false,
}: {
  icon: IconName;
  label: string;
  onPress(): void;
  testID?: string;
  primary?: boolean;
  selected?: boolean;
  disabled?: boolean;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      disabled={disabled}
      accessibilityState={{ disabled, selected }}
      onPress={onPress}
      style={({ pressed }) => [
        s.circle,
        {
          backgroundColor: primary ? c.accent : c.soft,
          opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
        },
      ]}
    >
      <Icon name={icon} color={primary ? c.accentText : c.accent} size={20} />
    </Pressable>
  );
}
export function Group({ children }: PropsWithChildren) {
  const c = useTheme();
  return (
    <View
      style={{
        backgroundColor: c.surface,
        borderRadius: 18,
        overflow: 'hidden',
      }}
    >
      {children}
    </View>
  );
}
export function MenuRow({
  label,
  detail,
  icon,
  onPress,
  selected,
  destructive,
  testID,
  trailing,
  accessibilityLabel,
  disabled = false,
}: {
  label: string;
  detail?: string;
  icon?: IconName;
  onPress(): void;
  selected?: boolean;
  destructive?: boolean;
  testID?: string;
  trailing?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        s.row,
        {
          backgroundColor: pressed ? c.raised : c.surface,
          borderColor: c.border,
          opacity: disabled ? 0.45 : 1,
        },
      ]}
    >
      {icon && (
        <View style={[s.token, { backgroundColor: c.soft }]}>
          <Icon
            name={icon}
            size={19}
            color={destructive ? c.danger : c.accent}
          />
        </View>
      )}
      <View style={s.grow}>
        <AppText
          style={{
            fontWeight: '600',
            color: destructive ? c.danger : c.text,
            fontSize: 16,
          }}
        >
          {label}
        </AppText>
        {detail && (
          <AppText style={{ color: c.muted, fontSize: 13, marginTop: 3 }}>
            {detail}
          </AppText>
        )}
      </View>
      {trailing && (
        <AppText style={{ color: c.muted, fontSize: 14, maxWidth: '35%' }}>
          {trailing}
        </AppText>
      )}
      {(selected === undefined || selected) && (
        <Icon
          name={selected ? 'check' : 'chevron-right'}
          color={selected ? c.accent : c.muted}
          size={17}
        />
      )}
    </Pressable>
  );
}
export function SectionTitle({ children }: PropsWithChildren) {
  const c = useTheme();
  return (
    <AppText
      accessibilityRole="header"
      style={{
        fontWeight: '600',
        fontSize: 19,
        letterSpacing: -0.45,
        color: c.text,
        marginTop: 5,
      }}
    >
      {children}
    </AppText>
  );
}
export function Sheet({
  title,
  visible,
  onClose,
  children,
}: PropsWithChildren<{ title: string; visible: boolean; onClose(): void }>) {
  const c = useTheme(),
    locale = usePreferences((s) => s.locale);
  if (!visible) return null;
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={s.shade}>
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <SafeAreaView
          accessibilityViewIsModal
          edges={['bottom', 'left', 'right']}
          style={[s.sheet, { backgroundColor: c.background }]}
        >
          <View style={s.sheetHead}>
            <AppText
              accessibilityRole="header"
              style={{
                flex: 1,
                fontSize: 23,
                fontWeight: '700',
                letterSpacing: -0.6,
                color: c.text,
              }}
            >
              {title}
            </AppText>
            <CircleAction
              testID="sheet-close"
              icon="x"
              label={locale === 'fr' ? 'Fermer' : 'Close'}
              onPress={onClose}
            />
          </View>
          <ScrollView
            automaticallyAdjustKeyboardInsets
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 10, paddingBottom: 16 }}
          >
            {children}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    justifyContent: 'space-between',
  },
  grow: { flex: 1, minWidth: 0 },
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  token: {
    width: 33,
    height: 33,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shade: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    backgroundColor: 'rgba(18,36,35,0.38)',
  },
  sheet: {
    width: '100%',
    maxWidth: 650,
    maxHeight: '88%',
    paddingHorizontal: 20,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
  },
  sheetHead: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    paddingTop: 18,
    paddingBottom: 12,
  },
});
