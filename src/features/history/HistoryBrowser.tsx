import { EmptyArtwork } from '../../components/EmptyArtwork';
import { useState } from 'react';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import type { MessageKey } from '../../i18n/messages';
import { usePreferences } from '../../store/preferences';
import { HistoryCalendar } from './HistoryCalendar';
import { HistoryWorkout, type HistoryData } from './HistoryWorkout';
import {
  customRange,
  dayCounts,
  displayDay,
  filterHistory,
  localDay,
  periodRange,
  shiftPeriod,
  type Period,
} from './dates';

const periodLabels: Record<Period, MessageKey> = {
  ALL: 'historyAll',
  WEEK: 'historyWeek',
  MONTH: 'historyMonth',
  YEAR: 'historyYear',
  CUSTOM: 'historyCustom',
};
export function HistoryBrowser({ data }: { data: HistoryData }) {
  const t = useTranslation();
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
      <Row>
        <Button
          title={t('historyList')}
          selected={view === 'LIST'}
          secondary={view !== 'LIST'}
          onPress={() => setView('LIST')}
        />
        <Button
          title={t('historyCalendar')}
          selected={view === 'CALENDAR'}
          secondary={view !== 'CALENDAR'}
          onPress={() => setView('CALENDAR')}
        />
      </Row>
      <Card>
        <Label>{t('historyPeriod')}</Label>
        <Row>
          {(Object.keys(periodLabels) as Period[]).map((key) => (
            <Button
              key={key}
              title={t(periodLabels[key])}
              selected={key === period}
              secondary={key !== period}
              onPress={() => choosePeriod(key)}
            />
          ))}
        </Row>
        {period !== 'ALL' && period !== 'CUSTOM' && (
          <Row>
            <Button
              title={t('previousPeriod')}
              secondary
              disabled={!shiftPeriod(period, anchor, -1)}
              onPress={() => movePeriod(-1)}
            />
            <Button
              title={t('currentPeriod')}
              secondary
              onPress={() => choosePeriod(period)}
            />
            <Button
              title={t('nextPeriod')}
              secondary
              disabled={!shiftPeriod(period, anchor, 1)}
              onPress={() => movePeriod(1)}
            />
          </Row>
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
        <>
          <Label>{`${t('selectedDay')} · ${displayDay(day, locale, { dateStyle: 'full' })}`}</Label>
          <Button title={t('clearHistoryDay')} secondary onPress={reset} />
        </>
      )}
      <Label>{`${workouts.length} ${t('historySessions')}`}</Label>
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
        <>
          <Label>{`${t('historyPage')} ${currentPage + 1} / ${pages}`}</Label>
          <Row>
            <Button
              title={t('previous')}
              disabled={currentPage === 0}
              onPress={() => {
                setPage(currentPage - 1);
                setSelected(null);
              }}
            />
            <Button
              title={t('next')}
              disabled={currentPage + 1 >= pages}
              onPress={() => {
                setPage(currentPage + 1);
                setSelected(null);
              }}
            />
          </Row>
        </>
      )}
    </>
  );
}
