import { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { Button, Label, Row } from '../../components/ui';
import { useTheme } from '../../theme/useTheme';
import { fontFace } from '../../theme/typography';
import { useTranslation } from '../../i18n/useTranslation';
import { displayDay } from '../history/dates';
import { usePreferences } from '../../store/preferences';

export const WEEKLY_CHART_PAGE_SIZE = 13;

export type ChartScale = {
  domainMin: number;
  domainMax: number;
  max: number;
  minPositive: number;
  canZoom: boolean;
  zoomed: boolean;
};

/**
 * Computes a vertical scale for weekly metrics.
 * For tightly clustered positive progressions (such as 1RM or max weight moving
 * by +2.5 kg), zooming the lower bound makes real progress clearly legible while
 * preserving an explicit min -> max axis header.
 */
export function computeChartScale(
  points: readonly { value: number | null }[],
  zoomToRange?: boolean,
): ChartScale {
  let max = 0;
  let minPositive = Number.POSITIVE_INFINITY;
  let positiveCount = 0;
  for (const p of points) {
    if (p.value !== null && Number.isFinite(p.value) && p.value > 0) {
      positiveCount += 1;
      if (p.value > max) max = p.value;
      if (p.value < minPositive) minPositive = p.value;
    }
  }
  if (positiveCount === 0) {
    return {
      domainMin: 0,
      domainMax: 0,
      max: 0,
      minPositive: 0,
      canZoom: false,
      zoomed: false,
    };
  }
  const canZoom = positiveCount >= 2 && max > minPositive && minPositive > 0;
  const shouldAutoZoom = canZoom && minPositive / max >= 0.5;
  const zoomed = canZoom && (zoomToRange ?? shouldAutoZoom);
  if (!zoomed) {
    return {
      domainMin: 0,
      domainMax: max,
      max,
      minPositive,
      canZoom,
      zoomed: false,
    };
  }
  const spread = max - minPositive;
  const padding = Math.max(spread * 0.25, max * 0.02);
  let domainMin = Math.floor(Math.max(0, minPositive - padding) * 10) / 10;
  if (domainMin >= minPositive) {
    domainMin = Math.max(0, Math.floor((minPositive - 0.5) * 10) / 10);
  }
  return {
    domainMin,
    domainMax: max,
    max,
    minPositive,
    canZoom,
    zoomed: true,
  };
}

function barPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius = 3,
): string {
  const r = Math.min(radius, width / 2, height / 2);
  const x2 = x + width;
  const y2 = y + height;
  return `M${x + r} ${y}H${x2 - r}Q${x2} ${y} ${x2} ${y + r}V${y2}H${x}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;
}

type WeeklyChartProps = {
  title: string;
  points: { start: string; end: string; value: number | null }[];
  format(value: number | null): string;
  zoomToRange?: boolean;
};

const WeeklyChartContent = memo(function WeeklyChartContent({
  title,
  points,
  format,
  zoomToRange,
}: WeeklyChartProps) {
  const t = useTranslation();
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const colon = locale === 'fr' ? '\u202f:' : ':';
  const [offset, setOffset] = useState(0);
  const [selectedStart, setSelectedStart] = useState<string | null>(null);
  const [scaleOverride, setScaleOverride] = useState<boolean | null>(null);
  const size =
    points.length <= WEEKLY_CHART_PAGE_SIZE + 1
      ? Math.max(WEEKLY_CHART_PAGE_SIZE, points.length)
      : WEEKLY_CHART_PAGE_SIZE;
  const safeOffset = Math.min(
    offset,
    Math.max(0, Math.ceil(points.length / size) - 1),
  );
  const end = Math.max(0, points.length - safeOffset * size);
  const visible = points.slice(Math.max(0, end - size), end);
  const hasAnyMetric = points.some((p) => p.value !== null);
  const scale = computeChartScale(points, scaleOverride ?? zoomToRange);
  const { domainMin, domainMax, max, canZoom, zoomed } = scale;

  const fullDate = (day: string) =>
    displayDay(day, locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  const shortDate = (day: string) =>
    displayDay(day, locale, {
      day: 'numeric',
      month: 'short',
    });

  const chartWidth = 320;
  const chartHeight = 112;
  const padX = 8;
  const topY = 14;
  const baseY = 104;
  const plotWidth = chartWidth - padX * 2;
  const plotHeight = baseY - topY;
  const slotWidth = plotWidth / Math.max(1, visible.length);
  const barWidth = Math.min(20, Math.max(7, slotWidth * 0.62));

  const latestPoint = visible[visible.length - 1];
  const firstPoint = visible[0];
  const activePoint =
    visible.find((point) => point.start === selectedStart) ?? latestPoint;
  const hasExplicitSelection = Boolean(
    selectedStart && visible.some((point) => point.start === selectedStart),
  );
  const spanLabel =
    firstPoint && latestPoint
      ? `${shortDate(firstPoint.start)} – ${shortDate(latestPoint.end)}`
      : '';
  const minLabel = domainMin > 0 ? format(domainMin) : '0';
  const rangeSummary = `${minLabel} → ${format(max)}`;
  const svgSummary = hasAnyMetric
    ? `${title} · ${spanLabel} · ${rangeSummary}`
    : `${title} · ${t('statsNoMetric')}`;

  return (
    <>
      <Label large>{title}</Label>
      <View style={styles.subtitleRow}>
        <View style={styles.subtitleGrow}>
          <Label muted>
            {hasAnyMetric
              ? `${t('statsWeeklyChart')} · ${rangeSummary}`
              : t('statsNoMetric')}
          </Label>
        </View>
        {canZoom && (
          <Pressable
            testID="weekly-chart-scale-toggle"
            accessibilityRole="button"
            accessibilityLabel={
              zoomed ? t('statsScaleAuto') : t('statsScaleZero')
            }
            accessibilityState={{ selected: zoomed }}
            onPress={() => setScaleOverride(!zoomed)}
            style={({ pressed }) => [
              styles.scalePill,
              {
                backgroundColor: zoomed ? c.accent : c.soft,
                borderColor: zoomed ? c.accent : c.border,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <AppText
              style={{
                fontSize: 11,
                fontWeight: '700',
                color: zoomed ? c.accentText : c.text,
              }}
            >
              {zoomed ? t('statsScaleAuto') : t('statsScaleZero')}
            </AppText>
          </Pressable>
        )}
      </View>
      <View
        style={[
          styles.chartBox,
          { backgroundColor: c.soft, borderColor: c.border },
        ]}
      >
        {firstPoint && latestPoint && (
          <View style={styles.axisHeader}>
            <AppText
              numberOfLines={1}
              style={{
                fontSize: 11,
                color: c.muted,
                flexShrink: 1,
              }}
            >
              {spanLabel}
            </AppText>
            <AppText
              testID="weekly-chart-range"
              numberOfLines={1}
              style={{
                fontSize: 11,
                fontWeight: '600',
                color: c.text,
                fontFamily: fontFace('600', true),
              }}
            >
              {zoomed ? rangeSummary : format(max)}
            </AppText>
          </View>
        )}
        <View style={styles.svgStage}>
          <Svg
            testID="weekly-chart-svg"
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            width="100%"
            height={chartHeight}
            accessibilityLabel={svgSummary}
          >
            <Path
              d={`M${padX} ${topY}H${chartWidth - padX} M${padX} ${topY + plotHeight / 2}H${chartWidth - padX}`}
              stroke={c.border}
              strokeWidth={0.8}
              strokeDasharray="3 5"
            />
            <Path
              d={`M${padX} ${baseY}H${chartWidth - padX}`}
              stroke={c.border}
              strokeWidth={1}
            />
            {visible.map((point, index) => {
              const value = point.value ?? 0;
              const isSelected = activePoint?.start === point.start;
              const span = Math.max(1e-9, domainMax - domainMin);
              const ratio =
                value > 0 && domainMax > 0
                  ? Math.max(0, Math.min(1, (value - domainMin) / span))
                  : 0;
              const height = value > 0 ? Math.max(6, ratio * plotHeight) : 2;
              const x = padX + index * slotWidth + (slotWidth - barWidth) / 2;
              const y = baseY - height;
              const fillOpacity =
                value <= 0
                  ? 0.55
                  : hasExplicitSelection
                    ? isSelected
                      ? 1
                      : 0.45
                    : 1;
              return (
                <Path
                  key={point.start}
                  d={barPath(x, y, barWidth, height, 3)}
                  fill={value > 0 ? c.accent : c.border}
                  fillOpacity={fillOpacity}
                />
              );
            })}
            {hasExplicitSelection &&
              activePoint &&
              (() => {
                const index = visible.findIndex(
                  (p) => p.start === activePoint.start,
                );
                if (index < 0) return null;
                const value = activePoint.value ?? 0;
                const span = Math.max(1e-9, domainMax - domainMin);
                const ratio =
                  value > 0 && domainMax > 0
                    ? Math.max(0, Math.min(1, (value - domainMin) / span))
                    : 0;
                const height = value > 0 ? Math.max(6, ratio * plotHeight) : 2;
                const cx = padX + index * slotWidth + slotWidth / 2;
                const cy = Math.max(6, baseY - height - 6);
                return <Circle cx={cx} cy={cy} r={3.5} fill={c.accent} />;
              })()}
          </Svg>
          <View style={styles.barsOverlay}>
            {visible.map((point) => {
              const label = `${fullDate(point.start)} – ${fullDate(point.end)}${colon} ${format(point.value)}`;
              const selected = activePoint?.start === point.start;
              return (
                <Pressable
                  key={point.start}
                  testID={`weekly-chart-bar-${point.start}`}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected }}
                  onPress={() =>
                    setSelectedStart((current) =>
                      current === point.start ? null : point.start,
                    )
                  }
                  style={styles.barHit}
                />
              );
            })}
          </View>
        </View>
        <View style={styles.ticksRow}>
          {visible.map((point, index) => {
            const label = `${fullDate(point.start)} – ${fullDate(point.end)}${colon} ${format(point.value)}`;
            const isSelected =
              hasExplicitSelection && activePoint?.start === point.start;
            const showTick =
              visible.length <= 4 ||
              index === 0 ||
              index === visible.length - 1 ||
              index === Math.floor(visible.length / 2);
            return (
              <View
                key={point.start}
                accessible
                accessibilityLabel={label}
                style={styles.tickCell}
              >
                <AppText
                  numberOfLines={1}
                  style={{
                    fontSize: 10,
                    color: isSelected ? c.accent : c.muted,
                    fontWeight: isSelected ? '700' : '400',
                    fontFamily: fontFace(isSelected ? '700' : '400', true),
                    textAlign: 'center',
                  }}
                >
                  {showTick ? shortDate(point.start) : ''}
                </AppText>
              </View>
            );
          })}
        </View>
        {activePoint && (
          <View
            testID="weekly-chart-selected"
            style={[
              styles.selectedBox,
              {
                backgroundColor: hasExplicitSelection
                  ? c.surface
                  : 'transparent',
                borderColor: hasExplicitSelection ? c.accent : 'transparent',
              },
            ]}
          >
            <AppText
              numberOfLines={1}
              style={{
                fontSize: 12,
                color: c.text,
                fontFamily: fontFace('500', true),
              }}
            >
              {`${shortDate(activePoint.start)} – ${shortDate(activePoint.end)}${colon} ${format(activePoint.value)}`}
            </AppText>
          </View>
        )}
      </View>
      <Row>
        <Button
          title={t('statsOlderWeeks')}
          secondary
          disabled={end <= size}
          onPress={() => {
            setSelectedStart(null);
            setOffset(safeOffset + 1);
          }}
        />
        <Button
          title={t('statsNewerWeeks')}
          secondary
          disabled={safeOffset === 0}
          onPress={() => {
            setSelectedStart(null);
            setOffset(safeOffset - 1);
          }}
        />
      </Row>
    </>
  );
});

export function WeeklyChart(props: WeeklyChartProps) {
  return <WeeklyChartContent {...props} />;
}

const styles = StyleSheet.create({
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  subtitleGrow: {
    flex: 1,
    minWidth: 0,
  },
  scalePill: {
    minHeight: 32,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chartBox: {
    borderRadius: 14,
    padding: 12,
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
  axisHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  svgStage: {
    position: 'relative',
  },
  barsOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  barHit: {
    flex: 1,
    minHeight: 44,
  },
  ticksRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tickCell: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
  selectedBox: {
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
});
