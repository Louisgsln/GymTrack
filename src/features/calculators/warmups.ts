import { z } from 'zod';
import { fromKg, toKg } from '../training/calculations';
import { DomainError } from '../../utils/errors';

export const MAX_WARMUP_STAGES = 8;
export const warmupConfigurationSchema = z
  .object({
    unit: z.enum(['kg', 'lb']),
    increment: z
      .number()
      .finite()
      .min(0.001)
      .max(2000)
      .refine((n) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-7),
    stages: z
      .array(
        z
          .object({
            percent: z.number().finite().min(0.1).max(99.9).multipleOf(0.1),
            reps: z.number().int().min(1).max(10000),
          })
          .strict(),
      )
      .min(2)
      .max(MAX_WARMUP_STAGES),
  })
  .strict()
  .refine(({ stages }) =>
    stages.every((s, i) => i === 0 || s.percent > stages[i - 1]!.percent),
  );
export type WarmupConfiguration = z.infer<typeof warmupConfigurationSchema>;
export function defaultWarmupConfiguration(
  unit: 'kg' | 'lb',
): WarmupConfiguration {
  return {
    unit,
    increment: unit === 'kg' ? 2.5 : 5,
    stages: [
      { percent: 40, reps: 8 },
      { percent: 60, reps: 5 },
      { percent: 80, reps: 3 },
    ],
  };
}
export function parseWarmupNumber(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  return /^\d+(\.\d{1,3})?$/.test(normalized) ? Number(normalized) : null;
}
/** Round down in the chosen unit; never manufacture duplicate or zero-load stages. */
export function calculateWarmups(weightKg: number, input: unknown) {
  z.number().finite().positive().max(2000).parse(weightKg);
  const config = warmupConfigurationSchema.parse(input);
  const workingWeight = fromKg(weightKg, config.unit);
  const incrementTicks = Math.round(config.increment * 1000);
  let previous = 0;
  return config.stages.map(({ percent, reps }) => {
    const desiredTicks = (workingWeight * 1000 * percent) / 100;
    const ticks =
      Math.floor(desiredTicks / incrementTicks + 1e-10) * incrementTicks;
    const weight = ticks / 1000;
    const kg = toKg(weight, config.unit);
    if (weight <= previous || kg >= weightKg || kg <= 0)
      throw new DomainError('WARMUP_PROGRESSION');
    previous = weight;
    return { percent, reps, weight, weightKg: kg };
  });
}
