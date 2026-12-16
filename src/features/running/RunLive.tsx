import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTheme } from '../../theme/useTheme';
import type { Locale } from './runPlan';
import {
  formatDistance,
  formatDuration,
  formatPace,
  metersPerUnit,
  type RunUnit,
} from './runStats';
import {
  paceLast30,
  splitsFor,
  type RunSplit,
  type RunTrack,
} from './runTrack';

type Display = { unit: RunUnit; locale: Locale };
type LiveProps = Display & {
  track: RunTrack;
  elapsedMs: number;
  running: boolean;
  complete: boolean;
  pace?: number;
  signal?: boolean;
};

const backdrop = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 150" preserveAspectRatio="none">
  <defs>
    <linearGradient id="runBlue" x1="0%" y1="0%" x2="95%" y2="100%">
      <stop stop-color="#1438C8"/><stop offset=".62" stop-color="#214DF4"/><stop offset="1" stop-color="#153CB8"/>
    </linearGradient>
    <radialGradient id="runGlow">
      <stop stop-color="#40C8FA"/><stop offset="1" stop-color="#40C8FA" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="360" height="150" fill="url(#runBlue)"/>
  <ellipse cx="388" cy="-26" rx="211" ry="125" fill="url(#runGlow)"/>
  <g transform="rotate(-32 210 58)" fill="none" stroke="#FFFFFF">
    <ellipse cx="198" cy="73" rx="245" ry="64" opacity=".10"/>
    <ellipse cx="198" cy="73" rx="252" ry="79" opacity=".17"/>
    <ellipse cx="198" cy="73" rx="262" ry="103" opacity=".08"/>
  </g>
</svg>`;

const fill = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 7" preserveAspectRatio="none">
  <defs>
    <linearGradient id="lapBlue">
      <stop stop-color="#2C55FF"/><stop offset="1" stop-color="#36BEF6"/>
    </linearGradient>
  </defs>
  <rect width="100" height="7" fill="url(#lapBlue)"/>
</svg>`;

function paceText(secondsPerKm: number | null, unit: RunUnit) {
  return formatPace(secondsPerKm, unit).replace(/(\d+):(\d+)/, '$1′$2″');
}

function splitPace(split: RunSplit, unit: RunUnit) {
  return paceText((split.seconds * 1000) / split.meters, unit);
}

function bestSplit(splits: readonly RunSplit[]) {
  return splits.reduce<RunSplit | undefined>(
    (prev, split) =>
      split.complete && (!prev || split.seconds < prev.seconds) ? split : prev,
    undefined,
  );
}

function RunDistanceHero({
  track,
  elapsedMs,
  locale,
  unit,
  running,
  complete,
  pace,
}: LiveProps) {
  const c = useTheme();
  const fr = locale === 'fr';
  const status = running
    ? fr
      ? 'Temps actif'
      : 'Active time'
    : fr
      ? 'En pause'
      : 'Paused';
  return (
    <View style={[s.hero, { backgroundColor: c.primary }]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <SvgXml xml={backdrop} width="100%" height="100%" accessible={false} />
      </View>
      {complete ? (
        <View style={s.summary}>
          <View style={s.stat}>
            <Text style={s.whiteLabel}>Distance</Text>
            <Text style={s.summaryValue} numberOfLines={1} adjustsFontSizeToFit>
              {formatDistance(track.meters, unit, locale)}
              <Text style={s.unit}> {unit}</Text>
            </Text>
          </View>
          <View style={s.separator} />
          <View style={s.stat}>
            <Text style={s.whiteLabel}>
              {fr ? 'Temps actif' : 'Active time'}
            </Text>
            <Text
              style={s.summaryValue}
              testID="run-timer-elapsed"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatDuration(Math.floor(elapsedMs / 1000))}
            </Text>
          </View>
        </View>
      ) : (
        <>
          <Text style={s.whiteLabel}>Distance</Text>
          <Text style={s.distance} numberOfLines={1} adjustsFontSizeToFit>
            {formatDistance(track.meters, unit, locale)}
            <Text style={s.elapsed}> {unit}</Text>
          </Text>
          <View style={s.center}>
            <Icon
              name={running ? 'timer' : 'pause'}
              size={19}
              color={c.onPrimary}
            />
            <Text style={s.elapsed} testID="run-timer-elapsed">
              {formatDuration(Math.floor(elapsedMs / 1000))}
            </Text>
            <Text style={s.whiteLabel}>{status}</Text>
          </View>
        </>
      )}
      {!!pace && !complete && (
        <View style={s.center}>
          <Icon name="target" size={16} color={c.onPrimary} />
          <Text style={s.whiteLabel}>
            {fr ? 'Allure cible' : 'Target pace'} · {formatPace(pace, unit)} /
            {unit}
          </Text>
        </View>
      )}
    </View>
  );
}

function RunPaceTile({
  label,
  secondsPerKm,
  unit,
  backgroundColor,
}: {
  label: string;
  secondsPerKm: number | null;
  unit: RunUnit;
  backgroundColor?: string;
}) {
  const c = useTheme();
  return (
    <View style={[s.tile, { backgroundColor: backgroundColor ?? c.surface }]}>
      <Text style={[s.caption, { color: c.muted }]}>{label}</Text>
      <Text
        style={[s.pace, { color: c.text }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {paceText(secondsPerKm, unit)}
        <Text style={[s.caption, { color: c.muted }]}> /{unit}</Text>
      </Text>
    </View>
  );
}

function shortDistance(
  meters: number,
  unit: RunUnit,
  locale: Locale,
  remaining = false,
) {
  const miles = unit === 'mi' && meters >= metersPerUnit(unit) / 100;
  const value = miles
    ? meters / metersPerUnit(unit)
    : Math.max(1, Math.round(unit === 'km' ? meters : meters / 0.3048));
  const distance = miles
    ? `${formatDistance(meters, unit, locale)} mi`
    : `${value} ${unit === 'km' ? 'm' : 'ft'}`;
  if (!remaining) return distance;
  if (locale === 'en') return distance + ' left';
  return distance + (value > 1 ? ' restants' : ' restant');
}

export function RunSplits({
  splits,
  locale,
  unit,
}: Display & { splits: readonly RunSplit[] }) {
  const c = useTheme();
  const fr = locale === 'fr';
  const best = bestSplit(splits);
  return (
    <View>
      <View style={s.tableRow}>
        <Text style={[s.cell, { color: c.muted }]}>
          {fr ? 'Passage' : 'Split'}
        </Text>
        <Text style={[s.cell, s.middle, { color: c.muted }]}>
          {fr ? 'Temps' : 'Time'}
        </Text>
        <Text style={[s.cell, s.right, { color: c.muted }]}>
          {fr ? 'Allure' : 'Pace'} /{unit}
        </Text>
      </View>
      {splits.map((split, index) => {
        const cell = [
          s.cell,
          split === best ? { color: c.accent, ...s.bold } : { color: c.text },
        ];
        return (
          <View
            key={index}
            style={[s.tableRow, s.splitRow, { borderColor: c.border }]}
          >
            <Text style={cell}>
              {split.complete
                ? `${unit === 'km' ? 'Km' : 'Mi'} ${index + 1}`
                : shortDistance(split.meters, unit, locale)}
              {split === best ? ' ★' : ''}
            </Text>
            <Text style={[cell, s.middle]}>
              {formatDuration(
                split.complete ? split.seconds : Math.floor(split.seconds),
              )}
            </Text>
            <Text style={[cell, s.right]}>{splitPace(split, unit)}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function RunLiveHeader(
  props: LiveProps & { splits: readonly RunSplit[]; backgroundColor?: string },
) {
  const {
    track,
    elapsedMs,
    unit,
    locale,
    running,
    complete,
    splits,
    backgroundColor,
  } = props;
  const fr = locale === 'fr';
  const best = complete && bestSplit(splits);
  const lapUnit = unit === 'mi' ? 'mile' : unit;
  return (
    <View style={s.stack}>
      <RunDistanceHero {...props} />
      <View style={s.row}>
        {best && (
          <RunPaceTile
            label={(fr ? 'Meilleur ' : 'Best ') + lapUnit}
            secondsPerKm={(best.seconds * 1000) / best.meters}
            unit={unit}
            backgroundColor={backgroundColor}
          />
        )}
        {!complete && (
          <RunPaceTile
            label={fr ? 'Allure sur 30 s' : '30 s pace'}
            secondsPerKm={
              running && props.signal !== false
                ? paceLast30(track, elapsedMs)
                : null
            }
            unit={unit}
            backgroundColor={backgroundColor}
          />
        )}
        <RunPaceTile
          label={fr ? 'Allure moyenne' : 'Average pace'}
          secondsPerKm={track.meters ? elapsedMs / track.meters : null}
          unit={unit}
          backgroundColor={backgroundColor}
        />
      </View>
    </View>
  );
}

export function RunLive(props: LiveProps) {
  const { track, elapsedMs, unit, locale, complete } = props;
  const c = useTheme();
  const [expanded, setExpanded] = useState(false);
  const fr = locale === 'fr';
  const size = metersPerUnit(unit);
  const splits = splitsFor(track, elapsedMs, unit);
  const last = splits.at(-1);
  const count = last && !last.complete ? splits.length - 1 : splits.length;
  const previous = splits[count - 1];
  const covered = last && !last.complete ? last.meters : 0;
  const title = unit === 'mi' ? 'Mile' : fr ? 'Kilomètre' : 'Kilometre';
  const label = fr ? 'Passages' : 'Splits';
  const remaining = shortDistance(size - covered, unit, locale, true);
  const lapUnit = unit === 'mi' ? 'mile' : unit;
  const lastTime =
    previous &&
    (fr
      ? `Dernier ${lapUnit} en ${splitPace(previous, unit)}`
      : `Last ${lapUnit} in ${splitPace(previous, unit)}`);
  return (
    <View style={s.stack}>
      {complete && (
        <View style={s.center} accessibilityLiveRegion="polite">
          <Icon name="check" size={18} color={c.success} />
          <Text style={[s.lap, { color: c.success }]}>
            {fr ? 'Séance terminée' : 'Run complete'}
          </Text>
        </View>
      )}
      <RunLiveHeader {...props} splits={splits} />
      {!complete && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityValue={{
            text: [`${title} ${count + 1}`, remaining, lastTime]
              .filter(Boolean)
              .join(', '),
          }}
          accessibilityState={{ expanded, disabled: !splits.length }}
          disabled={!splits.length}
          onPress={() => setExpanded((open) => !open)}
          style={({ pressed }) => [
            s.card,
            s.stack,
            { backgroundColor: c.surface, opacity: pressed ? 0.75 : 1 },
          ]}
        >
          <View style={s.row}>
            <Text style={[s.lap, { color: c.text }]}>
              {title} {count + 1}
            </Text>
            <Text style={[s.caption, { color: c.muted }]}>{remaining}</Text>
          </View>
          <View style={[s.bar, { backgroundColor: c.soft }]}>
            {covered > 0 && (
              <View style={[s.bar, { width: `${(covered / size) * 100}%` }]}>
                <SvgXml
                  xml={fill}
                  width="100%"
                  height="100%"
                  accessible={false}
                />
              </View>
            )}
          </View>
          {!!splits.length && (
            <View style={s.row}>
              <Text style={[s.caption, { color: c.muted }]}>{lastTime}</Text>
              <View style={s.center}>
                <Text style={[s.caption, s.bold, { color: c.accent }]}>
                  {label}
                </Text>
                <View style={expanded && s.flipped}>
                  <Icon name="chevron-down" size={16} color={c.accent} />
                </View>
              </View>
            </View>
          )}
        </Pressable>
      )}
      {(expanded || complete) && !!splits.length && (
        <View style={[s.card, { backgroundColor: c.surface }]}>
          <RunSplits splits={splits} unit={unit} locale={locale} />
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  stack: { gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  center: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stat: { flex: 1, minWidth: 0, gap: 3, alignItems: 'center' },
  separator: { width: 1, height: 40, backgroundColor: 'rgba(255,255,255,0.3)' },
  summaryValue: {
    fontSize: 30,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -1,
    includeFontPadding: false,
  },
  unit: { fontSize: 17, fontWeight: '600' },
  hero: {
    borderRadius: 24,
    paddingVertical: 14,
    paddingHorizontal: 10,
    overflow: 'hidden',
    alignItems: 'center',
    gap: 2,
  },
  whiteLabel: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
  distance: {
    color: '#FFFFFF',
    fontSize: 62,
    fontWeight: '800',
    letterSpacing: -3,
    includeFontPadding: false,
  },
  elapsed: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  tile: {
    borderRadius: 20,
    alignItems: 'center',
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 6,
    gap: 3,
  },
  caption: {
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0,
    flexShrink: 1,
    textAlign: 'center',
  },
  pace: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -1.3,
    includeFontPadding: false,
  },
  card: { borderRadius: 20, paddingHorizontal: 16, paddingVertical: 14 },
  lap: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  bold: { fontWeight: '700' },
  bar: { height: 7, borderRadius: 7, overflow: 'hidden' },
  flipped: { transform: [{ rotate: '180deg' }] },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
  },
  splitRow: { borderTopWidth: 1 },
  cell: { flex: 1, fontSize: 14, fontWeight: '500' },
  middle: { textAlign: 'center' },
  right: { textAlign: 'right' },
});
