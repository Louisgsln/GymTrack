import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { Button, Label, Row } from '../../components/ui';
import { useTheme } from '../../theme/useTheme';
import { fontFace } from '../../theme/typography';
import { useTranslation } from '../../i18n/useTranslation';
import { displayDay } from '../history/dates';
import { usePreferences } from '../../store/preferences';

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

export function WeeklyChart({
  title,
  points,
  format,
}: {
  title: string;
  points: { start: string; end: string; value: number | null }[];
  format(value: number | null): string;
}) {
  const t = useTranslation();
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const colon = locale === 'fr' ? '\u202f:' : ':';
  const [offset, setOffset] = useState(0);
  const size = 12;
  const safeOffset = Math.min(
    offset,
    Math.max(0, Math.ceil(points.length / size) - 1),
  );
  const end = Math.max(0, points.length - safeOffset * size);
  const visible = points.slice(Math.max(0, end - size), end);
  const max = points.reduce((m, p) => Math.max(m, p.value ?? 0), 0);
  const hasAnyMetric = points.some((p) => p.value !== null);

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
  const topY = 12;
  const baseY = 104;
  const plotWidth = chartWidth - padX * 2;
  const plotHeight = baseY - topY;
  const slotWidth = plotWidth / Math.max(1, visible.length);
  const barWidth = Math.min(20, Math.max(8, slotWidth * 0.62));

  const latestPoint = visible[visible.length - 1];
  const firstPoint = visible[0];
  const spanLabel =
    firstPoint && latestPoint
      ? `${shortDate(firstPoint.start)} – ${shortDate(latestPoint.end)}`
      : '';
  const svgSummary = hasAnyMetric
    ? `${title} · ${spanLabel} · 0 → ${format(max)}`
    : `${title} · ${t('statsNoMetric')}`;

  return (
    <>
      <Label large>{title}</Label>
      <Label muted>
        {hasAnyMetric
          ? `${t('statsWeeklyChart')} · 0 → ${format(max)}`
          : t('statsNoMetric')}
      </Label>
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
              numberOfLines={1}
              style={{
                fontSize: 11,
                fontWeight: '600',
                color: c.text,
                fontFamily: fontFace('600', true),
              }}
            >
              {format(max)}
            </AppText>
          </View>
        )}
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
            const ratio = max > 0 ? Math.min(1, value / max) : 0;
            const height = value > 0 ? Math.max(4, ratio * plotHeight) : 2;
            const x = padX + index * slotWidth + (slotWidth - barWidth) / 2;
            const y = baseY - height;
            return (
              <Path
                key={point.start}
                d={barPath(x, y, barWidth, height, 3)}
                fill={value > 0 ? c.accent : c.border}
                fillOpacity={value > 0 ? 1 : 0.6}
              />
            );
          })}
        </Svg>
        <View style={styles.ticksRow}>
          {visible.map((point, index) => {
            const label = `${fullDate(point.start)} – ${fullDate(point.end)}${colon} ${format(point.value)}`;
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
                    color: c.muted,
                    fontFamily: fontFace('400', true),
                    textAlign: 'center',
                  }}
                >
                  {showTick ? shortDate(point.start) : ''}
                </AppText>
              </View>
            );
          })}
        </View>
        {latestPoint && (
          <AppText
            numberOfLines={1}
            style={{
              fontSize: 12,
              color: c.text,
              fontFamily: fontFace('500', true),
            }}
          >
            {`${shortDate(latestPoint.start)} – ${shortDate(latestPoint.end)}${colon} ${format(latestPoint.value)}`}
          </AppText>
        )}
      </View>
      <Row>
        <Button
          title={t('statsOlderWeeks')}
          secondary
          disabled={end <= size}
          onPress={() => setOffset(safeOffset + 1)}
        />
        <Button
          title={t('statsNewerWeeks')}
          secondary
          disabled={safeOffset === 0}
          onPress={() => setOffset(safeOffset - 1)}
        />
      </Row>
    </>
  );
}

const styles = StyleSheet.create({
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
  ticksRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tickCell: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
});
