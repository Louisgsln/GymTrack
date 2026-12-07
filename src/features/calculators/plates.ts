import { z } from 'zod';

export const MAX_PLATE_TYPES = 24;
export const MAX_PLATES = 200;
const ticks = (value: number) => Math.round(value * 1000);
const mass = z
  .number()
  .finite()
  .min(0)
  .max(2000)
  .refine(
    (v) => (v === 0 || ticks(v) > 0) && Math.abs(v * 1000 - ticks(v)) < 1e-7,
    'THREE_DECIMALS_MAX',
  )
  .transform((v) => ticks(v) / 1000);
export const plateConfigurationSchema = z
  .object({
    unit: z.enum(['kg', 'lb']),
    targetWeight: mass,
    barWeight: mass,
    plates: z
      .array(
        z
          .object({
            weight: mass.refine((v) => v > 0),
            count: z.number().int().min(0).max(MAX_PLATES),
          })
          .strict(),
      )
      .max(MAX_PLATE_TYPES),
  })
  .strict()
  .refine(
    (v) => v.plates.reduce((sum, p) => sum + p.count, 0) <= MAX_PLATES,
    'TOO_MANY_PLATES',
  );
export type PlateConfiguration = z.infer<typeof plateConfigurationSchema>;
export function parsePlateMass(value: string): number | null {
  const text = value.trim();
  if (!/^\d+(?:[.,]\d{1,3})?$/.test(text)) return null;
  const parsed = mass.safeParse(Number(text.replace(',', '.')));
  return parsed.success ? parsed.data : null;
}
export function parsePlateCount(value: string): number | null {
  return /^\d+$/.test(value.trim()) && Number(value) <= MAX_PLATES
    ? Number(value)
    : null;
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
export type PlateResult = {
  status: 'EXACT' | 'BELOW' | 'BELOW_BAR';
  achievedWeight: number | null;
  shortfall: number | null;
  perSide: { weight: number; count: number }[];
  plateCount: number;
};

/** Bounded minimum-coin DP in integer thousandths, reduced by the GCD.
 * Each coin is a pair of identical plates; inventory counts individual plates.
 * Monotone queues make each denomination O(capacity), independent of its count.
 */
export function calculatePlates(input: unknown): PlateResult {
  const config = plateConfigurationSchema.parse(input);
  const target = ticks(config.targetWeight),
    bar = ticks(config.barWeight);
  if (target < bar)
    return {
      status: 'BELOW_BAR',
      achievedWeight: null,
      shortfall: null,
      perSide: [],
      plateCount: 0,
    };
  const inventory = new Map<number, number>();
  for (const p of config.plates)
    inventory.set(
      ticks(p.weight),
      (inventory.get(ticks(p.weight)) ?? 0) + p.count,
    );
  const coins = [...inventory]
    .map(([weight, count]) => ({ weight, pairs: Math.floor(count / 2) }))
    .filter((p) => p.pairs > 0)
    .sort((a, b) => b.weight - a.weight);
  const divisor = coins.reduce((d, p) => gcd(d, 2 * p.weight), 0) || 1;
  const capacity = Math.min(
    Math.floor((target - bar) / divisor),
    coins.reduce((sum, p) => sum + ((2 * p.weight) / divisor) * p.pairs, 0),
  );
  const unreachable = 32767;
  let costs = new Int16Array(capacity + 1).fill(unreachable);
  costs[0] = 0;
  const choices: Uint8Array[] = [];
  const queue = new Int32Array(capacity + 1);
  for (const coin of coins) {
    const weight = (2 * coin.weight) / divisor;
    const next = new Int16Array(capacity + 1).fill(unreachable);
    const used = new Uint8Array(capacity + 1);
    for (let residue = 0; residue < Math.min(weight, capacity + 1); residue++) {
      let head = 0,
        tail = 0;
      for (
        let k = 0, position = residue;
        position <= capacity;
        k++, position += weight
      ) {
        while (head < tail && queue[head]! < k - coin.pairs) head++;
        if (costs[position]! !== unreachable) {
          const score = costs[position]! - k;
          while (
            head < tail &&
            costs[residue + queue[tail - 1]! * weight]! - queue[tail - 1]! >
              score
          )
            tail--;
          queue[tail++] = k;
        }
        if (head < tail) {
          const selected = queue[head]!;
          next[position] = costs[residue + selected * weight]! + k - selected;
          used[position] = k - selected;
        }
      }
    }
    costs = next;
    choices.push(used);
  }
  let best = capacity;
  while (costs[best] === unreachable) best--;
  let remaining = best;
  const perSide: PlateResult['perSide'] = [];
  for (let i = coins.length - 1; i >= 0; i--) {
    const count = choices[i]![remaining]!;
    if (count) perSide.push({ weight: coins[i]!.weight / 1000, count });
    remaining -= (count * 2 * coins[i]!.weight) / divisor;
  }
  perSide.reverse();
  const achieved = bar + best * divisor;
  return {
    status: achieved === target ? 'EXACT' : 'BELOW',
    achievedWeight: achieved / 1000,
    shortfall: (target - achieved) / 1000,
    perSide,
    plateCount: 2 * costs[best]!,
  };
}
