import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { CircleAction } from '../../components/mobile';
import { Card, Label } from '../../components/ui';
import { useTheme } from '../../theme/useTheme';
import { fontFace } from '../../theme/typography';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import {
  calendarDays,
  displayDay,
  inRange,
  localDay,
  monthIntersects,
  sessionCount,
  shiftMonth,
  type DateRange,
} from './dates';

interface MonthCalendarProps {
  month: string;
  range: DateRange | null;
  selectedDay: string | null;
  highlight?: DateRange | null;
  onMonth(month: string): void;
  onDay(day: string): void;
}

export function HistoryCalendar(
  props: MonthCalendarProps & { counts: Map<string, number> },
) {
  const locale = usePreferences((s) => s.locale);
  return (
    <Card>
      <MonthCalendar {...props} locale={locale} />
    </Card>
  );
}

export function MonthCalendar({
  month,
  range,
  counts,
  selectedDay,
  highlight,
  onMonth,
  onDay,
  locale,
}: MonthCalendarProps & { counts?: Map<string, number>; locale: 'fr' | 'en' }) {
  const c = useTheme();
  const t = useTranslation();
  const today = localDay(new Date());
  const title = displayDay(month, locale, { month: 'long', year: 'numeric' });
  const previous = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const days = calendarDays(month);
  return (
    <>
      <View style={styles.monthHeader}>
        <CircleAction
          icon="arrow-left"
          label={t('previousMonth')}
          disabled={!monthIntersects(previous, range)}
          onPress={() => previous && onMonth(previous)}
        />
        <View style={styles.monthTitle}>
          <Label large>{title.charAt(0).toUpperCase() + title.slice(1)}</Label>
        </View>
        <CircleAction
          icon="arrow-right"
          label={t('nextMonth')}
          disabled={!monthIntersects(next, range)}
          onPress={() => next && onMonth(next)}
        />
      </View>
      <View style={styles.weekRow}>
        {Array.from({ length: 7 }, (_, i) => (
          <Text
            key={i}
            numberOfLines={1}
            style={{
              flex: 1,
              minWidth: 0,
              textAlign: 'center',
              color: c.muted,
              fontSize: 11,
              fontWeight: '600',
            }}
          >
            {displayDay(`2026-09-${String(7 + i).padStart(2, '0')}`, locale, {
              weekday: 'narrow',
            }).toUpperCase()}
          </Text>
        ))}
      </View>
      <View style={styles.grid}>
        {Array.from({ length: days.length / 7 }, (_, week) => (
          <View key={week} style={styles.weekRow}>
            {days.slice(week * 7, week * 7 + 7).map((day, index) => {
              if (!day) return <View key={index} style={styles.emptyCell} />;
              const count = counts?.get(day) ?? 0;
              const dayLabel = displayDay(day, locale, { dateStyle: 'full' });
              const disabled = !inRange(day, range);
              const selected = selectedDay === day;
              const within = !!highlight && inRange(day, highlight);
              const endpoint =
                day === highlight?.start || day === highlight?.end;
              const current = day === today;
              const emphasized = selected || endpoint || count > 0 || current;
              const inCurrentMonth = day.slice(0, 7) === month.slice(0, 7);
              return (
                <Pressable
                  key={day}
                  testID={`${counts ? 'history' : 'calendar'}-day-${day}`}
                  accessibilityRole="button"
                  accessibilityLabel={
                    counts
                      ? `${dayLabel} · ${sessionCount(count, locale)}`
                      : dayLabel
                  }
                  accessibilityState={{ selected, disabled }}
                  disabled={disabled}
                  onPress={() => !disabled && onDay(day)}
                  style={({ pressed }) => ({
                    flex: 1,
                    minHeight: counts || highlight !== undefined ? 44 : 40,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: disabled
                      ? 0.3
                      : pressed
                        ? 0.72
                        : inCurrentMonth || selected || within
                          ? 1
                          : 0.54,
                  })}
                >
                  <View
                    style={[
                      styles.date,
                      {
                        backgroundColor: selected
                          ? c.primary
                          : endpoint
                            ? c.accent
                            : within || count
                              ? c.soft
                              : 'transparent',
                        borderColor:
                          current && !selected && !endpoint
                            ? c.accent
                            : 'transparent',
                        borderRadius: within && !endpoint ? 9 : 20,
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={{
                        color: selected
                          ? c.onPrimary
                          : endpoint
                            ? c.accentText
                            : current || count
                              ? c.accent
                              : c.text,
                        fontSize: 15,
                        lineHeight: 20,
                        fontFamily: fontFace(emphasized ? '700' : '500', true),
                      }}
                    >
                      {Number(day.slice(-2))}
                    </Text>
                    {!!count && (
                      <View style={styles.marks}>
                        {Array.from({ length: Math.min(count, 3) }, (_, n) => (
                          <View
                            key={n}
                            style={[
                              styles.dot,
                              {
                                backgroundColor: selected
                                  ? c.onPrimary
                                  : c.accent,
                              },
                            ]}
                          />
                        ))}
                      </View>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </>
  );
}
const styles = StyleSheet.create({
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  monthTitle: { flex: 1, alignItems: 'center' },
  weekRow: {
    flexDirection: 'row',
  },
  grid: {
    rowGap: 2,
  },
  date: {
    width: '100%',
    maxWidth: 39,
    minHeight: 39,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  marks: { position: 'absolute', bottom: 3, flexDirection: 'row', gap: 2 },
  dot: { width: 4, height: 4, borderRadius: 2 },
  emptyCell: {
    flex: 1,
    minHeight: 46,
  },
});
