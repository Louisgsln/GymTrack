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
      <AppText style={[s.label, { color: c.text }]}>{label}</AppText>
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
        <Icon name={icon} color={focused ? c.accent : c.muted} size={19} />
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
}: {
  title: string;
  onPress(): void;
  disabled?: boolean;
  testID?: string;
  icon?: IconName;
}) {
  const c = useTheme();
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
          backgroundColor: c.primary,
          opacity: disabled ? 0.55 : pressed ? 0.82 : 1,
        },
      ]}
    >
      <AppText style={[s.actionText, { color: c.onPrimary }]}>{title}</AppText>
      {!disabled && <Icon name={icon} color={c.onPrimary} size={20} />}
    </Pressable>
  );
}

const s = StyleSheet.create({
  field: { gap: 7, minWidth: 0 },
  label: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  fieldBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 14,
    paddingRight: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    minHeight: 52,
  },
  focused: { borderWidth: 2, paddingLeft: 13, paddingRight: 5 },
  input: {
    flex: 1,
    minWidth: 0,
    fontFamily: fontFace(500),
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 0,
    paddingVertical: 9,
  },
  action: {
    minHeight: 54,
    borderRadius: radius.md,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  actionText: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.32,
    lineHeight: 21,
    flexShrink: 1,
    textAlign: 'center',
  },
});
