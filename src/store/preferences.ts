import { create } from 'zustand';
import { z } from 'zod';
import type { TrainingInterest } from '../types/authSync';

export const preferencesSchema = z.object({
  locale: z.enum(['fr', 'en']),
  theme: z.enum(['light', 'dark', 'system']),
  weightUnit: z.enum(['kg', 'lb']),
  effort: z.enum(['RPE', 'RIR', 'OFF']),
  hapticsEnabled: z.boolean().default(true),
});

export type Preferences = z.input<typeof preferencesSchema>;
export type PreferencesState = z.output<typeof preferencesSchema> & {
  // Sourced from the active user's profile, never from device settings.
  trainingInterest: TrainingInterest;
  setHapticsEnabled: (enabled: boolean) => void;
};

export const usePreferences = create<PreferencesState>((set) => ({
  locale: 'fr',
  theme: 'system',
  weightUnit: 'kg',
  effort: 'RPE',
  trainingInterest: 'both',
  hapticsEnabled: true,
  setHapticsEnabled: (enabled: boolean) => set({ hapticsEnabled: enabled }),
}));

export function useTrainingInterest(): TrainingInterest {
  return usePreferences((s) => s.trainingInterest);
}

export function setHapticsEnabled(enabled: boolean): void {
  usePreferences.setState({ hapticsEnabled: enabled });
}
