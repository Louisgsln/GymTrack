import { useState, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tProgress } from '../../i18n/progress';
import { tToday } from '../../i18n/today';
import { radius } from '../../theme/radius';
import { inset } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import { MonthCalendar } from '../history/HistoryCalendar';
import { displayDay } from '../history/dates';
import { shiftDiaryDate } from '../nutrition/diaryOperations';

export function BodyEntryDate({
  mode,
  locale,
  referenceDate,
  selectedDate,
  onChange,
  saving,
  children,
}: PropsWithChildren<{
  mode: 'weight' | 'measurement';
  locale: 'fr' | 'en';
  referenceDate: string;
  selectedDate: string;
  onChange(date: string): void;
  saving: boolean;
}>) {
  const c = useTheme();
  const [calendarMonth, setCalendarMonth] = useState<string | null>(null);
  const calendarLabel =
    mode === 'weight'
      ? tToday(locale, 'today.progress.chooseDate')
      : locale === 'fr'
        ? 'Choisir la date de la mesure'
        : 'Choose measurement date';
  const yesterday = shiftDiaryDate(referenceDate, -1);
  const customDate =
    selectedDate !== referenceDate && selectedDate !== yesterday;
  const chooseDate = (date: string) => {
    if (saving || date > referenceDate) return;
    onChange(date);
    setCalendarMonth(null);
  };
  const dateOptions = [
    {
      id: 'today',
      date: referenceDate,
      label: tProgress(locale, 'progress.common.today'),
    },
    {
      id: 'yesterday',
      date: yesterday,
      label: tProgress(locale, 'progress.common.yesterday'),
    },
    {
      id: 'calendar',
      date: null,
      label: customDate
        ? displayDay(selectedDate, locale, {
            day: 'numeric',
            month: 'short',
            ...(selectedDate.slice(0, 4) !== referenceDate.slice(0, 4)
              ? { year: 'numeric' }
              : {}),
          })
        : tToday(locale, 'today.progress.dateButton'),
    },
  ];

  return (
    <>
      <View style={[s.dates, inset(c)]}>
        {dateOptions.map(({ id, date, label }) => {
          const calendar = date === null;
          const selected = calendarMonth
            ? calendar
            : calendar
              ? customDate
              : selectedDate === date;
          const color = selected ? c.onPrimary : c.muted;
          return (
            <Pressable
              key={id}
              testID={`${mode}-date-${id}`}
              accessibilityRole="button"
              accessibilityLabel={calendar ? calendarLabel : label}
              accessibilityValue={
                calendar && customDate ? { text: label } : undefined
              }
              accessibilityState={{
                selected,
                disabled: saving,
                ...(calendar ? { expanded: !!calendarMonth } : {}),
              }}
              disabled={saving}
              onPress={() =>
                date !== null
                  ? chooseDate(date)
                  : setCalendarMonth(calendarMonth ? null : selectedDate)
              }
              style={({ pressed }) => [
                s.option,
                id === 'yesterday' && s.shortOption,
                {
                  backgroundColor: selected
                    ? c.primary
                    : pressed
                      ? c.soft
                      : 'transparent',
                },
              ]}
            >
              {calendar && !customDate && (
                <Icon name="calendar-days" color={color} size={16} />
              )}
              <Text
                style={[s.day, { color }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {calendarMonth ? (
        <MonthCalendar
          locale={locale}
          month={calendarMonth}
          range={{ start: '0001-01-01', end: referenceDate }}
          selectedDay={selectedDate}
          onMonth={setCalendarMonth}
          onDay={chooseDate}
        />
      ) : (
        children
      )}
    </>
  );
}

const s = StyleSheet.create({
  dates: { flexDirection: 'row', padding: 4, gap: 2 },
  option: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    paddingHorizontal: 4,
    gap: 5,
  },
  shortOption: { flex: 0.66 },
  day: { flexShrink: 1, fontSize: 14, fontWeight: '700' },
});
