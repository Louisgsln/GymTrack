import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon, IconButton } from '../../components/Icon';
import { tProgress } from '../../i18n/progress';
import { radius } from '../../theme/radius';
import { panel } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import type { MeasurementEntry, WeightEntry } from '../../types/healthProgress';
import { shiftDiaryDate } from '../nutrition/diaryOperations';
import { measurementForDisplay, weightForDisplay } from './body';

interface Props {
  locale: 'fr' | 'en';
  referenceDate: string;
  weightUnit: 'kg' | 'lb';
  measurementSystem?: 'metric' | 'imperial';
  kind: 'weight' | 'measurement';
  entries: readonly (WeightEntry | MeasurementEntry)[];
  onDelete?: (id: string) => Promise<void> | void;
}

export function BodyEntryHistory({
  locale,
  referenceDate,
  weightUnit,
  measurementSystem,
  kind,
  entries,
  onDelete,
}: Props) {
  const c = useTheme();
  const weight = kind === 'weight';
  const pageSize = weight ? 30 : 5;
  const [limit, setLimit] = useState(pageSize);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const deleting = useRef(false);
  const { number, shortDate, fullDate } = useMemo(() => {
    const options = {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    } as const;
    return {
      number: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
        .format,
      shortDate: new Intl.DateTimeFormat(locale, options).format,
      fullDate: new Intl.DateTimeFormat(locale, { ...options, year: 'numeric' })
        .format,
    };
  }, [locale]);

  if (!entries.length) return null;
  const visible = entries.slice(0, limit);
  const yesterday = shiftDiaryDate(referenceDate, -1);
  const dateLabel = (day: string) => {
    if (day === referenceDate)
      return tProgress(locale, 'progress.common.today');
    if (day === yesterday)
      return tProgress(locale, 'progress.common.yesterday');
    const format =
      day.slice(0, 4) === referenceDate.slice(0, 4) ? shortDate : fullDate;
    return format(Date.parse(day));
  };
  const ask = (id: string | null) => {
    setFailed(false);
    setPendingId(id);
  };
  const remove = async (id: string) => {
    if (!onDelete || deleting.current) return;
    deleting.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await onDelete(id);
      setPendingId(null);
    } catch {
      setFailed(true);
    } finally {
      deleting.current = false;
      setBusy(false);
    }
  };
  const older = tProgress(
    locale,
    weight ? 'progress.body.olderWeights' : 'progress.body.olderMeasurements',
  );
  return (
    <View style={weight ? [s.card, panel(c)] : s.embedded}>
      <View style={s.heading}>
        <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>
          {locale === 'fr' ? 'Historique' : 'History'}
        </Text>
        <Text style={[s.count, { color: c.muted, backgroundColor: c.soft }]}>
          {number(entries.length)}
        </Text>
      </View>
      {visible.map((entry, index) => {
        const { id, diaryDate } = entry;
        const isWeight = 'weightKg' in entry;
        const { value, unitLabel } = isWeight
          ? {
              value: weightForDisplay(entry.weightKg, weightUnit),
              unitLabel: weightUnit,
            }
          : measurementForDisplay(
              entry.valueCanonical,
              entry.unit,
              measurementSystem,
            );
        const fat = isWeight ? entry.bodyFatPercent : undefined;
        const note = entry.note?.trim();
        const confirming = onDelete && pendingId === id;
        return (
          <View
            key={id}
            style={index > 0 && [s.divider, { borderColor: c.border }]}
          >
            <View style={s.row}>
              <View style={s.copy}>
                <Text style={[s.date, { color: c.text }]}>
                  {dateLabel(diaryDate)}
                </Text>
                {fat !== undefined && (
                  <Text style={[s.detail, { color: c.muted }]}>
                    {locale === 'fr'
                      ? `Masse grasse ${number(fat)} %`
                      : `Body fat ${number(fat)}%`}
                  </Text>
                )}
              </View>
              <Text style={[s.value, { color: c.text }]}>
                {number(value)}{' '}
                <Text style={[s.unit, { color: c.muted }]}>{unitLabel}</Text>
              </Text>
              {onDelete && (
                <View style={s.remove}>
                  {!confirming && (
                    <IconButton
                      name="trash"
                      color={c.muted}
                      size={17}
                      label={tProgress(
                        locale,
                        weight
                          ? 'progress.body.deleteWeightLabel'
                          : 'progress.body.deleteMeasurementLabel',
                        { date: diaryDate },
                      )}
                      disabled={busy}
                      onPress={() => ask(id)}
                    />
                  )}
                </View>
              )}
            </View>
            {!!note && (
              <Text
                style={[s.detail, s.note, { color: c.muted }]}
                numberOfLines={3}
              >
                {note}
              </Text>
            )}
            {confirming && (
              <View style={s.confirmation}>
                <Text
                  accessibilityRole="alert"
                  style={[s.prompt, { color: c.text }]}
                >
                  {tProgress(
                    locale,
                    weight
                      ? 'progress.body.deleteWeightConfirmPrompt'
                      : 'progress.body.deleteMeasurementConfirmPrompt',
                    { date: fullDate(Date.parse(diaryDate)) },
                  )}
                </Text>
                {failed && (
                  <Text
                    accessibilityRole="alert"
                    style={[s.detail, { color: c.danger }]}
                  >
                    {tProgress(locale, 'progress.body.saveError')}
                  </Text>
                )}
                <View style={s.actions}>
                  {(['cancel', 'confirm'] as const).map((action) => {
                    const confirm = action === 'confirm';
                    const label = tProgress(
                      locale,
                      `progress.common.${action}`,
                    );
                    return (
                      <Pressable
                        key={action}
                        testID={`${action}-delete-${kind}-${id}`}
                        accessibilityRole="button"
                        accessibilityLabel={label}
                        accessibilityState={{ disabled: busy }}
                        disabled={busy}
                        onPress={() => (confirm ? remove(id) : ask(null))}
                        style={({ pressed }) => [
                          s.button,
                          {
                            backgroundColor: confirm ? c.dangerFill : c.raised,
                            opacity: busy || pressed ? 0.65 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            s.actionText,
                            { color: confirm ? c.onPrimary : c.text },
                          ]}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
          </View>
        );
      })}
      {visible.length < entries.length && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={older}
          onPress={() => setLimit((count) => count + pageSize)}
          style={({ pressed }) => [
            s.more,
            { borderColor: c.border, opacity: pressed ? 0.65 : 1 },
          ]}
        >
          <Text style={[s.actionText, { color: c.accent }]}>{older}</Text>
          <Icon name="chevron-down" color={c.accent} size={16} />
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: 16 },
  embedded: { paddingTop: 10, paddingBottom: 6 },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: 6,
  },
  title: {
    fontSize: 19,
    letterSpacing: -0.55,
    fontWeight: '700',
    flexShrink: 1,
  },
  count: {
    fontSize: 13,
    fontWeight: '700',
    minWidth: 24,
    lineHeight: 24,
    textAlign: 'center',
    paddingHorizontal: 6,
    borderRadius: radius.sm,
    overflow: 'hidden',
    includeFontPadding: false,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50 },
  copy: { flex: 1, minWidth: 0, gap: 2, paddingVertical: 6 },
  date: { fontSize: 15, fontWeight: '600', letterSpacing: -0.18 },
  value: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.4,
    textAlign: 'right',
    maxWidth: '47%',
  },
  unit: { fontSize: 14, fontWeight: '500', letterSpacing: 0 },
  detail: { fontSize: 13, lineHeight: 18 },
  note: { marginTop: -4, marginBottom: 10 },
  remove: { width: 44, marginRight: -11 },
  confirmation: { gap: 10, paddingBottom: 12 },
  prompt: { fontSize: 15, fontWeight: '500', lineHeight: 21 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  button: {
    minHeight: 44,
    flexGrow: 1,
    flexBasis: 105,
    borderRadius: radius.md,
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  actionText: {
    flexShrink: 1,
    fontSize: 14,
    textAlign: 'center',
    fontWeight: '700',
  },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
