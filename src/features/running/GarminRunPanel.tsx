import { useRef, useState, useSyncExternalStore } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { MenuRow } from '../../components/mobile';
import { Button } from '../../components/ui';
import { tIntegrations } from '../../i18n/integrations';
import { useServices } from '../../providers/AppProvider';
import {
  GarminPersonalError,
  type GarminRunSummary,
} from '../../providers/garminPersonal';
import {
  importGarminRun,
  isRecordedRun,
  type GarminImport,
} from '../../services/garminRunImport';
import { inset, selectedSurface } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { displayDay } from '../history/dates';
import { GarminRunMetrics } from './GarminRunMetrics';
import {
  type Locale,
  type RunPlan,
  type RunTemplate,
  targetLabel,
} from './runPlan';
import {
  formatDistance,
  formatDuration,
  formatPace,
  type RunUnit,
} from './runStats';
import { useRunPlanning } from './useRuns';

type Props = {
  locale: Locale;
  unit: RunUnit;
  item?: RunPlan | RunTemplate;
  onBusy(busy: boolean): void;
  onDone(): void;
};
type Preview = {
  run: GarminImport;
  label: string;
  plans: RunPlan[];
  summaryOnly: boolean;
};
type Action = 'export' | 'list' | 'download' | 'file' | 'save';
const noSubscribe = () => () => {};
const offline = () => false;

export function GarminRunPanel({ locale, unit, item, onBusy, onDone }: Props) {
  const c = useTheme();
  const fr = locale === 'fr';
  const { healthProgress: health, garmin } = useServices();
  const { ownerId, repo } = health;
  const { schedule, runs } = useRunPlanning(health);
  const client = useQueryClient();
  const connected = useSyncExternalStore(
    garmin?.subscribe ?? noSubscribe,
    () => garmin?.getSnapshot().connected ?? false,
    offline,
  );
  const [results, setResults] = useState<GarminRunSummary[]>();
  const [preview, setPreview] = useState<Preview>();
  const [plan, setPlan] = useState<RunPlan>();
  const [keepRoute, setKeepRoute] = useState(false);
  const [saved, setSaved] = useState<string>();
  const [busy, setBusy] = useState<Action>();
  const [error, setError] = useState('');
  const [exportName, setExportName] = useState<string>();
  const [choosing, setChoosing] = useState(false);
  const [workout, setWorkout] = useState(item);
  const lock = useRef(false);
  const muted = [s.small, { color: c.muted }];
  const heading = [s.label, { color: c.text }];
  const card = [s.card, inset(c)];
  const shortDay = (date: string) =>
    displayDay(date, locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  const describe = (run: GarminImport | GarminRunSummary) =>
    [
      formatDistance(run.meters, unit, locale) + ' ' + unit,
      formatDuration(run.seconds),
      formatPace((1000 * run.seconds) / run.meters, unit) + ' /' + unit,
    ].join(' · ');
  const duplicate = fr
    ? 'Cette sortie ou cette séance figure déjà dans ton historique.'
    : 'This run or workout is already in your history.';
  const ready = !!schedule.data && !!runs.data;
  const messages = {
    export: fr
      ? 'Impossible de partager cette séance. Réessaie depuis ton téléphone.'
      : 'Could not share this workout. Try again on your phone.',
    list: fr
      ? 'Impossible de récupérer tes sorties. Réessaie.'
      : 'Could not retrieve your runs. Try again.',
    download: fr
      ? 'Impossible de récupérer cette sortie.'
      : 'Could not retrieve this run.',
    file: fr
      ? 'Sélectionne le fichier original d’une seule course terminée (.fit ou .zip, 8 Mo maximum).'
      : 'Choose the original file of one completed run (.fit or .zip, up to 8 MB).',
    save: fr
      ? 'Vérifie ton planning et réessaie.'
      : 'Check your schedule and try again.',
  };
  async function perform(action: Action, fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    onBusy(true);
    setBusy(action);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(
        e instanceof GarminPersonalError
          ? tIntegrations(locale, `integrations.garmin.error.${e.code}`)
          : messages[action],
      );
    } finally {
      setBusy(undefined);
      lock.current = false;
      onBusy(false);
    }
  }

  async function review(
    run: GarminImport,
    title?: string,
    summaryOnly = false,
  ) {
    if (!schedule.data || !runs.data) return;
    if (isRecordedRun(runs.data, run.startedAt)) {
      setError(duplicate);
      return;
    }
    const { garminPlanChoices } = await import('./garminMatch');
    const choices = garminPlanChoices(run, schedule.data, runs.data, workout);
    setPlan(choices.selected);
    setKeepRoute(false);
    setPreview({
      run,
      label: title ?? (fr ? 'Course Garmin' : 'Garmin run'),
      plans: choices.plans,
      summaryOnly,
    });
  }

  function download(summary: GarminRunSummary) {
    return perform('download', async () => {
      if (!garmin) return;
      const { readGarminFile } = await import('./garminFiles');
      const { withGarminSummary } = await import('./garminMatch');
      let run;
      try {
        run = readGarminFile(await garmin.downloadRun(summary.id));
      } catch (e) {
        // Some activities have only a summary on Connect. Never invent
        // timestamps or positions, and do not bypass authentication errors.
        if (
          e instanceof GarminPersonalError &&
          (e.code === 'AUTH' || e.code === 'LIMIT')
        )
          throw e;
        await review(
          { ...summary, workoutName: summary.title },
          summary.title,
          true,
        );
        return;
      }
      await review(withGarminSummary(run, summary), summary.title);
    });
  }

  function save() {
    return perform('save', async () => {
      if (!preview) return;
      const result = await importGarminRun(repo, preview.run, {
        plan,
        keepRoute,
        label: preview.label,
      });
      if (result.status === 'duplicate') {
        setError(duplicate);
        return;
      }
      setSaved(result.entry.label);
      setPreview(undefined);
      await Promise.all(
        [
          ['progress', ownerId, 'activity'],
          ['progress', ownerId, 'overview'],
          ['run-schedule', ownerId],
          ['today', ownerId],
          ['nutrition'],
        ].map((queryKey) => client.invalidateQueries({ queryKey })),
      );
    });
  }

  function back() {
    setError('');
    if (preview) setPreview(undefined);
    else if (results) setResults(undefined);
    else if (choosing) setChoosing(false);
    else {
      setWorkout(undefined);
      setExportName(undefined);
    }
  }
  const goBack = (
    <Button
      title={fr ? 'Retour' : 'Back'}
      secondary
      disabled={!!busy}
      onPress={back}
    />
  );
  const notice = error ? (
    <Text accessibilityRole="alert" style={[s.small, { color: c.danger }]}>
      {error}
    </Text>
  ) : busy ? (
    <Text accessibilityLiveRegion="polite" style={muted}>
      {fr ? 'Traitement en cours…' : 'Working…'}
    </Text>
  ) : null;
  if (saved)
    return (
      <>
        <View style={[s.row, ...card]}>
          <Icon name="check" color={c.success} size={22} />
          <View style={s.flex}>
            <Text style={heading}>{saved}</Text>
            <Text style={muted}>
              {fr
                ? 'Sortie ajoutée à ton historique'
                : 'Run saved to your history'}
            </Text>
          </View>
        </View>
        <Button
          testID="garmin-run-done"
          title={
            item
              ? fr
                ? 'Fermer'
                : 'Close'
              : fr
                ? 'Voir l’historique'
                : 'View history'
          }
          onPress={onDone}
          disabled={!!busy}
        />
      </>
    );

  if (preview) {
    const { run, plans, label, summaryOnly } = preview;
    const routeLabel = fr
      ? 'Garder le tracé GPS sur ce téléphone'
      : 'Keep GPS route on this phone';
    return (
      <>
        <View style={card}>
          <Text style={muted}>
            {shortDay(run.date)}
            {run.calories ? ' · ' + Math.round(run.calories) + ' kcal' : ''}
          </Text>
          <Text style={heading}>{label}</Text>
          <Text style={[s.label, { color: c.accent }]}>{describe(run)}</Text>
        </View>
        <GarminRunMetrics metrics={run} locale={locale} unit={unit} />
        {summaryOnly && (
          <Text style={muted}>
            {fr
              ? 'Le fichier original est indisponible. Seul le résumé Garmin sera enregistré.'
              : 'The original file is unavailable. Only the Garmin summary will be saved.'}
          </Text>
        )}
        {plans.length > 0 && (
          <View style={s.group}>
            <Text style={heading}>
              {fr ? 'Associer au planning' : 'Link to schedule'}
            </Text>
            {[...plans, undefined].map((p) => {
              const selected = p?.id === plan?.id;
              const name = p
                ? p.title + ' · ' + shortDay(p.date)
                : fr
                  ? 'Sortie libre'
                  : 'Unplanned run';
              return (
                <Pressable
                  key={p?.id ?? 'free'}
                  testID={'garmin-plan-' + (p?.id ?? 'free')}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  accessibilityLabel={name}
                  disabled={!!busy}
                  style={[
                    s.row,
                    s.option,
                    selected
                      ? selectedSurface(c)
                      : {
                          backgroundColor: c.raised,
                          borderColor: 'transparent',
                          borderWidth: 1,
                        },
                  ]}
                  onPress={() => setPlan(p)}
                >
                  <Text
                    style={[
                      s.flex,
                      s.label,
                      { color: selected ? c.accent : c.text },
                    ]}
                  >
                    {name}
                  </Text>
                  {selected && <Icon name="check" size={18} color={c.accent} />}
                </Pressable>
              );
            })}
          </View>
        )}
        {!!run.track && (
          <Pressable
            testID="garmin-run-route"
            accessibilityRole="checkbox"
            accessibilityLabel={routeLabel}
            accessibilityState={{ checked: keepRoute }}
            disabled={!!busy}
            style={s.row}
            onPress={() => setKeepRoute(!keepRoute)}
          >
            <View
              style={[
                s.check,
                {
                  borderColor: keepRoute ? c.primary : c.muted,
                  backgroundColor: keepRoute ? c.primary : c.surface,
                },
              ]}
            >
              {keepRoute && <Icon name="check" size={16} color={c.onPrimary} />}
            </View>
            <Text style={[s.flex, s.small, { color: c.text }]}>
              {routeLabel}
            </Text>
          </Pressable>
        )}
        {notice}
        <Button
          testID="garmin-run-save"
          title={fr ? 'Importer la sortie' : 'Import run'}
          onPress={save}
          disabled={!!busy}
        />
        {goBack}
      </>
    );
  }
  if (results)
    return (
      <>
        <Text style={heading}>
          {fr
            ? 'Mes sorties des 7 derniers jours'
            : 'My runs over the last 7 days'}
        </Text>
        {notice}
        {!results.length && (
          <Text style={muted}>
            {fr
              ? 'Aucune course trouvée. Synchronise ta montre avec Garmin Connect, puis réessaie.'
              : 'No runs found. Sync your watch with Garmin Connect and try again.'}
          </Text>
        )}
        <View>
          {results.map((summary) => {
            const done = isRecordedRun(runs.data ?? [], summary.startedAt);
            return (
              <MenuRow
                testID={'garmin-result-' + summary.id}
                key={summary.id}
                icon={done ? 'check' : 'runner'}
                disabled={!!busy || done}
                label={summary.title}
                detail={
                  shortDay(summary.date) +
                  ' · ' +
                  (done
                    ? fr
                      ? 'Déjà importée'
                      : 'Already imported'
                    : describe(summary))
                }
                onPress={() => download(summary)}
              />
            );
          })}
        </View>
        {goBack}
      </>
    );
  if (choosing)
    return (
      <>
        <Text style={heading}>
          {fr ? 'Séance à exporter' : 'Select workout'}
        </Text>
        <View>
          {schedule.data?.templates.map((t) => (
            <MenuRow
              key={t.id}
              label={t.title}
              icon="runner"
              detail={targetLabel(t, unit, locale)}
              onPress={() => {
                setWorkout(t);
                setChoosing(false);
              }}
            />
          ))}
        </View>
        {goBack}
      </>
    );
  return (
    <>
      {workout ? (
        <View style={[...card, { backgroundColor: c.soft }]}>
          <View style={s.row}>
            <Icon name="watch" color={c.accent} size={25} />
            <View style={s.flex}>
              <Text style={heading}>{workout.title}</Text>
              <Text style={muted}>
                {'date' in workout ? shortDay(workout.date) + ' · ' : ''}
                {targetLabel(workout, unit, locale)}
              </Text>
            </View>
          </View>
          <Button
            testID="garmin-run-export"
            disabled={!!busy}
            title={fr ? 'Exporter la séance (.fit)' : 'Export workout (.fit)'}
            onPress={() =>
              perform('export', async () => {
                const { shareGarminWorkout } = await import('./garminFiles');
                await shareGarminWorkout(workout, locale);
              })
            }
          />
          {Platform.OS === 'android' && (
            <Button
              secondary
              testID="garmin-run-folder"
              disabled={!!busy}
              title={fr ? 'Enregistrer dans un dossier' : 'Save to a folder'}
              onPress={() =>
                perform('export', async () => {
                  const { saveGarminWorkout } = await import('./garminFiles');
                  setExportName(
                    (await saveGarminWorkout(workout)) ?? undefined,
                  );
                })
              }
            />
          )}
          {!!exportName && (
            <Text
              accessibilityLiveRegion="polite"
              style={[s.small, { color: c.success }]}
            >
              {fr ? 'Fichier enregistré' : 'File saved'} · {exportName}
            </Text>
          )}
          <Text style={muted}>
            {fr
              ? 'Sur ordinateur, copie le fichier dans GARMIN/NewFiles sur ta montre compatible, puis éjecte-la.'
              : 'On a computer, copy the file to GARMIN/NewFiles on your compatible watch, then eject it.'}
          </Text>
        </View>
      ) : schedule.data?.templates.length ? (
        <MenuRow
          testID="garmin-run-choose"
          icon="share-2"
          label={fr ? 'Exporter une séance' : 'Export a workout'}
          detail={
            fr
              ? 'Choisir dans mes séances de course'
              : 'Choose from my running workouts'
          }
          onPress={() => setChoosing(true)}
          disabled={!!busy}
        />
      ) : (
        <Text style={muted}>
          {fr
            ? 'Pour exporter une séance, ouvre-la dans ton planning et choisis Garmin.'
            : 'To export a workout, open it in your schedule and choose Garmin.'}
        </Text>
      )}
      <View style={s.group}>
        <Text style={heading}>
          {fr ? 'Récupérer une sortie' : 'Retrieve a run'}
        </Text>
        {garmin &&
          (connected ? (
            <>
              <Text style={muted}>
                {fr
                  ? 'Synchronise d’abord ta montre avec Garmin Connect. Tu pourras choisir une course des 7 derniers jours.'
                  : 'Sync your watch with Garmin Connect first. Choose a run from the last 7 days.'}
              </Text>
              <Button
                testID="garmin-run-sync"
                secondary={!!workout}
                title={fr ? 'Synchroniser avec Garmin' : 'Sync with Garmin'}
                disabled={!!busy || !ready}
                onPress={() =>
                  perform('list', async () =>
                    setResults(await garmin.listRuns()),
                  )
                }
              />
            </>
          ) : (
            <Text style={muted}>
              {fr
                ? 'Pour retrouver tes sorties sans fichier, va dans Profil → Connecter Garmin.'
                : 'To retrieve runs without a file, go to Profile → Connect Garmin.'}
            </Text>
          ))}
        <MenuRow
          testID="garmin-run-file"
          icon="download"
          disabled={!!busy || !ready}
          label={fr ? 'Importer un fichier' : 'Import a file'}
          detail={
            fr
              ? 'Activité originale Garmin · .fit ou .zip'
              : 'Original Garmin activity · .fit or .zip'
          }
          onPress={() =>
            perform('file', async () => {
              const { pickGarminRun } = await import('./garminFiles');
              const run = await pickGarminRun();
              if (run) await review(run);
            })
          }
        />
      </View>
      {notice}
      {!item && workout && goBack}
    </>
  );
}
const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, gap: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  card: { padding: 16, gap: 10 },
  label: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.35,
    lineHeight: 22,
  },
  small: { fontSize: 14, fontWeight: '500', lineHeight: 20 },
  option: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  group: { gap: 10 },
  check: {
    width: 22,
    height: 22,
    borderWidth: 1,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
