import {
  Children,
  createContext,
  useContext,
  useMemo,
  useState,
  type PropsWithChildren,
  type ReactNode,
} from 'react';
import * as RN from 'react-native';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from './AppText';
import { Icon } from './Icon';
import type { IconName } from '../theme/icons';
import { useTheme } from '../theme/useTheme';
import { iconTile, panel, selectedSurface } from '../theme/surfaces';
import { radius } from '../theme/radius';
import { usePreferences } from '../store/preferences';
import { tMineral } from '../i18n/mineralCopy';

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
            fontSize: 34,
            lineHeight: 42,
            letterSpacing: -1.55,
            fontWeight: '800',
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
        iconTile(c, 44),
        {
          ...(selected && selectedSurface(c)),
          ...(primary && {
            backgroundColor: c.primary,
            borderColor: c.primary,
          }),
          opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
        },
      ]}
    >
      <Icon name={icon} color={primary ? c.onPrimary : c.accent} size={21} />
    </Pressable>
  );
}
const LastInGroup = createContext(false);

export function Group({ children }: PropsWithChildren) {
  const c = useTheme();
  const rows = Children.toArray(children);
  return (
    <View
      style={{
        ...panel(c),
        overflow: 'hidden',
      }}
    >
      {Children.map(rows, (row, index) => (
        <LastInGroup.Provider value={index === rows.length - 1}>
          {row}
        </LastInGroup.Provider>
      ))}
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
  const last = useContext(LastInGroup);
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
          backgroundColor: pressed ? c.soft : selected ? c.selected : c.surface,
          borderBottomColor: c.border,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
          opacity: disabled ? 0.45 : 1,
        },
      ]}
    >
      {icon && (
        <View style={iconTile(c, 36)}>
          <Icon
            name={icon}
            size={20}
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
        fontWeight: '800',
        fontSize: 20,
        letterSpacing: -0.65,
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
  closeLabel,
  closeDisabled = false,
  onDismiss,
  keyboardAware = false,
  fixedBody = false,
  children,
}: PropsWithChildren<{
  title: string;
  visible: boolean;
  onClose(): void;
  closeLabel?: string;
  closeDisabled?: boolean;
  onDismiss?: () => void;
  keyboardAware?: boolean;
  /** Child supplies its own scroll view. Use 'fit' for a shorter, content-sized sheet. */
  fixedBody?: boolean | 'fit';
}>) {
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const [dragOffset, setDragOffset] = useState(0);

  const panHandlers = useMemo(() => {
    if (closeDisabled) return {};
    const panResponderApi = 'PanResponder' in RN ? RN.PanResponder : undefined;
    if (typeof panResponderApi?.create !== 'function') {
      return {};
    }
    return panResponderApi.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_event, gestureState) =>
        gestureState.dy > 6 &&
        Math.abs(gestureState.dy) > Math.abs(gestureState.dx),
      onPanResponderMove: (_event, gestureState) => {
        setDragOffset(Math.max(0, gestureState.dy));
      },
      onPanResponderRelease: (_event, gestureState) => {
        setDragOffset(0);
        if (gestureState.dy > 80 || gestureState.vy > 0.6) {
          onClose();
        }
      },
      onPanResponderTerminate: () => {
        setDragOffset(0);
      },
    }).panHandlers;
  }, [onClose, closeDisabled]);

  // iOS delivers onDismiss only if the modal survives its closing animation.
  if (!visible && !onDismiss) return null;
  const avoidKeyboard = keyboardAware && RN.Platform.OS === 'ios';
  const Container = avoidKeyboard ? RN.KeyboardAvoidingView : View;
  const handleClose = () => {
    if (closeDisabled) return;
    setDragOffset(0);
    onClose();
  };
  return (
    <Modal
      visible={visible}
      onDismiss={onDismiss}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <Container
        style={s.shade}
        behavior={avoidKeyboard ? 'padding' : undefined}
      >
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          onPress={handleClose}
          style={StyleSheet.absoluteFill}
        />
        <SafeAreaView
          accessibilityViewIsModal
          edges={['bottom', 'left', 'right']}
          testID="sheet-surface"
          style={[
            s.sheet,
            fixedBody === true && { height: '88%' },
            { backgroundColor: c.surface },
            dragOffset > 0 && { transform: [{ translateY: dragOffset }] },
          ]}
        >
          <View testID="sheet-drag-handle" {...panHandlers}>
            <View style={s.grabberRow}>
              <View
                testID="sheet-grabber"
                accessible={false}
                importantForAccessibility="no"
                style={[s.grabber, { backgroundColor: c.muted }]}
              />
            </View>
            <View
              testID="sheet-header"
              style={[s.sheetHead, { borderBottomColor: c.border }]}
            >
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
                label={closeLabel ?? tMineral(locale, 'mineral.common.close')}
                disabled={closeDisabled}
                onPress={handleClose}
              />
            </View>
          </View>
          {fixedBody ? (
            <View
              style={[
                s.sheetBody,
                fixedBody === 'fit'
                  ? { flexShrink: 1 }
                  : { flex: 1, paddingBottom: 0 },
              ]}
            >
              {children}
            </View>
          ) : (
            <ScrollView
              automaticallyAdjustKeyboardInsets={!avoidKeyboard}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={s.sheetBody}
            >
              {children}
            </ScrollView>
          )}
        </SafeAreaView>
      </Container>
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  shade: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    backgroundColor: 'rgba(6,26,42,0.46)',
  },
  sheet: {
    width: '100%',
    maxWidth: 650,
    maxHeight: '88%',
    paddingHorizontal: 20,
    borderTopLeftRadius: radius.lg + 4,
    borderTopRightRadius: radius.lg + 4,
  },
  grabberRow: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  grabber: {
    width: 34,
    height: 4,
    opacity: 0.48,
    borderRadius: 2,
  },
  sheetHead: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetBody: {
    gap: 12,
    paddingTop: 14,
    paddingBottom: 16,
  },
});
