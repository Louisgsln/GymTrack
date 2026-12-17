import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Sheet, MenuRow } from '../../components/mobile';
import { Button } from '../../components/ui';
import { inset } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import type { ActivityEntry } from '../../types/healthProgress';
import { displayDay } from '../history/dates';
import type { RunRecord } from '../../services/runRecord';
import { GarminRunMetrics } from './GarminRunMetrics';
import { GarminRunPanel } from './GarminRunPanel';
import { RunRecap } from './RunRecap';
import { RunBadge } from './RunPlanner';
import {
  kindName,
  plannedTotals,
  targetLabel,
  timeLabel,
  type Locale,
  type RunPlan,
  type RunTemplate,
} from './runPlan';
import {
  formatDistance,
  formatDuration,
  formatPace,
  paceFor,
  type RunUnit,
} from './runStats';

interface Props {
  item: RunPlan | RunTemplate;
  locale: Locale;
  unit: RunUnit;
  today: string;
  completed?: ActivityEntry;
  record?: RunRecord;
  onClose(): void;
  onEdit(): void;
  onCopy(): void;
  onRemove(following: boolean): Promise<void>;
  onStart?(): void;
  onLog?(): void;
}

function RunSteps({
  item,
  locale,
  unit,
}: Pick<Props, 'item' | 'locale' | 'unit'>) {
  const c = useTheme();
  const fr = locale === 'fr';
  const steps: { label: string; value: string; hint?: string }[] = [];
  if (item.warmup)
    steps.push({
      label: fr ? 'Échauffement' : 'Warm-up',
      value: timeLabel(item.warmup, locale),
    });
  steps.push({
    label:
      item.repeats > 1
        ? fr
          ? 'Répétitions'
          : 'Repeats'
        : fr
          ? 'Course'
          : 'Run',
    value: targetLabel(item, unit, locale),
    hint: item.pace
      ? (fr ? 'Allure cible' : 'Target pace') +
        ` · ${formatPace(item.pace, unit)} /${unit}`
      : undefined,
  });
  if (item.repeats > 1 && item.recovery)
    steps.push({
      label: fr ? 'Récupération' : 'Recovery',
      value: timeLabel(item.recovery, locale),
      hint: fr ? 'Entre les répétitions' : 'Between repeats',
    });
  if (item.cooldown)
    steps.push({
      label: fr ? 'Retour au calme' : 'Cool-down',
      value: timeLabel(item.cooldown, locale),
    });
  return (
    <View style={[s.steps, inset(c)]}>
      {steps.map(({ label, value, hint }, index) => (
        <View key={label} style={s.step}>
          <View style={s.track}>
            {index < steps.length - 1 && (
              <View style={[s.line, { backgroundColor: c.border }]} />
            )}
            <View style={[s.dot, { backgroundColor: c.accent }]} />
          </View>
          <View style={[s.grow, s.stepText]}>
            <View style={s.row}>
              <Text style={[s.grow, s.label, { color: c.text }]}>{label}</Text>
              <Text style={[s.label, s.target, { color: c.accent }]}>
                {value}
              </Text>
            </View>
            {hint && <Text style={[s.small, { color: c.muted }]}>{hint}</Text>}
          </View>
        </View>
      ))}
    </View>
  );
}

export function RunDetail({
  item,
  locale,
  unit,
  today,
  completed,
  record,
  onClose,
  onEdit,
  onCopy,
  onRemove,
  onStart,
  onLog,
}: Props) {
  const c = useTheme();
  const fr = locale === 'fr';
  const plan = 'date' in item ? item : undefined;
  const canRun = plan && plan.date <= today && !completed;
  const [garmin, setGarmin] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const remove = async () => {
    if (pending.current || completed) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await onRemove(!!plan?.seriesId && following);
    } catch {
      pending.current = false;
      setBusy(false);
      setFailed(true);
    }
  };
  const total = plannedTotals(item);
  const planned = [
    total.meters &&
      targetLabel(
        { ...item, repeats: 1, target: { meters: total.meters } },
        unit,
        locale,
      ),
    total.seconds && timeLabel(total.seconds, locale),
  ]
    .filter(Boolean)
    .join(' + ');
  const kind = kindName(item.kind, locale);
  const hasExtras = item.repeats > 1 || item.warmup > 0 || item.cooldown > 0;
  const summary = [
    kind !== item.title && kind,
    completed ? (fr ? 'Terminée' : 'Completed') : hasExtras && planned,
  ]
    .filter(Boolean)
    .join(' · ');
  const edit = plan?.weeklyId
    ? fr
      ? 'Gérer ce jour'
      : 'Manage day'
    : fr
      ? 'Modifier'
      : 'Edit';
  const copy = plan
    ? fr
      ? 'Dupliquer'
      : 'Duplicate'
    : fr
      ? 'Planifier'
      : 'Schedule';
  const deleteLabel = plan?.weeklyId
    ? fr
      ? 'Retirer du planning'
      : 'Remove from schedule'
    : fr
      ? 'Supprimer'
      : 'Delete';
  const seriesLabel = fr
    ? 'Inclure les sorties suivantes de cette série'
    : 'Include later runs in this series';

  if (garmin)
    return (
      <Sheet
        visible
        title="Garmin"
        onClose={() => setGarmin(false)}
        closeDisabled={busy}
      >
        <GarminRunPanel
          item={item}
          locale={locale}
          unit={unit}
          onBusy={setBusy}
          onDone={onClose}
        />
      </Sheet>
    );
  return (
    <Sheet visible title={item.title} onClose={onClose} closeDisabled={busy}>
      <View style={s.row}>
        <RunBadge kind={item.kind} />
        <View style={s.grow}>
          <Text style={[s.label, { color: c.text }]}>
            {plan
              ? displayDay(plan.date, locale, { dateStyle: 'full' })
              : fr
                ? 'Séance enregistrée'
                : 'Saved session'}
          </Text>
          {!!summary && (
            <Text style={[s.small, { color: completed ? c.success : c.muted }]}>
              {summary}
            </Text>
          )}
        </View>
      </View>
      {confirm && !completed ? (
        <>
          <Text style={[s.label, { color: c.text }]}>
            {plan?.weeklyId
              ? fr
                ? 'Retirer cette séance de ce jour de la semaine à partir de cette date ? Les sorties terminées seront conservées.'
                : 'Remove this weekly assignment from this date onward? Completed runs will be kept.'
              : plan
                ? fr
                  ? 'Supprimer cette sortie du planning ?'
                  : 'Delete this scheduled run?'
                : fr
                  ? 'Supprimer cette séance et ses attributions hebdomadaires ? Les sorties terminées seront conservées.'
                  : 'Delete this session and its weekly assignments? Completed runs will be kept.'}
          </Text>
          {plan?.seriesId && (
            <Pressable
              testID="run-detail-following"
              accessibilityRole="checkbox"
              accessibilityLabel={seriesLabel}
              accessibilityState={{ checked: following, disabled: busy }}
              disabled={busy}
              onPress={() => setFollowing(!following)}
              style={[s.row, s.option]}
            >
              <View
                style={[
                  s.box,
                  {
                    borderColor: following ? c.primary : c.muted,
                    backgroundColor: following ? c.primary : c.surface,
                  },
                ]}
              >
                {following && (
                  <Icon name="check" color={c.onPrimary} size={16} />
                )}
              </View>
              <Text style={[s.grow, s.note, { color: c.text }]}>
                {seriesLabel}
              </Text>
            </Pressable>
          )}
          {failed && (
            <Text accessibilityRole="alert" style={{ color: c.danger }}>
              {fr
                ? 'Suppression impossible. Réessaie.'
                : 'Could not delete. Try again.'}
            </Text>
          )}
          <View style={s.row}>
            <View style={s.grow}>
              <Button
                secondary
                disabled={busy}
                title={fr ? 'Annuler' : 'Cancel'}
                onPress={() => {
                  setConfirm(false);
                  setFollowing(false);
                  setFailed(false);
                }}
              />
            </View>
            <Pressable
              testID="run-detail-confirm"
              accessibilityRole="button"
              accessibilityLabel={deleteLabel}
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={remove}
              style={({ pressed }) => [
                s.grow,
                s.action,
                {
                  backgroundColor: c.dangerFill,
                  opacity: busy || pressed ? 0.65 : 1,
                },
              ]}
            >
              <Text style={[s.label, { color: c.onPrimary }]}>
                {deleteLabel}
              </Text>
            </Pressable>
          </View>
        </>
      ) : (
        <>
          {completed && record?.track ? (
            <RunRecap
              track={record.track}
              elapsedSeconds={Math.round(completed.durationMinutes * 60)}
              unit={unit}
              plan={record.plan}
              locale={locale}
            />
          ) : (
            completed && (
              <View style={s.row}>
                <View style={[s.grow, s.metric, inset(c)]}>
                  <Text style={[s.small, { color: c.muted }]}>
                    {fr ? 'Prévu' : 'Planned'}
                  </Text>
                  <Text style={[s.label, { color: c.text }]}>{planned}</Text>
                  {!!item.pace && (
                    <Text style={[s.small, { color: c.muted }]}>
                      {formatPace(item.pace, unit)} /{unit}
                    </Text>
                  )}
                </View>
                <View style={[s.grow, s.metric, { backgroundColor: c.soft }]}>
                  <Text style={[s.small, { color: c.accent }]}>
                    {fr ? 'Réalisé' : 'Actual'}
                    {plan &&
                      completed.diaryDate !== plan.date &&
                      ' · ' +
                        displayDay(completed.diaryDate, locale, {
                          dateStyle: 'medium',
                        })}
                  </Text>
                  <Text style={[s.label, { color: c.text }]}>
                    {completed.distanceMeters
                      ? formatDistance(completed.distanceMeters, unit, locale) +
                        ' ' +
                        unit +
                        ' · '
                      : ''}
                    {formatDuration(completed.durationMinutes * 60)}
                  </Text>
                  {!!completed.distanceMeters && (
                    <Text style={[s.small, { color: c.accent }]}>
                      {formatPace(paceFor(completed), unit)} /{unit}
                    </Text>
                  )}
                </View>
              </View>
            )
          )}
          {completed && record?.garmin && (
            <GarminRunMetrics
              metrics={record.garmin}
              withRoute={!!record.track}
              locale={locale}
              unit={unit}
            />
          )}
          <RunSteps item={item} locale={locale} unit={unit} />
          {!!item.note && (
            <Text style={[s.note, { color: c.muted }]}>{item.note}</Text>
          )}
          {!!completed?.note && completed.note !== item.note && (
            <Text style={[s.note, { color: c.text }]}>
              {fr ? 'Note de la sortie' : 'Run note'} · {completed.note}
            </Text>
          )}
          {!completed && (
            <MenuRow
              testID="run-detail-garmin"
              icon="watch"
              label="Garmin"
              detail={
                fr
                  ? 'Exporter la séance ou récupérer ma sortie'
                  : 'Export workout or retrieve my run'
              }
              onPress={() => setGarmin(true)}
            />
          )}
          {canRun && onStart && onLog && (
            <>
              <Button
                testID="run-detail-start"
                title={fr ? 'Démarrer' : 'Start'}
                onPress={onStart}
              />
              <Button
                testID="run-detail-log"
                title={fr ? 'Saisir le résultat' : 'Log result'}
                onPress={onLog}
                secondary
              />
            </>
          )}
          <View style={s.row}>
            {!completed && (
              <View style={s.grow}>
                <Button
                  testID="run-detail-edit"
                  title={edit}
                  secondary
                  onPress={onEdit}
                />
              </View>
            )}
            <View style={s.grow}>
              <Button
                testID="run-detail-copy"
                title={copy}
                secondary={!!canRun}
                onPress={onCopy}
              />
            </View>
          </View>
          {!completed && (
            <Pressable
              testID="run-detail-remove"
              accessibilityRole="button"
              accessibilityLabel={deleteLabel}
              onPress={() => setConfirm(true)}
              style={({ pressed }) => [
                s.action,
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Icon name="trash" color={c.danger} size={17} />
              <Text style={[s.label, { color: c.danger }]}>{deleteLabel}</Text>
            </Pressable>
          )}
        </>
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, gap: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: {
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: -0.35,
    fontWeight: '700',
  },
  small: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  note: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  steps: { paddingHorizontal: 15, paddingVertical: 6 },
  step: { flexDirection: 'row', gap: 12 },
  stepText: { paddingVertical: 10 },
  target: { maxWidth: '60%', textAlign: 'right' },
  track: { width: 10, alignItems: 'center' },
  line: { position: 'absolute', top: 20, bottom: -20, width: 2 },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 16 },
  metric: { alignSelf: 'stretch', padding: 12, borderRadius: radius.md },
  option: { minHeight: 44 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: {
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 7,
  },
});
