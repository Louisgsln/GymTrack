import { EmptyArtwork } from '../../components/EmptyArtwork';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import type { MessageKey } from '../../i18n/messages';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import { HistoryCalendar } from './HistoryCalendar';
import { HistoryWorkout, type HistoryData } from './HistoryWorkout';
import {
  customRange,
  dayCounts,
  displayDay,
  filterHistory,
  localDay,
  parseDay,
  periodRange,
  shiftPeriod,
  type Period,
} from './dates';

function shiftDays(day: string, delta: number): string {
  const date = parseDay(day);
  if (!date) return day;
  date.setUTCDate(date.getUTCDate() + delta);
  return date.getUTCFullYear() < 1
    ? '0001-01-01'
    : date.toISOString().slice(0, 10);
}

const QUICK_RANGES = [
  { id: 'today', daysBack: 0, labelKey: 'historyQuickToday' },
  { id: '7d', daysBack: 6, labelKey: 'historyQuick7d' },
  { id: '30d', daysBack: 29, labelKey: 'historyQuick30d' },
] as const;

const periodLabels: Record<Period, MessageKey> = {
  ALL: 'historyAll',
  WEEK: 'historyWeek',
  MONTH: 'historyMonth',
  YEAR: 'historyYear',
  CUSTOM: 'historyCustom',
};
export function HistoryBrowser({ data }: { data: HistoryData }) {
  const t = useTranslation();
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const [view, setView] = useState<'LIST' | 'CALENDAR'>('LIST');
  const [period, setPeriod] = useState<Period>('ALL');
  const [anchor, setAnchor] = useState(() => localDay(new Date()));
  const [month, setMonth] = useState(
    () => periodRange('MONTH', localDay(new Date()))!.start,
  );
  const [custom, setCustom] = useState(() =>
    periodRange('MONTH', localDay(new Date()))!,
  );
  const [start, setStart] = useState(custom.start);
  const [end, setEnd] = useState(custom.end);
  const [day, setDay] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const range = period === 'CUSTOM' ? custom : periodRange(period, anchor);
  const draft = customRange(start, end);
  const filtered = filterHistory(data.history, range);
  const workouts = day ? filterHistory(filtered, range, day) : filtered;
  const pageSize = 20;
  const pages = Math.max(1, Math.ceil(workouts.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const reset = () => {
    setPage(0);
    setSelected(null);
    setDay(null);
  };
  const choosePeriod = (next: Period) => {
    const today = localDay(new Date());
    setPeriod(next);
    setAnchor(today);
    setMonth(
      (next === 'CUSTOM' ? custom.start : periodRange(next, today)?.start) ??
        periodRange('MONTH', today)!.start,
    );
    reset();
  };
  const applyQuickRange = (daysBack: number) => {
    const today = localDay(new Date());
    const from = daysBack === 0 ? today : shiftDays(today, -daysBack);
    const nextRange = { start: from, end: today };
    setPeriod('CUSTOM');
    setAnchor(today);
    setCustom(nextRange);
    setStart(from);
    setEnd(today);
    setMonth(periodRange('MONTH', today)!.start);
    reset();
  };
  const todayStr = localDay(new Date());
  const movePeriod = (direction: number) => {
    if (period === 'ALL' || period === 'CUSTOM') return;
    const next = shiftPeriod(period, anchor, direction);
    if (!next) return;
    setAnchor(next);
    setMonth(periodRange(period, next)!.start);
    reset();
  };
  return (
    <>
      <View style={[styles.segmented, { backgroundColor: c.soft }]}>
        {(
          [
            ['LIST', 'historyList'],
            ['CALENDAR', 'historyCalendar'],
          ] as const
        ).map(([mode, key]) => {
          const active = view === mode;
          return (
            <Pressable
              key={mode}
              accessibilityRole="button"
              accessibilityLabel={t(key)}
              accessibilityState={{ selected: active }}
              onPress={() => setView(mode)}
              style={({ pressed }) => [
                styles.segment,
                {
                  backgroundColor: active ? c.surface : 'transparent',
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <AppText
                style={{
                  color: active ? c.text : c.muted,
                  fontSize: 14,
                  fontWeight: '600',
                  textAlign: 'center',
                }}
              >
                {t(key)}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <Card>
        <Label muted>{t('historyPeriod')}</Label>
        <Row>
          {(Object.keys(periodLabels) as Period[]).map((key) => {
            const active = key === period;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={t(periodLabels[key])}
                accessibilityState={{ selected: active }}
                onPress={() => choosePeriod(key)}
                style={({ pressed }) => [
                  styles.pill,
                  {
                    backgroundColor: active ? c.accent : c.soft,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <AppText
                  style={{
                    color: active ? c.accentText : c.text,
                    fontSize: 14,
                    fontWeight: '600',
                  }}
                >
                  {t(periodLabels[key])}
                </AppText>
              </Pressable>
            );
          })}
        </Row>
        <Label muted>{t('historyQuickRanges')}</Label>
        <Row>
          {QUICK_RANGES.map((shortcut) => {
            const expectedStart =
              shortcut.daysBack === 0
                ? todayStr
                : shiftDays(todayStr, -shortcut.daysBack);
            const active =
              period === 'CUSTOM' &&
              range?.start === expectedStart &&
              range?.end === todayStr;
            const title = t(shortcut.labelKey);
            return (
              <Pressable
                key={shortcut.id}
                testID={`history-quick-${shortcut.id}`}
                accessibilityRole="button"
                accessibilityLabel={title}
                accessibilityState={{ selected: active }}
                onPress={() => applyQuickRange(shortcut.daysBack)}
                style={({ pressed }) => [
                  styles.pill,
                  {
                    backgroundColor: active ? c.accent : c.soft,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <AppText
                  style={{
                    color: active ? c.accentText : c.text,
                    fontSize: 13,
                    fontWeight: '600',
                  }}
                >
                  {title}
                </AppText>
              </Pressable>
            );
          })}
        </Row>
        {period !== 'ALL' && period !== 'CUSTOM' && (
          <View style={styles.navBar}>
            {(
              [
                [
                  t('previousPeriod'),
                  !shiftPeriod(period, anchor, -1),
                  () => movePeriod(-1),
                ],
                [t('currentPeriod'), false, () => choosePeriod(period)],
                [
                  t('nextPeriod'),
                  !shiftPeriod(period, anchor, 1),
                  () => movePeriod(1),
                ],
              ] as const
            ).map(([title, disabled, onPress]) => (
              <Pressable
                key={title}
                accessibilityRole="button"
                accessibilityLabel={title}
                accessibilityState={{ disabled }}
                disabled={disabled}
                onPress={onPress}
                style={({ pressed }) => [
                  styles.navButton,
                  {
                    backgroundColor: c.soft,
                    opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
                  },
                ]}
              >
                <AppText
                  numberOfLines={1}
                  style={{
                    color: c.text,
                    fontSize: 13,
                    fontWeight: '600',
                    textAlign: 'center',
                  }}
                >
                  {title}
                </AppText>
              </Pressable>
            ))}
          </View>
        )}
        {period === 'CUSTOM' && (
          <>
            <Field
              label={t('historyFrom')}
              value={start}
              placeholder="YYYY-MM-DD"
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setStart}
            />
            <Field
              label={t('historyTo')}
              value={end}
              placeholder="YYYY-MM-DD"
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setEnd}
            />
            {!draft && <Label>{t('invalidDateRange')}</Label>}
            <Button
              title={t('applyDateRange')}
              disabled={!draft}
              onPress={() => {
                if (!draft) return;
                setCustom(draft);
                setMonth(draft.start);
                reset();
              }}
            />
          </>
        )}
        <Label>
          {range
            ? `${t('appliedPeriod')} · ${displayDay(range.start, locale)} → ${displayDay(range.end, locale)}`
            : t('historyAll')}
        </Label>
        <Label muted>{t('historyDateHelp')}</Label>
      </Card>
      {view === 'CALENDAR' && (
        <HistoryCalendar
          month={month}
          range={range}
          counts={dayCounts(filtered)}
          selectedDay={day}
          onMonth={(value) => {
            setMonth(value);
            reset();
          }}
          onDay={(value) => {
            setDay(day === value ? null : value);
            setPage(0);
            setSelected(null);
          }}
        />
      )}
      {day && (
        <View style={[styles.dayBanner, { backgroundColor: c.soft }]}>
          <View style={styles.grow}>
            <Label>{`${t('selectedDay')} · ${displayDay(day, locale, { dateStyle: 'full' })}`}</Label>
          </View>
          <Button title={t('clearHistoryDay')} secondary onPress={reset} />
        </View>
      )}
      <Label muted>{`${workouts.length} ${t('historySessions')}`}</Label>
      {workouts.length === 0 && (
        <EmptyArtwork kind="history">
          <Label muted>
            {data.history.length === 0
              ? t('emptyHistory')
              : t('noHistoryResults')}
          </Label>
        </EmptyArtwork>
      )}
      {workouts
        .slice(currentPage * pageSize, (currentPage + 1) * pageSize)
        .map((workout) => (
          <HistoryWorkout
            key={workout.id}
            workout={workout}
            data={data}
            expanded={selected === workout.id}
            onToggle={() =>
              setSelected(selected === workout.id ? null : workout.id)
            }
          />
        ))}
      {pages > 1 && (
        <View style={styles.pagination}>
          <Label
            muted
          >{`${t('historyPage')} ${currentPage + 1} / ${pages}`}</Label>
          <Row>
            <Button
              title={t('previous')}
              secondary
              disabled={currentPage === 0}
              onPress={() => {
                setPage(currentPage - 1);
                setSelected(null);
              }}
            />
            <Button
              title={t('next')}
              secondary
              disabled={currentPage + 1 >= pages}
              onPress={() => {
                setPage(currentPage + 1);
                setSelected(null);
              }}
            />
          </Row>
        </View>
      )}
    </>
  );
}
const styles = StyleSheet.create({
  segmented: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  pill: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navBar: {
    flexDirection: 'row',
    gap: 8,
  },
  navButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dayBanner: {
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  grow: { flex: 1, minWidth: 0 },
  pagination: { gap: 8 },
});
