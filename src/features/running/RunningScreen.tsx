import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { AppText as Text } from '../../components/AppText';
import { CircleAction, Sheet } from '../../components/mobile';
import { Button, Label, Page } from '../../components/ui';
import { weekdayForDate } from '../programs/week';
import { useServices } from '../../providers/AppProvider';
import { panel as panelStyle } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { usePreferences } from '../../store/preferences';
import { useRunHistory, useRunRecord, useRunSessions } from './useRuns';
import type { ScheduleChange } from '../../services/running';
import { DomainError, reportError } from '../../utils/errors';
import { getWeekDates, shiftDiaryDate } from '../nutrition/diaryOperations';
import { useDiaryDates } from '../nutrition/useDiaryDates';
import { backFromPlan, PlanningHeader } from '../routines/PlanningHeader';
import {
  linkedRuns,
  plansForDates,
  weeklyTemplates,
  runEventId,
  type RunPlan,
  type RunTemplate,
} from './runPlan';
import { RunAssignment } from './RunAssignment';
import { RunWeekPicker } from './RunWeekPicker';
import type { RunTrack } from './runTrack';
import { RunTimer } from './RunTimer';
import { RunEditor, type EditorDraft } from './RunEditor';
import { RunPlanner, RunLibrary } from './RunPlanner';
import { GarminRunPanel } from './GarminRunPanel';
import { RunDetail } from './RunDetail';
import { RunHistory } from './RunHistory';
import { RunLogSheet } from './RunLogSheet';

type Tab = 'plan' | 'library' | 'history';
type Panel =
  | { kind: 'garmin' }
  | { kind: 'open'; planId: string; date: string; start?: boolean }
  | { kind: 'assign'; date: string }
  | { kind: 'week'; template: RunTemplate }
  | { kind: 'edit'; draft: EditorDraft }
  | { kind: 'detail'; item: RunPlan | RunTemplate }
  | { kind: 'timer'; plan?: RunPlan; direct?: boolean }
  | {
      kind: 'log';
      plan?: RunPlan;
      elapsed?: number;
      track?: RunTrack;
      requestId: string;
      direct?: boolean;
    };

interface RunningProps {
  embedded?: boolean;
  initialDate?: string;
  initialTab?: Tab;
  add?: boolean;
  start?: boolean;
  planId?: string;
}

export function RunningScreen(props: RunningProps) {
  const { healthProgress: health } = useServices();
  return <RunningWorkspace key={health.ownerId} {...props} />;
}
function RunningWorkspace({
  embedded,
  initialDate,
  initialTab,
  add,
  start,
  planId,
}: RunningProps) {
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const fr = locale === 'fr';
  const { healthProgress: health } = useServices();
  const { repo, ownerId } = health;
  const client = useQueryClient();
  const {
    date: anchor,
    setDate: changeWeek,
    resolvedToday: today,
  } = useDiaryDates(initialDate);
  const [syncBusy, setSyncBusy] = useState(false);
  const [tab, setTab] = useState<Tab>(initialTab ?? 'plan');
  const [panel, setPanel] = useState<Panel | null>(() => {
    if (add) return { kind: 'assign', date: anchor };
    if (planId !== undefined)
      return { kind: 'open', planId, date: anchor, start };
    return start && initialDate === today
      ? { kind: 'timer', direct: true }
      : null;
  });
  const refreshOnMount = planId !== undefined ? ('always' as const) : undefined;
  const { runs, unit: profile } = useRunHistory(health, true, refreshOnMount);
  const {
    scheduleKey,
    schedule,
    strength,
    days,
    save: saveChange,
    assign,
  } = useRunSessions(health, anchor, true, refreshOnMount);
  const unit = profile.data ?? 'km';
  const completed = useMemo(() => linkedRuns(runs.data ?? []), [runs.data]);
  const selectedRun =
    panel?.kind === 'detail' ? completed.get(panel.item.id) : undefined;
  const record = useRunRecord(health, selectedRun);
  // Resolve a route request once, after refreshing any cached schedule and logs.
  // Later query updates or a change of day must not restart an active stopwatch.
  if (
    panel?.kind === 'open' &&
    schedule.isSuccess &&
    runs.isSuccess &&
    !schedule.isFetching &&
    !runs.isFetching
  ) {
    const plan = plansForDates(schedule.data, [panel.date]).find(
      (item) => item.id === panel.planId,
    );
    if (!plan) setPanel(null);
    else if (panel.start && plan.date === today && !completed.has(plan.id))
      setPanel({ kind: 'timer', plan, direct: true });
    else setPanel({ kind: 'detail', item: plan });
  }
  const close = () => setPanel(null);
  const leaveDirectRun = () => {
    close();
    if (!embedded) backFromPlan();
  };
  const assignDay = (date: string) => setPanel({ kind: 'assign', date });
  const pickWeek = (template: RunTemplate) =>
    setPanel({ kind: 'week', template });
  const edit = (draft: EditorDraft) => setPanel({ kind: 'edit', draft });
  const detail = (item: RunPlan | RunTemplate) =>
    setPanel({ kind: 'detail', item });
  const log = (
    plan?: RunPlan,
    elapsed?: number,
    direct = false,
    track?: RunTrack,
  ) =>
    setPanel({
      kind: 'log',
      plan,
      elapsed,
      track,
      direct,
      requestId: 'run:' + repo.runtime.id(),
    });
  const suggested = getWeekDates(anchor).includes(today) ? today : anchor;
  const createSession = () => edit({ template: true, date: suggested });
  const save = async (change: ScheduleChange) => {
    const created = await saveChange(change);
    if (change.action === 'plan' || change.action === 'createAssigned') {
      setTab('plan');
      changeWeek(change.date);
    }
    if (created) pickWeek(created);
  };
  const refreshActivity = async (day: string) => {
    await health
      .recomputeDailyAggregate(day)
      .catch((error) => reportError('running.aggregate', error));
    await Promise.all(
      [
        ['progress', ownerId, 'activity'],
        ['progress', ownerId, 'overview'],
        scheduleKey,
        ['today', ownerId],
        ['nutrition'],
      ].map((queryKey) => client.invalidateQueries({ queryKey })),
    );
  };
  if (panel?.kind === 'timer')
    return (
      <RunTimer
        fullScreen={embedded}
        plan={panel.plan}
        locale={locale}
        unit={unit}
        onDiscard={panel.direct ? leaveDirectRun : close}
        onFinish={(seconds, track) =>
          log(panel.plan, seconds, panel.direct, track)
        }
      />
    );
  const tabs = fr
    ? { plan: 'Planning', library: 'Séances', history: 'Historique' }
    : { plan: 'Schedule', library: 'Sessions', history: 'History' };
  const data = schedule.data;
  const entries = runs.data;
  const showError = schedule.isError || runs.isError;
  return (
    <Page key={tab}>
      <PlanningHeader
        title={fr ? 'Course à pied' : 'Running'}
        onBack={embedded ? undefined : backFromPlan}
      >
        <CircleAction
          icon="watch"
          testID="running-garmin"
          disabled={!data || !entries}
          label="Garmin"
          onPress={() => setPanel({ kind: 'garmin' })}
        />
        {tab !== 'history' ? (
          <CircleAction
            icon="plus"
            testID="running-add"
            primary
            disabled={!data || !entries}
            label={fr ? 'Créer une séance' : 'Create session'}
            onPress={createSession}
          />
        ) : null}
      </PlanningHeader>
      <View accessibilityRole="tablist" style={[s.tabs, panelStyle(c)]}>
        {(['plan', 'library', 'history'] as const).map((key) => (
          <Pressable
            testID={'running-' + key}
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}
            accessibilityLabel={tabs[key]}
            onPress={() => setTab(key)}
            style={({ pressed }) => [
              s.tab,
              tab === key && { backgroundColor: c.primary },
              { opacity: pressed ? 0.65 : 1 },
            ]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[s.label, { color: tab === key ? c.onPrimary : c.muted }]}
            >
              {tabs[key]}
            </Text>
          </Pressable>
        ))}
      </View>
      {panel?.kind === 'garmin' && (
        <Sheet visible title="Garmin" onClose={close} closeDisabled={syncBusy}>
          <GarminRunPanel
            locale={locale}
            unit={unit}
            onBusy={setSyncBusy}
            onDone={() => {
              close();
              setTab('history');
            }}
          />
        </Sheet>
      )}
      {showError && (
        <Button
          secondary
          title={fr ? 'Réessayer' : 'Retry'}
          onPress={() => {
            void schedule.refetch();
            void runs.refetch();
          }}
        />
      )}
      {data && entries ? (
        tab === 'plan' ? (
          <RunPlanner
            locale={locale}
            unit={unit}
            anchor={anchor}
            changeWeek={changeWeek}
            today={today}
            schedule={data}
            completed={completed}
            strength={strength}
            onAdd={assignDay}
            onCreate={createSession}
            onOpen={detail}
          />
        ) : tab === 'library' ? (
          <RunLibrary
            locale={locale}
            unit={unit}
            templates={data.templates}
            onEdit={detail}
            onCreate={createSession}
            days={days}
            onUse={pickWeek}
            onPreset={(workout) =>
              edit({ workout, template: true, date: suggested })
            }
          />
        ) : (
          <RunHistory
            locale={locale}
            unit={unit}
            entries={entries}
            today={today}
            onAdd={() => log()}
            onDelete={async (id) => {
              const removed = await health.deleteActivity(id);
              await refreshActivity(removed.diaryDate);
            }}
          />
        )
      ) : (
        !showError && <Label muted>{fr ? 'Chargement…' : 'Loading…'}</Label>
      )}
      {panel?.kind === 'assign' && data && entries && (
        <RunAssignment
          locale={locale}
          unit={unit}
          date={panel.date}
          templates={data.templates}
          selected={weeklyTemplates(data, panel.date)}
          strength={strength.get(weekdayForDate(panel.date))}
          onAssign={(id, selected) => assign(panel.date, id, selected)}
          onCreate={() =>
            edit({ template: true, assign: true, date: panel.date })
          }
          onOneOff={() => edit({ date: panel.date })}
          onClose={close}
        />
      )}
      {panel?.kind === 'week' && data && (
        <RunWeekPicker
          template={panel.template}
          locale={locale}
          unit={unit}
          days={days}
          onAssign={assign}
          onClose={close}
        />
      )}
      {panel?.kind === 'edit' && data && entries && profile.isFetched && (
        <RunEditor
          locale={locale}
          unit={unit}
          draft={panel.draft}
          schedule={data}
          today={today}
          strength={strength}
          onClose={() =>
            setPanel((current) => (current?.kind === 'edit' ? null : current))
          }
          onSave={save}
        />
      )}
      {panel?.kind === 'detail' && (
        <RunDetail
          item={panel.item}
          today={today}
          locale={locale}
          unit={unit}
          completed={selectedRun}
          record={record ?? undefined}
          onClose={close}
          onEdit={() => {
            const item = panel.item;
            if ('date' in item && item.weeklyId) {
              assignDay(item.date);
              return;
            }
            edit({
              workout: item,
              date: 'date' in item ? item.date : today,
              template: !('date' in item),
              id: item.id,
            });
          }}
          onCopy={() => {
            if (!('date' in panel.item)) return pickWeek(panel.item);
            const next = shiftDiaryDate(panel.item.date, 7);
            edit({ workout: panel.item, date: next < today ? today : next });
          }}
          onRemove={async (following) => {
            const item = panel.item;
            if ('date' in item && item.weeklyId) {
              const rule = data?.weekly?.find(
                (rule) => rule.id === item.weeklyId,
              );
              if (!rule) throw new DomainError('NOT_FOUND');
              await assign(item.date, rule.templateId, false);
              close();
              return;
            }
            await save(
              'date' in panel.item
                ? { action: 'removePlan', id: panel.item.id, following }
                : { action: 'removeTemplate', id: panel.item.id },
            );
            close();
          }}
          onStart={() => {
            if ('date' in panel.item)
              setPanel({ kind: 'timer', plan: panel.item });
          }}
          onLog={() => {
            if ('date' in panel.item) log(panel.item);
          }}
        />
      )}
      {panel?.kind === 'log' && profile.isFetched && (
        <RunLogSheet
          locale={locale}
          today={today}
          unit={unit}
          plan={panel.plan}
          elapsed={panel.elapsed}
          track={panel.track}
          previousRuns={entries}
          onClose={panel.direct ? leaveDirectRun : close}
          onSave={async (result) => {
            await health.logActivity({
              diaryDate: result.date,
              activityType: 'RUNNING',
              label: result.title,
              durationMinutes: result.seconds / 60,
              distanceMeters: result.meters,
              note: result.note,
              localRun: result.track
                ? { track: result.track, plan: panel.plan }
                : undefined,
              requestId: panel.requestId,
              externalEventId: panel.plan
                ? runEventId(panel.plan.id)
                : undefined,
            });
            await refreshActivity(result.date);
            if (panel.plan) {
              changeWeek(panel.plan.date);
              setTab('plan');
            }
          }}
        />
      )}
    </Page>
  );
}
const s = StyleSheet.create({
  tabs: { flexDirection: 'row', padding: 4, gap: 3 },
  tab: {
    flex: 1,
    borderRadius: radius.md,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  label: { fontSize: 14, fontWeight: '700', letterSpacing: -0.35 },
});
