import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import { Button } from '../../components/ui';
import { tMineral } from '../../i18n/mineralCopy';
import { inset, selectedSurface } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { displayDay } from '../history/dates';
import { planSummary, type Locale, type RunTemplate } from './runPlan';
import type { RunUnit } from './runStats';

interface Props {
  date: string;
  locale: Locale;
  unit: RunUnit;
  selected: RunTemplate[];
  templates: RunTemplate[];
  strength?: string;
  onAssign(templateId: string | null, selected: boolean): Promise<void>;
  onClose(): void;
  onCreate(): void;
  onOneOff(): void;
}

export function RunAssignment({
  date,
  locale,
  unit,
  selected,
  templates,
  strength,
  onAssign,
  onClose,
  onCreate,
  onOneOff,
}: Props) {
  const c = useTheme();
  const fr = locale === 'fr';
  const weekday = displayDay(date, locale, { weekday: 'long' });
  const title = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  const once = fr ? 'Sortie ponctuelle' : 'One-off run';
  const day = displayDay(date, locale, { day: 'numeric', month: 'short' });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);

  async function assign(id: string | null, checked: boolean) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await onAssign(id, id === null || !checked);
      if (id === null) onClose();
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible
      fixedBody="fit"
      title={title}
      onClose={onClose}
      closeDisabled={busy}
    >
      <ScrollView style={s.list} contentContainerStyle={s.options}>
        <Text style={[s.hint, { color: c.muted }]}>
          {fr
            ? `Chaque ${weekday} à partir du ${day}`
            : `Every ${weekday} starting ${day}`}
        </Text>
        {!!strength && (
          <View
            testID="run-assignment-strength"
            style={[s.row, s.strength, inset(c)]}
          >
            <Icon name="dumbbell" size={17} color={c.muted} />
            <Text style={[s.grow, s.detail, { color: c.muted }]}>
              {fr ? 'Musculation' : 'Strength'} · {strength}
            </Text>
          </View>
        )}
        {[null, ...templates].map((template) => {
          const checked = template
            ? selected.some((item) => item.id === template.id)
            : selected.length === 0;
          const label =
            template?.title ??
            (strength
              ? fr
                ? 'Pas de course'
                : 'No run'
              : tMineral(locale, 'mineral.week.clear'));
          const detail = template
            ? planSummary(template, unit, locale)
            : undefined;
          const color = checked ? c.accent : c.muted;
          return (
            <Pressable
              key={template?.id ?? 'rest'}
              testID={'run-assignment-' + (template?.id ?? 'rest')}
              accessibilityRole="checkbox"
              accessibilityLabel={label}
              accessibilityValue={detail ? { text: detail } : undefined}
              accessibilityState={{ checked, disabled: busy }}
              disabled={busy}
              onPress={() => assign(template?.id ?? null, checked)}
              style={({ pressed }) => [
                s.row,
                s.choice,
                checked
                  ? selectedSurface(c)
                  : {
                      backgroundColor: pressed ? c.raised : 'transparent',
                      borderColor: 'transparent',
                      borderWidth: 1,
                    },
                {
                  opacity: busy || pressed ? 0.65 : 1,
                },
              ]}
            >
              <Icon
                name={template ? 'runner' : 'recovery'}
                size={21}
                color={color}
              />
              <View style={s.grow}>
                <Text style={[s.name, { color: checked ? c.accent : c.text }]}>
                  {label}
                </Text>
                {detail && (
                  <Text style={[s.detail, { color: c.muted }]}>{detail}</Text>
                )}
              </View>
              <View
                style={[
                  s.checkbox,
                  {
                    backgroundColor: checked ? c.primary : 'transparent',
                    borderColor: checked ? c.primary : c.border,
                  },
                ]}
              >
                {checked && <Icon name="check" color={c.onPrimary} size={15} />}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
      {failed && (
        <Text
          testID="run-assignment-error"
          accessibilityRole="alert"
          style={[s.detail, { color: c.danger }]}
        >
          {tMineral(locale, 'mineral.week.retry')}
        </Text>
      )}
      <Button
        testID="run-assignment-create"
        title={fr ? 'Créer une séance' : 'Create session'}
        disabled={busy}
        onPress={() => {
          if (!pending.current) onCreate();
        }}
      />
      <Pressable
        testID="run-assignment-one-off"
        accessibilityRole="button"
        accessibilityLabel={once}
        accessibilityValue={{ text: day }}
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={() => {
          if (!pending.current) onOneOff();
        }}
        style={({ pressed }) => [
          s.row,
          s.once,
          { backgroundColor: c.raised, opacity: busy || pressed ? 0.65 : 1 },
        ]}
      >
        <Icon name="calendar-days" size={18} color={c.accent} />
        <Text style={[s.name, { color: c.text, flexShrink: 1 }]}>{once}</Text>
        <Text style={[s.detail, { color: c.muted }]}>{day}</Text>
      </Pressable>
    </Sheet>
  );
}

const s = StyleSheet.create({
  list: { flexShrink: 1 },
  options: { gap: 4 },
  hint: { fontSize: 14, lineHeight: 20, fontWeight: '500', marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  strength: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 6,
  },
  choice: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    minHeight: 52,
  },
  grow: { flex: 1, minWidth: 0, gap: 3 },
  name: { fontSize: 15, fontWeight: '700', letterSpacing: -0.25 },
  detail: { fontSize: 13, fontWeight: '500', lineHeight: 18 },
  checkbox: {
    width: 22,
    height: 22,
    borderWidth: 2,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  once: {
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
});
