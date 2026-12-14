import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { PhoneStepsRow } from '../src/features/integrations/PhoneStepsRow';
import {
  PhoneStepSync,
  type PhonePlatform,
} from '../src/services/phoneStepSync';
import { setup } from './helpers/database';
import { renderedText } from './helpers/renderedText';

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (s: unknown) => s },
  Linking: { openURL: vi.fn() },
  useColorScheme: () => 'dark',
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

describe('Profile phone step controls', () => {
  let system: Awaited<ReturnType<typeof setup>>;
  let service: PhoneStepSync;
  let root: ReactTestRenderer;
  const bridge = {
    getAvailability: vi.fn(async () => 'available' as const),
    requestAccess: vi.fn(async () => true),
    readSteps: vi.fn(async (_start: string, end: string) => [
      { diaryDate: end, steps: 4512 },
    ]),
    openSettings: vi.fn(async () => {}),
  };
  const button = (id: string) =>
    root.root.findAll(
      (n) => n.type.toString() === 'Pressable' && n.props.testID === id,
    )[0];
  const text = () => renderedText(root.root);
  async function tap(id: string) {
    const target = button(id);
    expect(target).toBeDefined();
    expect(target!.props.disabled).not.toBe(true);
    await act(async () => {
      await target!.props.onPress();
    });
  }
  async function mount(platform: PhonePlatform, showGarminGuide = false) {
    service = new PhoneStepSync(system.repo, platform, () => true);
    await act(async () => {
      root = create(
        <PhoneStepsRow
          locale="fr"
          service={service}
          showGarminGuide={showGarminGuide}
        />,
      );
    });
    await tap('profile-phone-steps');
  }
  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    system = await setup();
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    await service.dispose();
    system.close();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });
  it('explains the Expo Go limitation, hides the Garmin guide by default (P2-19), and shows it when enabled', async () => {
    await mount({ source: 'APPLE_HEALTH', expoGo: true, bridge: null });
    expect(text()).toContain('Expo Go');
    expect(button('phone-steps-sync')).toBeUndefined();
    expect(button('phone-steps-guide')).toBeUndefined();

    await act(async () => root.unmount());
    await service.dispose();
    await mount({ source: 'APPLE_HEALTH', expoGo: true, bridge: null }, true);
    expect(button('phone-steps-guide')).toBeDefined();
  });
  it('asks only after the user acts, distinguishes a missing HealthKit reading from zero and stops the import', async () => {
    await mount({ source: 'APPLE_HEALTH', expoGo: false, bridge });
    expect(bridge.requestAccess).not.toHaveBeenCalled();
    bridge.readSteps.mockResolvedValueOnce([]);
    await tap('phone-steps-sync');
    expect(text()).toContain('Aucun nouveau total');
    expect(text()).not.toContain('0 pas');
    await tap('phone-steps-sync');
    expect(text().replace(/\s/g, '')).toContain('4512pas');
    expect(bridge.requestAccess).toHaveBeenCalledOnce();
    await tap('phone-steps-stop');
    expect(button('phone-steps-stop')).toBeUndefined();
    expect(await system.repo.list('step_entries')).toMatchObject([
      { source: 'APPLE_HEALTH', steps: 4512 },
    ]);
  });
  it('offers Android settings when permission is denied and never reads without it', async () => {
    await mount({ source: 'HEALTH_CONNECT', expoGo: false, bridge });
    bridge.requestAccess.mockResolvedValueOnce(false);
    await tap('phone-steps-sync');
    expect(text()).toContain('Santé Connect');
    expect(text()).toContain('Lecture des pas non autorisée');
    expect(bridge.readSteps).not.toHaveBeenCalled();
    await act(async () => {
      await root.root
        .find(
          (n) =>
            n.type.toString() === 'Pressable' &&
            n.props.accessibilityLabel === 'Ouvrir Santé Connect',
        )
        .props.onPress();
    });
    expect(bridge.openSettings).toHaveBeenCalledOnce();
  });
});
