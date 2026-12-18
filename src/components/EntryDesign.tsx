import { useState, type ReactNode, type ComponentRef, type Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import type { IconName } from '../theme/icons';
import { fontFace } from '../theme/typography';
import { useTheme } from '../theme/useTheme';
import { radius } from '../theme/radius';
import { palettes } from '../theme/colors';
import { iconTile } from '../theme/surfaces';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { inputBorderColor } from './ui';

type EntryInputProps = TextInputProps & {
  label: string;
  inputID?: string;
  icon: IconName;
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
  trailing?: ReactNode;
  containerID?: string;
};

export function EntryInput({
  label,
  icon,
  trailing,
  inputRef,
  containerID,
  inputID,
  ...input
}: EntryInputProps) {
  const c = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={s.field}>
      <AppText style={[s.label, { color: focused ? c.accent : c.muted }]}>
        {label}
      </AppText>
      <View
        testID={containerID}
        style={[
          s.fieldBody,
          {
            backgroundColor: focused ? c.surface : c.raised,
            borderColor: inputBorderColor(c, focused),
          },
          focused && s.focused,
        ]}
      >
        <View
          style={[
            iconTile(c, 36),
            s.leadTile,
            focused && {
              backgroundColor: c.selected,
              borderColor: c.accent,
            },
          ]}
        >
          <Icon name={icon} color={focused ? c.accent : c.muted} size={18} />
        </View>
        <TextInput
          ref={inputRef}
          testID={inputID}
          accessibilityLabel={label}
          placeholderTextColor={c.muted}
          selectionColor={c.accent}
          {...input}
          style={[s.input, { color: c.text }, input.style]}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
        />
        {trailing}
      </View>
    </View>
  );
}

export function EntryButton({
  title,
  onPress,
  disabled = false,
  testID,
  icon = 'arrow-right',
  variant = 'primary',
}: {
  title: string;
  onPress(): void;
  disabled?: boolean;
  testID?: string;
  icon?: IconName;
  variant?: 'primary' | 'secondary';
}) {
  const c = useTheme();
  const dark = c === palettes.dark;
  const primary = variant === 'primary';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.action,
        {
          backgroundColor: primary ? c.primary : c.surface,
          borderColor: primary ? c.primary : c.edge,
          opacity: disabled ? 0.52 : pressed ? 0.84 : 1,
        },
        primary &&
          (dark
            ? { boxShadow: '0 8px 24px rgba(112, 232, 255, 0.18)' }
            : { boxShadow: '0 8px 22px rgba(0, 104, 158, 0.22)' }),
      ]}
    >
      <AppText
        style={[s.actionText, { color: primary ? c.onPrimary : c.text }]}
      >
        {title}
      </AppText>
      {!disabled && (
        <View
          style={[
            s.actionIconWrap,
            {
              backgroundColor: primary
                ? dark
                  ? 'rgba(6, 26, 42, 0.14)'
                  : 'rgba(255, 255, 255, 0.2)'
                : c.iconSurface,
            },
          ]}
        >
          <Icon
            name={icon}
            color={primary ? c.onPrimary : c.accent}
            size={18}
          />
        </View>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  field: { gap: 7, minWidth: 0 },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    paddingLeft: 2,
  },
  fieldBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingLeft: 9,
    paddingRight: 8,
    borderRadius: radius.lg,
    borderWidth: 1,
    minHeight: 56,
  },
  focused: { borderWidth: 1.5, paddingLeft: 8.5, paddingRight: 7.5 },
  leadTile: {
    borderRadius: 11,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontFamily: fontFace(600),
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 0,
    paddingVertical: 9,
  },
  action: {
    minHeight: 56,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingLeft: 24,
    paddingRight: 12,
  },
  actionText: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
    lineHeight: 21,
    flexShrink: 1,
    textAlign: 'center',
  },
  actionIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
