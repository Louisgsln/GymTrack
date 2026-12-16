import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { radius } from '../../theme/radius';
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
      <View style={s.band}>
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
              <Icon name={icon} size={15} color="#70E8FF" />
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
    <linearGradient id="nuit" x1="0%" y1="100%" x2="95%" y2="0%">
      <stop stop-color="#061A2A"/><stop offset=".58" stop-color="#0A2B41"/><stop offset="1" stop-color="#0B435F"/>
    </linearGradient>
  </defs>
  <rect width="360" height="86" fill="url(#nuit)"/>
  <path d="M92 86L211 46L236 55L308 9L360 34V86Z" fill="#007FC9" opacity=".14"/>
  <path d="M164 86L258 65L308 9L282 57L360 34V86Z" fill="#70E8FF" opacity=".08"/>
  <path d="M214 86L272 62L303 73L360 46V86Z" fill="#061A2A" opacity=".38"/>
</svg>`;

const s = StyleSheet.create({
  summary: { gap: 7 },
  band: {
    backgroundColor: '#061A2A',
    overflow: 'hidden',
    borderRadius: radius.lg,
    flexDirection: 'row',
    paddingVertical: 15,
    paddingHorizontal: 5,
  },
  metric: { flex: 1.2, gap: 3, paddingHorizontal: 5, justifyContent: 'center' },
  sets: { flex: 0.9 },
  divider: { borderLeftWidth: 1, borderLeftColor: 'rgba(112,232,255,0.25)' },
  caption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  label: {
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 18,
    color: '#D2F5FD',
    flexShrink: 1,
  },
  value: {
    fontSize: 23,
    letterSpacing: -0.75,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 30,
    color: '#E8FBFF',
  },
  detail: { fontSize: 13, fontWeight: '500', lineHeight: 19 },
});
