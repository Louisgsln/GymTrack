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
  monthIntersects,
  shiftMonth,
  type DateRange,
} from './dates';

export function HistoryCalendar({
  month,
  range,
  counts,
  selectedDay,
  onMonth,
  onDay,
}: {
  month: string;
  range: DateRange | null;
  counts: Map<string, number>;
  selectedDay: string | null;
  onMonth(month: string): void;
  onDay(day: string): void;
}) {
  const c = useTheme();
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const previous = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  return (
    <Card>
      <View style={styles.monthHeader}>
        <CircleAction
          icon="arrow-left"
          label={t('previousMonth')}
          disabled={!monthIntersects(previous, range)}
          onPress={() => previous && onMonth(previous)}
        />
        <View style={styles.monthTitle}>
          <Label large>
            {displayDay(month, locale, { month: 'long', year: 'numeric' })}
          </Label>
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
              weekday: 'short',
            })}
          </Text>
        ))}
      </View>
      <View style={styles.grid}>
        {calendarDays(month).map((day, index) => {
          if (!day) return <View key={index} style={styles.emptyCell} />;
          const count = counts.get(day) ?? 0;
          const disabled = !inRange(day, range);
          const selected = selectedDay === day;
          const inCurrentMonth = day.slice(0, 7) === month.slice(0, 7);
          return (
            <Pressable
              key={day}
              testID={`history-day-${day}`}
              accessibilityRole="button"
              accessibilityLabel={`${displayDay(day, locale, { dateStyle: 'full' })} · ${count} ${t('historySessions')}`}
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              hitSlop={2}
              onPress={() => onDay(day)}
              style={({ pressed }) => ({
                width: '14.285714%',
                minHeight: 46,
                paddingVertical: 4,
                paddingHorizontal: 1,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 10,
                backgroundColor: selected
                  ? c.accent
                  : count > 0
                    ? c.soft
                    : pressed
                      ? c.raised
                      : c.surface,
                opacity: disabled
                  ? 0.35
                  : pressed
                    ? 0.78
                    : inCurrentMonth
                      ? 1
                      : 0.65,
              })}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: selected ? c.accentText : c.text,
                  fontSize: 13,
                  lineHeight: 16,
                  fontWeight: selected || count > 0 ? '600' : '400',
                  fontFamily: fontFace(
                    selected || count > 0 ? '600' : '400',
                    true,
                  ),
                }}
              >
                {Number(day.slice(-2))}
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  color: selected ? c.accentText : c.accent,
                  fontSize: 10,
                  lineHeight: 12,
                  fontFamily: fontFace('600', true),
                }}
              >
                {count ? `• ${count}` : ' '}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Label muted>{t('calendarHelp')}</Label>
    </Card>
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
    marginHorizontal: -4,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
    rowGap: 2,
  },
  emptyCell: {
    width: '14.285714%',
    minHeight: 46,
  },
});
