import { useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import type { IconName } from '../../theme/icons';
import { fontFace } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { tHealthActivity } from '../../i18n/healthActivity';

export function HealthInput({
  title,
  unit,
  accessibilityLabel,
  ...props
}: TextInputProps & {
  title?: string;
  unit?: string;
  accessibilityLabel: string;
}) {
  const c = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={s.inputWrap}>
      {title && <Text style={[s.caption, { color: c.muted }]}>{title}</Text>}
      <View
        style={[
          s.field,
          {
            backgroundColor: c.background,
            borderColor: focused ? c.accent : c.border,
          },
        ]}
      >
        <TextInput
          accessibilityLabel={accessibilityLabel}
          selectTextOnFocus
          placeholderTextColor={c.muted}
          selectionColor={c.accent}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[s.input, { color: c.text }]}
          {...props}
        />
        {unit && (
          <Text pointerEvents="none" style={[s.unit, { color: c.muted }]}>
            {unit}
          </Text>
        )}
      </View>
    </View>
  );
}

export function LogSection({
  locale,
  count,
  empty,
  children,
}: {
  locale: 'fr' | 'en';
  count: number;
  empty: string;
  children: ReactNode;
}) {
  const c = useTheme();
  return (
    <View style={[s.log, { backgroundColor: c.surface }]}>
      <View style={[s.row, { paddingBottom: 8 }]}>
        <Text style={[s.title, { color: c.text }]}>
          {tHealthActivity(locale, 'healthActivity.common.log')}
        </Text>
        {count > 0 && (
          <View style={[s.badge, { backgroundColor: c.soft }]}>
            <Text style={[s.caption, { color: c.accent }]}>{count}</Text>
          </View>
        )}
      </View>
      {!count && <Text style={[s.empty, { color: c.muted }]}>{empty}</Text>}
      {children}
    </View>
  );
}

export function LogEntry({
  icon,
  title,
  detail,
  amount,
  onDelete,
  deleteLabel,
  testID,
  disabled,
}: {
  icon: IconName;
  title: string;
  detail?: string;
  amount?: string;
  onDelete?(): void;
  deleteLabel: string;
  testID: string;
  disabled: boolean;
}) {
  const c = useTheme();
  return (
    <View style={[s.entry, { borderColor: c.border }]}>
      <View style={[s.glyph, { backgroundColor: c.soft }]}>
        <Icon name={icon} color={c.accent} size={19} />
      </View>
      <View style={s.meta}>
        <Text style={[s.name, { color: c.text }]}>{title}</Text>
        {detail && <Text style={[s.sub, { color: c.muted }]}>{detail}</Text>}
      </View>
      {amount && <Text style={[s.amount, { color: c.muted }]}>{amount}</Text>}
      {onDelete && (
        <Pressable
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={deleteLabel}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onDelete}
          style={({ pressed }) => [
            s.trash,
            {
              opacity: disabled ? 0.4 : 1,
              backgroundColor: pressed ? c.raised : 'transparent',
            },
          ]}
        >
          <Icon name="trash" color={c.muted} size={18} />
        </Pressable>
      )}
    </View>
  );
}

export function HealthError({ message }: { message: string | null }) {
  const c = useTheme();
  return message ? (
    <Text accessibilityRole="alert" style={{ color: c.danger, fontSize: 14 }}>
      {message}
    </Text>
  ) : null;
}

export const healthStyles = StyleSheet.create({
  stack: { gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: {
    fontSize: 19,
    letterSpacing: -0.55,
    fontWeight: '800',
    flexShrink: 1,
  },
  caption: { fontSize: 14, fontWeight: '600' },
  data: { fontSize: 38, fontWeight: '800', letterSpacing: -1.45 },
  unit: { fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  inputWrap: { gap: 6, flex: 1, minWidth: 0 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    gap: 5,
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    padding: 0,
    fontFamily: fontFace('600'),
    fontSize: 16,
  },
  log: {
    borderRadius: 25,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 6,
  },
  badge: {
    paddingHorizontal: 8,
    borderRadius: 12,
    minWidth: 24,
    minHeight: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  empty: { fontSize: 14, lineHeight: 20, marginBottom: 10 },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    minHeight: 58,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  glyph: {
    height: 34,
    width: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '700' },
  sub: { fontSize: 12, fontWeight: '500' },
  amount: { fontSize: 14, fontWeight: '600', maxWidth: '39%' },
  trash: {
    width: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    marginRight: -9,
    marginLeft: -6,
  },
});
const s = healthStyles;
