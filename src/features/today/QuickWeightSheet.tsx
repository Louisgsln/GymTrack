import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import { Button } from '../../components/ui';
import { tProgress } from '../../i18n/progress';
import { tToday } from '../../i18n/today';
import { fontFace } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { weightEntrySchema } from '../../types/healthProgress';
import { MonthCalendar } from '../history/HistoryCalendar';
import { displayDay } from '../history/dates';
import { shiftDiaryDate } from '../nutrition/diaryOperations';
import { lbToKg, weightForDisplay } from '../progress/body';

interface Props {
  locale: 'fr' | 'en';
  unit: 'kg' | 'lb';
  diaryDate: string;
  lastWeight?: string;
  onSave: (weightKg: number, weighInDate: string) => Promise<void>;
  onClose: () => void;
}

export function QuickWeightSheet({
  locale,
  unit,
  diaryDate,
  lastWeight,
  onSave,
  onClose,
}: Props) {
  const c = useTheme();
  const [weighInDate, setWeighInDate] = useState(diaryDate);
  const [calendarMonth, setCalendarMonth] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const raw = value.trim();
  const parsed = /^\d+(?:[.,]\d+)?$/.test(raw)
    ? Number(raw.replace(',', '.'))
    : NaN;
  const kg = Number.isFinite(parsed) && unit === 'lb' ? lbToKg(parsed) : parsed;
  const valid = weightEntrySchema.shape.weightKg.safeParse(kg).success;
  const yesterday = shiftDiaryDate(diaryDate, -1);
  const customDate = weighInDate !== diaryDate && weighInDate !== yesterday;
  const chooseDate = (date: string) => {
    if (pending.current || date > diaryDate) return;
    setWeighInDate(date);
    setCalendarMonth(null);
    setFailed(false);
  };
  const dateOptions = [
    {
      id: 'today',
      date: diaryDate,
      label: tProgress(locale, 'progress.common.today'),
    },
    {
      id: 'yesterday',
      date: yesterday,
      label: tProgress(locale, 'progress.common.yesterday'),
    },
    {
      id: 'calendar',
      date: null,
      label: customDate
        ? displayDay(weighInDate, locale, {
            day: 'numeric',
            month: 'short',
            ...(weighInDate.slice(0, 4) !== diaryDate.slice(0, 4)
              ? { year: 'numeric' }
              : {}),
          })
        : tToday(locale, 'today.progress.dateButton'),
    },
  ];
  const invalid = raw && !valid && !/^\d+[.,]$/.test(raw);
  const error = failed
    ? tProgress(locale, 'progress.body.saveError')
    : invalid
      ? tToday(locale, 'today.progress.invalid', {
          min: (Math.ceil(weightForDisplay(10, unit) * 10) / 10).toLocaleString(
            locale,
          ),
          max: (
            Math.floor(weightForDisplay(500, unit) * 10) / 10
          ).toLocaleString(locale),
          unit,
        })
      : undefined;

  const submit = async () => {
    if (!valid || pending.current || calendarMonth || weighInDate > diaryDate)
      return;
    pending.current = true;
    setSaving(true);
    setFailed(false);
    try {
      await onSave(kg, weighInDate);
      onClose();
    } catch {
      pending.current = false;
      setSaving(false);
      setFailed(true);
    }
  };

  return (
    <Sheet
      visible
      keyboardAware
      title={tToday(locale, 'today.progress.add')}
      onClose={() => {
        if (!pending.current) onClose();
      }}
    >
      <View style={[s.dates, { backgroundColor: c.background }]}>
        {dateOptions.map(({ id, date, label }) => {
          const calendar = date === null;
          const selected = calendarMonth
            ? calendar
            : calendar
              ? customDate
              : weighInDate === date;
          const color = selected ? c.accent : c.muted;
          return (
            <Pressable
              key={id}
              testID={`weight-date-${id}`}
              accessibilityRole="button"
              accessibilityLabel={
                calendar ? tToday(locale, 'today.progress.chooseDate') : label
              }
              accessibilityValue={
                calendar && customDate ? { text: label } : undefined
              }
              accessibilityState={{
                selected,
                disabled: saving,
                ...(calendar ? { expanded: !!calendarMonth } : {}),
              }}
              disabled={saving}
              onPress={() =>
                date !== null
                  ? chooseDate(date)
                  : setCalendarMonth(calendarMonth ? null : weighInDate)
              }
              style={({ pressed }) => [
                s.option,
                id === 'yesterday' && s.shortOption,
                {
                  backgroundColor: selected
                    ? c.soft
                    : pressed
                      ? c.raised
                      : 'transparent',
                },
              ]}
            >
              {calendar && !customDate && (
                <Icon name="calendar-days" color={color} size={16} />
              )}
              <Text
                style={[s.day, { color }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {calendarMonth ? (
        <MonthCalendar
          locale={locale}
          month={calendarMonth}
          range={{ start: '0001-01-01', end: diaryDate }}
          selectedDay={weighInDate}
          onMonth={setCalendarMonth}
          onDay={chooseDate}
        />
      ) : (
        <>
          <View
            style={[
              s.field,
              {
                backgroundColor: c.background,
                borderColor: error ? c.danger : c.accent,
              },
            ]}
          >
            <TextInput
              accessibilityLabel={tProgress(
                locale,
                'progress.body.weightInput',
                {
                  unit,
                },
              )}
              autoFocus
              editable={!saving}
              keyboardType="decimal-pad"
              placeholder={lastWeight ?? '—'}
              placeholderTextColor={c.muted}
              selectionColor={c.accent}
              style={[s.input, { color: c.text }]}
              value={value}
              onChangeText={(text) => {
                setValue(text);
                setFailed(false);
              }}
              onSubmitEditing={submit}
            />
            <Text pointerEvents="none" style={[s.unit, { color: c.muted }]}>
              {unit}
            </Text>
          </View>
          {error && (
            <Text
              accessibilityRole="alert"
              style={{ color: c.danger, fontSize: 14 }}
            >
              {error}
            </Text>
          )}
          <Button
            title={tToday(locale, 'today.progress.save')}
            disabled={!valid || saving}
            onPress={submit}
          />
        </>
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  dates: { flexDirection: 'row', borderRadius: 16, padding: 4, gap: 2 },
  option: {
    flex: 1,
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    paddingHorizontal: 4,
    gap: 5,
  },
  shortOption: { flex: 0.66 },
  day: { flexShrink: 1, fontSize: 14, fontWeight: '700' },
  field: { borderRadius: 18, borderWidth: 1, justifyContent: 'center' },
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
