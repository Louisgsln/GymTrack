import { useState } from 'react';
import { View } from 'react-native';
import { Button, Label, Row } from '../../components/ui';
import { useTheme } from '../../theme/useTheme';
import { useTranslation } from '../../i18n/useTranslation';
import { displayDay } from '../history/dates';
import { usePreferences } from '../../store/preferences';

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
  return (
    <>
      <Label large>{title}</Label>
      <Label muted>
        {points.some((p) => p.value !== null)
          ? `${t('statsWeeklyChart')} · 0 → ${format(max)}`
          : t('statsNoMetric')}
      </Label>
      {visible.map((point) => {
        const date = (day: string) =>
          displayDay(day, locale, {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          });
        const label = `${date(point.start)} – ${date(point.end)}${colon} ${format(point.value)}`;
        return (
          <View
            key={point.start}
            accessible
            accessibilityLabel={label}
            style={{ gap: 4 }}
          >
            <Label>{label}</Label>
            <View
              importantForAccessibility="no-hide-descendants"
              style={{
                height: 10,
                backgroundColor: c.soft,
                borderRadius: 999,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  height: 10,
                  borderRadius: 999,
                  width: `${max ? ((point.value ?? 0) / max) * 100 : 0}%`,
                  backgroundColor: c.accent,
                }}
              />
            </View>
          </View>
        );
      })}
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
