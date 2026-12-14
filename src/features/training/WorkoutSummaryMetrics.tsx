import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { PlateStack } from '../../components/PlateArt';
import { useTheme } from '../../theme/useTheme';
import { Card, Label } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { formatWorkoutTime, fromKg } from './calculations';
import type { workoutSummary } from './summary';
import { muscles, taxonomyLabel } from './taxonomy';

export function WorkoutSummaryMetrics({
  summary,
  name,
  review = false,
  filledUnfinishedCount = 0,
  emptyUnfinishedCount = 0,
  onCompleteFilledSets,
  onDiscardEmptySets,
  actionsDisabled = false,
}: {
  review?: boolean;
  name?: ReactNode;
  summary: ReturnType<typeof workoutSummary>;
  filledUnfinishedCount?: number;
  emptyUnfinishedCount?: number;
  onCompleteFilledSets?(): void;
  onDiscardEmptySets?(): void;
  actionsDisabled?: boolean;
}) {
  const t = useTranslation();
  const c = useTheme();
  const [narrow, setNarrow] = useState(false);
  const [allMuscles, setAllMuscles] = useState(false);
  const unit = usePreferences((s) => s.weightUnit);
  const locale = usePreferences((s) => s.locale);
  const number = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  const time = formatWorkoutTime(summary.seconds);
  const volume = `${number(fromKg(summary.volumeKg, unit))} ${unit}`;
  const trained = summary.muscles.map((name) =>
    taxonomyLabel(muscles, name, locale),
  );
  if (review) {
    const { completedSets, unfinishedSets, exercises } = summary;
    return (
      <View
        style={[s.card, { backgroundColor: c.surface }]}
        onLayout={({ nativeEvent }) =>
          setNarrow(nativeEvent.layout.width < 300)
        }
      >
        <View
          style={[
            s.hero,
            narrow && { paddingLeft: 12, paddingRight: 9, minHeight: 94 },
          ]}
        >
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <SvgXml
              xml={studio}
              accessible={false}
              width="100%"
              height="100%"
            />
          </View>
          <View style={s.time}>
            {name}
            <View style={s.line}>
              <Icon name="timer" size={23} color="#B9F2FF" />
              <AppText
                testID="summary-duration"
                accessibilityLabel={t('elapsed') + ' ' + time}
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[
                  s.duration,
                  time.length >= 8 && { fontSize: time.length > 8 ? 30 : 34 },
                  narrow && {
                    fontSize:
                      time.length > 8 ? 24 : time.length === 8 ? 28 : 34,
                    lineHeight: 40,
                  },
                ]}
              >
                {time}
              </AppText>
            </View>
          </View>
          <PlateStack pose="progress" width="36%" maxWidth={90} />
        </View>
        <View style={[s.details, narrow && { paddingHorizontal: 6 }]}>
          <View style={s.stats}>
            <View style={[s.metric, narrow && { flex: 1.24 }]}>
              <AppText
                testID="summary-exercises"
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[s.value, { color: c.text }]}
              >
                {exercises}
              </AppText>
              <AppText style={[s.label, { color: c.muted }]}>
                {t(
                  exercises === 1
                    ? 'summaryOneExercise'
                    : 'summaryExerciseCount',
                )}
              </AppText>
            </View>
            <View
              style={[
                s.metric,
                s.separator,
                { borderColor: c.border },
                narrow && { paddingLeft: 7 },
              ]}
            >
              <AppText
                testID="summary-sets"
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[s.value, { color: c.text }]}
              >
                {completedSets}
              </AppText>
              <AppText
                accessibilityLabel={t('completedSets')}
                style={[s.label, { color: c.muted }]}
              >
                {t(completedSets === 1 ? 'set' : 'summarySetCount')}
              </AppText>
            </View>
            <View
              style={[
                s.metric,
                s.separator,
                { flex: 1.55, borderColor: c.border },
                narrow && { paddingLeft: 7, flex: 1.85 },
              ]}
            >
              <AppText
                testID="summary-volume"
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[
                  s.value,
                  { color: c.text },
                  narrow && { fontSize: volume.length > 9 ? 15 : 18 },
                ]}
              >
                {volume}
              </AppText>
              <AppText
                accessibilityLabel={t('volume')}
                style={[s.label, { color: c.muted }]}
              >
                Volume
              </AppText>
            </View>
          </View>
          {trained.length > 0 && (
            <Pressable
              style={s.chips}
              accessibilityRole={trained.length > 3 ? 'button' : 'text'}
              accessibilityState={
                trained.length > 3 ? { expanded: allMuscles } : undefined
              }
              disabled={trained.length <= 3}
              onPress={() => setAllMuscles(!allMuscles)}
              accessibilityLabel={
                t('summaryMuscles') + ' · ' + trained.join(', ')
              }
            >
              {(allMuscles ? trained : trained.slice(0, 3)).map((name, i) => (
                <AppText
                  key={summary.muscles[i]}
                  style={[s.chip, { color: c.accent, backgroundColor: c.soft }]}
                >
                  {name}
                </AppText>
              ))}
              {trained.length > 3 && (
                <AppText
                  style={[s.chip, { color: c.accent, backgroundColor: c.soft }]}
                >
                  {allMuscles ? '−' : '+' + (trained.length - 3)}
                </AppText>
              )}
            </Pressable>
          )}
          {summary.volumePartial && (
            <AppText style={[s.label, { color: c.muted }]}>
              {t('summaryPartialVolume')}
            </AppText>
          )}
          {unfinishedSets > 0 && (
            <View style={[s.unfinishedBox, { borderColor: c.border }]}>
              <View style={s.line}>
                <Icon name="info" size={16} color={c.muted} />
                <AppText
                  testID="summary-unfinished"
                  style={[s.label, { color: c.muted, flex: 1 }]}
                >
                  {unfinishedSets}{' '}
                  {t(
                    unfinishedSets === 1
                      ? 'summaryOneUnfinished'
                      : 'summaryUnfinished',
                  )}
                </AppText>
              </View>
              {(filledUnfinishedCount > 0 || emptyUnfinishedCount > 0) && (
                <View style={s.unfinishedActions}>
                  {filledUnfinishedCount > 0 && onCompleteFilledSets && (
                    <Pressable
                      testID="summary-complete-filled"
                      accessibilityRole="button"
                      accessibilityLabel={`${t('completeFilledSets')} (${filledUnfinishedCount})`}
                      accessibilityState={{ disabled: actionsDisabled }}
                      disabled={actionsDisabled}
                      onPress={onCompleteFilledSets}
                      style={({ pressed }) => [
                        s.unfinishedActionBtn,
                        {
                          backgroundColor: c.primary,
                          opacity: actionsDisabled ? 0.5 : pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <AppText
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={[s.unfinishedActionText, { color: c.onPrimary }]}
                      >
                        {`${t('completeFilledSets')} (${filledUnfinishedCount})`}
                      </AppText>
                    </Pressable>
                  )}
                  {emptyUnfinishedCount > 0 && onDiscardEmptySets && (
                    <Pressable
                      testID="summary-discard-empty"
                      accessibilityRole="button"
                      accessibilityLabel={`${t('discardEmptySets')} (${emptyUnfinishedCount})`}
                      accessibilityState={{ disabled: actionsDisabled }}
                      disabled={actionsDisabled}
                      onPress={onDiscardEmptySets}
                      style={({ pressed }) => [
                        s.unfinishedActionBtn,
                        {
                          backgroundColor: c.soft,
                          opacity: actionsDisabled ? 0.5 : pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <AppText
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={[s.unfinishedActionText, { color: c.text }]}
                      >
                        {`${t('discardEmptySets')} (${emptyUnfinishedCount})`}
                      </AppText>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          )}
        </View>
      </View>
    );
  }
  return (
    <Card>
      <Label>{`${t('elapsed')} · ${time}`}</Label>
      <Label>{`${t('completedSets')} · ${summary.completedSets}`}</Label>
      <Label>{`${t('summaryExercises')} · ${summary.exercises}`}</Label>
      <Label>{`${t('volume')} · ${volume} × ${t('reps')}`}</Label>
      {summary.volumePartial && (
        <Label muted>{t('summaryPartialVolume')}</Label>
      )}
      <Label>{`${t('summaryMuscles')} · ${trained.join(', ') || '—'}`}</Label>
      <Label muted>{t('summaryCounting')}</Label>
    </Card>
  );
}

const studio = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 128" preserveAspectRatio="none">
  <defs>
    <linearGradient id="sessionBlue" x1="0%" y1="88%" x2="95%" y2="12%">
      <stop stop-color="#102573"/><stop offset=".5" stop-color="#204bec"/><stop offset="1" stop-color="#87bdff"/>
    </linearGradient>
    <radialGradient id="sessionLight">
      <stop stop-color="#fff"/><stop offset=".45" stop-color="#89eaff" stop-opacity=".7"/><stop offset="1" stop-color="#1b67ff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="360" height="128" fill="url(#sessionBlue)"/>
  <ellipse cx="288" cy="68" rx="112" ry="104" fill="url(#sessionLight)"/>
  <g transform="rotate(-22 289 63)" stroke="#d7f6ff" fill="none">
    <ellipse cx="289" cy="63" rx="92" ry="29" opacity=".56"/>
    <circle cx="197" cy="63" r="3" fill="#b9f6ff"/>
  </g>
</svg>`;
const s = StyleSheet.create({
  card: { borderRadius: 24, overflow: 'hidden' },
  hero: {
    backgroundColor: '#204DF4',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 18,
    paddingRight: 16,
    minHeight: 101,
    gap: 5,
  },
  time: { flex: 1, minWidth: 0, paddingTop: 1, paddingBottom: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  duration: {
    flexShrink: 1,
    fontSize: 38,
    letterSpacing: -1.6,
    lineHeight: 46,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  details: { paddingHorizontal: 15, paddingVertical: 10, gap: 8 },
  stats: { flexDirection: 'row' },
  metric: { flex: 1, minWidth: 0, gap: 2 },
  separator: { borderLeftWidth: StyleSheet.hairlineWidth, paddingLeft: 12 },
  value: {
    fontSize: 21,
    fontWeight: '800',
    lineHeight: 28,
    letterSpacing: -0.75,
  },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 12,
    overflow: 'hidden',
  },
  unfinishedBox: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 9,
    gap: 8,
  },
  unfinishedActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  unfinishedActionBtn: {
    minHeight: 44,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 1,
  },
  unfinishedActionText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
