import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { CircleAction } from '../../components/mobile';
import { VirtualList } from '../../components/VirtualList';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { iconTile, panel } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import {
  exerciseDisplayName,
  normalizeExerciseSearch,
} from '../training/exerciseNames';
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
type HistoryListItem = {
  workout: HistoryData['history'][number];
  date: string;
  heading: boolean;
};

const historyKeyExtractor = (entry: HistoryListItem) => entry.workout.id;

function HistoryListSeparator() {
  return <View style={s.itemSeparator} />;
}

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
  isFocused,
  onPageChange,
}: {
  data: HistoryData;
  isFocused?: boolean;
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
  const [calendarAllHistory, setCalendarAllHistory] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const period = typeof filter === 'string' ? filter : 'CUSTOM';
  const range =
    typeof filter === 'string' ? periodRange(filter, anchor) : filter;
  const { exercisesById, itemsByWorkoutId, setsByWorkoutId } = useMemo(() => {
    const exerciseMap = new Map(data.exercises.map((e) => [e.id, e]));
    const itemsMap = new Map<string, HistoryData['workoutExercises']>();
    const workoutIdByItemId = new Map<string, string>();
    for (const item of data.workoutExercises) {
      workoutIdByItemId.set(item.id, item.workoutId);
      const bucket = itemsMap.get(item.workoutId);
      if (bucket) bucket.push(item);
      else itemsMap.set(item.workoutId, [item]);
    }
    for (const bucket of itemsMap.values()) {
      bucket.sort(
        (a, b) => a.position - b.position || a.id.localeCompare(b.id),
      );
    }
    const setsMap = new Map<string, HistoryData['sets']>();
    for (const set of data.sets) {
      if (set.deletedAt) continue;
      const workoutId = workoutIdByItemId.get(set.workoutExerciseId);
      if (!workoutId) continue;
      const bucket = setsMap.get(workoutId);
      if (bucket) bucket.push(set);
      else setsMap.set(workoutId, [set]);
    }
    return {
      exercisesById: exerciseMap,
      itemsByWorkoutId: itemsMap,
      setsByWorkoutId: setsMap,
    };
  }, [data.exercises, data.workoutExercises, data.sets]);
  const handleToggleWorkout = useCallback((workoutId: string) => {
    setSelected((current) => (current === workoutId ? null : workoutId));
  }, []);
  const searchIndex = useMemo(() => {
    const byWorkout = new Map<string, string[]>();
    for (const item of data.workoutExercises) {
      const exercise = exercisesById.get(item.exerciseId);
      if (!exercise) continue;
      let bucket = byWorkout.get(item.workoutId);
      if (!bucket) {
        bucket = [];
        byWorkout.set(item.workoutId, bucket);
      }
      bucket.push(
        exerciseDisplayName(exercise, 'fr'),
        exerciseDisplayName(exercise, 'en'),
        exercise.name,
        ...(exercise.aliases ?? []),
      );
    }
    const index = new Map<string, string>();
    for (const workout of data.history) {
      const parts = [workout.title, ...(byWorkout.get(workout.id) ?? [])];
      index.set(workout.id, normalizeExerciseSearch(parts.join(' ')));
    }
    return index;
  }, [exercisesById, data.history, data.workoutExercises]);
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const rangeStart = range?.start ?? null;
  const rangeEnd = range?.end ?? null;
  const dateFiltered = useMemo(
    () =>
      filterHistory(
        data.history,
        rangeStart && rangeEnd ? { start: rangeStart, end: rangeEnd } : null,
      ),
    [data.history, rangeStart, rangeEnd],
  );
  const filtered = useMemo(() => {
    const normalizedQuery = normalizeExerciseSearch(deferredSearchQuery);
    const queryTokens = normalizedQuery ? normalizedQuery.split(' ') : [];
    if (!queryTokens.length) return dateFiltered;
    return dateFiltered.filter((w) => {
      const haystack = searchIndex.get(w.id) ?? '';
      return queryTokens.every((token) => haystack.includes(token));
    });
  }, [dateFiltered, deferredSearchQuery, searchIndex]);
  const calendar = view === 'CALENDAR';
  const monthScoped = calendar && !range && !day && !calendarAllHistory;
  const monthPrefix = month.slice(0, 7);
  const workouts = useMemo(
    () =>
      day
        ? filtered.filter((w) => localDay(w.startedAt) === day)
        : monthScoped
          ? filtered.filter(
              (w) => localDay(w.startedAt).slice(0, 7) === monthPrefix,
            )
          : filtered,
    [day, filtered, monthPrefix, monthScoped],
  );
  const pages = Math.max(1, Math.ceil(workouts.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const visibleEntries = useMemo<HistoryListItem[]>(() => {
    const slice = workouts.slice(
      currentPage * pageSize,
      (currentPage + 1) * pageSize,
    );
    return slice.map((workout, index) => {
      const date = localDay(workout.startedAt);
      const prior = slice[index - 1];
      const heading =
        !day &&
        period !== 'MONTH' &&
        (!prior || localDay(prior.startedAt).slice(0, 7) !== date.slice(0, 7));
      return { workout, date, heading };
    });
  }, [workouts, currentPage, day, period]);
  const renderHistoryItem = useCallback(
    ({ item }: ListRenderItemInfo<HistoryListItem>) => {
      const { workout, date, heading } = item;
      const card = (
        <HistoryWorkout
          workout={workout}
          data={data}
          pregroupedItems={itemsByWorkoutId.get(workout.id)}
          pregroupedSets={setsByWorkoutId.get(workout.id)}
          exercisesById={exercisesById}
          isFocused={isFocused}
          expanded={selected === workout.id}
          onToggle={handleToggleWorkout}
        />
      );
      if (!heading) return card;
      return (
        <View style={s.results}>
          <View style={s.month}>
            <AppText
              accessibilityRole="header"
              style={[s.monthLabel, { color: c.accent }]}
            >
              {monthTitle(date, locale)}
            </AppText>
            <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
          </View>
          {card}
        </View>
      );
    },
    [
      c.accent,
      c.border,
      data,
      exercisesById,
      handleToggleWorkout,
      isFocused,
      itemsByWorkoutId,
      locale,
      selected,
      setsByWorkoutId,
    ],
  );
  const reset = (nextDay: string | null = null) => {
    setSelected(null);
    setPage(0);
    setDay(nextDay);
  };
  const choose = (
    next: Filter,
    date = localDay(new Date()),
    showAllInCalendar = false,
  ) => {
    setFilter(next);
    setAnchor(date);
    setMonth(date);
    setCalendarAllHistory(showAllInCalendar);
    setShowPeriods(false);
    reset();
  };
  const movable = period === 'WEEK' || period === 'MONTH' || period === 'YEAR';
  const prev = movable ? shiftPeriod(period, anchor, -1) : null;
  const next = movable ? shiftPeriod(period, anchor, 1) : null;
  const title = range ? periodTitle(range, period, locale) : t('historyAll');

  return (
    <>
      <View style={s.controls}>
        <View style={[s.segmented, panel(c)]}>
          {modes.map(([mode, key, icon]) => {
            const active = mode === view;
            const color = active ? c.onPrimary : c.muted;
            return (
              <Pressable
                key={mode}
                accessibilityRole="button"
                accessibilityLabel={t(key)}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setView(mode);
                  if (mode === 'CALENDAR') setCalendarAllHistory(false);
                }}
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
            iconTile(c, 54),
            range && { backgroundColor: c.primary, borderColor: c.primary },
            {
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
      {data.history.length > 0 && (
        <View
          style={[
            s.searchBar,
            { backgroundColor: c.surface, borderColor: c.border },
          ]}
        >
          <Icon name="search" color={c.muted} size={20} />
          <TextInput
            testID="history-search-input"
            accessibilityLabel={t('historySearchPlaceholder')}
            placeholder={t('historySearchPlaceholder')}
            placeholderTextColor={c.muted}
            value={searchQuery}
            onChangeText={(value) => {
              setSearchQuery(value);
              setSelected(null);
              setPage(0);
            }}
            style={[s.searchInput, { color: c.text }]}
          />
          {searchQuery.length > 0 && (
            <Pressable
              testID="history-search-clear"
              accessibilityRole="button"
              accessibilityLabel={t('historySearchClear')}
              onPress={() => {
                setSearchQuery('');
                setSelected(null);
                setPage(0);
              }}
              style={({ pressed }) => [
                s.searchClear,
                { opacity: pressed ? 0.65 : 1 },
              ]}
            >
              <Icon name="x" color={c.muted} size={16} />
            </Pressable>
          )}
        </View>
      )}
      {range && (
        <View style={[s.period, panel(c)]}>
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
            setCalendarAllHistory(false);
            reset();
          }}
          onDay={(value) => reset(value === day ? null : value)}
        />
      )}
      {calendar && !range && !day && (
        <View style={s.calendarScopeRow}>
          <Pressable
            testID="history-calendar-month-chip"
            accessibilityRole="button"
            accessibilityLabel={`${t('historyDisplayedMonth')} · ${monthTitle(month, locale)}`}
            accessibilityState={{ selected: !calendarAllHistory }}
            onPress={() => {
              setCalendarAllHistory(false);
              setPage(0);
            }}
            style={({ pressed }) => [
              s.scopeChip,
              {
                backgroundColor: !calendarAllHistory ? c.primary : c.surface,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <AppText
              style={[
                s.scopeChipText,
                { color: !calendarAllHistory ? c.onPrimary : c.text },
              ]}
            >
              {monthTitle(month, locale)}
            </AppText>
          </Pressable>
          <Pressable
            testID="history-calendar-all-chip"
            accessibilityRole="button"
            accessibilityLabel={t('historyAllHistory')}
            accessibilityState={{ selected: calendarAllHistory }}
            onPress={() => {
              setCalendarAllHistory((v) => !v);
              setPage(0);
            }}
            style={({ pressed }) => [
              s.scopeChip,
              {
                backgroundColor: calendarAllHistory ? c.primary : c.surface,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <AppText
              style={[
                s.scopeChipText,
                { color: calendarAllHistory ? c.onPrimary : c.text },
              ]}
            >
              {t('historyAllHistory')}
            </AppText>
          </Pressable>
        </View>
      )}
      {day && (
        <View style={[s.period, panel(c)]}>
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
      <VirtualList
        testID="history-workout-list"
        data={visibleEntries}
        keyExtractor={historyKeyExtractor}
        renderItem={renderHistoryItem}
        extraData={selected}
        ItemSeparatorComponent={HistoryListSeparator}
        ListHeaderComponent={
          workouts.length > 0 ? (
            <View style={s.total}>
              <AppText style={[s.count, { color: c.text }]}>
                {sessionCount(workouts.length, locale)}
              </AppText>
              {!range && !day && (
                <AppText style={[s.scope, { color: c.muted }]}>
                  {monthScoped ? monthTitle(month, locale) : t('historyAll')}
                </AppText>
              )}
            </View>
          ) : null
        }
        ListHeaderComponentStyle={
          workouts.length > 0 ? s.listHeader : undefined
        }
        ListEmptyComponent={
          <HistoryEmpty
            compact={calendar || !!data.history.length}
            active={!!data.active}
            hasHistory={!!data.history.length}
            onReset={() => {
              setSearchQuery('');
              choose('ALL', localDay(new Date()), calendar);
            }}
          />
        }
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={5}
      />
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
    gap: 3,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 44,
    borderRadius: radius.md,
    paddingHorizontal: 5,
  },
  mode: { flexShrink: 1, fontSize: 15, fontWeight: '700', letterSpacing: -0.3 },
  period: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  listHeader: { marginBottom: 10 },
  itemSeparator: { height: 10 },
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
  calendarScopeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  scopeChip: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopeChipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingLeft: 14,
    paddingRight: 6,
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    fontSize: 15,
  },
  searchClear: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
