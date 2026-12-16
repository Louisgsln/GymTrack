import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import { Button, Field } from '../../components/ui';
import { tProgress } from '../../i18n/progress';
import { tToday } from '../../i18n/today';
import { fontFace } from '../../theme/typography';
import { radius } from '../../theme/radius';
import { inset } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import {
  measurementEntrySchema,
  measurementTypeSchema,
  measurementUnits,
  weightEntrySchema,
  type MeasurementType,
  type MeasurementUnit,
} from '../../types/healthProgress';
import {
  inchesToCm,
  lbToKg,
  measurementForDisplay,
  weightForDisplay,
} from './body';
import { BodyEntryDate } from './BodyEntryDate';
import type { BodyMetricsViewProps } from './BodyMetricsView';

type BodyEntrySheetProps = Pick<
  BodyMetricsViewProps,
  | 'locale'
  | 'weightUnit'
  | 'measurementSystem'
  | 'referenceDate'
  | 'onLogWeight'
  | 'onLogMeasurement'
  | 'onCreateMeasurementType'
> & {
  onClose(): void;
  mode: 'weight' | 'measurement' | 'custom';
  type?: MeasurementType;
  lastValue?: string;
};

export function BodyEntrySheet(props: BodyEntrySheetProps) {
  if (props.mode === 'custom') return <CustomTypeSheet {...props} />;
  if (props.mode === 'measurement') {
    if (!props.type) return null;
    return (
      <BodyValueSheet
        key={props.type.id}
        {...props}
        mode="measurement"
        type={props.type}
      />
    );
  }
  return <BodyValueSheet {...props} mode="weight" />;
}

function useEntrySave(onClose: () => void) {
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = async (action: () => Promise<void> | void) => {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setFailed(false);
    try {
      await action();
    } catch {
      pending.current = false;
      setSaving(false);
      setFailed(true);
      return;
    }
    onClose();
  };
  return {
    save,
    saving,
    failed,
    clearError: () => setFailed(false),
    close: () => {
      if (!pending.current) onClose();
    },
  };
}

function decimal(text: string) {
  const raw = text.trim();
  return /^\d+(?:[.,]\d+)?$/.test(raw) ? Number(raw.replace(',', '.')) : NaN;
}

function weightError(locale: 'fr' | 'en', unit: 'kg' | 'lb') {
  return tToday(locale, 'today.progress.invalid', {
    min: (Math.ceil(weightForDisplay(10, unit) * 10) / 10).toLocaleString(
      locale,
    ),
    max: (Math.floor(weightForDisplay(500, unit) * 10) / 10).toLocaleString(
      locale,
    ),
    unit,
  });
}

type ValueProps = Pick<
  BodyEntrySheetProps,
  'locale' | 'referenceDate' | 'lastValue' | 'onClose'
> &
  (
    | ({ mode: 'weight' | 'quick' } & Pick<
        BodyEntrySheetProps,
        'weightUnit' | 'onLogWeight'
      >)
    | ({ mode: 'measurement'; type: MeasurementType } & Pick<
        BodyEntrySheetProps,
        'measurementSystem' | 'onLogMeasurement'
      >)
  );

export function BodyValueSheet(props: ValueProps) {
  const { locale, referenceDate, lastValue, onClose } = props;
  const c = useTheme();
  const { save, saving, failed, clearError, close } = useEntrySave(onClose);
  const [diaryDate, setDiaryDate] = useState(referenceDate);
  const [value, setValue] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [fat, setFat] = useState('');
  const [note, setNote] = useState('');
  const measurement = props.mode === 'measurement';
  const unit = measurement
    ? measurementForDisplay(1, props.type.unit, props.measurementSystem)
        .unitLabel
    : props.weightUnit;
  const parsed = decimal(value);
  const canonical = !Number.isFinite(parsed)
    ? NaN
    : unit === 'lb'
      ? lbToKg(parsed)
      : unit === 'in'
        ? inchesToCm(parsed)
        : parsed;
  const bodyFatPercent = fat.trim() ? decimal(fat) : undefined;
  const validFat =
    weightEntrySchema.shape.bodyFatPercent.safeParse(bodyFatPercent).success;
  const validValue = measurement
    ? measurementEntrySchema.shape.valueCanonical.safeParse(canonical)
        .success &&
      (props.type.unit !== 'percent' || canonical <= 100)
    : weightEntrySchema.shape.weightKg.safeParse(canonical).success;
  const validDate =
    diaryDate <= referenceDate &&
    weightEntrySchema.shape.diaryDate.safeParse(diaryDate).success;
  const valid = validDate && validValue && validFat;
  const incomplete = /^\d+[.,]$/;
  let error: string | undefined;
  if (failed) error = tProgress(locale, 'progress.body.saveError');
  else if (!validDate) error = tProgress(locale, 'progress.body.invalidDate');
  else if (value.trim() && !validValue && !incomplete.test(value.trim())) {
    error = measurement
      ? tProgress(locale, 'progress.body.invalidMeasurement')
      : weightError(locale, props.weightUnit);
  } else if (!validFat && !incomplete.test(fat.trim())) {
    error =
      locale === 'fr'
        ? 'La masse grasse doit être comprise entre 1 et 75 %.'
        : 'Enter a body fat percentage between 1 and 75%.';
  }

  const submit = () => {
    if (!valid) return;
    return save(() =>
      measurement
        ? props.onLogMeasurement({
            measurementTypeId: props.type.id,
            diaryDate,
            valueCanonical: canonical,
          })
        : props.onLogWeight({
            diaryDate,
            weightKg: canonical,
            ...(bodyFatPercent !== undefined ? { bodyFatPercent } : {}),
            ...(note.trim() ? { note: note.trim() } : {}),
          }),
    );
  };
  const detailsLabel = locale === 'fr' ? 'Plus de détails' : 'More details';
  const action =
    props.mode === 'quick'
      ? tToday(locale, 'today.progress.save')
      : tProgress(
          locale,
          measurement
            ? 'progress.body.logMeasurement'
            : 'progress.body.logWeight',
        );

  return (
    <Sheet
      visible
      keyboardAware
      closeDisabled={saving}
      title={
        measurement ? props.type.label : tToday(locale, 'today.progress.add')
      }
      onClose={close}
    >
      <BodyEntryDate
        mode={measurement ? 'measurement' : 'weight'}
        locale={locale}
        referenceDate={referenceDate}
        selectedDate={diaryDate}
        saving={saving}
        onChange={(date) => {
          setDiaryDate(date);
          clearError();
        }}
      >
        <View
          style={[
            s.field,
            {
              backgroundColor: c.background,
              borderColor: error && !validValue ? c.danger : c.accent,
            },
          ]}
        >
          <TextInput
            accessibilityLabel={tProgress(
              locale,
              measurement
                ? 'progress.body.measurementValue'
                : 'progress.body.weightInput',
              { unit },
            )}
            autoFocus
            editable={!saving}
            keyboardType="decimal-pad"
            placeholder={lastValue}
            caretHidden={!!lastValue && !value}
            placeholderTextColor={c.muted}
            selectionColor={c.accent}
            style={[s.input, { color: c.text }]}
            value={value}
            onChangeText={(text) => {
              setValue(text);
              clearError();
            }}
            onSubmitEditing={submit}
          />
          <AppText pointerEvents="none" style={[s.unit, { color: c.muted }]}>
            {unit}
          </AppText>
        </View>
        {props.mode === 'weight' && (
          <>
            <Pressable
              testID="body-entry-details"
              accessibilityRole="button"
              accessibilityLabel={detailsLabel}
              accessibilityState={{ expanded, disabled: saving }}
              disabled={saving}
              onPress={() => setExpanded(!expanded)}
              style={({ pressed }) => [s.link, { opacity: pressed ? 0.6 : 1 }]}
            >
              <AppText style={[s.label, { color: c.accent }]}>
                {detailsLabel}
              </AppText>
              <View style={expanded && s.flipped}>
                <Icon name="chevron-down" size={16} color={c.accent} />
              </View>
            </Pressable>
            {expanded && (
              <>
                <Field
                  label={tProgress(locale, 'progress.body.bodyFatInput')}
                  keyboardType="decimal-pad"
                  editable={!saving}
                  value={fat}
                  onChangeText={(text) => {
                    setFat(text);
                    clearError();
                  }}
                />
                <Field
                  label={tProgress(locale, 'progress.common.noteOptional')}
                  editable={!saving}
                  maxLength={2000}
                  value={note}
                  onChangeText={(text) => {
                    setNote(text);
                    clearError();
                  }}
                />
              </>
            )}
          </>
        )}
        {error && <EntryError message={error} />}
        <Button title={action} disabled={!valid || saving} onPress={submit} />
      </BodyEntryDate>
    </Sheet>
  );
}

function EntryError({ message }: { message: string }) {
  const c = useTheme();
  return (
    <AppText
      accessibilityRole="alert"
      style={{ color: c.danger, fontSize: 14 }}
    >
      {message}
    </AppText>
  );
}

function CustomTypeSheet({
  locale,
  onClose,
  onCreateMeasurementType,
}: BodyEntrySheetProps) {
  const c = useTheme();
  const { save, saving, failed, clearError, close } = useEntrySave(onClose);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<MeasurementUnit>('cm');
  const label = name.trim();
  const valid = measurementTypeSchema.shape.label.safeParse(label).success;
  const submit = () => {
    if (valid) return save(() => onCreateMeasurementType({ label, unit }));
  };
  return (
    <Sheet
      visible
      keyboardAware
      closeDisabled={saving}
      title={tProgress(locale, 'progress.body.customTypeTitle')}
      onClose={close}
    >
      <Field
        autoFocus
        label={tProgress(locale, 'progress.body.customTypeName')}
        editable={!saving}
        maxLength={100}
        value={name}
        onChangeText={(text) => {
          setName(text);
          clearError();
        }}
        onSubmitEditing={submit}
      />
      <View style={s.unitSelector}>
        <AppText style={[s.label, { color: c.muted }]}>
          {tProgress(locale, 'progress.body.customTypeUnit')}
        </AppText>
        <View style={[s.units, inset(c)]}>
          {measurementUnits.map((option) => {
            const selected = unit === option;
            const title = tProgress(locale, `progress.body.unit.${option}`);
            return (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityLabel={title}
                accessibilityState={{ selected, disabled: saving }}
                disabled={saving}
                onPress={() => {
                  setUnit(option);
                  clearError();
                }}
                style={({ pressed }) => [
                  s.option,
                  {
                    backgroundColor: selected
                      ? c.primary
                      : pressed
                        ? c.soft
                        : 'transparent',
                  },
                ]}
              >
                <AppText
                  style={[s.label, { color: selected ? c.onPrimary : c.muted }]}
                >
                  {title}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </View>
      {failed && (
        <EntryError message={tProgress(locale, 'progress.body.saveError')} />
      )}
      <Button
        title={tProgress(locale, 'progress.body.createType')}
        disabled={!valid || saving}
        onPress={submit}
      />
    </Sheet>
  );
}

const s = StyleSheet.create({
  link: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  flipped: { transform: [{ rotate: '180deg' }] },
  label: { fontSize: 15, fontWeight: '700' },
  unitSelector: { gap: 8 },
  units: { flexDirection: 'row', padding: 4, gap: 2 },
  option: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  field: { borderRadius: radius.md, borderWidth: 1, justifyContent: 'center' },
  input: {
    fontSize: 32,
    fontFamily: fontFace('800'),
    textAlign: 'center',
    paddingHorizontal: 46,
    paddingVertical: 14,
    minHeight: 74,
  },
  unit: { position: 'absolute', right: 18, fontSize: 17, fontWeight: '700' },
});
