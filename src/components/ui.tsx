import {
  createContext,
  useContext,
  type PropsWithChildren,
  type ReactNode,
} from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme/useTheme';
import { spacing } from '../theme/spacing';
import { AppText as Text } from './AppText';
import { fontFace, typography } from '../theme/typography';

const PageInsetContext = createContext(true);

export function PageInsetProvider({
  insetTop,
  children,
}: PropsWithChildren<{ insetTop: boolean }>) {
  return (
    <PageInsetContext.Provider value={insetTop}>
      {children}
    </PageInsetContext.Provider>
  );
}

export function Page({
  children,
  footer,
  insetTop,
}: PropsWithChildren<{ footer?: ReactNode; insetTop?: boolean }>) {
  const c = useTheme();
  const inheritedInsetTop = useContext(PageInsetContext);
  const includeTop = insetTop ?? inheritedInsetTop;
  return (
    <SafeAreaView
      edges={includeTop ? ['top', 'left', 'right'] : ['left', 'right']}
      style={{ flex: 1, backgroundColor: c.background }}
    >
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.page}
      >
        {children}
      </ScrollView>
      {footer}
    </SafeAreaView>
  );
}
export function Label({
  children,
  muted = false,
  large = false,
  title = false,
  testID,
  metric = false,
}: PropsWithChildren<{
  muted?: boolean;
  large?: boolean;
  title?: boolean;
  testID?: string;
  metric?: boolean;
}>) {
  const c = useTheme();
  return (
    <Text
      testID={testID}
      style={{
        color: muted ? c.muted : c.text,
        fontSize: metric
          ? typography.metric
          : title
            ? typography.title
            : large
              ? typography.heading
              : muted
                ? typography.caption
                : typography.body,
        lineHeight: metric ? 46 : title ? 46 : large ? 28 : muted ? 18 : 22,
        letterSpacing: title ? -1.2 : large ? -0.4 : 0,
        fontWeight:
          title || metric ? '700' : large ? '600' : muted ? '500' : '400',
      }}
    >
      {children}
    </Text>
  );
}
export function Card({ children }: PropsWithChildren) {
  const c = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: c.surface, borderColor: c.border },
      ]}
    >
      {children}
    </View>
  );
}
export function Button({
  title,
  onPress,
  secondary = false,
  disabled = false,
  selected,
  testID,
}: {
  testID?: string;
  title: string;
  onPress(): void;
  secondary?: boolean;
  disabled?: boolean;
  selected?: boolean;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      accessibilityLabel={title}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: selected ? c.soft : secondary ? c.raised : c.accent,
          opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
        },
      ]}
    >
      <Text
        style={{
          color: selected ? c.accent : secondary ? c.text : c.accentText,
          fontSize: 15,
          fontWeight: '600',
          textAlign: 'center',
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const c = useTheme();
  return (
    <View style={{ flexShrink: 1, minWidth: 72, gap: spacing.xs }}>
      <Label muted>{label}</Label>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        selectTextOnFocus
        {...props}
        style={[
          styles.input,
          {
            color: c.text,
            backgroundColor: c.surface,
            fontFamily: fontFace(
              '500',
              ['decimal-pad', 'number-pad', 'numeric'].includes(
                props.keyboardType ?? '',
              ) || ['numeric', 'decimal'].includes(props.inputMode ?? ''),
            ),
            borderColor: c.border,
          },
          props.style,
        ]}
      />
    </View>
  );
}
export function Row({ children }: PropsWithChildren) {
  return <View style={styles.row}>{children}</View>;
}
export const styles = StyleSheet.create({
  page: {
    padding: 18,
    gap: 16,
    paddingBottom: spacing.xxl,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  card: {
    borderRadius: 18,
    padding: 16,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  button: {
    minHeight: 48,
    padding: spacing.md,
    borderRadius: 14,
    justifyContent: 'center',
  },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    padding: spacing.md,
    minHeight: 48,
    fontSize: 16,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    alignItems: 'center',
  },
});
