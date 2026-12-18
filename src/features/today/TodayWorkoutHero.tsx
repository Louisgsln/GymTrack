import { useState, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { SkeletonLine } from '../../components/Skeleton';
import { WorkoutHero } from '../../components/WorkoutHero';
import { tToday } from '../../i18n/today';
import { radius } from '../../theme/radius';
import { palettes } from '../../theme/colors';
import { ctaShadow, softShadow } from '../../theme/shadows';
import { useTheme } from '../../theme/useTheme';
import type { TrainingInterest } from '../../types/authSync';

export interface TodayRunning {
  run?: { id?: string; title: string; done: boolean; detail?: string };
  onOpen: (planId?: string) => void;
  onStart?: (planId?: string) => void;
  onLibrary?: () => void;
  onHistory?: () => void;
}

type Session = {
  title: string;
  eyebrow: string;
  link: string;
  linkLabel: string;
  linkId: string;
  onLink?: () => void;
  action: string;
  actionLabel: string;
  onAction?: () => void;
  done: boolean;
  busy?: boolean;
  streak?: { count: number; label: string };
};

function runningSession(
  locale: 'fr' | 'en',
  { run, onOpen, onLibrary, onHistory, onStart }: TodayRunning,
): Session {
  const done = !!run?.done;
  const title = run?.title || tToday(locale, 'today.run.default');
  const sport = tToday(locale, 'today.run.sport');
  const library = tToday(locale, 'today.training.routinesCta');
  const open = () => onOpen(run?.id);
  const completed = run?.id ? open : (onHistory ?? open);
  return {
    title,
    eyebrow: done
      ? tToday(locale, 'today.run.done')
      : run
        ? tToday(locale, 'today.run.scheduled')
        : sport,
    link: run?.detail?.replace(' · ', '\n') ?? library,
    linkId: 'running-link',
    linkLabel: run?.id
      ? [sport, title, done && tToday(locale, 'today.run.doneShort')]
          .filter(Boolean)
          .join(' · ')
      : library,
    onLink: run?.id ? open : (onLibrary ?? open),
    action: done
      ? tToday(locale, run?.id ? 'today.run.results' : 'today.training.history')
      : tToday(locale, 'today.training.startShort'),
    actionLabel: done
      ? tToday(locale, run?.id ? 'today.run.results' : 'today.training.history')
      : tToday(locale, 'today.run.start'),
    onAction: done ? completed : () => (onStart ?? onOpen)(run?.id),
    done,
  };
}

interface Props {
  locale: 'fr' | 'en';
  interest: TrainingInterest;
  strength: Session;
  running?: TodayRunning;
  runFirst: boolean;
  restDay: boolean;
}

export function TodayWorkoutHero(props: PropsWithChildren<Props>) {
  return <SessionCard {...props} />;
}

function SessionCard({
  locale,
  interest,
  strength,
  running,
  runFirst,
  restDay,
  children,
}: PropsWithChildren<Props>) {
  const c = useTheme();
  const dark = c === palettes.dark;
  const [switched, setSwitched] = useState(false);
  const mixed = interest === 'both' && !!running;
  const showRun =
    !!running && (interest === 'running' || (mixed && runFirst !== switched));
  const card = showRun ? runningSession(locale, running) : strength;
  const sport = tToday(
    locale,
    showRun ? 'today.switch.running' : 'today.switch.strength',
  );
  const currentSport = (
    <View
      style={[styles.sport, { backgroundColor: mixed ? c.selected : c.raised }]}
    >
      <Icon name={showRun ? 'runner' : 'dumbbell'} color={c.accent} size={19} />
      <Text
        testID="today-sport-label"
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[styles.switchLabel, { color: c.accent }]}
      >
        {sport}
      </Text>
    </View>
  );
  const switchSport = mixed && (
    <Pressable
      testID="today-sport-switch"
      accessibilityRole="button"
      accessibilityLabel={tToday(
        locale,
        showRun ? 'today.switch.showStrength' : 'today.switch.showRun',
      )}
      accessibilityValue={{
        text: showRun ? strength.title : running.run?.title,
      }}
      disabled={strength.busy}
      hitSlop={{ top: 5, bottom: 5 }}
      onPress={() => setSwitched((previous) => !previous)}
      style={({ pressed }) => [
        styles.switchTarget,
        { opacity: pressed ? 0.62 : 1 },
      ]}
    >
      <Icon name={showRun ? 'dumbbell' : 'runner'} color={c.accent} size={19} />
    </Pressable>
  );
  return (
    <WorkoutHero
      compact
      eyebrow={restDay ? tToday(locale, 'today.rest.eyebrow') : card.eyebrow}
      icon={restDay ? 'recovery' : 'calendar-days'}
      title={restDay ? tToday(locale, 'today.rest.title') : card.title}
      overlay={
        card.streak && (
          <View
            testID="today-training-streak"
            accessible
            accessibilityRole="text"
            accessibilityLabel={card.streak.label}
            pointerEvents="none"
            style={[
              styles.streak,
              {
                backgroundColor: dark
                  ? 'rgba(6, 26, 42, 0.86)'
                  : 'rgba(255, 255, 255, 0.90)',
                borderColor: dark
                  ? 'rgba(112, 232, 255, 0.28)'
                  : 'rgba(0, 104, 158, 0.20)',
                borderWidth: 1,
                ...softShadow(c),
              },
            ]}
          >
            <Icon name="flame" color={c.accent} size={15} filled />
            <Text
              style={[styles.score, { color: c.text }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {card.streak.count}
            </Text>
          </View>
        )
      }
      accessory={
        <View
          style={[
            styles.switchPill,
            {
              backgroundColor: mixed ? c.background : c.raised,
              borderColor: c.iconEdge,
            },
          ]}
        >
          {showRun && switchSport}
          {currentSport}
          {!showRun && switchSport}
        </View>
      }
    >
      {!showRun && children}
      {card.onLink ? (
        <Pressable
          testID={card.linkId}
          accessibilityRole="button"
          accessibilityLabel={card.linkLabel}
          accessibilityHint={showRun ? running.run?.detail : undefined}
          onPress={card.onLink}
          style={({ pressed }) => [
            styles.routines,
            card.link.includes('\n') && styles.twoLines,
            { opacity: pressed ? 0.65 : 1 },
          ]}
        >
          <Text numberOfLines={2} style={[styles.link, { color: c.text }]}>
            {card.link}
          </Text>
          <Icon name="chevron-right" color={c.text} size={16} />
        </Pressable>
      ) : card.link ? (
        <Text style={[styles.link, { color: c.text }]} numberOfLines={2}>
          {card.link}
        </Text>
      ) : null}
      {card.busy && (
        <SkeletonLine
          width="60%"
          height={12}
          tone="soft"
          testID="today-workout-starting-skeleton"
        />
      )}
      <Pressable
        testID={showRun ? 'today-run-action' : 'today-training-action'}
        accessibilityRole="button"
        accessibilityLabel={card.actionLabel}
        disabled={card.busy}
        accessibilityState={{ disabled: card.busy, busy: card.busy }}
        onPress={card.onAction}
        style={({ pressed }) => [
          styles.startButton,
          {
            backgroundColor: c.primary,
            ...(!card.busy ? ctaShadow(c) : null),
            opacity: card.busy ? 0.5 : pressed ? 0.8 : 1,
            transform: pressed && !card.busy ? [{ scale: 0.98 }] : undefined,
          },
        ]}
      >
        <Icon
          name={card.done ? 'history' : 'play'}
          filled={!card.done}
          color={c.onPrimary}
          size={16}
        />
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[styles.startLabel, { color: c.onPrimary }]}
        >
          {restDay ? card.title : card.action}
        </Text>
      </Pressable>
    </WorkoutHero>
  );
}

const styles = StyleSheet.create({
  streak: {
    position: 'absolute',
    bottom: 18,
    right: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    minHeight: 28,
    maxWidth: '32%',
  },
  score: {
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  switchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '54%',
    padding: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  sport: {
    flexDirection: 'row',
    gap: 5,
    alignItems: 'center',
    paddingHorizontal: 10,
    minHeight: 32,
    borderRadius: radius.pill,
    flexShrink: 1,
  },
  switchTarget: {
    width: 44,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchLabel: { fontSize: 13, fontWeight: '700', flexShrink: 1 },

  routines: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    marginVertical: -6,
    gap: 4,
  },
  twoLines: { marginVertical: -1 },
  link: {
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
  startButton: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 11,
    minHeight: 48,
    minWidth: 140,
    maxWidth: '100%',
    borderRadius: radius.pill,
    gap: 8,
  },
  startLabel: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '800',
  },
});
