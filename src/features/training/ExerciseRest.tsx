import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import { useTranslation } from '../../i18n/useTranslation';
import { fontFace } from '../../theme/typography';
import { inset } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { restTime } from './RestTimerControls';

type Props = {
  itemId: string;
  exerciseName: string;
  seconds: number;
  disabled: boolean;
  grouped?: boolean;
  onSave(seconds: number): Promise<boolean>;
  onStart?(seconds: number): Promise<boolean>;
};

const presets = [0, 30, 60, 90, 120, 180];

export function ExerciseRest(props: Props) {
  const { itemId, exerciseName, seconds, grouped, disabled } = props;
  const [open, setOpen] = useState(false);
  const c = useTheme();
  const t = useTranslation();
  const label = t(grouped ? 'roundRest' : 'exerciseRest');
  return (
    <>
      <Pressable
        testID={'exercise-rest-' + itemId}
        accessibilityRole="button"
        accessibilityLabel={label + ' · ' + exerciseName}
        accessibilityValue={{
          text: seconds ? restTime(seconds) : t('restOff'),
        }}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          s.row,
          { opacity: pressed ? 0.65 : disabled ? 0.55 : 1 },
        ]}
      >
        <Icon name="timer" size={18} color={c.accent} />
        <AppText style={[s.label, { color: c.muted }]}>{label}</AppText>
        <View style={[s.chip, { backgroundColor: c.soft }]}>
          <AppText style={[s.duration, { color: c.accent }]}>
            {seconds ? restTime(seconds) : t('restOff')}
          </AppText>
          <Icon name="chevron-down" size={15} color={c.accent} />
        </View>
      </Pressable>
      {open && <RestEditor {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function RestEditor({
  seconds,
  grouped,
  disabled,
  onSave,
  onStart,
  onClose,
}: Props & { onClose(): void }) {
  const c = useTheme();
  const t = useTranslation();
  const [custom, setCustom] = useState(false);
  const [text, setText] = useState(String(seconds));
  const [failed, setFailed] = useState(false);
  const saving = useRef(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const value = custom ? Number(text) : seconds;
  const valid = !custom || (/^\d+$/.test(text) && value <= 3600);
  const submit = async (action: Props['onSave'], duration: number) => {
    if (disabled || saving.current || !valid) return;
    saving.current = true;
    try {
      if (await action(duration)) onClose();
      else setFailed(true);
    } finally {
      saving.current = false;
    }
  };
  const toggleLabel = t(custom ? 'restPresets' : 'customRest');
  return (
    <Sheet
      title={t(grouped ? 'roundRest' : 'restDuration')}
      visible
      onClose={onClose}
      closeDisabled={disabled}
      keyboardAware
    >
      {custom ? (
        <View style={s.editor}>
          <View style={[s.seconds, inset(c)]}>
            <TextInput
              ref={input}
              autoFocus
              accessibilityLabel={t('restSeconds')}
              keyboardType="number-pad"
              returnKeyType="done"
              onSubmitEditing={() => void submit(onSave, value)}
              onFocus={() => {
                if (text) input.current?.setSelection(0, text.length);
              }}
              editable={!disabled}
              value={text}
              placeholder="0"
              placeholderTextColor={c.muted}
              cursorColor={c.accent}
              selectionColor={c.accent + '40'}
              style={[s.input, { color: valid ? c.text : c.danger }]}
              onChangeText={setText}
            />
            <AppText style={[s.duration, { color: c.muted }]}>
              {t('restSecondsUnit')}
            </AppText>
          </View>
          <Pressable
            testID="exercise-rest-save"
            accessibilityRole="button"
            accessibilityLabel={t('saveRest')}
            disabled={disabled || !valid}
            style={({ pressed }) => [
              s.confirm,
              {
                backgroundColor: c.primary,
                opacity: disabled || !valid ? 0.4 : pressed ? 0.7 : 1,
              },
            ]}
            onPress={() => void submit(onSave, value)}
          >
            <Icon name="check" size={23} color={c.onPrimary} />
          </Pressable>
        </View>
      ) : (
        <View style={s.presets}>
          {presets.map((duration) => {
            const selected = duration === seconds;
            const label = duration ? restTime(duration) : t('restOff');
            return (
              <Pressable
                key={duration}
                testID={'exercise-rest-preset-' + duration}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected, disabled }}
                disabled={disabled}
                onPress={() => void submit(onSave, duration)}
                style={({ pressed }) => [
                  s.preset,
                  {
                    backgroundColor: selected ? c.primary : c.raised,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <AppText
                  style={[
                    s.duration,
                    { color: selected ? c.onPrimary : c.text },
                  ]}
                >
                  {label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      )}
      {(!valid || failed) && (
        <AppText
          accessibilityRole="alert"
          style={[s.caption, { color: c.danger }]}
        >
          {t(valid ? 'error' : 'restRange')}
        </AppText>
      )}
      <View style={s.actions}>
        <Pressable
          testID="exercise-rest-custom"
          accessibilityRole="button"
          accessibilityLabel={toggleLabel}
          disabled={disabled}
          onPress={() => {
            setFailed(false);
            setCustom(!custom);
          }}
          style={({ pressed }) => [s.link, { opacity: pressed ? 0.65 : 1 }]}
        >
          <Icon
            name={custom ? 'arrow-left' : 'pencil'}
            size={17}
            color={c.accent}
          />
          <AppText style={[s.duration, { color: c.accent }]}>
            {toggleLabel}
          </AppText>
        </Pressable>
        {onStart && valid && value > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('startRest')}
            accessibilityValue={{ text: restTime(value) }}
            disabled={disabled}
            style={({ pressed }) => [s.link, { opacity: pressed ? 0.7 : 1 }]}
            onPress={() => void submit(onStart, value)}
          >
            <Icon name="play" filled color={c.accent} size={16} />
            <AppText style={[s.duration, { color: c.accent }]}>
              {restTime(value)}
            </AppText>
          </Pressable>
        )}
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 7 },
  label: { flex: 1, fontSize: 14, fontWeight: '600', letterSpacing: -0.3 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: radius.sm,
  },
  duration: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  caption: { fontSize: 14, lineHeight: 20 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preset: {
    flexBasis: '29%',
    flexGrow: 1,
    minHeight: 46,
    padding: 7,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editor: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  confirm: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  seconds: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    gap: 9,
  },
  input: {
    minWidth: 32,
    maxWidth: '48%',
    padding: 0,
    minHeight: 48,
    fontSize: 26,
    fontFamily: fontFace(800),
    textAlign: 'center',
    letterSpacing: -0.6,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 5,
  },
  link: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
