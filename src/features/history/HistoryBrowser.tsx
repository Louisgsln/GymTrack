import { Fragment, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { CircleAction } from '../../components/mobile';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import { HistoryCalendar } from './HistoryCalendar';
import { HistoryEmpty } from './HistoryEmpty';
import { HistoryPeriodSheet } from './HistoryPeriodSheet';
import { HistoryWorkout, type HistoryData } from './HistoryWorkout';
import {
  dayCounts,
  displayDay,
  filterHistory,
  localDay,
  periodRange,
  sessionCount,
  shiftPeriod,
  type DateRange,
  type Period,
} from './dates';

const pageSize = 20;
const modes = [
  ['LIST', 'historyList', 'grip-lines'],
  ['CALENDAR', 'historyCalendar', 'calendar-days'],
] as const;
type Filter = Exclude<Period, 'CUSTOM'> | DateRange;

function periodTitle(range: DateRange, period: Period, locale: 'fr' | 'en') {
  if (period === 'YEAR') return range.start.slice(0, 4);
  if (period === 'MONTH') return monthTitle(range.start, locale);
  const end = displayDay(range.end, locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  if (range.start === range.end) return end;
  const start = displayDay(range.start, locale, {
    day: 'numeric',
    month: 'short',
    year:
      range.start.slice(0, 4) === range.end.slice(0, 4) ? undefined : 'numeric',
  });
  return start + ' – ' + end;
}
function monthTitle(day: string, locale: 'fr' | 'en') {
  const title = displayDay(day, locale, { month: 'long', year: 'numeric' });
  return title.charAt(0).toUpperCase() + title.slice(1);
}

export function HistoryBrowser({
  data,
  onPageChange,
}: {
  data: HistoryData;
  onPageChange(): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const [view, setView] = useState<'LIST' | 'CALENDAR'>('LIST');
  const [showPeriods, setShowPeriods] = useState(false);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [anchor, setAnchor] = useState(() => localDay(new Date()));
  const [month, setMonth] = useState(anchor);
  const [day, setDay] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const period = typeof filter === 'string' ? filter : 'CUSTOM';
  const range =
    typeof filter === 'string' ? periodRange(filter, anchor) : filter;
  const filtered = filterHistory(data.history, range);
  const workouts = day
    ? filtered.filter((w) => localDay(w.startedAt) === day)
    : filtered;
  const pages = Math.max(1, Math.ceil(workouts.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const visible = workouts.slice(
    currentPage * pageSize,
    (currentPage + 1) * pageSize,
  );
  const reset = (nextDay: string | null = null) => {
    setSelected(null);
    setPage(0);
    setDay(nextDay);
  };
  const choose = (next: Filter, date = localDay(new Date())) => {
    setFilter(next);
    setAnchor(date);
    setMonth(date);
    setShowPeriods(false);
    reset();
  };
  const movable = period === 'WEEK' || period === 'MONTH' || period === 'YEAR';
  const prev = movable ? shiftPeriod(period, anchor, -1) : null;
  const next = movable ? shiftPeriod(period, anchor, 1) : null;
  const title = range ? periodTitle(range, period, locale) : t('historyAll');
  const calendar = view === 'CALENDAR';

  return (
    <>
      <View style={s.controls}>
        <View style={[s.segmented, { backgroundColor: c.surface }]}>
          {modes.map(([mode, key, icon]) => {
            const active = mode === view;
            const color = active ? c.onPrimary : c.muted;
            return (
              <Pressable
                key={mode}
                accessibilityRole="button"
                accessibilityLabel={t(key)}
                accessibilityState={{ selected: active }}
                onPress={() => setView(mode)}
                style={({ pressed }) => [
                  s.segment,
                  mode === 'CALENDAR' && { flex: 1.18 },
                  {
                    backgroundColor: active ? c.primary : 'transparent',
                    opacity: pressed ? 0.76 : 1,
                  },
                ]}
              >
                <Icon name={icon} color={color} size={17} />
                <AppText
                  style={[s.mode, { color }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {t(key)}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        <Pressable
          testID="history-period"
          accessibilityRole="button"
          accessibilityLabel={t('historyPeriod')}
          accessibilityValue={{ text: title }}
          accessibilityState={{ expanded: showPeriods, selected: !!range }}
          onPress={() => setShowPeriods(true)}
          style={({ pressed }) => [
            s.filter,
            {
              backgroundColor: range ? c.primary : c.surface,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Icon
            name="sliders-horizontal"
            color={range ? c.onPrimary : c.accent}
            size={21}
          />
        </Pressable>
      </View>
      {showPeriods && (
        <HistoryPeriodSheet
          period={period}
          range={range}
          onSelect={choose}
          onClose={() => setShowPeriods(false)}
        />
      )}
      {range && (
        <View style={[s.period, { backgroundColor: c.surface }]}>
          {movable && (
            <CircleAction
              icon="arrow-left"
              label={t('previousPeriod')}
              disabled={!prev}
              onPress={() => prev && choose(filter, prev)}
            />
          )}
          {movable ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('currentPeriod')}
              accessibilityValue={{ text: title }}
              onPress={() => choose(filter)}
              style={({ pressed }) => [
                s.center,
                { opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <AppText style={[s.caption, { color: c.text }]}>{title}</AppText>
            </Pressable>
          ) : (
            <>
              <AppText style={[s.caption, { flex: 1, color: c.accent }]}>
                {title}
              </AppText>
              <CircleAction
                icon="x"
                label={t('historyAll')}
                onPress={() => choose('ALL')}
              />
            </>
          )}
          {movable && (
            <CircleAction
              icon="arrow-right"
              label={t('nextPeriod')}
              disabled={!next}
              onPress={() => next && choose(filter, next)}
            />
          )}
        </View>
      )}
      {calendar && (
        <HistoryCalendar
          month={month}
          range={range}
          counts={dayCounts(filtered)}
          selectedDay={day}
          onMonth={(value) => {
            setMonth(value);
            reset();
          }}
          onDay={(value) => reset(value === day ? null : value)}
        />
      )}
      {day && (
        <View style={[s.period, { backgroundColor: c.surface }]}>
          <AppText style={[s.caption, { flex: 1, color: c.accent }]}>
            {displayDay(day, locale, { dateStyle: 'full' })}
          </AppText>
          <CircleAction
            icon="x"
            label={t('clearHistoryDay')}
            onPress={() => reset()}
          />
        </View>
      )}
      {workouts.length === 0 ? (
        <HistoryEmpty
          compact={calendar || !!data.history.length}
          active={!!data.active}
          hasHistory={!!data.history.length}
          onReset={() => choose('ALL')}
        />
      ) : (
        <View style={s.results}>
          <View style={s.total}>
            <AppText style={[s.count, { color: c.text }]}>
              {sessionCount(workouts.length, locale)}
            </AppText>
            {!range && !day && (
              <AppText style={[s.scope, { color: c.muted }]}>
                {t('historyAll')}
              </AppText>
            )}
          </View>
          {visible.map((workout, index) => {
            const date = localDay(workout.startedAt);
            const prior = visible[index - 1];
            const heading =
              !day &&
              period !== 'MONTH' &&
              (!prior ||
                localDay(prior.startedAt).slice(0, 7) !== date.slice(0, 7));
            return (
              <Fragment key={workout.id}>
                {heading && (
                  <View style={s.month}>
                    <AppText
                      accessibilityRole="header"
                      style={[s.monthLabel, { color: c.accent }]}
                    >
                      {monthTitle(date, locale)}
                    </AppText>
                    <View
                      style={{ flex: 1, height: 1, backgroundColor: c.border }}
                    />
                  </View>
                )}
                <HistoryWorkout
                  workout={workout}
                  data={data}
                  expanded={selected === workout.id}
                  onToggle={() =>
                    setSelected(selected === workout.id ? null : workout.id)
                  }
                />
              </Fragment>
            );
          })}
        </View>
      )}
      {pages > 1 && (
        <View style={s.pagination}>
          <CircleAction
            label={t('previous')}
            icon="arrow-left"
            disabled={!currentPage}
            onPress={() => {
              setPage(currentPage - 1);
              setSelected(null);
              onPageChange();
            }}
          />
          <AppText
            style={[s.caption, { color: c.muted }]}
          >{`${t('historyPage')} ${currentPage + 1} / ${pages}`}</AppText>
          <CircleAction
            label={t('next')}
            icon="arrow-right"
            disabled={currentPage + 1 >= pages}
            onPress={() => {
              setPage(currentPage + 1);
              setSelected(null);
              onPageChange();
            }}
          />
        </View>
      )}
    </>
  );
}
const s = StyleSheet.create({
  controls: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  segmented: {
    flex: 1,
    flexDirection: 'row',
    padding: 4,
    borderRadius: 26,
    gap: 3,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: 5,
  },
  mode: { flexShrink: 1, fontSize: 15, fontWeight: '700', letterSpacing: -0.3 },
  filter: {
    height: 52,
    width: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 26,
  },
  period: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 28,
    padding: 4,
  },
  center: { flex: 1, minHeight: 44, justifyContent: 'center' },
  caption: {
    fontSize: 15,
    letterSpacing: -0.2,
    fontWeight: '700',
    textAlign: 'center',
  },
  results: { gap: 10 },
  total: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 2,
    paddingTop: 6,
  },
  count: {
    fontSize: 24,
    letterSpacing: -0.9,
    fontWeight: '800',
    flexShrink: 1,
  },
  scope: { fontSize: 14, fontWeight: '500', flexShrink: 1 },
  month: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
    marginBottom: 2,
    paddingHorizontal: 2,
  },
  monthLabel: { fontSize: 15, fontWeight: '700', letterSpacing: -0.2 },
  pagination: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
