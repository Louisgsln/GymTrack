import { create } from 'zustand';
import { z } from 'zod';

export const preferencesSchema = z.object({
  locale: z.enum(['fr', 'en']),
  theme: z.enum(['light', 'dark', 'system']),
  weightUnit: z.enum(['kg', 'lb']),
  effort: z.enum(['RPE', 'RIR', 'OFF']),
  hapticsEnabled: z.boolean().default(true),
});

export type Preferences = z.input<typeof preferencesSchema>;
export type PreferencesState = z.output<typeof preferencesSchema> & {
  setHapticsEnabled: (enabled: boolean) => void;
};

export const usePreferences = create<PreferencesState>((set) => ({
  locale: 'fr',
  theme: 'light',
  weightUnit: 'kg',
  effort: 'RPE',
  hapticsEnabled: true,
  setHapticsEnabled: (enabled: boolean) => set({ hapticsEnabled: enabled }),
}));

export function setHapticsEnabled(enabled: boolean): void {
  usePreferences.setState({ hapticsEnabled: enabled });
}
