import { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import { Button } from '../../components/ui';
import { tMineral } from '../../i18n/mineralCopy';
import { useTheme } from '../../theme/useTheme';
import { displayDay } from '../history/dates';
import { weekdayForDate } from '../programs/week';
import { planSummary, type Locale, type RunTemplate } from './runPlan';
import type { RunUnit } from './runStats';

type Day = { date: string; selected?: RunTemplate; strength?: string };

interface Props {
  template: RunTemplate;
  locale: Locale;
  unit: RunUnit;
  days: Day[];
  onAssign: (date: string, templateId: string | null) => Promise<void>;
  onClose: () => void;
}

export function RunWeekPicker({
  template,
  locale,
  unit,
  days,
  onAssign,
  onClose,
}: Props) {
  const c = useTheme();
  const fr = locale === 'fr';
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const week = days
    .map((day) => ({ ...day, weekday: weekdayForDate(day.date) }))
    .sort((a, b) => a.weekday - b.weekday);
  const start =
    week[0] &&
    displayDay(week[0].date, locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

  const close = () => {
    if (!locked.current) onClose();
  };
  function confirmReplacement(selected: RunTemplate, name: string) {
    return new Promise<boolean>((resolve) => {
      Alert.alert(
        fr ? 'Remplacer la séance ?' : 'Replace this run?',
        fr
          ? `Chaque ${name}, « ${template.title} » remplacera « ${selected.title} ».`
          : `“${template.title}” will replace “${selected.title}” every ${name}.`,
        [
          {
            text: fr ? 'Annuler' : 'Cancel',
            style: 'cancel',
            onPress: () => resolve(false),
          },
          {
            text: fr ? 'Remplacer' : 'Replace',
            style: 'destructive',
            onPress: () => resolve(true),
          },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      );
    });
  }

  async function toggle({ date, selected }: Day, name: string) {
    if (locked.current) return;
    locked.current = true;
    try {
      const remove = selected?.id === template.id;
      if (selected && !remove && !(await confirmReplacement(selected, name)))
        return;
      setBusy(true);
      setFailed(false);
      await onAssign(date, remove ? null : template.id);
    } catch {
      setFailed(true);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible
      fixedBody="fit"
      title={tMineral(locale, 'mineral.week.title')}
      closeLabel={tMineral(locale, 'mineral.common.close')}
      closeDisabled={busy}
      onClose={close}
    >
      <ScrollView style={s.scroll} showsVerticalScrollIndicator={false}>
        <View style={s.header}>
          <View style={[s.badge, { backgroundColor: c.soft }]}>
            <Icon name="runner" size={23} color={c.accent} />
          </View>
          <View style={s.copy}>
            <Text style={[s.title, { color: c.text }]} numberOfLines={2}>
              {template.title}
            </Text>
            <Text style={[s.detail, { color: c.muted }]}>
              {planSummary(template, unit, locale)}
            </Text>
          </View>
        </View>
        {start && (
          <Text style={[s.hint, { color: c.muted }]}>
            {fr
              ? `Chaque semaine à partir du ${start}`
              : `Repeats every week from ${start}.`}
          </Text>
        )}
        {week.map((day) => {
          const { date, selected, strength, weekday } = day;
          const name = displayDay(date, locale, { weekday: 'long' });
          const label = name.charAt(0).toUpperCase() + name.slice(1);
          const checked = selected?.id === template.id;
          const title =
            selected?.title ??
            (strength
              ? fr
                ? 'Pas de course'
                : 'No run'
              : tMineral(locale, 'mineral.week.rest'));
          return (
            <Pressable
              key={date}
              testID={'run-week-day-' + weekday}
              accessibilityRole="checkbox"
              accessibilityState={{ checked, disabled: busy, busy }}
              accessibilityLabel={[
                label,
                title,
                strength && (fr ? 'Musculation' : 'Strength training'),
                strength,
              ]
                .filter(Boolean)
                .join(' · ')}
              disabled={busy}
              onPress={() => void toggle(day, name)}
              style={({ pressed }) => [
                s.day,
                { borderColor: c.border, opacity: pressed || busy ? 0.65 : 1 },
              ]}
            >
              <View
                style={[
                  s.dayBadge,
                  { backgroundColor: checked ? c.primary : c.soft },
                ]}
              >
                <Text
                  style={[
                    s.dayName,
                    { color: checked ? c.onPrimary : c.accent },
                  ]}
                >
                  {label.slice(0, 3)}
                </Text>
              </View>
              <View style={s.copy}>
                <Text
                  numberOfLines={2}
                  style={[
                    s.name,
                    selected
                      ? { color: c.text }
                      : { color: c.muted, fontWeight: '500' },
                  ]}
                >
                  {title}
                </Text>
                {!!strength && (
                  <View style={s.strength}>
                    <Icon name="dumbbell" size={14} color={c.muted} />
                    <Text
                      numberOfLines={1}
                      style={[s.detail, { color: c.muted }]}
                    >
                      {strength}
                    </Text>
                  </View>
                )}
              </View>
              <View
                style={[
                  s.check,
                  {
                    borderColor: checked ? c.primary : c.border,
                    backgroundColor: checked ? c.primary : c.surface,
                  },
                ]}
              >
                {checked && <Icon name="check" size={16} color={c.onPrimary} />}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
      {failed && (
        <Text
          accessibilityRole="alert"
          testID="run-week-error"
          style={[s.detail, { color: c.danger }]}
        >
          {tMineral(locale, 'mineral.week.retry')}
        </Text>
      )}
      <Button
        testID="run-week-done"
        title={
          busy ? (fr ? 'Enregistrement…' : 'Saving…') : fr ? 'Terminé' : 'Done'
        }
        disabled={busy}
        onPress={close}
      />
    </Sheet>
  );
}

const s = StyleSheet.create({
  scroll: { flexShrink: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontWeight: '700', fontSize: 17, letterSpacing: -0.4 },
  detail: { fontSize: 13, lineHeight: 18, fontWeight: '500', flexShrink: 1 },
  hint: { marginVertical: 7, fontSize: 13, lineHeight: 18 },
  day: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    minHeight: 48,
    paddingVertical: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  dayBadge: {
    minWidth: 52,
    minHeight: 33,
    padding: 5,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayName: { fontSize: 14, fontWeight: '700' },
  name: { fontSize: 15, fontWeight: '700', letterSpacing: -0.24 },
  strength: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
