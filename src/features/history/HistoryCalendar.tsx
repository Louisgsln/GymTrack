import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { CircleAction } from '../../components/mobile';
import { Card, Label } from '../../components/ui';
import { useTheme } from '../../theme/useTheme';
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
            style={{
              flex: 1,
              textAlign: 'center',
              color: c.muted,
              fontSize: 12,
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
          if (!day)
            return (
              <View
                key={index}
                style={{ width: '14.285714%', minHeight: 52 }}
              />
            );
          const count = counts.get(day) ?? 0;
          const disabled = !inRange(day, range);
          const selected = selectedDay === day;
          return (
            <Pressable
              key={day}
              testID={`history-day-${day}`}
              accessibilityRole="button"
              accessibilityLabel={`${displayDay(day, locale, { dateStyle: 'full' })} · ${count} ${t('historySessions')}`}
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              onPress={() => onDay(day)}
              style={{
                width: '14.285714%',
                minHeight: 52,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 12,
                backgroundColor: selected
                  ? c.accent
                  : count > 0
                    ? c.soft
                    : c.surface,
                opacity: disabled
                  ? 0.35
                  : day.slice(0, 7) === month.slice(0, 7)
                    ? 1
                    : 0.65,
              }}
            >
              <Text
                style={{
                  color: selected ? c.accentText : c.text,
                  fontWeight: selected || count > 0 ? '600' : '400',
                }}
              >
                {Number(day.slice(-2))}
              </Text>
              <Text
                style={{
                  color: selected ? c.accentText : c.accent,
                  fontSize: 11,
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
  weekRow: { flexDirection: 'row' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
});
