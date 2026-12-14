import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { useTheme } from '../../theme/useTheme';
import { formatWorkoutTime } from '../training/calculations';
import type { workoutSummary } from '../training/summary';

type Summary = ReturnType<typeof workoutSummary>;

export function HistorySummary({
  summary,
  volume,
}: {
  summary: Summary;
  volume: string;
}) {
  const t = useTranslation();
  const c = useTheme();
  const { completedSets, unfinishedSets } = summary;
  const time = formatWorkoutTime(summary.seconds);
  const metrics = [
    ['duration', 'timer', t('elapsed'), time, t('elapsed')],
    [
      'sets',
      'layers',
      completedSets === 1 ? t('set') : t('summarySetCount'),
      completedSets,
      t('completedSets'),
    ],
    ['volume', 'dumbbell', 'Volume', volume, t('volume')],
  ] as const;

  return (
    <View style={s.summary}>
      <View style={[s.band, { backgroundColor: c.primary }]}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <SvgXml
            xml={background}
            width="100%"
            height="100%"
            accessible={false}
          />
        </View>
        {metrics.map(([id, icon, label, value, description]) => (
          <View
            key={id}
            style={[
              s.metric,
              id !== 'duration' && s.divider,
              id === 'sets' && s.sets,
            ]}
          >
            <View style={s.caption}>
              <Icon name={icon} size={15} color="#E0ECFF" />
              <AppText
                accessibilityLabel={description}
                numberOfLines={1}
                adjustsFontSizeToFit
                style={s.label}
              >
                {label}
              </AppText>
            </View>
            <AppText
              testID={'summary-' + id}
              numberOfLines={1}
              adjustsFontSizeToFit
              style={s.value}
            >
              {value}
            </AppText>
          </View>
        ))}
      </View>
      {summary.volumePartial && (
        <AppText style={[s.detail, { color: c.muted }]}>
          {t('summaryPartialVolume')}
        </AppText>
      )}
      {unfinishedSets > 0 && (
        <AppText
          testID="summary-unfinished"
          style={[s.detail, { color: c.muted }]}
        >
          {unfinishedSets}{' '}
          {t(
            unfinishedSets === 1 ? 'summaryOneUnfinished' : 'summaryUnfinished',
          )}
        </AppText>
      )}
    </View>
  );
}

const background = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 86" preserveAspectRatio="none">
  <defs>
    <linearGradient id="blue" x1="0%" y1="100%" x2="95%" y2="0%">
      <stop stop-color="#132D93"/><stop offset=".58" stop-color="#204EF5"/><stop offset="1" stop-color="#2372EF"/>
    </linearGradient>
  </defs>
  <rect width="360" height="86" fill="url(#blue)"/>
  <g fill="none" stroke="#BCEDFF" transform="rotate(-25 310 54)">
    <ellipse cx="310" cy="54" rx="162" ry="64" stroke-opacity=".14" stroke-width="1.5"/>
    <ellipse cx="310" cy="54" rx="146" ry="54" stroke-opacity=".09" stroke-width="9"/>
    <ellipse cx="310" cy="54" rx="125" ry="44" stroke-opacity=".19"/>
  </g>
</svg>`;

const s = StyleSheet.create({
  summary: { gap: 7 },
  band: {
    overflow: 'hidden',
    borderRadius: 18,
    flexDirection: 'row',
    paddingVertical: 15,
    paddingHorizontal: 5,
  },
  metric: { flex: 1.2, gap: 3, paddingHorizontal: 5, justifyContent: 'center' },
  sets: { flex: 0.9 },
  divider: { borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.25)' },
  caption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
    color: '#E8F2FF',
    flexShrink: 1,
  },
  value: {
    fontSize: 23,
    letterSpacing: -0.75,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 30,
    color: '#FFFFFF',
  },
  detail: { fontSize: 13, fontWeight: '500', lineHeight: 19 },
});
