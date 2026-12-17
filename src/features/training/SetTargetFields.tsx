import {
  type MutableRefObject,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as RN from 'react-native';
import { Pressable, TextInput, View } from 'react-native';
import { AppText } from '../../components/AppText';
import {
  Field,
  Label,
  Row,
  Button,
  inputBorderColor,
} from '../../components/ui';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { fontFace } from '../../theme/typography';
import { useTranslation } from '../../i18n/useTranslation';
import type { MessageKey } from '../../i18n/messages';
import { usePreferences } from '../../store/preferences';
import { setTypes, type SetTargets, type Exercise } from '../../types/entities';
import { fromKg, toKg } from './calculations';
import { triggerHaptic } from '../../utils/haptics';
import {
  parseTargetInput,
  trackingFields,
  type TargetNumber,
} from './setInput';

export type SetTargetFieldsHandle = {
  /** Cancels pending debounce timers and returns any unflushed valid patch without calling onChange. */
  takePending(): Partial<SetTargets> | null;
  /** Cancels pending timers and clears local drafts (e.g. after tap-to-copy). */
  resetDrafts(): void;
};

type Draft = {
  text: string;
  value: number | null | undefined;
  editing: boolean;
  base: number | null;
};

function isDraftActive(
  draft: Draft | undefined,
  targetValue: number | null,
  saving = false,
): draft is Draft {
  if (!draft) return false;
  // A previous keystroke can reach SQLite after the next one has been typed.
  // Only release the exact input text after blur and the last pending write.
  if (draft.value === undefined || draft.editing || saving) return true;
  return targetValue === draft.base && targetValue !== draft.value;
}

const typeLabels: Record<SetTargets['type'], MessageKey> = {
  NORMAL: 'normal',
  WARMUP: 'warmup',
  DROP_SET: 'drop',
  FAILURE: 'failure',
  AMRAP: 'amrap',
  BACKOFF: 'backoff',
  MYO_REP: 'myoRep',
  CUSTOM: 'customSet',
};

export function SetGridHeader({
  trackingType,
  showPrevious,
}: {
  trackingType: Exercise['trackingType'];
  showPrevious: boolean;
}) {
  const t = useTranslation();
  const c = useTheme();
  const unit = usePreferences((s) => s.weightUnit);
  const effort = usePreferences((s) => s.effort);
  const fields = useMemo(() => {
    const list = trackingFields(trackingType);
    if (effort !== 'OFF') list.push(effort === 'RPE' ? 'rpe' : 'rir');
    return list;
  }, [trackingType, effort]);
  const shortLabels: Record<TargetNumber, string> = {
    weightKg: unit,
    reps: t('setGridReps'),
    rpe: 'RPE',
    rir: 'RIR',
    durationSeconds: t('setGridDuration'),
    distanceMeters: t('setGridDistance'),
  };
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'nowrap',
        alignItems: 'center',
        gap: 3,
        minHeight: 32,
      }}
    >
      <AppText
        style={{
          width: 36,
          textAlign: 'center',
          fontSize: 12,
          fontWeight: '600',
          color: c.muted,
          letterSpacing: -0.2,
        }}
      >
        {t('set')}
      </AppText>
      {showPrevious && (
        <AppText
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{
            width: 62,
            textAlign: 'center',
            fontSize: 12,
            fontWeight: '600',
            color: c.muted,
          }}
        >
          {t('previous')}
        </AppText>
      )}
      {fields.map((field) => (
        <AppText
          key={field}
          numberOfLines={1}
          style={{
            flex: 1,
            minWidth: 0,
            textAlign: 'center',
            fontSize: 12,
            fontWeight: '600',
            color: c.muted,
            letterSpacing: -0.2,
          }}
        >
          {shortLabels[field]}
        </AppText>
      ))}
      <AppText
        style={{
          width: 40,
          textAlign: 'center',
          fontSize: 12,
          fontWeight: '600',
          color: c.muted,
        }}
      >
        ✓
      </AppText>
    </View>
  );
}

export function SetTargetFields({
  targets,
  leadingControl,
  completed = false,
  inlineControl,
  compact = false,
  showOptions = true,
  showWeightSteps = true,
  fieldHint,
  trackingType,
  disabled,
  saving = false,
  debounceMs = 300,
  handleRef,
  onEdit,
  onChange,
  onValidity,
}: {
  targets: SetTargets;
  leadingControl?: ReactNode;
  completed?: boolean;
  inlineControl?: ReactNode;
  compact?: boolean;
  showOptions?: boolean;
  showWeightSteps?: boolean;
  fieldHint?: { field: TargetNumber; text: string };
  trackingType: Exercise['trackingType'];
  disabled: boolean;
  saving?: boolean;
  debounceMs?: number;
  handleRef?: MutableRefObject<SetTargetFieldsHandle | null>;
  onEdit?(): void;
  onChange(patch: Partial<SetTargets>, field: keyof SetTargets): void;
  onValidity(valid: boolean): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const unit = usePreferences((s) => s.weightUnit);
  const locale = usePreferences((s) => s.locale);
  const effort = usePreferences((s) => s.effort);
  const accessoryId = useId();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const current = useRef(drafts);
  const [quickEffort, setQuickEffort] = useState(false);
  const [focusedField, setFocusedField] = useState<TargetNumber | null>(null);

  const fields = useMemo(() => {
    const list = trackingFields(trackingType);
    if (effort !== 'OFF') list.push(effort === 'RPE' ? 'rpe' : 'rir');
    return list;
  }, [trackingType, effort]);

  const keyOf = useCallback(
    (field: TargetNumber) =>
      field === 'weightKg' ? `${field}-${unit}` : field,
    [unit],
  );

  const onChangeRef = useRef(onChange);
  const validityRef = useRef(onValidity);
  const pendingPatches = useRef<Partial<Record<TargetNumber, number | null>>>(
    {},
  );
  const timers = useRef<
    Partial<Record<TargetNumber, ReturnType<typeof setTimeout>>>
  >({});

  useLayoutEffect(() => {
    current.current = drafts;
  }, [drafts]);
  useLayoutEffect(() => {
    onChangeRef.current = onChange;
    validityRef.current = onValidity;
  }, [onChange, onValidity]);

  const flushField = useCallback((field: TargetNumber) => {
    const timer = timers.current[field];
    if (timer !== undefined) {
      clearTimeout(timer);
      delete timers.current[field];
    }
    if (field in pendingPatches.current) {
      const value = pendingPatches.current[field];
      delete pendingPatches.current[field];
      onChangeRef.current({ [field]: value }, field);
    }
  }, []);

  const flushAll = useCallback(() => {
    const pendingFields = Object.keys(pendingPatches.current) as TargetNumber[];
    for (const field of pendingFields) flushField(field);
  }, [flushField]);

  // Flush pending debounced edits when unit/effort/trackingType changes so values convert cleanly.
  const prevPrefs = useRef({ unit, effort, trackingType });
  useLayoutEffect(() => {
    if (
      prevPrefs.current.unit !== unit ||
      prevPrefs.current.effort !== effort ||
      prevPrefs.current.trackingType !== trackingType
    ) {
      prevPrefs.current = { unit, effort, trackingType };
      flushAll();
      // Valid drafts are in the old display units. Keep invalid text by key
      // so returning to that unit or effort mode lets the user correct it.
      const invalid = Object.fromEntries(
        Object.entries(current.current).filter(
          ([, draft]) => draft.value === undefined,
        ),
      );
      current.current = invalid;
      setDrafts(invalid);
    }
  }, [unit, effort, trackingType, flushAll]);

  // Flush any remaining debounced edits on unmount so navigating away never loses input.
  useEffect(() => () => flushAll(), [flushAll]);

  const adjustWeight = useCallback(
    (deltaDisplay: number) => {
      if (disabled || !fields.includes('weightKg')) return;
      const key = keyOf('weightKg');
      const existingDraft = current.current[key];
      const activeDraft = isDraftActive(existingDraft, targets.weightKg)
        ? existingDraft
        : undefined;
      const currentKg =
        activeDraft && typeof activeDraft.value === 'number'
          ? activeDraft.value
          : targets.weightKg;
      const currentDisplay = fromKg(currentKg, unit);
      const nextDisplay = Math.max(
        0,
        Math.round((currentDisplay + deltaDisplay) * 1000) / 1000,
      );
      const nextKg = Math.min(2000, Math.max(0, toKg(nextDisplay, unit)));
      const existingTimer = timers.current.weightKg;
      if (existingTimer !== undefined) {
        clearTimeout(existingTimer);
        delete timers.current.weightKg;
      }
      delete pendingPatches.current.weightKg;
      if (Math.abs(nextKg - currentKg) < 1e-9 && !activeDraft) return;
      const nextDrafts: Record<string, Draft> = {
        ...current.current,
        [key]: {
          text: String(Number(nextDisplay.toFixed(4))),
          value: nextKg,
          editing: false,
          base: targets.weightKg,
        },
      };
      current.current = nextDrafts;
      setDrafts(nextDrafts);
      onEdit?.();
      onChangeRef.current({ weightKg: nextKg }, 'weightKg');
    },
    [disabled, fields, keyOf, onEdit, targets.weightKg, unit],
  );

  useLayoutEffect(() => {
    if (!handleRef) return;
    handleRef.current = {
      takePending() {
        const pendingFields = Object.keys(
          pendingPatches.current,
        ) as TargetNumber[];
        if (!pendingFields.length) return null;
        const patch: Partial<SetTargets> = {};
        for (const field of pendingFields) {
          const timer = timers.current[field];
          if (timer !== undefined) {
            clearTimeout(timer);
            delete timers.current[field];
          }
          const value = pendingPatches.current[field];
          delete pendingPatches.current[field];
          (patch as Record<string, number | null | undefined>)[field] = value;
        }
        return patch;
      },
      resetDrafts() {
        for (const field of Object.keys(timers.current) as TargetNumber[]) {
          const timer = timers.current[field];
          if (timer !== undefined) clearTimeout(timer);
          delete timers.current[field];
        }
        pendingPatches.current = {};
        current.current = {};
        setDrafts({});
      },
    };
    return () => {
      handleRef.current = null;
    };
  }, [handleRef]);

  const activeDraftFor = (field: TargetNumber): Draft | undefined => {
    const draft = drafts[keyOf(field)];
    return isDraftActive(draft, targets[field], saving) ? draft : undefined;
  };

  // Retire acknowledged drafts so later edits to a sibling field cannot revive them.
  useLayoutEffect(() => {
    if (saving) return;
    const next = { ...current.current };
    let changed = false;
    for (const field of fields) {
      const key = keyOf(field);
      if (next[key] && !isDraftActive(next[key], targets[field])) {
        delete next[key];
        changed = true;
      }
    }
    if (changed) {
      current.current = next;
      setDrafts(next);
    }
  }, [fields, keyOf, saving, targets]);

  const valid = fields.every((field) => {
    const draft = activeDraftFor(field);
    return !draft || draft.value !== undefined;
  });

  useEffect(() => {
    validityRef.current(valid);
  }, [valid]);

  const labels: Record<TargetNumber, string> = {
    weightKg: `${t(trackingType === 'ASSISTED_BODYWEIGHT' ? 'assistance' : 'weight')} (${unit})`,
    reps: t('reps'),
    rpe: 'RPE',
    rir: 'RIR',
    durationSeconds: t('durationSeconds'),
    distanceMeters: t('distanceMeters'),
  };

  const display = (field: TargetNumber) =>
    String(
      field === 'weightKg'
        ? Number(fromKg(targets.weightKg, unit).toFixed(4))
        : (targets[field] ?? ''),
    );

  const update = (field: TargetNumber, text: string, editing = true) => {
    let value: number | null | undefined;
    try {
      value = parseTargetInput(field, text, unit);
    } catch {
      value = undefined;
    }
    const key = keyOf(field);
    const prevDraft = current.current[key];
    const base = isDraftActive(prevDraft, targets[field])
      ? prevDraft.base
      : targets[field];
    const next: Record<string, Draft> = {
      ...current.current,
      [key]: { text, value, editing, base },
    };
    current.current = next;
    setDrafts(next);
    onValidity(
      fields.every((f) => {
        const d = next[keyOf(f)];
        const active = isDraftActive(d, targets[f]) ? d : undefined;
        return !active || active.value !== undefined;
      }),
    );

    const existingTimer = timers.current[field];
    if (existingTimer !== undefined) {
      clearTimeout(existingTimer);
      delete timers.current[field];
    }

    if (value === undefined) {
      delete pendingPatches.current[field];
      return;
    }

    onEdit?.();

    if (!editing || debounceMs <= 0) {
      delete pendingPatches.current[field];
      onChange({ [field]: value }, field);
    } else {
      pendingPatches.current[field] = value;
      timers.current[field] = setTimeout(() => {
        flushField(field);
      }, debounceMs);
    }
  };

  const handleBlur = (field: TargetNumber) => {
    flushField(field);
    const key = keyOf(field);
    setDrafts((previous) => {
      const draft = previous[key];
      if (!draft) return previous;
      if (
        !saving &&
        draft.value !== undefined &&
        draft.value === targets[field]
      ) {
        const next = { ...previous };
        delete next[key];
        current.current = next;
        return next;
      }
      const next = {
        ...previous,
        [key]: { ...draft, base: targets[field], editing: false },
      };
      current.current = next;
      return next;
    });
  };

  const dismissKeyboard = () => {
    if (
      'Keyboard' in RN &&
      RN.Keyboard &&
      typeof RN.Keyboard.dismiss === 'function'
    ) {
      RN.Keyboard.dismiss();
    }
  };

  const isIos = 'Platform' in RN && RN.Platform?.OS === 'ios';
  const InputAccessory =
    isIos && 'InputAccessoryView' in RN ? RN.InputAccessoryView : undefined;
  const iosAccessoryId = InputAccessory ? accessoryId : undefined;
  const keyboardSteps = showWeightSteps && fields.includes('weightKg');

  return (
    <>
      {compact ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'nowrap',
            alignItems: 'center',
            gap: 3,
          }}
        >
          {leadingControl}
          {fields.map((field) => {
            const draft = activeDraftFor(field);
            const hint =
              fieldHint?.field === field ? fieldHint.text : undefined;
            const fieldInvalid = hint || (draft && draft.value === undefined);
            return (
              <TextInput
                key={`${field}-${unit}`}
                accessibilityLabel={labels[field]}
                accessibilityHint={
                  hint ?? (fieldInvalid ? t('validation') : undefined)
                }
                value={draft?.text ?? display(field)}
                placeholderTextColor={c.muted}
                selectTextOnFocus
                returnKeyType="done"
                inputAccessoryViewID={iosAccessoryId}
                keyboardType={
                  field === 'reps' || field === 'rir'
                    ? 'number-pad'
                    : 'decimal-pad'
                }
                onFocus={() => setFocusedField(field)}
                onBlur={() => {
                  setFocusedField(null);
                  handleBlur(field);
                }}
                onSubmitEditing={() => {
                  flushField(field);
                  dismissKeyboard();
                }}
                onChangeText={(text) => update(field, text)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: 44,
                  borderWidth: hint ? 2 : 1,
                  borderRadius: radius.sm,
                  padding: 2,
                  textAlign: 'center',
                  fontSize: fields.length > 2 ? 15 : 17,
                  color: c.text,
                  backgroundColor:
                    completed && focusedField !== field
                      ? 'transparent'
                      : c.soft,
                  borderColor: fieldInvalid
                    ? c.danger
                    : completed && focusedField !== field
                      ? 'transparent'
                      : inputBorderColor(c, focusedField === field),
                  fontFamily: fontFace('700', true),
                  fontVariant: ['tabular-nums'],
                }}
              />
            );
          })}
          {inlineControl}
        </View>
      ) : (
        <Row>
          {leadingControl}
          {fields.map((field) => (
            <Field
              key={`${field}-${unit}`}
              label={labels[field]}
              value={activeDraftFor(field)?.text ?? display(field)}
              returnKeyType="done"
              inputAccessoryViewID={iosAccessoryId}
              onBlur={() => handleBlur(field)}
              onSubmitEditing={() => {
                flushField(field);
                dismissKeyboard();
              }}
              keyboardType={
                field === 'reps' || field === 'rir'
                  ? 'number-pad'
                  : 'decimal-pad'
              }
              onChangeText={(text) => update(field, text)}
              style={{ minWidth: inlineControl ? 46 : 80 }}
            />
          ))}
          {inlineControl}
        </Row>
      )}
      {InputAccessory && iosAccessoryId && (
        <InputAccessory nativeID={iosAccessoryId}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: keyboardSteps ? 'space-between' : 'flex-end',
              paddingHorizontal: 12,
              paddingVertical: 4,
              backgroundColor: c.surface,
              borderTopWidth: 1,
              borderColor: c.border,
              gap: 8,
            }}
          >
            {keyboardSteps && (
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {(
                  [
                    [
                      unit === 'lb' ? -5 : -2.5,
                      `−${unit === 'lb' ? '5' : locale === 'fr' ? '2,5' : '2.5'} ${unit}`,
                      t('weightStepDecrease'),
                      'weight-step-decrease',
                    ],
                    [
                      unit === 'lb' ? 5 : 2.5,
                      `+${unit === 'lb' ? '5' : locale === 'fr' ? '2,5' : '2.5'} ${unit}`,
                      t('weightStepIncrease'),
                      'weight-step-increase',
                    ],
                  ] as const
                ).map(([delta, label, actionLabel, stepTestId]) => (
                  <Pressable
                    key={label}
                    testID={stepTestId}
                    accessibilityRole="button"
                    accessibilityLabel={`${actionLabel} ${label}`}
                    accessibilityState={{ disabled }}
                    disabled={disabled}
                    onPress={() => {
                      triggerHaptic('light');
                      adjustWeight(delta);
                    }}
                    style={({ pressed }) => ({
                      minWidth: 56,
                      minHeight: 44,
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingHorizontal: 10,
                      borderRadius: radius.sm,
                      backgroundColor: pressed ? c.soft : c.raised,
                      borderWidth: 1,
                      borderColor: c.border,
                      opacity: disabled ? 0.45 : 1,
                    })}
                  >
                    <AppText
                      style={{
                        color: c.text,
                        fontWeight: '600',
                        fontSize: 13,
                        fontFamily: fontFace('600', true),
                      }}
                    >
                      {label}
                    </AppText>
                  </Pressable>
                ))}
              </View>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('keyboardDone')}
              onPress={() => {
                flushAll();
                dismissKeyboard();
              }}
              style={{
                minWidth: 56,
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 12,
                borderRadius: radius.sm,
                backgroundColor: c.accent,
              }}
            >
              <AppText
                style={{
                  color: c.accentText,
                  fontWeight: '600',
                  fontSize: 15,
                }}
              >
                {t('keyboardDone')}
              </AppText>
            </Pressable>
          </View>
        </InputAccessory>
      )}
      {!InputAccessory && keyboardSteps && focusedField === 'weightKg' && (
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'flex-end',
            gap: 6,
            paddingTop: 2,
          }}
        >
          {(
            [
              [
                unit === 'lb' ? -5 : -2.5,
                `−${unit === 'lb' ? '5' : locale === 'fr' ? '2,5' : '2.5'} ${unit}`,
                t('weightStepDecrease'),
                'weight-step-decrease',
              ],
              [
                unit === 'lb' ? 5 : 2.5,
                `+${unit === 'lb' ? '5' : locale === 'fr' ? '2,5' : '2.5'} ${unit}`,
                t('weightStepIncrease'),
                'weight-step-increase',
              ],
            ] as const
          ).map(([delta, label, actionLabel, stepTestId]) => (
            <Pressable
              key={label}
              testID={stepTestId}
              accessibilityRole="button"
              accessibilityLabel={`${actionLabel} ${label}`}
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() => {
                triggerHaptic('light');
                adjustWeight(delta);
              }}
              style={({ pressed }) => ({
                minWidth: 56,
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 10,
                borderRadius: radius.sm,
                backgroundColor: pressed ? c.soft : c.raised,
                borderWidth: 1,
                borderColor: c.border,
                opacity: disabled ? 0.45 : 1,
              })}
            >
              <AppText
                style={{
                  color: c.text,
                  fontWeight: '600',
                  fontSize: 13,
                  fontFamily: fontFace('600', true),
                }}
              >
                {label}
              </AppText>
            </Pressable>
          ))}
        </View>
      )}
      {!valid && !compact && <Label>{t('validation')}</Label>}
      {showOptions && effort !== 'OFF' && (
        <>
          <Button
            title={t('chooseEffort')}
            secondary
            selected={quickEffort}
            disabled={disabled}
            onPress={() => setQuickEffort((value) => !value)}
          />
          {quickEffort && (
            <Row>
              {(effort === 'RPE'
                ? [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]
                : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
              ).map((value) => (
                <Button
                  key={value}
                  title={`${effort} ${value}`}
                  secondary
                  disabled={disabled}
                  selected={targets[effort === 'RPE' ? 'rpe' : 'rir'] === value}
                  onPress={() =>
                    update(
                      effort === 'RPE' ? 'rpe' : 'rir',
                      String(value),
                      false,
                    )
                  }
                />
              ))}
              <Button
                title={t('clearEffort')}
                secondary
                disabled={disabled}
                onPress={() =>
                  update(effort === 'RPE' ? 'rpe' : 'rir', '', false)
                }
              />
            </Row>
          )}
        </>
      )}
      {showOptions && (
        <Row>
          {setTypes.map((type) => (
            <Button
              key={type}
              title={`${targets.type === type ? '✓ ' : ''}${t(typeLabels[type])}`}
              secondary={targets.type !== type}
              selected={targets.type === type}
              disabled={disabled}
              onPress={() => onChange({ type }, 'type')}
            />
          ))}
        </Row>
      )}
    </>
  );
}
