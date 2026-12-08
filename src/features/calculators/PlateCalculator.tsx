import { useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppText } from '../../components/AppText';
import { CircleAction } from '../../components/mobile';
import { Button, Card, Field, Label, Page, Row } from '../../components/ui';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import { fontFace } from '../../theme/typography';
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
const OLYMPIC_PRESETS: Record<
  Unit,
  { target: string; bar: string; plates: { weight: string; count: string }[] }
> = {
  kg: {
    target: '100',
    bar: '20',
    plates: [
      { weight: '25', count: '2' },
      { weight: '20', count: '4' },
      { weight: '15', count: '2' },
      { weight: '10', count: '2' },
      { weight: '5', count: '2' },
      { weight: '2.5', count: '2' },
      { weight: '1.25', count: '2' },
    ],
  },
  lb: {
    target: '135',
    bar: '45',
    plates: [
      { weight: '45', count: '4' },
      { weight: '35', count: '2' },
      { weight: '25', count: '2' },
      { weight: '10', count: '2' },
      { weight: '5', count: '2' },
      { weight: '2.5', count: '2' },
    ],
  },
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
function roundedRectPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius = 2,
): string {
  const r = Math.min(radius, width / 2, height / 2);
  const x2 = x + width;
  const y2 = y + height;
  return `M${x + r} ${y}H${x2 - r}Q${x2} ${y} ${x2} ${y + r}V${y2 - r}Q${x2} ${y2} ${x2 - r} ${y2}H${x + r}Q${x} ${y2} ${x} ${y2 - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;
}

function plateVisual(
  weight: number,
  unit: Unit,
  c: ReturnType<typeof useTheme>,
): { height: number; width: number; color: string } {
  const kgEq = unit === 'kg' ? weight : weight * 0.45359237;
  if (kgEq >= 24) return { height: 84, width: 13, color: c.danger };
  if (kgEq >= 19) return { height: 78, width: 12, color: c.accent };
  if (kgEq >= 14) return { height: 68, width: 11, color: c.warning };
  if (kgEq >= 9.5) return { height: 58, width: 10, color: c.success };
  if (kgEq >= 4.2) return { height: 48, width: 8, color: c.protein };
  if (kgEq >= 2) return { height: 38, width: 7, color: c.fat };
  return { height: 30, width: 6, color: c.carbs };
}

function BarbellDiagram({
  result,
  unit,
  formatNumber,
}: {
  result: PlateResult;
  unit: Unit;
  formatNumber: (v: number) => string;
}) {
  const t = useTranslation();
  const c = useTheme();
  if (result.achievedWeight === null) return null;
  const discs = result.perSide.flatMap((entry) =>
    Array.from({ length: entry.count }, () => ({
      weight: entry.weight,
      ...plateVisual(entry.weight, unit, c),
    })),
  );
  const gap = 2;
  const rawSpan = discs.reduce(
    (sum, disc, idx) => sum + disc.width + (idx > 0 ? gap : 0),
    0,
  );
  const maxSleeve = 82;
  const scale = rawSpan > maxSleeve ? maxSleeve / rawSpan : 1;
  const placed: {
    xRight: number;
    xLeft: number;
    y: number;
    width: number;
    height: number;
    color: string;
    weight: number;
  }[] = [];
  let cursor = 224;
  for (const disc of discs) {
    const width = Math.max(3, disc.width * scale);
    const height = disc.height;
    const y = 52 - height / 2;
    placed.push({
      xRight: cursor,
      xLeft: 320 - cursor - width,
      y,
      width,
      height,
      color: disc.color,
      weight: disc.weight,
    });
    cursor += width + gap * scale;
  }
  const perSideSummary = result.perSide.length
    ? `${t('platePerSide')}: ${result.perSide.map((p) => `${p.count} × ${formatNumber(p.weight)} ${unit}`).join(', ')}`
    : t('plateNoDiscs');
  const accessibilityLabel = `${t('plateBarbellDiagram')} · ${formatNumber(result.achievedWeight)} ${unit} (${perSideSummary})`;

  return (
    <View
      testID="plate-barbell-diagram"
      accessible
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.diagramBox,
        { backgroundColor: c.soft, borderColor: c.border },
      ]}
    >
      <Svg
        testID="plate-barbell-svg"
        viewBox="0 0 320 104"
        width="100%"
        height={104}
        accessibilityLabel={accessibilityLabel}
      >
        <Path
          d={roundedRectPath(10, 49, 300, 6, 3)}
          fill={c.muted}
          fillOpacity={0.75}
        />
        <Path
          d="M118 49V55 M126 49V55 M194 49V55 M202 49V55"
          stroke={c.surface}
          strokeWidth={1.2}
        />
        <Path d={roundedRectPath(98, 41, 7, 22, 2)} fill={c.text} />
        <Path d={roundedRectPath(215, 41, 7, 22, 2)} fill={c.text} />
        {placed.map((disc, index) => (
          <G key={`${disc.weight}-${index}`}>
            <Path
              d={roundedRectPath(
                disc.xLeft,
                disc.y,
                disc.width,
                disc.height,
                2,
              )}
              fill={disc.color}
              stroke={c.surface}
              strokeWidth={1}
            />
            <Path
              d={roundedRectPath(
                disc.xRight,
                disc.y,
                disc.width,
                disc.height,
                2,
              )}
              fill={disc.color}
              stroke={c.surface}
              strokeWidth={1}
            />
          </G>
        ))}
      </Svg>
      {result.perSide.length > 0 && (
        <View style={styles.legendRow}>
          {result.perSide.map((entry) => {
            const visual = plateVisual(entry.weight, unit, c);
            return (
              <View
                key={entry.weight}
                style={[styles.legendChip, { backgroundColor: c.surface }]}
              >
                <View
                  style={[styles.legendDot, { backgroundColor: visual.color }]}
                />
                <AppText
                  style={{
                    fontSize: 12,
                    fontWeight: '600',
                    color: c.text,
                    fontFamily: fontFace('600', true),
                  }}
                >
                  {`${formatNumber(entry.weight)} ${unit}${entry.count > 1 ? ` (×${entry.count})` : ''}`}
                </AppText>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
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
        <View style={styles.header}>
          <View style={styles.grow}>
            <Label large>{t('plateCalculator')}</Label>
          </View>
          <CircleAction icon="x" label={t('plateClose')} onPress={onClose} />
        </View>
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
  const c = useTheme();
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
  const applyPreset = (presetUnit: Unit) => {
    const preset = OLYMPIC_PRESETS[presetUnit];
    const currentTarget = drafts[presetUnit].target.trim();
    const nextDraft: Draft = {
      target: currentTarget || preset.target,
      bar: preset.bar,
      plates: preset.plates.map((p) => ({
        id: nextId.current++,
        weight: p.weight,
        count: p.count,
      })),
    };
    setUnit(presetUnit);
    setDrafts((previous) => ({ ...previous, [presetUnit]: nextDraft }));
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
      <View style={[styles.segmented, { backgroundColor: c.soft }]}>
        {(['kg', 'lb'] as const).map((value) => {
          const active = unit === value;
          return (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={value}
              accessibilityState={{ selected: active, disabled: pending }}
              disabled={pending}
              onPress={() => {
                setUnit(value);
                setResult(null);
                setNotice(null);
              }}
              style={({ pressed }) => [
                styles.segment,
                {
                  backgroundColor: active ? c.surface : 'transparent',
                  opacity: pending ? 0.45 : pressed ? 0.75 : 1,
                },
              ]}
            >
              <AppText
                style={{
                  color: active ? c.text : c.muted,
                  fontSize: 14,
                  fontWeight: '600',
                  textAlign: 'center',
                }}
              >
                {value}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <View style={[styles.presetBox, { backgroundColor: c.soft }]}>
        <Label muted>{t('platePresetsTitle')}</Label>
        <Row>
          <Button
            title={t('platePresetOlympicKg')}
            secondary
            disabled={pending}
            onPress={() => applyPreset('kg')}
          />
          <Button
            title={t('platePresetOlympicLb')}
            secondary
            disabled={pending}
            onPress={() => applyPreset('lb')}
          />
        </Row>
      </View>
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
        <View
          key={p.id}
          style={[
            styles.subBox,
            { backgroundColor: c.soft, borderColor: c.border },
          ]}
        >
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
        </View>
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
              <BarbellDiagram
                result={result}
                unit={unit}
                formatNumber={number}
              />
              <Label>{`${t('plateAchieved')} : ${number(result.achievedWeight)} ${unit}`}</Label>
              {result.status === 'BELOW' && (
                <Label>{`${t('plateShortfall')} : ${number(result.shortfall!)} ${unit}`}</Label>
              )}
              <Label>{`${t('plateTotalCount')} : ${result.plateCount}`}</Label>
              {(['plateLeft', 'plateRight'] as const).map((side) => (
                <View
                  key={side}
                  style={[
                    styles.subBox,
                    { backgroundColor: c.soft, borderColor: c.border },
                  ]}
                >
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
                </View>
              ))}
            </>
          )}
        </Card>
      )}
    </>
  );
}
const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  grow: { flex: 1, minWidth: 0 },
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
    paddingHorizontal: 12,
  },
  presetBox: {
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  subBox: {
    borderRadius: 14,
    padding: 12,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  diagramBox: {
    borderRadius: 14,
    padding: 10,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  legendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
