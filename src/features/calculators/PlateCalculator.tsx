import { useRef, useState } from 'react';
import { Modal } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Field, Label, Page, Row } from '../../components/ui';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { reportError } from '../../utils/errors';
import {
  calculatePlates,
  MAX_PLATE_TYPES,
  parsePlateCount,
  parsePlateMass,
  plateConfigurationSchema,
  type PlateConfiguration,
  type PlateResult,
} from './plates';

type Unit = PlateConfiguration['unit'];
type Saved = Record<Unit, PlateConfiguration | null>;
type Draft = {
  target: string;
  bar: string;
  plates: { id: number; weight: string; count: string }[];
};
const draftOf = (value: PlateConfiguration | null): Draft => ({
  target: value ? String(value.targetWeight) : '',
  bar: value ? String(value.barWeight) : '',
  plates:
    value?.plates.map((p, id) => ({
      id,
      weight: String(p.weight),
      count: String(p.count),
    })) ?? [],
});
function configuration(draft: Draft, unit: Unit) {
  const parsed = plateConfigurationSchema.safeParse({
    unit,
    targetWeight: parsePlateMass(draft.target),
    barWeight: parsePlateMass(draft.bar),
    plates: draft.plates.map((p) => ({
      weight: parsePlateMass(p.weight),
      count: parsePlateCount(p.count),
    })),
  });
  return parsed.success ? parsed.data : null;
}
export function PlateCalculator({ onClose }: { onClose(): void }) {
  const t = useTranslation();
  const { plateCalculator } = useServices();
  const query = useQuery({
    queryKey: ['plateCalculator'],
    queryFn: () => plateCalculator.load(),
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
  });
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <Page>
        <Label large>{t('plateCalculator')}</Label>
        <Button title={t('plateClose')} onPress={onClose} />
        {query.isError && (
          <>
            <Label>{t('plateLoadError')}</Label>
            <Button
              title={t('retry')}
              onPress={() => {
                void query.refetch();
              }}
            />
          </>
        )}
        {query.isPending && <Label>{t('loading')}</Label>}
        {query.data && <Editor saved={query.data} />}
      </Page>
    </Modal>
  );
}
function Editor({ saved }: { saved: Saved }) {
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const preferredUnit = usePreferences((s) => s.weightUnit);
  const [unit, setUnit] = useState<Unit>(preferredUnit);
  const [drafts, setDrafts] = useState(() => ({
    kg: draftOf(saved.kg),
    lb: draftOf(saved.lb),
  }));
  const [result, setResult] = useState<PlateResult | null>(null);
  const [notice, setNotice] = useState<'saved' | 'error' | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false),
    nextId = useRef(MAX_PLATE_TYPES);
  const { plateCalculator } = useServices();
  const client = useQueryClient();
  const draft = drafts[unit];
  const config = configuration(draft, unit);
  const number = (v: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(v);
  const edit = (next: Draft) => {
    setDrafts({ ...drafts, [unit]: next });
    setResult(null);
    setNotice(null);
  };
  const updatePlate = (id: number, patch: Partial<Draft['plates'][number]>) =>
    edit({
      ...draft,
      plates: draft.plates.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    });
  const save = async () => {
    if (!config || busy.current) return;
    busy.current = true;
    setPending(true);
    setNotice(null);
    try {
      await plateCalculator.save(config);
      client.setQueryData<Saved>(['plateCalculator'], (old) => ({
        ...(old ?? { kg: null, lb: null }),
        [unit]: config,
      }));
      setNotice('saved');
    } catch (error) {
      reportError('plate-settings', error);
      setNotice('error');
    } finally {
      busy.current = false;
      setPending(false);
    }
  };
  return (
    <>
      <Row>
        {(['kg', 'lb'] as const).map((value) => (
          <Button
            key={value}
            title={value}
            selected={unit === value}
            secondary={unit !== value}
            disabled={pending}
            onPress={() => {
              setUnit(value);
              setResult(null);
              setNotice(null);
            }}
          />
        ))}
      </Row>
      <Label muted>{t('plateUnitsHelp')}</Label>
      <Field
        label={`${t('plateTarget')} (${unit})`}
        value={draft.target}
        editable={!pending}
        keyboardType="decimal-pad"
        onChangeText={(target) => edit({ ...draft, target })}
        maxLength={12}
      />
      <Field
        label={`${t('plateBar')} (${unit})`}
        value={draft.bar}
        editable={!pending}
        keyboardType="decimal-pad"
        onChangeText={(bar) => edit({ ...draft, bar })}
        maxLength={12}
      />
      <Label large>{t('plateInventory')}</Label>
      <Label muted>{t('plateInventoryHelp')}</Label>
      {draft.plates.map((p, i) => (
        <Card key={p.id}>
          <Field
            label={`${t('plateWeight')} ${i + 1} (${unit})`}
            value={p.weight}
            editable={!pending}
            keyboardType="decimal-pad"
            onChangeText={(weight) => updatePlate(p.id, { weight })}
            maxLength={12}
          />
          <Field
            label={`${t('plateCount')} ${i + 1}`}
            value={p.count}
            editable={!pending}
            keyboardType="number-pad"
            onChangeText={(count) => updatePlate(p.id, { count })}
            maxLength={3}
          />
          <Button
            title={`${t('plateRemove')} ${i + 1}`}
            secondary
            disabled={pending}
            onPress={() =>
              edit({
                ...draft,
                plates: draft.plates.filter((row) => row.id !== p.id),
              })
            }
          />
        </Card>
      ))}
      <Button
        title={t('plateAdd')}
        secondary
        disabled={pending || draft.plates.length >= MAX_PLATE_TYPES}
        onPress={() =>
          edit({
            ...draft,
            plates: [
              ...draft.plates,
              { id: nextId.current++, weight: '', count: '' },
            ],
          })
        }
      />
      {!config && <Label muted>{t('plateValidation')}</Label>}
      <Button
        title={t('plateCalculate')}
        disabled={!config || pending}
        onPress={() => {
          if (!config) return;
          try {
            setResult(calculatePlates(config));
            setNotice(null);
          } catch (error) {
            reportError('plate-calculation', error);
            setResult(null);
            setNotice('error');
          }
        }}
      />
      <Button
        title={t('plateSave')}
        secondary
        disabled={!config || pending}
        onPress={() => {
          void save();
        }}
      />
      <Label muted>{t('plateSaveHelp')}</Label>
      {pending && <Label>{t('saving')}</Label>}
      {notice && (
        <Label>
          {t(notice === 'saved' ? 'plateSaved' : 'plateActionError')}
        </Label>
      )}
      {result && (
        <Card>
          <Label large>
            {t(
              result.status === 'EXACT'
                ? 'plateExact'
                : result.status === 'BELOW'
                  ? 'plateBelow'
                  : 'plateBelowBar',
            )}
          </Label>
          {result.achievedWeight !== null && (
            <>
              <Label>{`${t('plateAchieved')} : ${number(result.achievedWeight)} ${unit}`}</Label>
              {result.status === 'BELOW' && (
                <Label>{`${t('plateShortfall')} : ${number(result.shortfall!)} ${unit}`}</Label>
              )}
              <Label>{`${t('plateTotalCount')} : ${result.plateCount}`}</Label>
              {(['plateLeft', 'plateRight'] as const).map((side) => (
                <Card key={side}>
                  <Label large>{t(side)}</Label>
                  {result.perSide.length ? (
                    result.perSide.map((p) => (
                      <Label
                        key={p.weight}
                      >{`${p.count} × ${number(p.weight)} ${unit}`}</Label>
                    ))
                  ) : (
                    <Label>{t('plateNoDiscs')}</Label>
                  )}
                </Card>
              ))}
            </>
          )}
        </Card>
      )}
    </>
  );
}
