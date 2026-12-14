import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { QueryClientProvider } from '@tanstack/react-query';
import { MedicalDisclaimerBanner } from '../src/features/health/MedicalDisclaimerBanner';
import { MedicationTrackingView } from '../src/features/health/MedicationTrackingView';
import { SideEffectView } from '../src/features/health/SideEffectView';
import { BoundProgressView } from '../src/features/progress/ConnectedProgressView';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { createAiSmartHealthServices } from '../src/services/aiSmartHealth';
import type { ReminderNotificationAdapter } from '../src/services/loggingReminders';
import { usePreferences } from '../src/store/preferences';
import { setup } from './helpers/database';
import {
  medicationEn,
  medicationFr,
  tMedication,
} from '../src/i18n/medication';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import {
  MEDICAL_SAFETY_DISCLAIMER_EN,
  MEDICAL_SAFETY_DISCLAIMER_FR,
} from '../src/services/medicationTracking';
import type {
  MedicationPrefs,
  OptionalMedicationLog,
  OptionalSideEffectLog,
} from '../src/types/aiSmartHealth';

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEWS');
  },
}));

vi.mock('react-native', () => ({
  Modal: 'Modal',
  Image: 'Image',
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  StyleSheet: { create: (value: unknown) => value },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  vi.restoreAllMocks();
});

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

const nodes = (type: string) =>
  root!.root.findAll((node) => String(node.type) === type);

const findPressable = (label: string) =>
  nodes('Pressable').find((node) => node.props.accessibilityLabel === label);

const findInput = (label: string) =>
  nodes('TextInput').find((node) => node.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((node) => renderedText(node))
    .join('\n');

async function tap(label: string) {
  const btn = findPressable(label);
  expect(btn, `Missing pressable "${label}"`).toBeDefined();
  await act(async () => {
    await btn!.props.onPress();
  });
}

async function typeInto(label: string, value: string) {
  const input = findInput(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
}

const OWNER_ID = '11111111-1111-4111-8111-111111111111';

const SAMPLE_DOSE: OptionalMedicationLog = {
  id: '22222222-2222-4222-8222-222222222221',
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: '2026-09-05T08:00:00.000Z',
  updatedAt: '2026-09-05T08:00:00.000Z',
  medicationName: 'Prescribed GLP-1',
  category: 'GLP1',
  doseValue: 0.5,
  doseUnit: 'mg',
  takenAt: '2026-09-05T08:00:00.000Z',
  diaryDate: '2026-09-05',
  injectionSite: 'Left abdomen',
  note: 'Morning log',
  visibility: 'PRIVATE',
  deletedAt: null,
};

const SAMPLE_SIDE_EFFECT: OptionalSideEffectLog = {
  id: '33333333-3333-4333-8333-333333333331',
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: '2026-09-05T12:00:00.000Z',
  updatedAt: '2026-09-05T12:00:00.000Z',
  diaryDate: '2026-09-05',
  loggedAt: '2026-09-05T12:00:00.000Z',
  symptom: 'NAUSEA',
  severity: 2,
  note: 'Mild after meal',
  visibility: 'PRIVATE',
  deletedAt: null,
};

describe('medication i18n parity & messages.ts integration', () => {
  it('maintains 100% FR/EN parity, medication.* prefix, and exact integration into messages.ts', () => {
    const frKeys = Object.keys(
      medicationFr,
    ).sort() as (keyof typeof medicationFr)[];
    const enKeys = Object.keys(medicationEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(40);

    const baseFrMap = baseFr as Record<string, string>;
    const baseEnMap = baseEn as Record<string, string>;
    for (const key of frKeys) {
      expect(key.startsWith('medication.')).toBe(true);
      expect(medicationFr[key].length).toBeGreaterThan(0);
      expect(medicationEn[key].length).toBeGreaterThan(0);
      expect(baseFrMap[key]).toBe(medicationFr[key]);
      expect(baseEnMap[key]).toBe(medicationEn[key]);
    }

    expect(tMedication('en', 'medication.disclaimer.primary')).toBe(
      MEDICAL_SAFETY_DISCLAIMER_EN,
    );
    expect(tMedication('fr', 'medication.disclaimer.primary')).toBe(
      MEDICAL_SAFETY_DISCLAIMER_FR,
    );
  });
});

describe('MedicalDisclaimerBanner', () => {
  it('renders prominent non-medical disclaimer in EN and FR across contexts', async () => {
    await mount(<MedicalDisclaimerBanner locale="en" context="MEDICATION" />);
    expect(allText()).toContain(MEDICAL_SAFETY_DISCLAIMER_EN);
    expect(allText()).toContain('Non-medical notice');

    await mount(<MedicalDisclaimerBanner locale="fr" context="FASTING" />);
    expect(allText()).toContain(MEDICAL_SAFETY_DISCLAIMER_FR);
    expect(allText()).toContain('Avis non médical');

    await mount(
      <MedicalDisclaimerBanner locale="en" context="ENERGY" compact />,
    );
    expect(allText()).toContain(MEDICAL_SAFETY_DISCLAIMER_EN);
  });
});

describe('MedicationTrackingView', () => {
  it('requires explicit non-medical acknowledgment checkbox before enabling', async () => {
    const onSavePrefs = vi.fn();
    const prefs: MedicationPrefs = {
      enabled: false,
      nonMedicalAcknowledged: false,
    };

    await mount(
      <MedicationTrackingView
        locale="en"
        defaultDate="2026-09-05"
        prefs={prefs}
        logs={[]}
        onSavePrefs={onSavePrefs}
        onLogDose={vi.fn()}
        onDeleteDose={vi.fn()}
      />,
    );

    // Mandatory disclaimer + private badge visible while disabled
    expect(allText()).toContain(MEDICAL_SAFETY_DISCLAIMER_EN);
    expect(allText()).toContain('Private');
    expect(allText()).toContain('Disabled by default');

    // Attempt to enable without checking acknowledgment -> blocked
    await tap(tMedication('en', 'medication.optIn.enable'));
    expect(onSavePrefs).not.toHaveBeenCalled();
    expect(allText()).toContain(
      tMedication('en', 'medication.optIn.ackRequired'),
    );

    // Check acknowledgment checkbox, then enable -> calls onSavePrefs
    await tap(tMedication('en', 'medication.optIn.ackLabel'));
    await tap(tMedication('en', 'medication.optIn.enable'));
    expect(onSavePrefs).toHaveBeenCalledWith({
      enabled: true,
      nonMedicalAcknowledged: true,
    });
  });

  it('logs a dose, configures user-defined reminders, and confirms deletion when enabled', async () => {
    const onSavePrefs = vi.fn();
    const onLogDose = vi.fn();
    const onDeleteDose = vi.fn();
    const prefs: MedicationPrefs = {
      enabled: true,
      nonMedicalAcknowledged: true,
    };

    await mount(
      <MedicationTrackingView
        locale="en"
        defaultDate="2026-09-05"
        defaultTime="08:15"
        prefs={prefs}
        logs={[SAMPLE_DOSE]}
        reminderStatus="ready"
        onSavePrefs={onSavePrefs}
        onLogDose={onLogDose}
        onDeleteDose={onDeleteDose}
      />,
    );

    expect(allText()).toContain(MEDICAL_SAFETY_DISCLAIMER_EN);
    expect(allText()).toContain('Logged doses: 1');
    expect(allText()).toContain('Prescribed GLP-1 · 0.5 mg');

    // Configure user-defined reminder schedule
    await tap(tMedication('en', 'medication.reminders.enableToggle'));
    await tap(tMedication('en', 'medication.day.MON'));
    await tap(tMedication('en', 'medication.day.THU'));
    await typeInto(
      tMedication('en', 'medication.reminders.timeLabel'),
      '09:30',
    );
    await tap(tMedication('en', 'medication.reminders.save'));
    expect(onSavePrefs).toHaveBeenCalledWith({
      medicationLabel: null,
      reminderDaysOfWeek: ['MON', 'THU'],
      reminderTime: '09:30',
    });

    // Submit a new dose entry
    await typeInto(
      tMedication('en', 'medication.dose.nameLabel'),
      'Weekly Entry',
    );
    await typeInto(tMedication('en', 'medication.dose.valueLabel'), '0.75');
    await tap('mg');
    await typeInto(
      tMedication('en', 'medication.dose.siteLabel'),
      'Right abdomen',
    );
    await typeInto(tMedication('en', 'medication.dose.noteLabel'), 'No issues');
    await tap(tMedication('en', 'medication.dose.submit'));

    expect(onLogDose).toHaveBeenCalledWith({
      medicationName: 'Weekly Entry',
      category: 'GLP1',
      doseValue: 0.75,
      doseUnit: 'mg',
      diaryDate: '2026-09-05',
      takenAt: new Date(2026, 8, 5, 8, 15, 0, 0).toISOString(),
      injectionSite: 'Right abdomen',
      note: 'No issues',
    });

    // Two-step delete confirmation (clean visible button label without concatenated medication name)
    expect(allText()).not.toContain(
      `${tMedication('en', 'medication.delete.request')} · Prescribed GLP-1`,
    );
    await tap(
      `${tMedication('en', 'medication.delete.request')} · Prescribed GLP-1`,
    );
    expect(onDeleteDose).not.toHaveBeenCalled();
    await tap(tMedication('en', 'medication.delete.confirm'));
    expect(onDeleteDose).toHaveBeenCalledWith(SAMPLE_DOSE.id);

    // Async delete error shows visible alert
    onDeleteDose.mockRejectedValueOnce(new Error('DELETE_DOSE_FAILED'));
    await tap(
      `${tMedication('en', 'medication.delete.request')} · Prescribed GLP-1`,
    );
    await tap(tMedication('en', 'medication.delete.confirm'));
    expect(allText()).toContain(tMedication('en', 'medication.dose.error'));
  });
});

describe('SideEffectView', () => {
  it('always displays MedicalDisclaimerBanner and hides form when disabled', async () => {
    await mount(
      <SideEffectView
        locale="fr"
        defaultDate="2026-09-05"
        enabled={false}
        logs={[]}
        onLogSideEffect={vi.fn()}
        onDeleteSideEffect={vi.fn()}
      />,
    );

    expect(allText()).toContain(MEDICAL_SAFETY_DISCLAIMER_FR);
    expect(allText()).toContain(
      tMedication('fr', 'medication.sideEffects.disabledNotice'),
    );
    expect(
      findPressable(tMedication('fr', 'medication.sideEffects.submit')),
    ).toBeUndefined();
  });

  it('logs a symptom with severity 1-5 and supports history deletion when enabled', async () => {
    const onLogSideEffect = vi.fn();
    const onDeleteSideEffect = vi.fn();

    await mount(
      <SideEffectView
        locale="en"
        defaultDate="2026-09-05"
        defaultTime="14:30"
        enabled={true}
        logs={[SAMPLE_SIDE_EFFECT]}
        onLogSideEffect={onLogSideEffect}
        onDeleteSideEffect={onDeleteSideEffect}
      />,
    );

    expect(allText()).toContain(MEDICAL_SAFETY_DISCLAIMER_EN);
    expect(allText()).toContain('Nausea · Severity 2/5');

    // Select OTHER symptom + custom symptom + severity 4 + note
    await tap(tMedication('en', 'medication.sideEffects.symptom.OTHER'));
    await typeInto(
      tMedication('en', 'medication.sideEffects.customSymptomLabel'),
      'Mild reflux',
    );
    await tap(
      tMedication('en', 'medication.sideEffects.severityValue', { level: 4 }),
    );
    await typeInto(
      tMedication('en', 'medication.sideEffects.noteLabel'),
      'After evening meal',
    );
    await tap(tMedication('en', 'medication.sideEffects.submit'));

    expect(onLogSideEffect).toHaveBeenCalledWith({
      diaryDate: '2026-09-05',
      loggedAt: new Date(2026, 8, 5, 14, 30, 0, 0).toISOString(),
      symptom: 'OTHER',
      customSymptom: 'Mild reflux',
      severity: 4,
      note: 'After evening meal',
    });

    // Two-step delete confirmation on existing side-effect log (clean visible label)
    expect(allText()).not.toContain(
      `${tMedication('en', 'medication.delete.request')} · Nausea`,
    );
    await tap(`${tMedication('en', 'medication.delete.request')} · Nausea`);
    expect(onDeleteSideEffect).not.toHaveBeenCalled();
    await tap(tMedication('en', 'medication.delete.confirm'));
    expect(onDeleteSideEffect).toHaveBeenCalledWith(SAMPLE_SIDE_EFFECT.id);

    // Async delete rejection displays visible alert
    onDeleteSideEffect.mockRejectedValueOnce(new Error('DELETE_SE_FAILED'));
    await tap(`${tMedication('en', 'medication.delete.request')} · Nausea`);
    await tap(tMedication('en', 'medication.delete.confirm'));
    expect(allText()).toContain(
      tMedication('en', 'medication.sideEffects.error'),
    );
  });

  it('provides quick date and time shortcuts (>= 44pt) on MedicationTrackingView and SideEffectView', async () => {
    const onLogDose = vi.fn();
    await mount(
      <MedicationTrackingView
        locale="fr"
        defaultDate="2026-09-05"
        defaultTime="08:00"
        prefs={{ enabled: true, nonMedicalAcknowledged: true }}
        logs={[]}
        onSavePrefs={vi.fn()}
        onLogDose={onLogDose}
        onDeleteDose={vi.fn()}
      />,
    );

    const medYesterday = nodes('Pressable').find(
      (n) => n.props.testID === 'medication-date-yesterday',
    );
    const medEvening = nodes('Pressable').find(
      (n) => n.props.testID === 'medication-time-20:00',
    );
    expect(medYesterday?.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
    expect(medEvening?.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
    await act(async () => {
      await medYesterday!.props.onPress();
      await medEvening!.props.onPress();
    });
    await typeInto(
      tMedication('fr', 'medication.dose.nameLabel'),
      'Semaglutide',
    );
    await typeInto(tMedication('fr', 'medication.dose.valueLabel'), '0.5');
    await tap(tMedication('fr', 'medication.dose.submit'));
    expect(onLogDose).toHaveBeenCalledWith(
      expect.objectContaining({
        diaryDate: '2026-09-04',
        takenAt: new Date(2026, 8, 4, 20, 0, 0, 0).toISOString(),
      }),
    );

    const onLogSideEffect = vi.fn();
    await mount(
      <SideEffectView
        locale="fr"
        defaultDate="2026-09-05"
        defaultTime="12:00"
        enabled={true}
        logs={[]}
        onLogSideEffect={onLogSideEffect}
        onDeleteSideEffect={vi.fn()}
      />,
    );

    const seYesterday = nodes('Pressable').find(
      (n) => n.props.testID === 'side-effect-date-yesterday',
    );
    const seEvening = nodes('Pressable').find(
      (n) => n.props.testID === 'side-effect-time-20:00',
    );
    expect(seYesterday?.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
    expect(seEvening?.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
    await act(async () => {
      await seYesterday!.props.onPress();
      await seEvening!.props.onPress();
    });
    await tap(tMedication('fr', 'medication.sideEffects.submit'));
    expect(onLogSideEffect).toHaveBeenCalledWith(
      expect.objectContaining({
        diaryDate: '2026-09-04',
        loggedAt: new Date(2026, 8, 4, 20, 0, 0, 0).toISOString(),
      }),
    );
  });
});

describe('BoundProgressView medication wiring', () => {
  it('shows loading state instead of blank screen and passes real reminderStatus', async () => {
    const s = await setup(':memory:', randomUUID());
    try {
      usePreferences.setState({ locale: 'en' });
      const adapter: ReminderNotificationAdapter = {
        getPermissionStatus: vi.fn().mockResolvedValue('granted'),
        scheduleDailyReminder: vi.fn().mockResolvedValue(undefined),
        cancelAllReminders: vi.fn().mockResolvedValue(undefined),
      };
      const aiSmartHealth = createAiSmartHealthServices(
        s.repo,
        s.nutritionCore.catalog,
        { medicationReminderAdapter: adapter },
      );
      await aiSmartHealth.medication.savePrefs({
        enabled: true,
        nonMedicalAcknowledged: true,
        reminderDaysOfWeek: ['MON'],
        reminderTime: '08:00',
      });

      const client = createLocalQueryClient();
      await mount(
        <QueryClientProvider client={client}>
          <BoundProgressView
            referenceDate="2026-09-05"
            initialTab="MEDICATION"
            healthProgress={s.healthProgress}
            aiSmartHealth={aiSmartHealth}
          />
        </QueryClientProvider>,
      );

      for (let i = 0; i < 30; i += 1) {
        if (
          allText().includes(
            tMedication('en', 'medication.reminders.status.scheduled'),
          )
        ) {
          break;
        }
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      expect(allText()).toContain(
        tMedication('en', 'medication.reminders.status.scheduled'),
      );
    } finally {
      s.close();
    }
  });

  it('P0-03: exposes opt-in MEDICATION sub-tab from Progress overview and switches between Doses and Side effects', async () => {
    const s = await setup(':memory:', randomUUID());
    try {
      usePreferences.setState({ locale: 'en' });
      const aiSmartHealth = createAiSmartHealthServices(
        s.repo,
        s.nutritionCore.catalog,
      );
      const client = createLocalQueryClient();
      await mount(
        <QueryClientProvider client={client}>
          <BoundProgressView
            referenceDate="2026-09-05"
            initialTab="OVERVIEW"
            healthProgress={s.healthProgress}
            aiSmartHealth={aiSmartHealth}
          />
        </QueryClientProvider>,
      );

      for (let i = 0; i < 30; i += 1) {
        if (findPressable(baseEn.progressSubMedication)) break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      expect(findPressable(baseEn.progressSubFasting)).toBeDefined();
      expect(findPressable(baseEn.progressSubMedication)).toBeDefined();

      await tap(baseEn.progressSubMedication);
      for (let i = 0; i < 30; i += 1) {
        if (allText().includes(tMedication('en', 'medication.title'))) break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }
      expect(allText()).toContain(tMedication('en', 'medication.title'));
      expect(allText()).toContain(MEDICAL_SAFETY_DISCLAIMER_EN);

      await tap(baseEn.medicationSubSideEffects);
      for (let i = 0; i < 30; i += 1) {
        if (
          allText().includes(tMedication('en', 'medication.sideEffects.title'))
        )
          break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }
      expect(allText()).toContain(
        tMedication('en', 'medication.sideEffects.title'),
      );
    } finally {
      s.close();
    }
  });
});
