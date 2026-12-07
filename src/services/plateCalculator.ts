import { z } from 'zod';
import type { EntityRepository } from '../repositories/entities';
import {
  plateConfigurationSchema,
  type PlateConfiguration,
} from '../features/calculators/plates';

const storedSchema = z
  .object({ version: z.literal(1), configuration: plateConfigurationSchema })
  .strict();
export class PlateCalculatorService {
  constructor(private readonly repo: EntityRepository) {}
  private key(unit: 'kg' | 'lb') {
    return `plate-calculator:${this.repo.ownerId}:${unit}`;
  }
  load() {
    return this.repo.db.transaction(async (tx) => {
      const result: Record<'kg' | 'lb', PlateConfiguration | null> = {
        kg: null,
        lb: null,
      };
      for (const unit of ['kg', 'lb'] as const) {
        const row = await tx.first<{ value: string }>(
          'SELECT value FROM local_settings WHERE key=?',
          [this.key(unit)],
        );
        if (row) {
          const stored = storedSchema.parse(JSON.parse(row.value));
          if (stored.configuration.unit !== unit)
            throw new Error('INVALID_PLATE_UNIT');
          result[unit] = stored.configuration;
        }
      }
      return result;
    });
  }
  save(input: unknown) {
    const configuration = plateConfigurationSchema.parse(input);
    return this.repo.db.transaction((tx) =>
      tx.run(
        'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        [
          this.key(configuration.unit),
          JSON.stringify({ version: 1, configuration }),
        ],
      ),
    );
  }
}
