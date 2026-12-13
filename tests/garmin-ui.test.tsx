import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AppState, Linking } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GarminAutoSync } from '../src/features/integrations/GarminAutoSync';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GarminRow } from '../src/features/integrations/GarminRow';
import {
  GarminPersonalError,
  type fetchGarminPersonalSteps,
} from '../src/providers/garminPersonal';
import { createMemorySessionStore } from '../src/providers/supabaseAuth';
import { GarminSync } from '../src/services/garminSync';
import { setup } from './helpers/database';
import { renderedText } from './helpers/renderedText';

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (v: unknown) => v },
  Linking: { openURL: vi.fn() },
  AppState: {
    currentState: 'active',
    addEventListener: vi.fn(() => ({ remove: vi.fn() })),
  },
  useColorScheme: () => 'dark',
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

describe('Personal Garmin controls', () => {
  let system: Awaited<ReturnType<typeof setup>>;
  let service: GarminSync;
  let root: ReactTestRenderer;
  const read = vi.fn<typeof fetchGarminPersonalSteps>();
  const byId = (id: string) =>
    root.root.find((n) => typeof n.type === 'string' && n.props.testID === id);
  const tap = async (id: string) =>
    act(async () => {
      expect(byId(id).props.disabled).not.toBe(true);
      await byId(id).props.onPress();
    });
  const enter = async (value: string) =>
    act(async () => {
      byId('garmin-key').props.onChangeText(value);
    });
  const text = () => renderedText(root.root);

  beforeEach(async () => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    system = await setup();
    service = new GarminSync(
      system.repo,
      createMemorySessionStore(),
      () => true,
      read,
    );
    read.mockReset().mockResolvedValue([]);
    await act(async () => {
      root = create(<GarminRow locale="fr" service={service} />);
    });
    await tap('profile-garmin');
  });
  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    await service.dispose();
    system.close();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('updates both dashboards, waits out the cooldown across app switches, and pauses in background', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(new Date(2026, 1, 1, 12));
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    await act(async () => {
      root.update(
        <QueryClientProvider client={client}>
          <GarminAutoSync service={service} />
        </QueryClientProvider>,
      );
    });
    const onState = vi.mocked(AppState.addEventListener).mock.calls[0]![1];
    read.mockImplementation(async (_key, _start, end) => [
      { diaryDate: end, steps: 1234 },
    ]);
    expect(read).not.toHaveBeenCalled();
    await service.connect('test-key');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['progress'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['today'] });
    invalidate.mockClear();
    const minute = 60000;
    onState('background');
    await vi.advanceTimersByTimeAsync(12 * minute);
    onState('active');
    await vi.advanceTimersByTimeAsync(3 * minute - 1);
    expect(read).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(read).toHaveBeenCalledTimes(2);
    expect(invalidate).not.toHaveBeenCalled();
    onState('background');
    await vi.advanceTimersByTimeAsync(45 * minute);
    expect(read).toHaveBeenCalledTimes(2);
    onState('active');
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(3);
    await service.disconnect();
    await vi.advanceTimersByTimeAsync(40 * minute);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('only opens Garmin on demand, masks pasted input and never retains a cancelled key', async () => {
    expect(read).not.toHaveBeenCalled();
    await tap('garmin-create');
    expect(Linking.openURL).toHaveBeenCalledWith(
      'https://connect.garmin.com/app/settings/personalApiToken',
    );
    expect(byId('garmin-key').props.secureTextEntry).toBe(true);
    expect(byId('garmin-connect').props.disabled).toBe(true);
    await enter('example-key');
    expect(byId('garmin-connect').props.disabled).toBe(false);
    expect(JSON.stringify(root.toJSON())).not.toContain('example-key');
    await act(async () => {
      root.root.find((n) => String(n.type) === 'Modal').props.onRequestClose();
    });
    await tap('profile-garmin');
    expect(byId('garmin-connect').props.disabled).toBe(true);
    expect(read).not.toHaveBeenCalled();
  });

  it('clears rejected keys, handles a day without a reading, refreshes and disconnects', async () => {
    read.mockRejectedValueOnce(new GarminPersonalError('AUTH'));
    await enter('invalid-example');
    await tap('garmin-connect');
    expect(text()).toContain('Clé refusée');
    expect(byId('garmin-connect').props.disabled).toBe(true);
    await enter('fresh-example');
    await tap('garmin-connect');
    expect(text()).toContain('Dernière synchro');
    expect(text()).toContain('Aucun relevé');
    read.mockImplementationOnce(async (_key, _start, end) => [
      { diaryDate: end, steps: 8000 },
    ]);
    await tap('garmin-sync');
    expect(text()).not.toContain('Aucun relevé');
    expect(text().replace(/\s/g, '')).toContain('Aujourd’hui·8000pas');
    expect(read).toHaveBeenCalledTimes(3);
    await tap('garmin-disconnect');
    expect(byId('garmin-connect').props.disabled).toBe(true);
    expect(text()).not.toContain('Dernière synchro');
    expect(await system.repo.list('step_entries')).toMatchObject([
      { steps: 8000 },
    ]);
  });

  it('offers reimport after a local deletion instead of showing an unexplained success time', async () => {
    read.mockImplementation(async (_key, _start, end) => [
      { diaryDate: end, steps: 0 },
    ]);
    await enter('sample');
    await tap('garmin-connect');
    expect(text()).toContain('Aujourd’hui · 0 pas');
    await act(async () => {
      root.root.find((n) => String(n.type) === 'Modal').props.onRequestClose();
    });
    const [entry] = await system.repo.list('step_entries');
    await system.healthProgress.deleteStepEntry(entry!.id);
    await tap('profile-garmin');
    expect(text()).toContain('Réimporter les pas du jour');
    expect(text()).not.toContain('Aujourd’hui · 0 pas');
    await tap('garmin-sync');
    expect(text()).toContain('Aujourd’hui · 0 pas');
    expect(text()).not.toContain('Réimporter les pas du jour');
  });
});
