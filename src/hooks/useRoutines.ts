import { useQuery } from '@tanstack/react-query';
import { useServices } from '../providers/AppProvider';
export function useRoutines() {
  const { routines, routineFolders } = useServices();
  const query = useQuery({
    queryKey: ['routines'],
    queryFn: () => routineFolders.library(),
  });
  return {
    routines,
    ...query,
    data: query.data?.routines,
    folders: query.data?.folders,
  };
}
export function useRoutineSummaries(ids: string[]) {
  const { routineFolders } = useServices();
  return useQuery({
    queryKey: ['routines', 'summaries', ids],
    queryFn: () => routineFolders.summaries(ids),
    enabled: ids.length > 0,
    refetchOnMount: 'always',
  });
}
export function useRoutine(id: string) {
  const { routines } = useServices();
  return {
    routines,
    ...useQuery({
      queryKey: ['routines', id],
      queryFn: () => routines.detail(id),
    }),
  };
}
