import { MuscleMap } from './MuscleMap';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import type { MessageKey } from '../../i18n/messages';
import { useTheme } from '../../theme/useTheme';
import { displayDay } from '../history/dates';
import { fromKg } from '../training/calculations';
import {
  muscles,
  matchesTaxonomy,
  taxonomyLabel,
  taxonomyValue,
} from '../training/taxonomy';
import type { StatisticsSource } from './model';
import {
  buildMuscleStatistics,
  musclePeriods,
  secondaryWeights,
  type MusclePeriod,
  type MuscleRole,
  type SecondaryWeight,
} from './muscles';
import { resolveStatisticsNow, useStatisticsClock } from './useStatisticsClock';

const roles: Record<MuscleRole, MessageKey> = {
  primary: 'musclePrimary',
  secondary: 'muscleSecondary',
  combined: 'muscleCombined',
};
export function MuscleStatistics({
  data,
  refresh,
  isFocused = true,
}: {
  data: StatisticsSource;
  refresh(): void;
  isFocused?: boolean;
}) {
  const t = useTranslation();
  const c = useTheme();
  const locale = usePreferences((s) => s.locale),
    unit = usePreferences((s) => s.weightUnit);
  const colon = locale === 'fr' ? '\u202f:' : ':';
  const { now, update } = useStatisticsClock(isFocused);
  const effectiveNow = useMemo(
    () => resolveStatisticsNow(now, data.history),
    [now, data.history],
  );
  const [period, setPeriod] = useState<MusclePeriod>('7D');
  const [role, setRole] = useState<MuscleRole>('primary');
  const [secondaryWeight, setSecondaryWeight] = useState<SecondaryWeight>(0.5);
  const [search, setSearch] = useState(''),
    [page, setPage] = useState(0);
  const result = useMemo(
    () =>
      buildMuscleStatistics(data, period, effectiveNow, { secondaryWeight }),
    [data, period, effectiveNow, secondaryWeight],
  );
  const selectedMuscle = useMemo(() => {
    const normalized = taxonomyValue(muscles, search);
    return muscles.some((entry) => entry.id === normalized) ? normalized : null;
  }, [search]);
  const rows = result.rows
    .filter(
      (r) => r[role].sets > 0 && matchesTaxonomy(muscles, r.muscle, search),
    )
    .sort(
      (a, b) =>
        b[role].sets - a[role].sets || a.muscle.localeCompare(b.muscle, locale),
    );
  const pages = Math.max(1, Math.ceil(rows.length / 12));
  const currentPage = Math.min(page, pages - 1);
  const number = (v: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(v);
  return (
    <>
      <View style={[styles.segmented, { backgroundColor: c.soft }]}>
        {musclePeriods.map((p) => {
          const active = period === p;
          return (
            <Pressable
              key={p}
              accessibilityRole="button"
              accessibilityLabel={p}
              accessibilityState={{ selected: active }}
              onPress={() => {
                setPeriod(p);
                setPage(0);
              }}
              style={({ pressed }) => [
                styles.segment,
                {
                  backgroundColor: active ? c.accent : 'transparent',
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <AppText
                style={{
                  color: active ? c.accentText : c.text,
                  fontSize: 13,
                  fontWeight: '600',
                  textAlign: 'center',
                }}
              >
                {p}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.rangeRow}>
        <View style={styles.grow}>
          <Label>{`${displayDay(result.range.start, locale)} – ${displayDay(result.range.end, locale)}`}</Label>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('statsRefresh')}
          onPress={() => {
            update();
            refresh();
          }}
          style={({ pressed }) => [
            styles.pill,
            {
              backgroundColor: c.soft,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <AppText style={{ color: c.accent, fontSize: 13, fontWeight: '600' }}>
            {t('statsRefresh')}
          </AppText>
        </Pressable>
      </View>
      <View style={[styles.summaryBox, { backgroundColor: c.soft }]}>
        <Label>{`${t('muscleWorkingSets')}${colon} ${number(result.workingSets)}`}</Label>
        <Label muted>{t('muscleRules')}</Label>
        <Label muted>{t('muscleSecondaryRules')}</Label>
        {role === 'combined' && secondaryWeight === 0.5 && (
          <Label muted>{t('muscleWeightHalfHint')}</Label>
        )}
        <Label muted>{t('muscleDefinitionRules')}</Label>
      </View>
      <Row>
        {(Object.keys(roles) as MuscleRole[]).map((key) => {
          const active = role === key;
          const title = t(roles[key]);
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={title}
              accessibilityState={{ selected: active }}
              onPress={() => {
                setRole(key);
                setPage(0);
              }}
              style={({ pressed }) => [
                styles.pill,
                {
                  backgroundColor: active ? c.accent : c.soft,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <AppText
                style={{
                  color: active ? c.accentText : c.text,
                  fontSize: 13,
                  fontWeight: '600',
                }}
              >
                {title}
              </AppText>
            </Pressable>
          );
        })}
      </Row>
      {role === 'combined' && (
        <View
          testID="muscle-secondary-weight-row"
          style={[styles.weightRow, { backgroundColor: c.soft }]}
        >
          <View style={styles.grow}>
            <Label muted>{t('muscleSecondaryWeight')}</Label>
          </View>
          <View style={styles.weightButtons}>
            {secondaryWeights.map((w) => {
              const active = secondaryWeight === w;
              const label =
                w === 0.5 ? t('muscleWeightHalf') : t('muscleWeightFull');
              return (
                <Pressable
                  key={w}
                  testID={`muscle-weight-${w}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('muscleSecondaryWeight')} ${label}`}
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    setSecondaryWeight(w);
                    setPage(0);
                  }}
                  style={({ pressed }) => [
                    styles.weightPill,
                    {
                      backgroundColor: active ? c.accent : c.surface,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}
                >
                  <AppText
                    style={{
                      color: active ? c.accentText : c.text,
                      fontSize: 13,
                      fontWeight: '700',
                    }}
                  >
                    {label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      <MuscleMap
        rows={result.rows}
        role={role}
        locale={locale}
        selectedMuscle={selectedMuscle}
        onSelect={(id) => {
          setSearch(id ? taxonomyLabel(muscles, id, locale) : '');
          setPage(0);
        }}
        onClear={() => {
          setSearch('');
          setPage(0);
        }}
      />
      <Field
        label={t('muscleSearch')}
        value={search}
        onChangeText={(value) => {
          setSearch(value);
          setPage(0);
        }}
      />
      {rows.length === 0 && <Label>{t('muscleEmpty')}</Label>}
      {rows.slice(currentPage * 12, (currentPage + 1) * 12).map((row) => {
        const value = row[role];
        return (
          <Card key={row.muscle}>
            <Label large>{taxonomyLabel(muscles, row.muscle, locale)}</Label>
            <Label>{`${t('muscleSets')}${colon} ${number(value.sets)}`}</Label>
            <Label>{`${t('muscleVolume')}${colon} ${value.volumeKg === null ? '—' : `${number(fromKg(value.volumeKg, unit))} ${unit}·rep`}`}</Label>
            <Label
              muted
            >{`${t('muscleVolumeCoverage')}${colon} ${number(value.weightedSets)}/${number(value.sets)}`}</Label>
            <Label>{`${t('muscleFrequency')}${colon} ${number(value.frequency)}`}</Label>
          </Card>
        );
      })}
      <Label muted>{`${currentPage + 1} / ${pages}`}</Label>
      <Row>
        <Button
          title={t('musclePrevious')}
          secondary
          disabled={currentPage === 0}
          onPress={() => setPage(currentPage - 1)}
        />
        <Button
          title={t('muscleNext')}
          secondary
          disabled={currentPage + 1 >= pages}
          onPress={() => setPage(currentPage + 1)}
        />
      </Row>
    </>
  );
}
const styles = StyleSheet.create({
  segmented: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  rangeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  grow: { flex: 1, minWidth: 0 },
  pill: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  summaryBox: {
    borderRadius: 14,
    padding: 12,
    gap: 6,
  },
  weightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 10,
  },
  weightButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  weightPill: {
    minHeight: 44,
    minWidth: 52,
    paddingHorizontal: 12,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
