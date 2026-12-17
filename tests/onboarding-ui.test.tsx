import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import {
  onboardingEn,
  onboardingFr,
  tOnboarding,
} from '../src/i18n/onboarding';
import { OnboardingFlow } from '../src/features/onboarding/OnboardingFlow';
import { usePreferences } from '../src/store/preferences';
import { activityLevelValues, fitnessGoalValues } from '../src/types/authSync';

const backListeners = new Set<() => boolean>();

vi.mock('react-native', () => ({
  useWindowDimensions: () => ({
    width: 390,
    height: 844,
    fontScale: 1,
    scale: 3,
  }),
  BackHandler: {
    addEventListener: (_event: string, listener: () => boolean) => {
      backListeners.add(listener);
      return {
        remove: () => {
          backListeners.delete(listener);
        },
      };
    },
  },
  Platform: { OS: 'ios' },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Modal: 'Modal',
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  StyleSheet: { create: (v: unknown) => v },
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
  usePreferences.setState({ locale: 'fr', weightUnit: 'kg' });
  backListeners.clear();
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
  root!.root.findAll((n) => String(n.type) === type);

const findButton = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

const findInput = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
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

describe('Onboarding i18n slice (§11)', () => {
  it('has 100% FR/EN parity, onboarding.* prefix, and exact integration in messages.ts', () => {
    const frKeys = Object.keys(
      onboardingFr,
    ).sort() as (keyof typeof onboardingFr)[];
    const enKeys = Object.keys(onboardingEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(40);

    for (const key of frKeys) {
      expect(key.startsWith('onboarding.')).toBe(true);
      expect(onboardingFr[key].trim().length).toBeGreaterThan(0);
      expect(onboardingEn[key].trim().length).toBeGreaterThan(0);
      expect(baseFr[key]).toBe(onboardingFr[key]);
      expect(baseEn[key]).toBe(onboardingEn[key]);
    }

    expect(
      tOnboarding('fr', 'onboarding.stepProgress', { current: 2, total: 6 }),
    ).toBe('Étape 2 sur 6');
    expect(
      tOnboarding('en', 'onboarding.stepProgress', { current: 2, total: 6 }),
    ).toBe('Step 2 of 6');
  });
});

describe('OnboardingFlow UI (§11)', () => {
  it('explains automatic backup only on a cloud profile', async () => {
    await mount(<OnboardingFlow firstRun locale="fr" />);
    expect(allText()).not.toContain(onboardingFr['onboarding.cloudProfile']);
    await act(async () => {
      root!.update(<OnboardingFlow firstRun cloudProfile locale="fr" />);
    });
    expect(allText()).toContain(onboardingFr['onboarding.cloudProfile']);
  });

  it('lets a runner complete setup without answering lifting questions', async () => {
    const onComplete = vi.fn();
    const onSaveStep = vi.fn();
    await mount(
      <OnboardingFlow
        firstRun
        locale="fr"
        onSaveStep={onSaveStep}
        onComplete={onComplete}
      />,
    );
    expect(findButton('Les deux')?.props.accessibilityState.checked).toBe(true);
    await tap('Course à pied');
    expect(findButton('Course à pied')?.props.accessibilityState.checked).toBe(
      true,
    );
    await typeInto('Nom affiché', 'Camille');
    await tap('Suivant');
    expect(onSaveStep).toHaveBeenLastCalledWith(
      0,
      expect.objectContaining({ trainingInterest: 'running' }),
    );
    await tap('Passer cette étape');
    await tap('Endurance');
    await tap('Actif');
    await tap('Suivant');
    expect(allText()).not.toMatch(/musculation|matériel/i);
    expect(findButton('Débutant')).toBeUndefined();
    await tap('Suivant');
    expect(allText()).toContain('Ce champ est obligatoire.');
    await typeInto('Séances par semaine (0–14)', '3');
    await tap('Suivant');
    expect(onSaveStep).toHaveBeenLastCalledWith(3, { weeklySessions: 3 });
    await tap('Passer cette étape');
    expect(allText()).toContain('Course à pied');
    expect(allText()).not.toMatch(/musculation|matériel/i);
    await tap('Accéder à Cime');
    expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        trainingInterest: 'running',
        weeklySessions: 3,
      }),
      false,
    );
    expect(onComplete.mock.calls[0]![0]).not.toHaveProperty(
      'liftingExperience',
    );
  });

  it('requires the first-run basics, allows optional steps to be skipped and leaves no stale unsaved answers', async () => {
    const onComplete = vi.fn();
    const onSaveStep = vi.fn();
    const onStepChange = vi.fn();
    await mount(
      <OnboardingFlow
        firstRun
        locale="fr"
        onSaveStep={onSaveStep}
        onStepChange={onStepChange}
        onComplete={onComplete}
      />,
    );
    expect(findButton('Tout ignorer')).toBeUndefined();
    expect(findButton('Passer cette étape')).toBeUndefined();
    await typeInto('Nom affiché', '   ');
    await tap('Suivant');
    expect(allText()).toContain('Ce champ est obligatoire.');
    expect(onSaveStep).not.toHaveBeenCalled();
    await typeInto('Nom affiché', ' Camille ');
    expect(allText()).not.toContain('Ce champ est obligatoire.');
    await tap('Suivant');
    expect(onStepChange).toHaveBeenLastCalledWith(1);
    await typeInto('Poids actuel (kg)', '85');
    await typeInto('Date de naissance (JJ/MM/AAAA)', '31022000');
    await tap('Suivant');
    expect(allText()).toContain(
      'Saisissez une date valide au format JJ/MM/AAAA',
    );
    await tap('Passer cette étape');
    expect(onSaveStep).toHaveBeenLastCalledWith(1, {});
    expect(findButton('Passer cette étape')).toBeUndefined();
    await tap('Suivant');
    expect(allText()).toContain('Étape 3 sur 6');
    await tap('Force');
    await tap('Suivant');
    expect(allText()).toContain('Ce champ est obligatoire.');
    await tap('Actif');
    await tap('Suivant');
    expect(findButton('Passer cette étape')).toBeUndefined();
    await tap('Suivant');
    expect(allText()).toContain('Étape 4 sur 6');
    await tap('Débutant');
    await typeInto('Séances par semaine (0–14)', '15');
    await tap('Suivant');
    expect(allText()).toContain('un entier entre 0 et 14');
    await typeInto('Séances par semaine (0–14)', '0');
    await tap('Suivant');
    await tap('Arachides');
    await tap('Passer cette étape');
    expect(allText()).toContain('Étape 6 sur 6');
    expect(allText()).not.toContain('Arachides');
    expect(
      findButton('Utiliser cette estimation pour mon journal'),
    ).toBeUndefined();
    expect(onStepChange.mock.calls.map(([step]) => step)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    await tap('Accéder à Cime');
    expect(onComplete).toHaveBeenCalledWith(
      {
        displayName: 'Camille',
        trainingInterest: 'both',
        weightUnit: 'kg',
        distanceUnit: 'km',
        measurementUnit: 'cm',
        locale: 'fr',
        fitnessGoal: 'STRENGTH',
        activityLevel: 'ACTIVE',
        liftingExperience: 'BEGINNER',
        weeklySessions: 0,
      },
      false,
    );
  });

  it('resumes first run after the last saved screen, normalizes localized inputs and persists explicit removals', async () => {
    const onSaveStep = vi.fn();
    await mount(
      <OnboardingFlow
        firstRun
        locale="fr"
        initialProfile={{ displayName: 'Alex', onboardingStep: 0 }}
        onSaveStep={onSaveStep}
      />,
    );
    expect(allText()).toContain('Étape 2 sur 6');
    await typeInto('Date de naissance (JJ/MM/AAAA)', '15051995');
    expect(findInput('Date de naissance (JJ/MM/AAAA)')?.props.value).toBe(
      '15/05/1995',
    );
    await typeInto('Poids actuel (kg)', '78,5');
    await tap('Suivant');
    expect(onSaveStep).toHaveBeenLastCalledWith(1, {
      birthDate: '1995-05-15',
      weightKg: 78.5,
    });
    await tap('Retour');
    await typeInto('Poids actuel (kg)', '');
    await tap('Suivant');
    expect(onSaveStep).toHaveBeenLastCalledWith(1, {
      birthDate: '1995-05-15',
      weightKg: null,
    });
  });

  it('resumes an incomplete legacy draft at its first missing required step', async () => {
    await mount(
      <OnboardingFlow
        firstRun
        locale="en"
        initialProfile={{
          displayName: 'Alex',
          onboardingStep: 4,
          fitnessGoal: 'STRENGTH',
        }}
      />,
    );
    expect(allText()).toContain('Step 3 of 6');
    expect(findButton('Strength')?.props.accessibilityState.selected).toBe(
      true,
    );
    expect(findButton('Skip All')).toBeUndefined();
  });

  const savedAnswers = {
    displayName: 'Max',
    birthDate: '1997-01-11',
    heightCm: 185,
    weightKg: 80,
    fitnessGoal: 'STRENGTH',
    activityLevel: 'MODERATE',
    liftingExperience: 'ADVANCED',
    weeklySessions: 4,
    onboardingStep: 4,
    onboardingCompleted: false,
  } as const;

  describe('Completed sports profile', () => {
    const profile = {
      ...savedAnswers,
      onboardingCompleted: true,
      onboardingStep: 6,
    };
    const buttonById = (id: string) =>
      nodes('Pressable').find((node) => node.props.testID === id);
    const selected = (id: string) =>
      buttonById(id)?.props.accessibilityState.selected;
    const energyCard = () =>
      nodes('View').find(
        (node) => node.props.testID === 'sport-energy-estimate',
      );

    async function press(id: string) {
      const button = buttonById(id);
      expect(button, `Missing control "${id}"`).toBeDefined();
      await act(async () => button!.props.onPress());
    }

    it('saves sport changes independently, retaining hidden lifting answers and handling failed writes', async () => {
      const onSaveStep = vi.fn().mockRejectedValueOnce(new Error('DISK_FULL'));
      await mount(
        <OnboardingFlow
          locale="fr"
          initialProfile={{ ...profile, availableEquipment: ['barbell'] }}
          onSaveStep={onSaveStep}
        />,
      );
      await tap('Les deux');
      expect(onSaveStep).not.toHaveBeenCalled();
      await tap('Course à pied');
      expect(allText()).toContain(onboardingFr['onboarding.error.saveFailed']);
      expect(findButton('Les deux')?.props.accessibilityState.checked).toBe(
        true,
      );
      await tap('Course à pied');
      expect(onSaveStep).toHaveBeenLastCalledWith(0, {
        trainingInterest: 'running',
      });
      expect(allText()).not.toContain(
        onboardingFr['onboarding.error.saveFailed'],
      );
      expect(allText()).not.toContain('Avancé');
      await press('onboarding-edit-3');
      expect(buttonById('onboarding-experience-ADVANCED')).toBeUndefined();
      await tap('Ajouter une séance par semaine');
      await press('onboarding-next');
      expect(onSaveStep).toHaveBeenLastCalledWith(3, { weeklySessions: 5 });
      await tap('Musculation');
      expect(onSaveStep).toHaveBeenLastCalledWith(0, {
        trainingInterest: 'strength',
      });
      await press('onboarding-edit-3');
      expect(selected('onboarding-experience-ADVANCED')).toBe(true);
      expect(findInput('Séances par semaine (0–14)')?.props.value).toBe('5');
    });

    it('opens the profile even after early completion', async () => {
      await mount(
        <OnboardingFlow
          locale="en"
          nowDate="2026-01-01"
          initialProfile={{ ...profile, onboardingStep: 0 }}
        />,
      );
      expect(allText()).toContain('Strength');
      expect(allText()).not.toContain('Profile Setup');
      expect(allText()).not.toContain('6/6');
      expect(backListeners.size).toBe(0);
      for (let section = 0; section < 4; section++)
        expect(buttonById('onboarding-edit-' + section)).toBeDefined();
      expect(buttonById('onboarding-edit-4')).toBeUndefined();
      expect(buttonById('onboarding-finish')).toBeUndefined();
      expect(buttonById('onboarding-apply-energy')).toBeUndefined();
      expect(energyCard()).toBeDefined();
    });

    it.each([
      ['fr', 'Estimation calorique', '2 694', 'kcal/j'],
      ['en', 'Calorie estimate', '2,694', 'kcal/day'],
    ] as const)(
      'shows a static calorie estimate without calculation details in %s',
      async (locale, title, value, unit) => {
        await mount(
          <OnboardingFlow
            locale={locale}
            nowDate="2026-01-01"
            initialProfile={profile}
          />,
        );
        const card = energyCard();
        expect(card).toBeDefined();
        const text = renderedText(card!).replace(/\s/g, ' ');
        expect(text).toContain(title);
        expect(text).toContain(value);
        expect(text).toContain(unit);
        expect(card!.props.onPress).toBeUndefined();
        expect(
          card!.findAll((node) => String(node.type) === 'Pressable'),
        ).toHaveLength(0);
        expect(buttonById('sport-energy-toggle')).toBeUndefined();
        expect(allText()).not.toMatch(/Mifflin|BMR|TDEE/i);
        expect(allText()).not.toContain(
          tOnboarding(locale, 'onboarding.review.bmr'),
        );
        expect(allText()).not.toContain(
          tOnboarding(locale, 'onboarding.review.tdee'),
        );
      },
    );

    it('hides the dietary editor and summary even with saved preferences and allergens', async () => {
      await mount(
        <OnboardingFlow
          locale="fr"
          initialProfile={{
            ...profile,
            dietaryPreferences: ['gluten_free'],
            allergens: ['peanuts'],
          }}
        />,
      );
      expect(buttonById('onboarding-edit-3')).toBeDefined();
      expect(buttonById('onboarding-edit-4')).toBeUndefined();
      expect(allText()).not.toContain('Alimentation');
      expect(allText()).not.toContain('Sans gluten');
      expect(allText()).not.toContain('1 allergène');
    });

    it('discards unsaved identity, language and unit changes on close', async () => {
      const onSaveStep = vi.fn();
      const onLocaleChange = vi.fn();
      const onWeightUnitChange = vi.fn();
      await mount(
        <OnboardingFlow
          initialProfile={profile}
          locale="fr"
          onSaveStep={onSaveStep}
          onLocaleChange={onLocaleChange}
          onWeightUnitChange={onWeightUnitChange}
        />,
      );
      await press('onboarding-edit-0');
      await typeInto('Nom affiché', 'Lou');
      await tap('lb');
      await tap('English');
      expect(usePreferences.getState().weightUnit).toBe('kg');
      await press('sheet-close');
      expect(nodes('Modal')).toHaveLength(0);
      expect(onLocaleChange).not.toHaveBeenCalled();
      expect(onWeightUnitChange).not.toHaveBeenCalled();
      expect(onSaveStep).not.toHaveBeenCalled();
      await press('onboarding-edit-0');
      expect(findInput('Nom affiché')?.props.value).toBe('Max');
      expect(findButton('kg')?.props.accessibilityState.selected).toBe(true);
    });

    it('keeps a saved username read-only when changing the display name, language and units', async () => {
      const onSaveStep = vi.fn();
      const onLocaleChange = vi.fn();
      await mount(
        <OnboardingFlow
          locale="fr"
          initialProfile={{ ...profile, username: 'max_fit' }}
          onSaveStep={onSaveStep}
          onLocaleChange={onLocaleChange}
        />,
      );
      await press('onboarding-edit-0');
      expect(renderedText(nodes('Modal')[0]!)).toContain('@max_fit');
      expect(findInput('Nom d’utilisateur')).toBeUndefined();
      await typeInto('Nom affiché', 'Lou');
      await tap('English');
      await tap('lb');
      await tap('mi');
      await tap('in');
      expect(onLocaleChange).not.toHaveBeenCalled();
      expect(usePreferences.getState().weightUnit).toBe('kg');
      await press('onboarding-next');
      expect(onSaveStep).toHaveBeenCalledExactlyOnceWith(0, {
        displayName: 'Lou',
        locale: 'en',
        weightUnit: 'lb',
        distanceUnit: 'mi',
        measurementUnit: 'in',
      });
      expect(onLocaleChange).toHaveBeenCalledExactlyOnceWith('en');
      expect(usePreferences.getState().weightUnit).toBe('lb');
      await press('onboarding-edit-1');
      expect(findInput('Current weight (lb)')?.props.value).toBe('176.4');
      expect(findInput('Height (in)')?.props.value).toBe('72.8');
    });

    it('validates a first username and makes it read-only after saving', async () => {
      const onSaveStep = vi.fn();
      await mount(
        <OnboardingFlow
          locale="fr"
          initialProfile={profile}
          onSaveStep={onSaveStep}
        />,
      );
      await press('onboarding-edit-0');
      await typeInto('Nom d’utilisateur', 'ab');
      await press('onboarding-next');
      expect(onSaveStep).not.toHaveBeenCalled();
      expect(allText()).toContain(
        onboardingFr['onboarding.error.INVALID_USERNAME'],
      );
      await typeInto('Nom d’utilisateur', '@Max_Fit');
      await press('onboarding-next');
      expect(onSaveStep).toHaveBeenCalledExactlyOnceWith(
        0,
        expect.objectContaining({ username: 'max_fit' }),
      );
      expect(nodes('Modal')).toHaveLength(0);
      await press('onboarding-edit-0');
      expect(renderedText(nodes('Modal')[0]!)).toContain('@max_fit');
      expect(findInput('Nom d’utilisateur')).toBeUndefined();
    });

    it('uses localized dates and decimals and only saves the changed measurements section', async () => {
      const onSaveStep = vi.fn();
      await mount(
        <OnboardingFlow
          locale="fr"
          nowDate="2026-01-01"
          initialProfile={{ ...profile, weightKg: 78.5, targetWeightKg: 75 }}
          onSaveStep={onSaveStep}
        />,
      );
      await press('onboarding-edit-1');
      expect(findInput('Poids actuel (kg)')?.props.value).toBe('78,5');
      expect(findInput('Date de naissance (JJ/MM/AAAA)')?.props.value).toBe(
        '11/01/1997',
      );
      await typeInto('Poids actuel (kg)', '79,2');
      await typeInto('Poids cible (kg)', '');
      await press('onboarding-next');
      expect(onSaveStep).toHaveBeenCalledWith(1, {
        birthDate: '1997-01-11',
        weightKg: 79.2,
        targetWeightKg: null,
        heightCm: 185,
      });
      expect(allText()).toContain('79,2');
      expect(nodes('Modal')).toHaveLength(0);
    });

    it('keeps partial birth dates editable and updates age when the date is complete', async () => {
      await mount(
        <OnboardingFlow
          locale="fr"
          initialProfile={profile}
          nowDate="2026-05-29"
        />,
      );
      await press('onboarding-edit-1');
      const label = onboardingFr['onboarding.field.birthDateLocal'];
      expect(allText()).toContain('29 ans');
      await typeInto(label, '30052');
      expect(findInput(label)?.props.value).toBe('30052');
      expect(allText()).not.toContain('29 ans');
      await typeInto(label, '30052000');
      expect(findInput(label)?.props.value).toBe('30/05/2000');
      expect(allText()).toContain('25 ans');
      await typeInto(label, '31022000');
      expect(allText()).not.toContain('25 ans');
      await press('onboarding-next');
      expect(allText()).toContain(
        onboardingFr['onboarding.error.birthDateLocal'],
      );
      expect(nodes('Modal')).toHaveLength(1);
    });

    it('restores sex, birth date and imperial measurements after closing without saving', async () => {
      usePreferences.setState({ weightUnit: 'lb' });
      const onSaveStep = vi.fn();
      await mount(
        <OnboardingFlow
          locale="en"
          initialProfile={{
            ...profile,
            biologicalSex: 'MALE',
            measurementUnit: 'in',
            weightUnit: 'lb',
            targetWeightKg: 76,
          }}
          onSaveStep={onSaveStep}
        />,
      );
      const fields = [
        ['Birth date (MM/DD/YYYY)', '01/11/1997', '06/23/1995'],
        ['Height (in)', '72.8', '70.5'],
        ['Current weight (lb)', '176.4', '172.5'],
        ['Target weight (lb)', '167.6', '165'],
      ] as const;
      await press('onboarding-edit-1');
      await tap('Female');
      expect(findButton('Female')?.props.accessibilityState.selected).toBe(
        true,
      );
      for (const [label, , edited] of fields) {
        await typeInto(label, edited);
        expect(findInput(label)?.props.value).toBe(edited);
      }
      await press('sheet-close');
      expect(onSaveStep).not.toHaveBeenCalled();
      await press('onboarding-edit-1');
      expect(findButton('Male')?.props.accessibilityState.selected).toBe(true);
      for (const [label, original] of fields)
        expect(findInput(label)?.props.value).toBe(original);
    });

    it('allows a skipped profile to be filled out without showing a calorie estimate or invented goals', async () => {
      await mount(
        <OnboardingFlow
          locale="fr"
          initialProfile={{ onboardingCompleted: true, onboardingStep: 0 }}
        />,
      );
      expect(allText()).toContain('Choisir un objectif');
      expect(energyCard()).toBeUndefined();
      expect(allText()).not.toContain('Estimation calorique');
      expect(allText()).not.toContain('kcal/j');
      expect(buttonById('sport-energy-toggle')).toBeUndefined();
      await press('onboarding-edit-2');
      for (const goal of fitnessGoalValues)
        expect(selected('onboarding-goal-' + goal)).toBe(false);
      expect(
        nodes('Pressable').filter((node) =>
          node.props.testID?.startsWith('onboarding-activity-'),
        ),
      ).toHaveLength(5);
      for (const level of activityLevelValues)
        expect(selected('onboarding-activity-' + level)).toBe(false);
      expect(allText()).toContain(
        onboardingFr['onboarding.sport.activityHint.pick'],
      );
      for (const level of activityLevelValues) {
        await press('onboarding-activity-' + level);
        expect(allText()).toContain(
          onboardingFr[`onboarding.sport.activityHint.${level}`],
        );
      }
      await press('onboarding-activity-VERY_ACTIVE');
      expect(allText()).toContain(
        onboardingFr['onboarding.sport.activityHint.pick'],
      );
      await press('sheet-close');
      await press('onboarding-edit-3');
      expect(findInput('Séances par semaine (0–14)')?.props.value).toBe('');
    });

    it('discards goal and activity edits on close and saves both together on confirmation', async () => {
      const onSaveStep = vi.fn();
      await mount(
        <OnboardingFlow initialProfile={profile} onSaveStep={onSaveStep} />,
      );
      const changeBoth = async () => {
        await press('onboarding-goal-ENDURANCE');
        await press('onboarding-activity-ACTIVE');
        expect(selected('onboarding-goal-ENDURANCE')).toBe(true);
        expect(selected('onboarding-activity-ACTIVE')).toBe(true);
      };

      await press('onboarding-edit-2');
      await changeBoth();
      await press('sheet-close');
      expect(onSaveStep).not.toHaveBeenCalled();

      await press('onboarding-edit-2');
      expect(selected('onboarding-goal-STRENGTH')).toBe(true);
      expect(selected('onboarding-activity-MODERATE')).toBe(true);
      await changeBoth();
      await press('onboarding-next');
      expect(onSaveStep).toHaveBeenCalledExactlyOnceWith(2, {
        fitnessGoal: 'ENDURANCE',
        activityLevel: 'ACTIVE',
      });
      expect(nodes('Modal')).toHaveLength(0);
    });

    it('edits experience and weekly sessions without showing or saving existing equipment', async () => {
      const onSaveStep = vi.fn();
      await mount(
        <OnboardingFlow
          locale="fr"
          initialProfile={{
            ...profile,
            weeklySessions: 0,
            availableEquipment: ['barbell', 'dumbbell'],
          }}
          onSaveStep={onSaveStep}
        />,
      );
      await press('onboarding-edit-3');
      expect(allText()).not.toContain('Matériel disponible');
      expect(findButton('Barre')).toBeUndefined();
      expect(findButton('Haltère')).toBeUndefined();
      expect(selected('onboarding-experience-ADVANCED')).toBe(true);
      await press('onboarding-experience-BEGINNER');
      expect(selected('onboarding-experience-BEGINNER')).toBe(true);

      const add = 'Ajouter une séance par semaine';
      const remove = 'Retirer une séance par semaine';
      const sessions = 'Séances par semaine (0–14)';
      expect(findButton(remove)?.props.accessibilityState.disabled).toBe(true);
      await tap(add);
      expect(findInput(sessions)?.props.value).toBe('1');
      await typeInto(sessions, '14');
      expect(findButton(add)?.props.accessibilityState.disabled).toBe(true);
      await tap(remove);
      await press('onboarding-next');
      expect(onSaveStep.mock.calls).toStrictEqual([
        [3, { liftingExperience: 'BEGINNER', weeklySessions: 13 }],
      ]);
    });

    it('keeps edits after a failed save and updates only the selected section on retry', async () => {
      const onSaveStep = vi.fn().mockRejectedValueOnce(new Error('DISK_FULL'));
      const onComplete = vi.fn();
      await mount(
        <OnboardingFlow
          initialProfile={profile}
          locale="fr"
          onSaveStep={onSaveStep}
          onComplete={onComplete}
        />,
      );
      await press('onboarding-edit-2');
      await tap('Maintien');
      await press('onboarding-next');
      expect(nodes('Modal')).toHaveLength(1);
      expect(allText()).toContain(onboardingFr['onboarding.error.saveFailed']);
      expect(findButton('Maintien')?.props.accessibilityState.selected).toBe(
        true,
      );
      await press('onboarding-next');
      expect(onSaveStep).toHaveBeenLastCalledWith(2, {
        fitnessGoal: 'MAINTENANCE',
        activityLevel: 'MODERATE',
      });
      expect(nodes('Modal')).toHaveLength(0);
      expect(allText()).toContain('Maintien');
      expect(onComplete).not.toHaveBeenCalled();
    });
  });

  it('edits a section from the review, validates it and returns directly to the summary', async () => {
    const onSaveStep = vi.fn();
    const onComplete = vi.fn();
    await mount(
      <OnboardingFlow
        firstRun
        initialProfile={savedAnswers}
        locale="en"
        nowDate="2026-01-01"
        onSaveStep={onSaveStep}
        onComplete={onComplete}
      />,
    );
    await tap('Edit Training Profile');
    expect(allText()).toContain('Step 4 of 6');
    expect(findButton('Skip Step')).toBeUndefined();
    await tap('Add a session per week');
    await tap('Save changes');
    expect(onSaveStep).toHaveBeenCalledWith(
      3,
      expect.objectContaining({ weeklySessions: 5 }),
    );
    expect(allText()).toContain('Step 6 of 6');
    await tap('Edit Your profile');
    await typeInto('Display name', '');
    await tap('Save changes');
    expect(allText()).toContain('Step 1 of 6');
    await tap('Back');
    expect(allText()).toContain('Step 6 of 6');
    expect(onSaveStep).toHaveBeenCalledTimes(1);
    await tap('Open Cime');
    expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'Max', weeklySessions: 5 }),
      false,
    );
  });

  it('offers opt-in calorie targets only at the final review and resets consent after going back', async () => {
    const onComplete = vi.fn();
    const checkbox = 'Use this estimate in my diary';
    await mount(
      <OnboardingFlow
        firstRun
        locale="en"
        nowDate="2026-01-01"
        initialProfile={savedAnswers}
        onComplete={onComplete}
      />,
    );
    expect(allText()).toContain('Step 6 of 6');
    expect(allText()).toContain('01/11/1997');
    expect(allText()).toContain('80 kg');
    expect(findButton(checkbox)?.props.accessibilityState.checked).toBe(false);
    await tap(checkbox);
    expect(findButton(checkbox)?.props.accessibilityState.checked).toBe(true);
    await tap('Back');
    await tap('Next');
    expect(findButton(checkbox)?.props.accessibilityState.checked).toBe(false);
    await tap(checkbox);
    await tap('Open Cime');
    expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'Max' }),
      true,
    );
  });

  it.each([
    { birthDate: '2010-03-05' },
    { birthDate: '1916-01-01', weightKg: 20, heightCm: 50 },
  ])(
    'does not offer an unsuitable estimate or block setup for %o',
    async (metrics) => {
      const onComplete = vi.fn();
      await mount(
        <OnboardingFlow
          firstRun
          locale="en"
          nowDate="2026-01-01"
          initialProfile={{ ...savedAnswers, ...metrics }}
          onComplete={onComplete}
        />,
      );
      expect(allText()).not.toContain('kcal/day');
      expect(findButton('Use this estimate in my diary')).toBeUndefined();
      await tap('Open Cime');
      expect(onComplete).toHaveBeenCalledWith(
        expect.objectContaining(metrics),
        false,
      );
    },
  );

  it('validates invalid fields inline, allows fixing, navigates across all 6 steps, toggles chips, renders live Mifflin-St Jeor preview & completes', async () => {
    const onSaveStep = vi.fn().mockResolvedValue(undefined);
    const onComplete = vi.fn().mockResolvedValue(undefined);

    await mount(
      <OnboardingFlow
        locale="en"
        nowDate="2026-09-05"
        onSaveStep={onSaveStep}
        onComplete={onComplete}
      />,
    );

    // Step 1/6 (Identity)
    expect(allText()).toContain('1/6');
    expect(allText()).toContain('Identity & Units');

    await typeInto('Display name', 'Alex Runner');
    await typeInto('Username', 'INVALID NAME');
    await tap('Next');

    // Validation blocks advancing and displays inline error
    expect(allText()).toContain('1/6');
    expect(allText()).toContain('Username must be 3–32 characters');
    expect(onSaveStep).not.toHaveBeenCalled();

    // Fix username & select metric units
    await typeInto('Username', 'alex_runner');
    await tap('kg');
    await tap('km');
    await tap('cm');
    await tap('Next');

    expect(onSaveStep).toHaveBeenCalledWith(
      0,
      expect.objectContaining({
        displayName: 'Alex Runner',
        username: 'alex_runner',
        locale: 'en',
        weightUnit: 'kg',
        distanceUnit: 'km',
        measurementUnit: 'cm',
      }),
    );

    // Step 2/6 (Body Metrics)
    expect(allText()).toContain('2/6');
    await typeInto('Height (cm)', '999');
    await tap('Next');
    expect(allText()).toContain('Height must be between 50 and 280 cm.');
    expect(allText()).toContain('2/6');

    await typeInto('Birth date (YYYY-MM-DD)', '1996-01-01');
    await tap('Male');
    await typeInto('Height (cm)', '180');
    await typeInto('Current weight (kg)', '80');
    await typeInto('Target weight (kg)', '76');
    await tap('Next');

    expect(onSaveStep).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        birthDate: '1996-01-01',
        biologicalSex: 'MALE',
        heightCm: 180,
        weightKg: 80,
        targetWeightKg: 76,
      }),
    );

    // Step 3/6 (Goals & Activity)
    expect(allText()).toContain('3/6');
    await tap('Fat loss');
    await tap('Moderately active');
    await tap('Next');

    expect(onSaveStep).toHaveBeenCalledWith(2, {
      fitnessGoal: 'FAT_LOSS',
      activityLevel: 'MODERATE',
    });

    // Step 4/6 (Training Profile — canonical equipment chips)
    expect(allText()).toContain('4/6');
    await tap('Intermediate');
    await typeInto('Weekly sessions (0–14)', '4');
    await tap('Barbell');
    await tap('Dumbbell');
    await tap('Cable');
    // Toggle Cable off again
    await tap('Cable');
    await tap('Next');

    expect(onSaveStep).toHaveBeenCalledWith(3, {
      liftingExperience: 'INTERMEDIATE',
      weeklySessions: 4,
      availableEquipment: ['barbell', 'dumbbell'],
    });

    // Step 5/6 (Dietary & Allergens)
    expect(allText()).toContain('5/6');
    await tap('High protein');
    await tap('Gluten-free');
    await tap('Peanuts');
    await tap('Milk');
    await tap('Milk'); // deselect
    await tap('Next');

    expect(onSaveStep).toHaveBeenCalledWith(4, {
      dietaryPreferences: ['high_protein', 'gluten_free'],
      allergens: ['peanuts'],
    });

    // Step 6/6 (Review + live Mifflin-St Jeor preview + explicit non-medical disclaimer)
    const reviewText = allText();
    expect(reviewText).toContain('6/6');
    expect(reviewText).toContain('Alex Runner');
    expect(reviewText).toContain('Mifflin-St Jeor');
    expect(reviewText).toContain('1780 kcal/day');
    expect(reviewText).toContain('2759 kcal/day');
    expect(reviewText).toContain('2209 kcal/day');
    expect(reviewText).toContain('not medical or dietary advice');

    // Back navigation works and returns to step 5/6
    await tap('Back');
    expect(allText()).toContain('5/6');
    await tap('Next');
    expect(allText()).toContain('6/6');

    // Finish invokes onComplete with full collected draft
    await tap('Finish');
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        displayName: 'Alex Runner',
        username: 'alex_runner',
        birthDate: '1996-01-01',
        biologicalSex: 'MALE',
        heightCm: 180,
        weightKg: 80,
        fitnessGoal: 'FAT_LOSS',
        activityLevel: 'MODERATE',
        liftingExperience: 'INTERMEDIATE',
        weeklySessions: 4,
        availableEquipment: ['barbell', 'dumbbell'],
        dietaryPreferences: ['high_protein', 'gluten_free'],
        allergens: ['peanuts'],
      }),
    );
  });

  it('supports Skip Step across optional steps, shows honest skipped-metrics notice on review, and triggers Skip All', async () => {
    const onSaveStep = vi.fn().mockResolvedValue(undefined);
    const onSkipAll = vi.fn().mockResolvedValue(undefined);

    await mount(
      <OnboardingFlow
        locale="fr"
        nowDate="2026-09-05"
        onSaveStep={onSaveStep}
        onSkipAll={onSkipAll}
      />,
    );

    expect(allText()).toContain('1/6');
    for (let i = 0; i < 5; i += 1) {
      await tap('Passer cette étape');
    }

    const reviewText = allText();
    expect(reviewText).toContain('6/6');
    expect(reviewText).toContain('Mesures corporelles non renseignées');
    expect(reviewText).not.toContain('kcal/j');

    await tap('Tout ignorer');
    expect(onSkipAll).toHaveBeenCalledTimes(1);
  });

  it('guards against double-tap while async callbacks are in flight', async () => {
    let resolveStep!: () => void;
    const pendingPromise = new Promise<void>((resolve) => {
      resolveStep = resolve;
    });
    const onSaveStep = vi.fn(() => pendingPromise);

    await mount(<OnboardingFlow locale="en" onSaveStep={onSaveStep} />);

    const nextBtn = findButton('Next');
    expect(nextBtn).toBeDefined();

    // Fire two rapid taps before the first promise settles
    await act(async () => {
      nextBtn!.props.onPress();
      nextBtn!.props.onPress();
    });

    expect(onSaveStep).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveStep();
      await pendingPromise;
    });

    expect(allText()).toContain('2/6');
  });

  it('resumes from initialProfile onboardingStep, switches locale live, and surfaces save errors cleanly', async () => {
    const onLocaleChange = vi.fn();
    const onSaveStep = vi.fn().mockRejectedValue(new Error('DISK_FULL'));

    await mount(
      <OnboardingFlow
        locale="fr"
        initialProfile={{
          displayName: 'Claire',
          onboardingStep: 0,
        }}
        onLocaleChange={onLocaleChange}
        onSaveStep={onSaveStep}
      />,
    );

    expect(allText()).toContain('Configuration du profil');
    await tap('English');
    expect(onLocaleChange).toHaveBeenCalledWith('en');
    expect(allText()).toContain('Profile Setup');

    // Failed save stays on step 1/6 and shows inline save error
    await tap('Next');
    expect(allText()).toContain('1/6');
    expect(allText()).toContain('Unable to save this step. Please try again.');
  });

  it('syncs selected weightUnit to usePreferences and adapts Step 1 labels, bounds & metric conversions for lb/in', async () => {
    const onSaveStep = vi.fn().mockResolvedValue(undefined);
    const onWeightUnitChange = vi.fn();

    await mount(
      <OnboardingFlow
        locale="en"
        nowDate="2026-09-05"
        onSaveStep={onSaveStep}
        onWeightUnitChange={onWeightUnitChange}
      />,
    );

    expect(usePreferences.getState().weightUnit).toBe('kg');
    await tap('lb');
    await tap('in');
    expect(usePreferences.getState().weightUnit).toBe('lb');
    expect(onWeightUnitChange).toHaveBeenCalledWith('lb');
    await tap('Next');

    // Step 2/6 uses imperial labels and bounds
    expect(allText()).toContain('2/6');
    expect(findInput('Height (in)')).toBeDefined();
    expect(findInput('Current weight (lb)')).toBeDefined();
    expect(findInput('Target weight (lb)')).toBeDefined();

    await typeInto('Height (in)', '999');
    await tap('Next');
    expect(allText()).toContain('Height must be between 20 and 110 in.');

    await typeInto('Height (in)', '70.9');
    await typeInto('Current weight (lb)', '176.4');
    await typeInto('Target weight (lb)', '167.6');
    await tap('Next');

    expect(onSaveStep).toHaveBeenLastCalledWith(
      1,
      expect.objectContaining({
        heightCm: 180.1,
        weightKg: 80,
        targetWeightKg: 76,
      }),
    );
  });

  it('intercepts Android hardware back on steps > 0 to return to previous step and yields on step 0', async () => {
    await mount(<OnboardingFlow locale="en" initialStep={2} />);
    expect(allText()).toContain('3/6');
    expect(backListeners.size).toBe(1);

    let handled = false;
    await act(async () => {
      for (const listener of [...backListeners]) {
        if (listener()) handled = true;
      }
    });
    expect(handled).toBe(true);
    expect(allText()).toContain('2/6');

    handled = false;
    await act(async () => {
      for (const listener of [...backListeners]) {
        if (listener()) handled = true;
      }
    });
    expect(handled).toBe(true);
    expect(allText()).toContain('1/6');
    // At step 0, no hardware back listener blocks exiting the screen
    expect(backListeners.size).toBe(0);
  });

  it('enforces >= 44pt chip touch targets and provides quick birth year presets & steppers', async () => {
    const onSaveStep = vi.fn().mockResolvedValue(undefined);
    await mount(
      <OnboardingFlow
        locale="en"
        initialStep={1}
        nowDate="2026-09-05"
        onSaveStep={onSaveStep}
      />,
    );

    const flattenStyle = (input: unknown): Record<string, unknown> => {
      if (!input) return {};
      if (typeof input === 'function') {
        return flattenStyle(input({ pressed: false }));
      }
      if (Array.isArray(input)) {
        return input.reduce<Record<string, unknown>>(
          (acc, entry) => ({ ...acc, ...flattenStyle(entry) }),
          {},
        );
      }
      return typeof input === 'object'
        ? (input as Record<string, unknown>)
        : {};
    };

    const preset1990 = root!.root.find(
      (n) =>
        String(n.type) === 'Pressable' &&
        n.props.testID === 'onboarding-birth-preset-1990',
    );
    expect(
      flattenStyle(preset1990.props.style).minHeight,
    ).toBeGreaterThanOrEqual(44);

    await act(async () => {
      preset1990.props.onPress();
    });
    expect(findInput('Birth date (YYYY-MM-DD)')?.props.value).toBe(
      '1990-01-01',
    );

    // Year steppers adjust cleanly
    const stepPlus1 = root!.root.find(
      (n) =>
        String(n.type) === 'Pressable' &&
        n.props.testID === 'onboarding-birth-step-plus1',
    );
    await act(async () => {
      stepPlus1.props.onPress();
    });
    expect(findInput('Birth date (YYYY-MM-DD)')?.props.value).toBe(
      '1991-01-01',
    );

    const stepMinus5 = root!.root.find(
      (n) =>
        String(n.type) === 'Pressable' &&
        n.props.testID === 'onboarding-birth-step-minus5',
    );
    await act(async () => {
      stepMinus5.props.onPress();
    });
    expect(findInput('Birth date (YYYY-MM-DD)')?.props.value).toBe(
      '1986-01-01',
    );

    await tap('Next');
    expect(onSaveStep).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ birthDate: '1986-01-01' }),
    );
  });
});
