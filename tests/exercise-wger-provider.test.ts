import { describe, expect, it, vi } from 'vitest';
import {
  WGER_SEARCH_ENDPOINT,
  inferWgerTrackingType,
  mapWgerCategoryToMuscle,
  mapWgerEquipment,
  mapWgerSuggestionToExerciseInput,
  searchWgerExercises,
} from '../src/features/training/wgerProvider';
import { equipment, muscles } from '../src/features/training/taxonomy';

describe('Wger API v2 live exercise provider', () => {
  it('maps Wger categories, equipment and tracking types to canonical GymTrack taxonomy', () => {
    expect(mapWgerCategoryToMuscle('Chest', 'Incline Bench Press')).toBe(
      'upper_chest',
    );
    expect(mapWgerCategoryToMuscle('Chest', 'Flat Bench Press')).toBe('chest');
    expect(mapWgerCategoryToMuscle('Back', 'Wide Grip Pull-up')).toBe('lats');
    expect(mapWgerCategoryToMuscle('Back', 'Barbell Shrug')).toBe('traps');
    expect(mapWgerCategoryToMuscle('Arms', 'Cable Triceps Pushdown')).toBe(
      'triceps',
    );
    expect(mapWgerCategoryToMuscle('Arms', 'Barbell Curl')).toBe('biceps');
    expect(mapWgerCategoryToMuscle('Shoulders', 'Cable Face Pull')).toBe(
      'rear_delts',
    );
    expect(mapWgerCategoryToMuscle('Shoulders', 'Dumbbell Lateral Raise')).toBe(
      'side_delts',
    );
    expect(mapWgerCategoryToMuscle('Legs', 'Romanian Deadlift')).toBe(
      'hamstrings',
    );
    expect(mapWgerCategoryToMuscle('Legs', 'Barbell Hip Thrust')).toBe(
      'glutes',
    );
    expect(mapWgerCategoryToMuscle('Calves', 'Standing Calf Raise')).toBe(
      'calves',
    );
    expect(mapWgerCategoryToMuscle('Abs', 'Side Plank')).toBe('obliques');

    expect(mapWgerEquipment('Smith Machine Squat')).toBe('smith_machine');
    expect(mapWgerEquipment('EZ-Bar Curl')).toBe('ez_bar');
    expect(mapWgerEquipment('Kettlebell Swing')).toBe('kettlebell');
    expect(mapWgerEquipment('Dumbbell Row')).toBe('dumbbell');
    expect(mapWgerEquipment('Barbell Bench Press')).toBe('barbell');
    expect(mapWgerEquipment('Cable Crossover')).toBe('cable');
    expect(mapWgerEquipment('Push-up')).toBe('bodyweight');

    expect(inferWgerTrackingType('Cardio', 'Running', 'bodyweight')).toBe(
      'DISTANCE_DURATION',
    );
    expect(inferWgerTrackingType('Abs', 'Forearm Plank', 'bodyweight')).toBe(
      'DURATION',
    );
    expect(inferWgerTrackingType('Chest', 'Push-up', 'bodyweight')).toBe(
      'BODYWEIGHT_REPS',
    );
    expect(inferWgerTrackingType('Chest', 'Bench Press', 'barbell')).toBe(
      'WEIGHT_REPS',
    );
  });

  it('fetches, maps, validates and deduplicates live Wger search suggestions', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        suggestions: [
          {
            value: 'Développé couché haltères',
            data: {
              id: 101,
              base_id: 501,
              name: 'Développé couché haltères',
              category: 'Pectoraux',
              image_thumbnail: '/media/exercise-images/101.png',
              description: '<p>Descendez les haltères puis poussez.</p>',
            },
          },
          {
            // Duplicate base_id should be deduplicated
            value: 'Développé couché haltères',
            data: {
              id: 102,
              base_id: 501,
              name: 'Développé couché haltères',
              category: 'Pectoraux',
            },
          },
          {
            value: 'Kettlebell Swing',
            data: {
              id: 202,
              base_id: 502,
              name: 'Kettlebell Swing',
              category: 'Legs',
              equipment: 'Kettlebell',
            },
          },
        ],
      }),
    });

    const result = await searchWgerExercises('developpe', {
      locale: 'fr',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl] = fetchMock.mock.calls[0]!;
    expect(calledUrl).toBe(
      `${WGER_SEARCH_ENDPOINT}?term=developpe&language=french`,
    );
    expect(result.status).toBe('ok');
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      wgerId: 501,
      name: 'Développé couché haltères',
      imageThumbnail: 'https://wger.de/media/exercise-images/101.png',
      definition: {
        source: 'IMPORTED',
        primaryMuscle: 'chest',
        equipment: 'dumbbell',
        trackingType: 'WEIGHT_REPS',
        instructions: 'Descendez les haltères puis poussez.',
      },
    });
    for (const item of result.items) {
      expect(muscles.some((m) => m.id === item.definition.primaryMuscle)).toBe(
        true,
      );
      expect(equipment.some((e) => e.id === item.definition.equipment)).toBe(
        true,
      );
    }
  });

  it('skips network calls for very short search terms', async () => {
    const fetchMock = vi.fn();
    const res = await searchWgerExercises('a', {
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(res).toEqual({ status: 'ok', items: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('degrades honestly when offline, on HTTP error, or on timeout', async () => {
    const offlineFetch = vi
      .fn()
      .mockRejectedValue(new TypeError('Network request failed'));
    expect(
      await searchWgerExercises('squat', {
        fetchImpl: offlineFetch as unknown as typeof fetch,
      }),
    ).toEqual({ status: 'offline', items: [] });

    const errorFetch = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    expect(
      await searchWgerExercises('squat', {
        fetchImpl: errorFetch as unknown as typeof fetch,
      }),
    ).toEqual({ status: 'error', items: [] });

    const hangingFetch = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('The operation was aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    );
    const timedOut = await searchWgerExercises('squat', {
      timeoutMs: 30,
      fetchImpl: hangingFetch as unknown as typeof fetch,
    });
    expect(timedOut).toEqual({ status: 'timeout', items: [] });
  });

  it('ignores malformed or empty Wger suggestions safely', () => {
    expect(mapWgerSuggestionToExerciseInput({})).toBeNull();
    expect(
      mapWgerSuggestionToExerciseInput({ value: '   ', data: { name: '' } }),
    ).toBeNull();
  });
});
