import { MuscleMap } from './MuscleMap';
import { useMemo, useState } from 'react';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import type { MessageKey } from '../../i18n/messages';
import { displayDay } from '../history/dates';
import { fromKg } from '../training/calculations';
import { muscles, matchesTaxonomy, taxonomyLabel } from '../training/taxonomy';
import type { StatisticsSource } from './model';
import {
  buildMuscleStatistics,
  musclePeriods,
  type MusclePeriod,
  type MuscleRole,
} from './muscles';
import { useStatisticsClock } from './useStatisticsClock';

const roles: Record<MuscleRole, MessageKey> = {
  primary: 'musclePrimary',
  secondary: 'muscleSecondary',
  combined: 'muscleCombined',
};
export function MuscleStatistics({
  data,
  refresh,
}: {
  data: StatisticsSource;
  refresh(): void;
}) {
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale),
    unit = usePreferences((s) => s.weightUnit);
  const { now, update } = useStatisticsClock();
  const [period, setPeriod] = useState<MusclePeriod>('7D');
  const [role, setRole] = useState<MuscleRole>('primary');
  const [search, setSearch] = useState(''),
    [page, setPage] = useState(0);
  const result = useMemo(
    () => buildMuscleStatistics(data, period, now),
    [data, period, now],
  );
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
      <Label large>{t('muscleStatistics')}</Label>
      <Row>
        {musclePeriods.map((p) => (
          <Button
            key={p}
            title={p}
            selected={period === p}
            secondary={period !== p}
            onPress={() => {
              setPeriod(p);
              setPage(0);
            }}
          />
        ))}
      </Row>
      <Label>{`${displayDay(result.range.start, locale)} – ${displayDay(result.range.end, locale)}`}</Label>
      <Button
        title={t('statsRefresh')}
        secondary
        onPress={() => {
          update();
          refresh();
        }}
      />
      <Label muted>{t('muscleRules')}</Label>
      <Label muted>{t('muscleSecondaryRules')}</Label>
      <Label muted>{t('muscleDefinitionRules')}</Label>
      <Label>{`${t('muscleWorkingSets')} : ${number(result.workingSets)}`}</Label>
      <Row>
        {(Object.keys(roles) as MuscleRole[]).map((key) => (
          <Button
            key={key}
            title={t(roles[key])}
            selected={role === key}
            secondary={role !== key}
            onPress={() => {
              setRole(key);
              setPage(0);
            }}
          />
        ))}
      </Row>
      <MuscleMap
        rows={result.rows}
        role={role}
        locale={locale}
        onSelect={(id) => {
          setSearch(taxonomyLabel(muscles, id, locale));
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
            <Label>{`${t('muscleSets')} : ${number(value.sets)}`}</Label>
            <Label>{`${t('muscleVolume')} : ${value.volumeKg === null ? '—' : `${number(fromKg(value.volumeKg, unit))} ${unit}·rep`}`}</Label>
            <Label
              muted
            >{`${t('muscleVolumeCoverage')} : ${value.weightedSets}/${value.sets}`}</Label>
            <Label>{`${t('muscleFrequency')} : ${number(value.frequency)}`}</Label>
          </Card>
        );
      })}
      <Label>{`${currentPage + 1} / ${pages}`}</Label>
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
