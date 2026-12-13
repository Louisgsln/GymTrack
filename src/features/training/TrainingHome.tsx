import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { PlateStack } from '../../components/PlateArt';
import { Group, MenuRow, SectionTitle } from '../../components/mobile';
import { tMineral } from '../../i18n/mineralCopy';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import type { Workout } from '../../types/entities';
import { localDiaryDate } from '../nutrition/calculations';
import { getWeekDates } from '../nutrition/diaryOperations';
import { useDiaryDates } from '../nutrition/useDiaryDates';
import { PlanningLink } from '../routines/PlanningLink';

const studio = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 202" preserveAspectRatio="none">
<defs>
<linearGradient id="studio" x1="5%" y1="80%" x2="95%" y2="10%">
  <stop stop-color="#102979"/><stop offset=".46" stop-color="#244deb"/><stop offset="1" stop-color="#9fcaff"/>
</linearGradient>
<radialGradient id="light"><stop stop-color="#eaffff"/><stop offset=".52" stop-color="#72d3ff" stop-opacity=".63"/><stop offset="1" stop-color="#365cf7" stop-opacity="0"/></radialGradient>
</defs>
<rect width="360" height="202" fill="url(#studio)"/>
<ellipse cx="273" cy="111" rx="128" ry="152" fill="url(#light)"/>
<ellipse cx="262" cy="178" rx="142" ry="32" fill="url(#light)" opacity=".55"/>
</svg>`;

function TrainingWeek({ history }: { history: readonly Workout[] }) {
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const { resolvedToday } = useDiaryDates();
  const dates = getWeekDates(resolvedToday);
  const t = useTranslation();
  const logged = new Map<string, number>();
  let total = 0;
  for (const workout of history) {
    const day = localDiaryDate(new Date(workout.startedAt));
    if (!dates.includes(day)) continue;
    logged.set(day, (logged.get(day) ?? 0) + 1);
    total++;
  }
  const formatDay = new Intl.DateTimeFormat(locale, {
    weekday: 'narrow',
    timeZone: 'UTC',
  });
  const fullDate = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const countLabel = (n: number) =>
    n +
    ' ' +
    tMineral(
      locale,
      n === 1 || (locale === 'fr' && n === 0)
        ? 'mineral.train.single'
        : 'mineral.train.many',
    );
  return (
    <View
      style={[s.week, { backgroundColor: c.surface }]}
      testID="training-week"
    >
      <View style={s.weekHeader}>
        <Text style={[s.weekTitle, { color: c.text }]}>
          {tMineral(locale, 'mineral.train.week')}
        </Text>
        <Text style={[s.count, { color: c.accent }]}>{countLabel(total)}</Text>
      </View>
      <View style={s.days}>
        {dates.map((day) => {
          const today = resolvedToday === day;
          const sessions = logged.get(day) ?? 0;
          const trained = sessions > 0;
          const date = new Date(day + 'T12:00:00Z');
          const label = [
            today ? t('today') : null,
            fullDate.format(date),
            countLabel(sessions),
          ]
            .filter(Boolean)
            .join(', ');
          return (
            <View key={day} accessible accessibilityLabel={label} style={s.day}>
              <Text style={[s.weekday, { color: today ? c.accent : c.muted }]}>
                {formatDay.format(date).toUpperCase()}
              </Text>
              <View
                style={[
                  s.date,
                  {
                    backgroundColor: today
                      ? c.primary
                      : trained
                        ? c.soft
                        : 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    s.dayNumber,
                    {
                      color: today ? c.onPrimary : trained ? c.accent : c.text,
                    },
                  ]}
                >
                  {Number(day.slice(-2))}
                </Text>
              </View>
              <View
                style={[
                  s.dot,
                  { backgroundColor: trained ? c.accent : 'transparent' },
                ]}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function TrainingHome({
  history,
  pending,
  onStart,
}: {
  history: readonly Workout[];
  pending: boolean;
  onStart: () => void;
}) {
  const locale = usePreferences((s) => s.locale);
  const t = useTranslation();
  const latest = history[0];
  return (
    <>
      <View style={s.hero}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <SvgXml xml={studio} width="100%" height="100%" accessible={false} />
        </View>
        <View style={s.copy}>
          <Text
            accessibilityRole="header"
            style={s.title}
            adjustsFontSizeToFit
            numberOfLines={2}
          >
            {tMineral(locale, 'mineral.train.openWorkout').replace(' ', '\n')}
          </Text>
          <Pressable
            testID="workout-start"
            disabled={pending}
            accessibilityRole="button"
            accessibilityLabel={t('start')}
            accessibilityState={{ busy: pending, disabled: pending }}
            onPress={onStart}
            style={({ pressed }) => [
              s.play,
              { opacity: pending ? 0.62 : pressed ? 0.82 : 1 },
            ]}
          >
            <Icon name="play" color="#133296" size={18} />
            <Text adjustsFontSizeToFit numberOfLines={1} style={s.playText}>
              {tMineral(locale, 'mineral.train.start')}
            </Text>
          </Pressable>
        </View>
        <PlateStack pose="plates" width="51%" maxWidth={204} />
      </View>
      <TrainingWeek history={history} />
      <View style={s.links}>
        <SectionTitle>
          {tMineral(locale, 'mineral.train.sectionPreparation')}
        </SectionTitle>
        <PlanningLink onPress={() => router.navigate('/plan')} />
        <PlanningLink
          program
          onPress={() => router.navigate('/plan/programs')}
        />
      </View>
      {latest && (
        <View style={s.links}>
          <SectionTitle>
            {tMineral(locale, 'mineral.train.sectionLastWorkout')}
          </SectionTitle>
          <Group>
            <MenuRow
              label={latest.title}
              icon="dumbbell"
              detail={new Date(latest.startedAt).toLocaleDateString(locale, {
                day: 'numeric',
                month: 'long',
              })}
              onPress={() => router.navigate('/history')}
            />
          </Group>
        </View>
      )}
    </>
  );
}

const s = StyleSheet.create({
  hero: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 26,
    backgroundColor: '#244deb',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 193,
    paddingVertical: 8,
    paddingRight: 9,
    justifyContent: 'space-between',
  },
  copy: {
    paddingLeft: 19,
    paddingVertical: 10,
    flex: 1,
    gap: 19,
    alignItems: 'flex-start',
  },
  title: {
    fontSize: 34,
    lineHeight: 37,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: -1.45,
    maxWidth: '100%',
  },
  play: {
    minHeight: 46,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    borderRadius: 24,
    paddingHorizontal: 13,
    minWidth: 122,
  },
  playText: {
    color: '#133296',
    fontSize: 15,
    fontWeight: '800',
    flexShrink: 1,
  },
  links: { gap: 10 },
  week: {
    borderRadius: 23,
    paddingTop: 15,
    paddingHorizontal: 12,
    paddingBottom: 9,
    gap: 11,
  },
  weekHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 6,
  },
  weekTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.35,
    flexShrink: 1,
  },
  count: { fontSize: 13, fontWeight: '700' },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { flex: 1, alignItems: 'center', gap: 3 },
  weekday: { fontSize: 12, fontWeight: '600' },
  date: {
    width: 32,
    minHeight: 32,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dayNumber: { fontSize: 15, fontWeight: '700' },
  dot: { width: 4, height: 4, borderRadius: 2 },
});
