import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import { Button } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { selectedSurface } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { MonthCalendar } from './HistoryCalendar';
import {
  customRange,
  displayDay,
  lastDays,
  localDay,
  periodRange,
  type DateRange,
  type Period,
} from './dates';

const shortcuts = [
  [1, 'historyQuickToday'],
  [7, 'historyQuick7d'],
  [30, 'historyQuick30d'],
] as const;
const choices = [
  ['ALL', 'historyAll', 'history'],
  ['WEEK', 'historyWeek', 'grip-lines'],
  ['MONTH', 'historyMonth', 'calendar-days'],
  ['YEAR', 'historyYear', 'layers'],
  ['CUSTOM', 'historyCustom', 'sliders-horizontal'],
] as const;

export function HistoryPeriodSheet({
  period,
  range,
  onClose,
  onSelect,
}: {
  period: Period;
  range: DateRange | null;
  onClose(): void;
  onSelect(
    period: Exclude<Period, 'CUSTOM'> | DateRange,
    anchor?: string,
  ): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const today = localDay(new Date());
  const [editing, setEditing] = useState(false);
  const [dates, setDates] = useState(
    () => range ?? periodRange('MONTH', today)!,
  );
  const [edge, setEdge] = useState<'start' | 'end'>('start');
  const [month, setMonth] = useState(dates.start);
  const draft = customRange(dates.start, dates.end);
  const quick =
    period === 'CUSTOM' && range?.end === today
      ? shortcuts.find(([n]) => lastDays(today, n).start === range.start)?.[0]
      : undefined;

  return (
    <Sheet
      visible
      title={t(editing ? 'historyCustom' : 'historyPeriod')}
      onClose={onClose}
    >
      {editing ? (
        <>
          <View style={s.dates}>
            {(['start', 'end'] as const).map((key) => {
              const active = key === edge;
              const label = t(key === 'start' ? 'historyFrom' : 'historyTo');
              const formatted = displayDay(dates[key], locale, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              });
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityValue={{ text: formatted }}
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    setEdge(key);
                    setMonth(dates[key]);
                  }}
                  style={({ pressed }) => [
                    s.date,
                    active
                      ? selectedSurface(c)
                      : {
                          backgroundColor: c.raised,
                          borderColor: 'transparent',
                        },
                    {
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <AppText
                    style={[s.caption, { color: active ? c.accent : c.muted }]}
                  >
                    {label}
                  </AppText>
                  <AppText style={[s.value, { color: c.text }]}>
                    {formatted}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <MonthCalendar
            month={month}
            locale={locale}
            selectedDay={dates[edge]}
            highlight={draft}
            range={null}
            onMonth={setMonth}
            onDay={(day) => {
              setDates({ ...dates, [edge]: day });
              setMonth(day);
              if (edge === 'start') setEdge('end');
            }}
          />
          {!draft && (
            <AppText
              accessibilityRole="alert"
              style={{ color: c.danger, fontSize: 14 }}
            >
              {t('invalidDateRange')}
            </AppText>
          )}
          <Button
            title={t('applyDateRange')}
            disabled={!draft}
            onPress={() => draft && onSelect(draft, draft.start)}
          />
        </>
      ) : (
        <>
          <View style={s.dates}>
            {shortcuts.map(([n, key]) => {
              const active = quick === n;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={t(key)}
                  accessibilityState={{ selected: active }}
                  testID={`history-quick-${n === 1 ? 'today' : n + 'd'}`}
                  onPress={() => onSelect(lastDays(today, n))}
                  style={({ pressed }) => [
                    s.quick,
                    {
                      backgroundColor: active ? c.primary : c.soft,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <AppText
                    style={[
                      s.shortcut,
                      { color: active ? c.onPrimary : c.accent },
                    ]}
                  >
                    {t(key)}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <View>
            {choices.map(([key, label, icon], i) => {
              const active = key === period && !quick;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={t(label)}
                  accessibilityState={{ selected: active }}
                  onPress={() =>
                    key === 'CUSTOM' ? setEditing(true) : onSelect(key)
                  }
                  style={({ pressed }) => [
                    s.row,
                    {
                      borderTopColor: c.border,
                      borderTopWidth: i ? StyleSheet.hairlineWidth : 0,
                      opacity: pressed ? 0.65 : 1,
                    },
                  ]}
                >
                  <Icon name={icon} color={c.accent} size={19} />
                  <AppText
                    style={[s.choice, { color: active ? c.accent : c.text }]}
                  >
                    {t(label)}
                  </AppText>
                  {active && <Icon name="check" color={c.accent} size={19} />}
                  {key === 'CUSTOM' && (
                    <Icon name="chevron-right" color={c.muted} size={18} />
                  )}
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </Sheet>
  );
}
const s = StyleSheet.create({
  dates: { flexDirection: 'row', gap: 8, marginVertical: 4 },
  quick: {
    flex: 1,
    borderRadius: radius.md,
    minHeight: 46,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
    paddingVertical: 8,
  },
  shortcut: { fontSize: 14, fontWeight: '700', textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 56,
    paddingHorizontal: 6,
    paddingVertical: 10,
  },
  choice: { flex: 1, fontSize: 16, fontWeight: '600', letterSpacing: -0.3 },
  date: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: 3,
  },
  caption: { fontSize: 13, fontWeight: '600' },
  value: { fontSize: 15, fontWeight: '700' },
});
