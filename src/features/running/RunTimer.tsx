import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  BackHandler,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText as Text } from '../../components/AppText';
import { RidgeBackdrop } from '../../components/BrandArt';
import { Icon, IconButton } from '../../components/Icon';
import { panel } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { triggerHaptic } from '../../utils/haptics';
import type { RunPlan } from './runPlan';
import {
  advance,
  newClock,
  phasesFor,
  toggleClock,
  type Clock,
  type Phase,
} from './runClock';
import { watchRun, canRunLocked, type GpsMode } from './runLocation';
import { RunGps, KeepRunAwake } from './RunGps';
import { RunLive } from './RunLive';
import { cloneTrack, metersAt, type RunTrack } from './runTrack';
import {
  formatDistance,
  formatDuration,
  formatPace,
  metersPerUnit,
  type RunUnit,
} from './runStats';

const MemoRidgeBackdrop = memo(RidgeBackdrop);

function sameLiveDisplay(rendered: Clock, next: Clock) {
  if (next === rendered) return true;
  if (
    next.index !== rendered.index ||
    next.runningSince !== rendered.runningSince ||
    next.phaseStart !== rendered.phaseStart ||
    next.track !== rendered.track
  )
    return false;
  const prevGood =
    rendered.signalAt !== null && rendered.elapsed - rendered.signalAt < 15000;
  const nextGood =
    next.signalAt !== null && next.elapsed - next.signalAt < 15000;
  if (prevGood !== nextGood) return false;
  return (
    Math.floor(next.elapsed / 1000) === Math.floor(rendered.elapsed / 1000) &&
    Math.floor((next.elapsed - next.phaseStart) / 1000) ===
      Math.floor((rendered.elapsed - rendered.phaseStart) / 1000)
  );
}

type Props = {
  fullScreen?: boolean;
  plan?: RunPlan;
  locale: 'fr' | 'en';
  unit: RunUnit;
  onFinish: (elapsedSeconds: number, track?: RunTrack) => void;
  onDiscard: () => void;
};

export function RunTimer({
  plan,
  locale,
  unit,
  onFinish,
  onDiscard,
  fullScreen,
}: Props) {
  const c = useTheme();
  const fr = locale === 'fr';
  const phases = useMemo(() => plan && phasesFor(plan, fr), [plan, fr]);
  const [clock, setClock] = useState(() => newClock(Date.now()));
  const clockRef = useRef(clock);
  const renderedClockRef = useRef(clock);
  const [mode, setMode] = useState<GpsMode | 'off'>('starting');
  const modeRef = useRef<GpsMode | 'off'>('starting');
  const [attempt, setAttempt] = useState(1);
  const exited = useRef(false);
  const started = useRef(false);
  const lastPhase = useRef(0);
  const lastLap = useRef(0);
  const applyClock = useCallback(
    (fn: (previous: Clock) => Clock, throttle = false) => {
      const next = fn(clockRef.current);
      clockRef.current = next;
      if (!throttle || !sameLiveDisplay(renderedClockRef.current, next)) {
        renderedClockRef.current = next;
        setClock(next);
      }
    },
    [],
  );
  const updateMode = useCallback((value: GpsMode | 'off') => {
    modeRef.current = value;
    setMode(value);
  }, []);
  const phase = phases?.[clock.index];
  const next = phases?.[clock.index + 1];
  const complete = !!plan && !phase;
  const running = clock.runningSince !== null;
  const { track } = clock;
  const hasTrack = track.points.length > 0;
  const watching = mode === 'foreground' || mode === 'background';
  const good =
    watching &&
    clock.signalAt !== null &&
    clock.elapsed - clock.signalAt < 15000;
  const lap = Math.floor((track.meters + 1e-6) / metersPerUnit(unit));
  const enableGps = (enable: boolean) => {
    started.current = true;
    updateMode(enable ? 'starting' : 'off');
    setAttempt((previous) => (enable ? previous + 1 : 0));
    applyClock((previous) => ({
      ...previous,
      newSegment: true,
      signalAt: null,
    }));
  };

  useEffect(() => {
    if (!running || !attempt) return;
    return watchRun({
      locale,
      onReady() {
        // Exclude the system permission dialog from the very first interval.
        if (started.current || exited.current) return;
        started.current = true;
        applyClock(() => newClock(Date.now()));
      },
      onMode: (value) => {
        started.current = true;
        updateMode(value);
        if (value === 'blocked' || value === 'denied') setAttempt(0);
      },
      onFixes: (fixes) => {
        if (exited.current) return;
        const now = Date.now();
        applyClock(
          (prev) => advance(prev, phases, now, fixes, { appendTrack: true }),
          true,
        );
      },
    });
  }, [running, attempt, locale, phases, applyClock, updateMode]);

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      if (!started.current) return;
      const now = Date.now();
      applyClock((previous) => advance(previous, phases, now), true);
    };
    const timer = setInterval(tick, 500);
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick();
      if (state === 'background' && modeRef.current === 'foreground')
        applyClock((previous) => ({
          ...previous,
          newSegment: true,
          signalAt: null,
        }));
    });
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, [running, phases, applyClock]);

  useEffect(() => {
    if (
      (lap > lastLap.current || clock.index !== lastPhase.current) &&
      !exited.current
    )
      triggerHaptic('success');
    lastLap.current = lap;
    lastPhase.current = clock.index;
  }, [clock.index, lap]);

  const askDiscard = useCallback(() => {
    Alert.alert(
      fr ? 'Abandonner la sortie ?' : 'Discard run?',
      fr
        ? 'Le temps et le parcours de cette sortie seront perdus.'
        : 'The time and route for this run will be lost.',
      [
        { text: fr ? 'Annuler' : 'Cancel', style: 'cancel' },
        {
          text: fr ? 'Abandonner' : 'Discard',
          style: 'destructive',
          onPress: () => {
            if (exited.current) return;
            exited.current = true;
            onDiscard();
          },
        },
      ],
    );
    return true;
  }, [fr, onDiscard]);

  useEffect(() => {
    const listener = BackHandler.addEventListener(
      'hardwareBackPress',
      askDiscard,
    );
    return () => listener.remove();
  }, [askDiscard]);

  const toggle = () => {
    started.current = true;
    const now = Date.now();
    applyClock((previous) => toggleClock(previous, phases, now));
  };

  const skip = () => {
    started.current = true;
    const now = Date.now();
    applyClock((previous) => {
      const current = advance(previous, phases, now);
      // A boundary or a second tap must not skip the following phase too.
      if (current.index !== clock.index || !phase) return current;
      return {
        ...current,
        index: current.index + 1,
        phaseStart: current.elapsed,
        runningSince: next ? current.runningSince : null,
      };
    });
  };

  const finish = () => {
    if (exited.current) return;
    exited.current = true;
    const now = Date.now();
    const final = started.current
      ? advance(clockRef.current, phases, now)
      : newClock(now);
    const stopped = { ...final, runningSince: null };
    clockRef.current = stopped;
    renderedClockRef.current = stopped;
    setClock(stopped);
    const seconds = Math.floor(stopped.elapsed / 1000);
    if (stopped.track.meters > 0)
      onFinish(Math.max(1, seconds), cloneTrack(stopped.track));
    else onFinish(seconds);
  };

  const target = (step: Phase) => {
    if ('seconds' in step) return formatDuration(step.seconds);
    if (unit === 'km' && step.meters < 1000)
      return `${Math.round(step.meters)} m`;
    return `${formatDistance(step.meters, unit, locale)} ${unit}`;
  };
  const phaseSeconds = (clock.elapsed - clock.phaseStart) / 1000;
  const timed = phase && 'seconds' in phase;
  const covered =
    phase && !timed ? track.meters - metersAt(track, clock.phaseStart) : 0;
  const remaining = phase && !timed ? Math.max(0, phase.meters - covered) : 0;
  const autoDistance = !timed && hasTrack && good;
  const skipLabel = timed
    ? fr
      ? 'Étape suivante'
      : 'Next step'
    : fr
      ? 'Distance atteinte'
      : 'Distance reached';
  const pauseLabel = running ? 'Pause' : fr ? 'Reprendre' : 'Resume';
  const finishLabel = fr ? 'Terminer' : 'Finish';
  const status = complete
    ? fr
      ? 'Séance terminée'
      : 'Run complete'
    : !running
      ? fr
        ? 'En pause'
        : 'Paused'
      : fr
        ? 'Temps écoulé'
        : 'Elapsed time';

  const timer = (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      {running && mode === 'foreground' && <KeepRunAwake />}
      <ScrollView contentContainerStyle={[s.column, s.content]}>
        <View style={s.row}>
          <Text
            accessibilityRole="header"
            style={[s.title, { color: c.text }]}
            numberOfLines={2}
          >
            {plan?.title ?? (fr ? 'Sortie libre' : 'Free run')}
          </Text>
          {running && (
            <RunGps
              locale={locale}
              mode={mode}
              good={good}
              onEnable={enableGps}
            />
          )}
          <IconButton
            name="x"
            color={c.muted}
            label={fr ? 'Abandonner la sortie' : 'Discard run'}
            onPress={askDiscard}
          />
        </View>
        {hasTrack || watching ? (
          <RunLive
            track={track}
            elapsedMs={clock.elapsed}
            locale={locale}
            unit={unit}
            running={running}
            complete={complete}
            pace={plan?.pace}
            signal={good}
          />
        ) : (
          <View style={s.hero}>
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <MemoRidgeBackdrop />
            </View>
            <View style={s.row}>
              <Icon
                name={complete ? 'check' : running ? 'timer' : 'pause'}
                size={19}
                color="#70E8FF"
              />
              <Text style={[s.label, { color: '#E8FBFF' }]}>{status}</Text>
            </View>
            <Text
              testID="run-timer-elapsed"
              style={[s.elapsed, { color: '#E8FBFF' }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatDuration(Math.floor(clock.elapsed / 1000))}
            </Text>
            {plan?.pace && phase ? (
              <View style={s.row}>
                <Icon name="pace" color="#70E8FF" size={17} />
                <Text style={[s.label, { color: '#E8FBFF' }]}>
                  {fr ? 'Allure cible' : 'Target pace'} ·{' '}
                  {formatPace(plan.pace, unit)} /{unit}
                </Text>
              </View>
            ) : null}
          </View>
        )}
        {running && !good && mode !== 'starting' && (
          <Text style={[s.caption, s.hint, { color: c.muted }]}>
            {watching
              ? fr
                ? 'En attente d’un signal GPS précis…'
                : 'Waiting for an accurate GPS signal…'
              : fr
                ? 'Sans GPS. Vous pourrez saisir la distance à l’arrivée.'
                : 'No GPS. Enter the distance when you finish.'}
          </Text>
        )}
        {phase && (
          <View style={[s.phase, panel(c)]}>
            <View style={s.row}>
              <Text
                accessibilityLiveRegion="polite"
                style={[s.phaseTitle, { color: c.text }]}
              >
                {phase.title}
              </Text>
              <Text style={[s.caption, { color: c.muted }]}>
                {clock.index + 1} / {phases?.length}
              </Text>
            </View>
            <View style={s.row}>
              <Text
                testID="run-timer-goal"
                style={[s.goal, { color: c.accent }]}
              >
                {timed
                  ? formatDuration(Math.ceil(phase.seconds - phaseSeconds))
                  : target({ meters: remaining, title: phase.title })}
              </Text>
              <Text style={[s.caption, { color: c.muted }]}>
                {timed || autoDistance
                  ? fr
                    ? timed
                      ? 'Temps restant'
                      : 'Distance restante'
                    : 'Remaining'
                  : formatDuration(Math.floor(phaseSeconds))}
              </Text>
            </View>
            {timed || hasTrack ? (
              <View style={[s.track, { backgroundColor: c.soft }]}>
                <View
                  style={[
                    s.fill,
                    {
                      backgroundColor: c.accent,
                      width: `${Math.min(1, timed ? phaseSeconds / phase.seconds : covered / phase.meters) * 100}%`,
                    },
                  ]}
                />
              </View>
            ) : null}
            {next && (
              <Text style={[s.caption, { color: c.muted }]}>
                {fr ? 'Ensuite' : 'Up next'} · {next.title} · {target(next)}
              </Text>
            )}
            {(timed ? !!next : !autoDistance) && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={skipLabel}
                onPress={skip}
                style={({ pressed }) => [
                  s.next,
                  { backgroundColor: c.soft, opacity: pressed ? 0.65 : 1 },
                ]}
              >
                <Text style={[s.label, { color: c.accent }]}>{skipLabel}</Text>
                <Icon
                  name={next ? 'arrow-right' : 'check'}
                  size={18}
                  color={c.accent}
                />
              </Pressable>
            )}
          </View>
        )}
        {phase && !!plan?.note && (
          <Text style={[s.caption, { color: c.muted }]}>{plan.note}</Text>
        )}
        {running && mode === 'foreground' && (
          <Text style={[s.caption, s.hint, { color: c.muted }]}>
            {canRunLocked
              ? fr
                ? 'Touchez GPS pour activer le suivi écran verrouillé.'
                : 'Tap GPS to enable tracking while locked.'
              : fr
                ? 'Dans Expo Go, gardez cet écran ouvert.'
                : 'Keep this screen open in Expo Go.'}
          </Text>
        )}
      </ScrollView>
      <View style={[s.column, s.actions]}>
        {!complete && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={pauseLabel}
            onPress={toggle}
            style={({ pressed }) => [
              s.action,
              { backgroundColor: c.primary, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Icon
              name={running ? 'pause' : 'play'}
              size={19}
              color={c.onPrimary}
            />
            <Text style={[s.label, { color: c.onPrimary }]}>{pauseLabel}</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={finishLabel}
          onPress={finish}
          style={({ pressed }) => [
            s.action,
            {
              backgroundColor: complete ? c.primary : c.surface,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Icon
            name="check"
            size={20}
            color={complete ? c.onPrimary : c.text}
          />
          <Text style={[s.label, { color: complete ? c.onPrimary : c.text }]}>
            {finishLabel}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
  // In the running tab, prevent leaving the stopwatch behind the other tabs.
  return fullScreen ? (
    <Modal
      visible
      presentationStyle="fullScreen"
      onRequestClose={() => {
        askDiscard();
      }}
    >
      {timer}
    </Modal>
  ) : (
    timer
  );
}

const s = StyleSheet.create({
  column: {
    width: '100%',
    maxWidth: 620,
    alignSelf: 'center',
    paddingHorizontal: 16,
  },
  content: { paddingTop: 8, paddingBottom: 16, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 23, letterSpacing: -0.75, fontWeight: '800' },
  hero: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: '#0D293C',
    padding: 20,
    alignItems: 'center',
    gap: 5,
  },
  elapsed: {
    width: '100%',
    textAlign: 'center',
    fontSize: 74,
    fontWeight: '800',
    letterSpacing: -3,
  },
  phase: { padding: 16, gap: 12 },
  phaseTitle: { flex: 1, fontSize: 20, letterSpacing: -0.6, fontWeight: '700' },
  goal: { fontSize: 34, letterSpacing: -1, fontWeight: '800', flexShrink: 1 },
  track: { height: 7, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  caption: { fontSize: 14, fontWeight: '500', flexShrink: 1 },
  hint: { textAlign: 'center', lineHeight: 20, paddingHorizontal: 16 },
  label: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    flexShrink: 1,
  },
  next: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    borderRadius: radius.md,
    padding: 10,
  },
  actions: { paddingTop: 8, paddingBottom: 14, flexDirection: 'row', gap: 10 },
  action: {
    flex: 1,
    minHeight: 58,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    padding: 10,
  },
});
