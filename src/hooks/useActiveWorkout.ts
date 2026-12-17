import { useQuery } from '@tanstack/react-query';
import { useServices } from '../providers/AppProvider';
import { workoutSchema, type Workout } from '../types/entities';

export function useActiveWorkout() {
  const { authSync } = useServices();
  return useQuery<Workout | null>({
    queryKey: ['training', 'active'],
    queryFn: async () => {
      const row = await authSync.db.first<{ payload: string }>(
        `SELECT payload FROM workouts WHERE owner_id = ? AND status = 'ACTIVE' LIMIT 1`,
        [authSync.ownerId],
      );
      return row ? workoutSchema.parse(JSON.parse(row.payload)) : null;
    },
  });
}
