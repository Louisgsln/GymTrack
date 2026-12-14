import { useEffect, useRef, useState } from 'react';
import { Sheet } from '../../components/mobile';
import { useTranslation } from '../../i18n/useTranslation';
import { reportError } from '../../utils/errors';
import { WorkoutStoryEditor, type StoryOptions } from './WorkoutStoryEditor';
import type { WorkoutStoryData } from './WorkoutStoryArt';
import { exportWorkoutStory } from './workoutStoryFile';

const storyMessages = {
  saved: 'storySaved',
  denied: 'storyDenied',
  unavailable: 'storyUnavailable',
  saveFailed: 'storySaveFailed',
  error: 'workoutShareFailed',
} as const;

interface Props {
  story: WorkoutStoryData;
  onClose(): void;
}

export function WorkoutShare({ story, onClose }: Props) {
  const t = useTranslation();
  const [options, setOptions] = useState<StoryOptions>({
    variant: 'essentiel',
    darkText: false,
  });
  const [status, setStatus] = useState<
    'idle' | 'pending' | keyof typeof storyMessages
  >('idle');
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const pending = status === 'pending';
  const share = async (
    action: 'save' | 'share',
    render: () => Promise<string>,
  ) => {
    if (busy.current) return;
    busy.current = true;
    setStatus('pending');
    try {
      const png = await render();
      if (!mounted.current) return;
      const result = await exportWorkoutStory(png, action, t('shareWorkout'));
      if (mounted.current) setStatus(result === 'shared' ? 'idle' : result);
    } catch (error) {
      reportError('workout-share', error);
      if (mounted.current)
        setStatus(action === 'save' ? 'saveFailed' : 'error');
    } finally {
      busy.current = false;
    }
  };
  return (
    <Sheet
      visible
      fixedBody="fit"
      title={t('shareWorkout')}
      closeLabel={t('closeWorkoutShare')}
      closeDisabled={pending}
      onClose={() => {
        if (!busy.current) onClose();
      }}
    >
      <WorkoutStoryEditor
        data={story}
        pending={pending}
        message={
          status === 'idle' || status === 'pending'
            ? undefined
            : t(storyMessages[status])
        }
        saved={status === 'saved'}
        options={options}
        onChange={(changes) => {
          setOptions((previous) => ({ ...previous, ...changes }));
          setStatus('idle');
        }}
        onExport={share}
      />
    </Sheet>
  );
}
