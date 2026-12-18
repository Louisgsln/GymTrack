import {
  createContext,
  useContext,
  useState,
  type PropsWithChildren,
  type ReactNode,
  type Ref,
  type ComponentRef,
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
import { palettes } from '../theme/colors';
import { useTheme } from '../theme/useTheme';
import { panel, selectedSurface } from '../theme/surfaces';
import { ctaShadow, isDarkPalette } from '../theme/shadows';
import { spacing } from '../theme/spacing';
import { radius } from '../theme/radius';
import { AppText as Text } from './AppText';
import { fontFace, typography } from '../theme/typography';

/** WCAG 1.4.11 (>= 3:1) non-text UI border colors for inputs on light/dark surfaces. */
export const INPUT_BORDER_LIGHT = '#738D9A';
export const INPUT_BORDER_DARK = '#82A4B5';

export function inputBorderColor(
  theme: ReturnType<typeof useTheme>,
  focused: boolean,
): string {
  if (focused) return theme.accent;
  return theme.background === palettes.dark.background
    ? INPUT_BORDER_DARK
    : INPUT_BORDER_LIGHT;
}

const PageInsetContext = createContext(true);
export const PageBottomInsetContext = createContext(0);
export const PageScrollContext = createContext(false);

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
  backdrop,
  footer,
  insetTop,
  scrollRef,
  scrollable = true,
}: PropsWithChildren<{
  backdrop?: ReactNode;
  footer?: ReactNode;
  insetTop?: boolean;
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
  scrollable?: boolean;
}>) {
  const c = useTheme();
  const inheritedInsetTop = useContext(PageInsetContext);
  const bottomOverlay = useContext(PageBottomInsetContext);
  const includeTop = insetTop ?? inheritedInsetTop;
  const pageContentStyle = bottomOverlay
    ? [styles.page, { paddingBottom: bottomOverlay + spacing.sm }]
    : styles.page;
  return (
    <SafeAreaView
      edges={includeTop ? ['top', 'left', 'right'] : ['left', 'right']}
      style={{ flex: 1, backgroundColor: c.background }}
    >
      {backdrop}
      {scrollable ? (
        <ScrollView
          ref={scrollRef}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          scrollIndicatorInsets={
            bottomOverlay ? { bottom: bottomOverlay } : undefined
          }
          contentContainerStyle={pageContentStyle}
        >
          {/* Nested pages such as modal sheets do not sit under the dock. */}
          <PageBottomInsetContext.Provider value={0}>
            <PageScrollContext.Provider value={true}>
              {children}
            </PageScrollContext.Provider>
          </PageBottomInsetContext.Provider>
        </ScrollView>
      ) : (
        <View style={[styles.pageStatic, pageContentStyle]}>
          <PageBottomInsetContext.Provider value={0}>
            <PageScrollContext.Provider value={false}>
              {children}
            </PageScrollContext.Provider>
          </PageBottomInsetContext.Provider>
        </View>
      )}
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
        lineHeight: metric || title ? 42 : large ? 26 : muted ? 18 : 22,
        letterSpacing: title || metric ? -1.4 : large ? -0.6 : -0.15,
        fontWeight: title || metric ? '800' : large ? '700' : '500',
      }}
    >
      {children}
    </Text>
  );
}
export function Card({ children }: PropsWithChildren) {
  const c = useTheme();
  return <View style={[styles.card, panel(c)]}>{children}</View>;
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
          backgroundColor: secondary ? c.surface : c.primary,
          borderColor: secondary ? c.edge : c.primary,
          borderWidth: 1,
          ...(!secondary && !selected && !disabled ? ctaShadow(c) : null),
          ...(selected && selectedSurface(c)),
          opacity: disabled ? 0.45 : pressed ? 0.78 : 1,
          transform: pressed && !disabled ? [{ scale: 0.985 }] : undefined,
        },
      ]}
    >
      <Text
        style={{
          color: selected ? c.accent : secondary ? c.text : c.onPrimary,
          fontSize: 15,
          fontWeight: '800',
          letterSpacing: -0.2,
          textAlign: 'center',
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}
export function Field({
  label,
  onFocus,
  onBlur,
  ...props
}: TextInputProps & { label: string }) {
  const c = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ flexShrink: 1, minWidth: 72, gap: spacing.xs }}>
      <Label muted>{label}</Label>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        selectTextOnFocus
        {...props}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[
          styles.input,
          {
            color: c.text,
            backgroundColor: focused ? c.surface : c.raised,
            fontFamily: fontFace(
              '500',
              ['decimal-pad', 'number-pad', 'numeric'].includes(
                props.keyboardType ?? '',
              ) || ['numeric', 'decimal'].includes(props.inputMode ?? ''),
            ),
            borderColor: inputBorderColor(c, focused),
            ...(focused
              ? {
                  boxShadow: isDarkPalette(c)
                    ? '0 0 0 3px rgba(112, 232, 255, 0.16)'
                    : '0 0 0 3px rgba(0, 104, 158, 0.12)',
                }
              : null),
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
    gap: 18,
    paddingBottom: spacing.xxl,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  pageStatic: {
    flex: 1,
  },
  card: {
    padding: 18,
    gap: 12,
  },
  button: {
    minHeight: 50,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    borderRadius: radius.pill,
    justifyContent: 'center',
  },
  input: {
    borderWidth: 1,
    borderRadius: radius.md + 2,
    fontVariant: ['tabular-nums'],
    paddingHorizontal: 14,
    paddingVertical: spacing.md,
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
