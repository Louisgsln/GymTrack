import { exerciseSchema } from '../../types/entities';
import { normalizeExerciseSearch } from './exerciseSearch';

export function parseExerciseAliases(value: string, name: string) {
  const seen = new Set([normalizeExerciseSearch(name)]);
  const aliases = value
    .split(/[,;\n]/)
    .map((value) => value.trim())
    .filter((value) => {
      const key = normalizeExerciseSearch(value);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return exerciseSchema.shape.aliases.unwrap().safeParse(aliases);
}
