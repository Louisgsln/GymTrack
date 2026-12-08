import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Field, Label, Row, Button } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import type { MessageKey } from '../../i18n/messages';
import { usePreferences } from '../../store/preferences';
import { setTypes, type SetTargets, type Exercise } from '../../types/entities';
import { fromKg } from './calculations';
import {
  parseTargetInput,
  trackingFields,
  type TargetNumber,
} from './setInput';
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
export function SetTargetFields({
  targets,
  inlineControl,
  showOptions = true,
  trackingType,
  disabled,
  onChange,
  onValidity,
}: {
  targets: SetTargets;
  inlineControl?: ReactNode;
  showOptions?: boolean;
  trackingType: Exercise['trackingType'];
  disabled: boolean;
  onChange(patch: Partial<SetTargets>, field: keyof SetTargets): void;
  onValidity(valid: boolean): void;
}) {
  const t = useTranslation();
  const unit = usePreferences((s) => s.weightUnit);
  const effort = usePreferences((s) => s.effort);
  type Draft = {
    text: string;
    value: number | null | undefined;
    editing: boolean;
  };
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const current = useRef(drafts);
  useLayoutEffect(() => {
    current.current = drafts;
  }, [drafts]);
  const [quickEffort, setQuickEffort] = useState(false);
  const fields = trackingFields(trackingType);
  if (effort !== 'OFF') fields.push(effort === 'RPE' ? 'rpe' : 'rir');
  const keyOf = (field: TargetNumber) =>
    field === 'weightKg' ? `${field}-${unit}` : field;
  const valid = fields.every(
    (field) =>
      !drafts[keyOf(field)] || drafts[keyOf(field)]!.value !== undefined,
  );
  const validity = useRef(onValidity);
  useLayoutEffect(() => {
    validity.current = onValidity;
  }, [onValidity]);
  useEffect(() => {
    validity.current(valid);
  }, [valid]);
  // Adjust this component's draft state when its durable source or visible fields change.
  const nextDrafts = { ...drafts };
  let pruned = false;
  for (const key of Object.keys(nextDrafts)) {
    const field = fields.find((field) => keyOf(field) === key);
    const draft = nextDrafts[key]!;
    if (
      draft.value !== undefined &&
      (!field || (!draft.editing && draft.value === targets[field]))
    ) {
      delete nextDrafts[key];
      pruned = true;
    }
  }
  if (pruned) setDrafts(nextDrafts);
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
    const next = {
      ...current.current,
      [keyOf(field)]: { text, value, editing },
    };
    current.current = next;
    setDrafts(next);
    onValidity(
      fields.every(
        (f) => !next[keyOf(f)] || next[keyOf(f)]!.value !== undefined,
      ),
    );
    if (value !== undefined) onChange({ [field]: value }, field);
  };
  return (
    <>
      <Row>
        {fields.map((field) => (
          <Field
            key={`${field}-${unit}`}
            label={labels[field]}
            value={drafts[keyOf(field)]?.text ?? display(field)}
            onBlur={() =>
              setDrafts((previous) => {
                const draft = previous[keyOf(field)];
                return draft
                  ? {
                      ...previous,
                      [keyOf(field)]: { ...draft, editing: false },
                    }
                  : previous;
              })
            }
            keyboardType={
              field === 'reps' || field === 'rir' ? 'number-pad' : 'decimal-pad'
            }
            onChangeText={(text) => update(field, text)}
            style={{ minWidth: inlineControl ? 46 : 80 }}
          />
        ))}
        {inlineControl}
      </Row>
      {!valid && <Label>{t('validation')}</Label>}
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
