import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { CircleAction } from '../../components/mobile';
import { Button, Card, Field, Label, Page, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import { usePreferences } from '../../store/preferences';
import { fontFace } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { inset } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { reportError } from '../../utils/errors';
import { fromKg, toKg } from '../training/calculations';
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
type Draft = {
  target: string;
  bar: string;
  plates: { id: number; weight: string; count: string }[];
};

export const OLYMPIC_PRESETS: Record<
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

function presetDraft(unit: Unit, initialWeightKg?: number): Draft {
  const preset = OLYMPIC_PRESETS[unit];
  const target =
    initialWeightKg !== undefined && initialWeightKg > 0
      ? String(Number(fromKg(initialWeightKg, unit).toFixed(2)))
      : preset.target;
  return {
    target,
    bar: preset.bar,
    plates: preset.plates.map((p, id) => ({
      id,
      weight: p.weight,
      count: p.count,
    })),
  };
}

function draftOf(
  value: PlateConfiguration | null,
  unit: Unit,
  initialWeightKg?: number,
): Draft {
  if (!value) return presetDraft(unit, initialWeightKg);
  const target =
    initialWeightKg !== undefined && initialWeightKg > 0
      ? String(Number(fromKg(initialWeightKg, unit).toFixed(2)))
      : String(value.targetWeight);
  return {
    target,
    bar: String(value.barWeight),
    plates: value.plates.map((p, id) => ({
      id,
      weight: String(p.weight),
      count: String(p.count),
    })),
  };
}

function buildConfig(draft: Draft, unit: Unit): PlateConfiguration | null {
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
  if (kgEq >= 24) return { height: 80, width: 13, color: c.danger };
  if (kgEq >= 19) return { height: 74, width: 12, color: c.primary };
  if (kgEq >= 14) return { height: 64, width: 11, color: c.warning };
  if (kgEq >= 9.5) return { height: 54, width: 10, color: c.success };
  if (kgEq >= 4.2) return { height: 44, width: 8, color: c.protein };
  if (kgEq >= 2) return { height: 36, width: 7, color: c.fat };
  return { height: 28, width: 6, color: c.carbs };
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
  const description =
    result.perSide.length > 0
      ? `${t('platePerSide')}: ${result.perSide.map((p) => `${p.count} × ${formatNumber(p.weight)} ${unit}`).join(', ')}`
      : t('plateBarOnly');

  return (
    <View
      testID="plate-barbell-diagram"
      accessible
      accessibilityLabel={description}
      style={[s.diagramBox, { backgroundColor: c.soft, borderColor: c.border }]}
    >
      <Svg
        testID="plate-barbell-svg"
        viewBox="0 0 320 104"
        width="100%"
        height={104}
      >
        <Path
          d={roundedRectPath(8, 49, 304, 6, 3)}
          fill={c.muted}
          fillOpacity={0.45}
        />
        <Path
          d={roundedRectPath(96, 48, 128, 8, 2)}
          fill={c.text}
          fillOpacity={0.25}
        />
        <Path d={roundedRectPath(92, 41, 6, 22, 2)} fill={c.muted} />
        <Path d={roundedRectPath(222, 41, 6, 22, 2)} fill={c.muted} />
        <G>
          {placed.map((disc, idx) => (
            <G key={`${disc.weight}-${idx}`}>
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
                strokeWidth={0.8}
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
                strokeWidth={0.8}
              />
            </G>
          ))}
        </G>
      </Svg>
      <AppText style={[s.diagramCaption, { color: c.text }]}>
        {description}
      </AppText>
    </View>
  );
}

export function PlateCalculator({
  onClose,
  initialWeightKg,
  onApplyWeightKg,
  inline = false,
}: {
  onClose(): void;
  initialWeightKg?: number;
  onApplyWeightKg?(weightKg: number): void;
  inline?: boolean;
}) {
  const t = useTranslation();
  const c = useTheme();
  const locale = usePreferences((state) => state.locale);
  const initialUnit = usePreferences((state) => state.weightUnit);
  const services = useServices();
  const [unit, setUnit] = useState<Unit>(initialUnit);
  const [drafts, setDrafts] = useState<Record<Unit, Draft>>(() => ({
    kg: presetDraft('kg', initialWeightKg),
    lb: presetDraft('lb', initialWeightKg),
  }));
  const [showInventory, setShowInventory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const nextId = useRef(100);

  useEffect(() => {
    let active = true;
    const loader = services?.training?.loadPlateCalculator;
    if (typeof loader !== 'function') return undefined;
    void loader
      .call(services.training)
      .then((loaded) => {
        if (!active) return;
        setDrafts((current) => ({
          kg: loaded.kg
            ? draftOf(loaded.kg, 'kg', initialWeightKg)
            : current.kg,
          lb: loaded.lb
            ? draftOf(loaded.lb, 'lb', initialWeightKg)
            : current.lb,
        }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialWeightKg, services]);

  const draft = drafts[unit];
  const updateDraft = (updater: (current: Draft) => Draft) => {
    setSavedNotice(false);
    setDrafts((all) => ({ ...all, [unit]: updater(all[unit]) }));
  };

  const config = useMemo(() => buildConfig(draft, unit), [draft, unit]);
  const result = useMemo(
    () => (config ? calculatePlates(config) : null),
    [config],
  );
  const formatNumber = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(value);

  const applyOlympicPreset = (presetUnit: Unit) => {
    setSavedNotice(false);
    setUnit(presetUnit);
    const preset = OLYMPIC_PRESETS[presetUnit];
    setDrafts((all) => ({
      ...all,
      [presetUnit]: {
        target:
          all[presetUnit].target.trim() !== '' &&
          parsePlateMass(all[presetUnit].target) !== null
            ? all[presetUnit].target
            : preset.target,
        bar: preset.bar,
        plates: preset.plates.map((p, id) => ({
          id: nextId.current++,
          weight: p.weight,
          count: p.count,
        })),
      },
    }));
  };

  const nudgeTarget = (delta: number) => {
    const current = parsePlateMass(draft.target) ?? 0;
    const next = Math.max(0, Math.round((current + delta) * 1000) / 1000);
    updateDraft((d) => ({ ...d, target: String(next) }));
  };

  const handleSave = async () => {
    if (!config || saving) return;
    const saver = services?.training?.savePlateCalculator;
    if (typeof saver !== 'function') {
      setSavedNotice(true);
      return;
    }
    setSaving(true);
    try {
      await saver.call(services.training, config);
      setSavedNotice(true);
    } catch (cause) {
      reportError('plate-calculator-save', cause);
    } finally {
      setSaving(false);
    }
  };

  const step = unit === 'lb' ? 5 : 2.5;
  const stepLabel =
    unit === 'lb' ? '5 lb' : locale === 'fr' ? '2,5 kg' : '2.5 kg';

  const body = (
    <View style={s.container}>
      <View style={s.header}>
        {inline && (
          <CircleAction
            icon="arrow-left"
            label={t('plateClose')}
            onPress={onClose}
          />
        )}
        <View style={s.grow}>
          <AppText
            accessibilityRole="header"
            style={[s.title, { color: c.text }]}
          >
            {t('plateCalculator')}
          </AppText>
        </View>
        {!inline && (
          <CircleAction icon="x" label={t('plateClose')} onPress={onClose} />
        )}
      </View>

      <View style={[s.segmented, inset(c)]}>
        {(['kg', 'lb'] as const).map((option) => {
          const active = unit === option;
          return (
            <Pressable
              key={option}
              testID={`plate-unit-${option}`}
              accessibilityRole="button"
              accessibilityLabel={option}
              accessibilityState={{ selected: active }}
              onPress={() => setUnit(option)}
              style={({ pressed }) => [
                s.segment,
                {
                  backgroundColor: active ? c.primary : 'transparent',
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <AppText
                style={[
                  s.segmentText,
                  { color: active ? c.onPrimary : c.muted },
                ]}
              >
                {option.toUpperCase()}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <View style={s.presetRow}>
        <Pressable
          testID="plate-preset-20kg"
          accessibilityRole="button"
          accessibilityLabel={t('platePreset20kg')}
          onPress={() => applyOlympicPreset('kg')}
          style={({ pressed }) => [
            s.presetChip,
            {
              backgroundColor:
                unit === 'kg' && draft.bar === '20' ? c.primary : c.surface,
              borderColor:
                unit === 'kg' && draft.bar === '20' ? c.primary : c.border,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <AppText
            style={[
              s.presetChipText,
              {
                color:
                  unit === 'kg' && draft.bar === '20' ? c.onPrimary : c.text,
              },
            ]}
          >
            {t('platePreset20kg')}
          </AppText>
        </Pressable>
        <Pressable
          testID="plate-preset-45lb"
          accessibilityRole="button"
          accessibilityLabel={t('platePreset45lb')}
          onPress={() => applyOlympicPreset('lb')}
          style={({ pressed }) => [
            s.presetChip,
            {
              backgroundColor:
                unit === 'lb' && draft.bar === '45' ? c.primary : c.surface,
              borderColor:
                unit === 'lb' && draft.bar === '45' ? c.primary : c.border,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <AppText
            style={[
              s.presetChipText,
              {
                color:
                  unit === 'lb' && draft.bar === '45' ? c.onPrimary : c.text,
              },
            ]}
          >
            {t('platePreset45lb')}
          </AppText>
        </Pressable>
      </View>

      <Card>
        <View style={s.inputsRow}>
          <View style={s.grow}>
            <Field
              label={`${t('plateTarget')} (${unit})`}
              value={draft.target}
              keyboardType="decimal-pad"
              maxLength={10}
              onChangeText={(target) => updateDraft((d) => ({ ...d, target }))}
            />
          </View>
          <View style={s.grow}>
            <Field
              label={`${t('plateBar')} (${unit})`}
              value={draft.bar}
              keyboardType="decimal-pad"
              maxLength={10}
              onChangeText={(bar) => updateDraft((d) => ({ ...d, bar }))}
            />
          </View>
        </View>
        <View style={s.presetRow}>
          <Pressable
            testID="plate-step-minus"
            accessibilityRole="button"
            accessibilityLabel={`${t('weightStepDecrease')} ${stepLabel}`}
            onPress={() => nudgeTarget(-step)}
            style={({ pressed }) => [
              s.stepChip,
              {
                backgroundColor: c.soft,
                borderColor: c.border,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <AppText style={[s.stepText, { color: c.text }]}>
              −{stepLabel}
            </AppText>
          </Pressable>
          <Pressable
            testID="plate-step-plus"
            accessibilityRole="button"
            accessibilityLabel={`${t('weightStepIncrease')} ${stepLabel}`}
            onPress={() => nudgeTarget(step)}
            style={({ pressed }) => [
              s.stepChip,
              {
                backgroundColor: c.soft,
                borderColor: c.border,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <AppText style={[s.stepText, { color: c.text }]}>
              +{stepLabel}
            </AppText>
          </Pressable>
        </View>
        {!config && (
          <AppText style={[s.errorText, { color: c.danger }]}>
            {t('plateValidation')}
          </AppText>
        )}
      </Card>

      {result && (
        <Card>
          {result.status === 'BELOW_BAR' ? (
            <AppText
              testID="plate-below-bar"
              style={[s.statusText, { color: c.danger }]}
            >
              {t('plateBelowBar')}
            </AppText>
          ) : (
            <>
              <View style={s.summaryRow}>
                <View style={s.grow}>
                  <AppText style={[s.caption, { color: c.muted }]}>
                    {t('plateTotalAchieved')}
                  </AppText>
                  <AppText
                    testID="plate-achieved-weight"
                    style={[s.achievedValue, { color: c.text }]}
                  >
                    {formatNumber(result.achievedWeight ?? 0)} {unit}
                  </AppText>
                </View>
                <View
                  style={[
                    s.statusBadge,
                    {
                      backgroundColor:
                        result.status === 'EXACT' ? c.soft : c.raised,
                    },
                  ]}
                >
                  <AppText
                    style={[
                      s.statusBadgeText,
                      {
                        color: result.status === 'EXACT' ? c.accent : c.warning,
                      },
                    ]}
                  >
                    {result.status === 'EXACT'
                      ? t('plateExact')
                      : `${t('plateShortfall')} −${formatNumber(result.shortfall ?? 0)} ${unit}`}
                  </AppText>
                </View>
              </View>
              <BarbellDiagram
                result={result}
                unit={unit}
                formatNumber={formatNumber}
              />
              {result.perSide.length > 0 && (
                <View style={s.chipsWrap}>
                  {result.perSide.map((entry) => {
                    const visual = plateVisual(entry.weight, unit, c);
                    return (
                      <View
                        key={entry.weight}
                        style={[
                          s.platePill,
                          {
                            backgroundColor: c.soft,
                            borderColor: visual.color,
                          },
                        ]}
                      >
                        <View
                          style={[
                            s.plateDot,
                            { backgroundColor: visual.color },
                          ]}
                        />
                        <AppText style={[s.platePillText, { color: c.text }]}>
                          {entry.count} × {formatNumber(entry.weight)} {unit}
                        </AppText>
                      </View>
                    );
                  })}
                </View>
              )}
              {onApplyWeightKg && result.achievedWeight !== null && (
                <Button
                  title={`${t('plateApplyWeight')} (${formatNumber(result.achievedWeight)} ${unit})`}
                  onPress={() => {
                    onApplyWeightKg(toKg(result.achievedWeight!, unit));
                    onClose();
                  }}
                />
              )}
            </>
          )}
        </Card>
      )}

      <Card>
        <Pressable
          testID="plate-inventory-toggle"
          accessibilityRole="button"
          accessibilityLabel={t('plateInventory')}
          accessibilityState={{ expanded: showInventory }}
          onPress={() => setShowInventory((v) => !v)}
          style={s.inventoryHeader}
        >
          <AppText style={[s.sectionTitle, { color: c.text }]}>
            {t('plateInventory')} ({draft.plates.length})
          </AppText>
          <AppText style={[s.linkText, { color: c.accent }]}>
            {showInventory ? t('close') : t('details')}
          </AppText>
        </Pressable>
        {showInventory && (
          <View style={s.inventoryBody}>
            {draft.plates.map((plate, index) => (
              <View key={plate.id} style={s.plateRow}>
                <View style={s.grow}>
                  <Field
                    label={`${t('plateWeight')} ${index + 1} (${unit})`}
                    value={plate.weight}
                    keyboardType="decimal-pad"
                    maxLength={8}
                    onChangeText={(weight) =>
                      updateDraft((d) => ({
                        ...d,
                        plates: d.plates.map((row) =>
                          row.id === plate.id ? { ...row, weight } : row,
                        ),
                      }))
                    }
                  />
                </View>
                <View style={s.countCol}>
                  <Field
                    label={`${t('plateCount')} ${index + 1}`}
                    value={plate.count}
                    keyboardType="number-pad"
                    maxLength={4}
                    onChangeText={(count) =>
                      updateDraft((d) => ({
                        ...d,
                        plates: d.plates.map((row) =>
                          row.id === plate.id ? { ...row, count } : row,
                        ),
                      }))
                    }
                  />
                </View>
                <CircleAction
                  icon="trash"
                  label={`${t('plateRemove')} ${index + 1}`}
                  onPress={() =>
                    updateDraft((d) => ({
                      ...d,
                      plates: d.plates.filter((row) => row.id !== plate.id),
                    }))
                  }
                />
              </View>
            ))}
            <Row>
              <Button
                title={t('plateAdd')}
                secondary
                disabled={draft.plates.length >= MAX_PLATE_TYPES}
                onPress={() =>
                  updateDraft((d) => ({
                    ...d,
                    plates: [
                      ...d.plates,
                      { id: nextId.current++, weight: '5', count: '2' },
                    ],
                  }))
                }
              />
              <Button
                title={saving ? t('saving') : t('plateSaveInventory')}
                disabled={!config || saving}
                onPress={() => void handleSave()}
              />
            </Row>
            {savedNotice && <Label muted>{t('plateSaved')}</Label>}
          </View>
        )}
      </Card>
    </View>
  );

  if (inline) return body;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <Page insetTop>{body}</Page>
    </Modal>
  );
}

const s = StyleSheet.create({
  container: { gap: 12 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  grow: { flex: 1, minWidth: 0 },
  title: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.7,
  },
  segmented: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '700',
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetChip: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  presetChipText: {
    fontSize: 14,
    fontWeight: '700',
  },
  inputsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  stepChip: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    fontSize: 14,
    fontWeight: '700',
    fontFamily: fontFace('700', true),
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
  statusText: {
    fontSize: 15,
    fontWeight: '700',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  caption: {
    fontSize: 12,
    fontWeight: '600',
  },
  achievedValue: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.8,
    fontFamily: fontFace('800', true),
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.md,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  diagramBox: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 6,
    alignItems: 'center',
  },
  diagramCaption: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  platePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  plateDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  platePillText: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: fontFace('700', true),
  },
  inventoryHeader: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  linkText: {
    fontSize: 14,
    fontWeight: '700',
  },
  inventoryBody: {
    gap: 10,
  },
  plateRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  countCol: {
    width: 92,
  },
});
