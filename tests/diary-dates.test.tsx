import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useDiaryDates } from '../src/features/nutrition/useDiaryDates';

let root: ReactTestRenderer | undefined;
let changeState: ((state: string) => void) | undefined;

vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_event: string, listener: (state: string) => void) => {
      changeState = listener;
      return {
        remove: () => {
          changeState = undefined;
        },
      };
    },
  },
}));

function Dates({ date }: ReturnType<typeof useDiaryDates>) {
  return <>{date}</>;
}

function Diary({
  initialDate,
  todayDate,
}: {
  initialDate?: string;
  todayDate?: string;
}) {
  return <Dates {...useDiaryDates(initialDate, todayDate)} />;
}

const dates = () =>
  root!.root.findByType(Dates).props as ReturnType<typeof useDiaryDates>;

async function mount(initialDate?: string, todayDate?: string) {
  await act(async () => {
    root = create(<Diary initialDate={initialDate} todayDate={todayDate} />);
  });
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59));
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  expect(changeState).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('follows consecutive local midnights, including a daylight saving transition', async () => {
  vi.setSystemTime(new Date(2026, 2, 28, 23, 59, 59));
  await mount();
  expect(dates().date).toBe('2026-03-28');
  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  expect(dates()).toMatchObject({
    date: '2026-03-29',
    resolvedToday: '2026-03-29',
  });
  const untilMidnight = new Date(2026, 2, 30).getTime() - Date.now();
  await act(async () => {
    vi.advanceTimersByTime(untilMidnight - 1);
  });
  expect(dates().date).toBe('2026-03-29');
  await act(async () => {
    vi.advanceTimersByTime(1);
  });
  expect(dates().date).toBe('2026-03-30');
});

it('keeps an explicitly selected date until the user returns to today', async () => {
  await mount('2026-12-30');
  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  expect(dates()).toMatchObject({
    date: '2026-12-30',
    resolvedToday: '2027-01-01',
  });
  await act(async () => dates().setDate('2026-12-25'));
  expect(dates().date).toBe('2026-12-25');
  await act(async () => dates().setDate(dates().resolvedToday));
  await act(async () => {
    vi.advanceTimersByTime(86400000);
  });
  expect(dates().date).toBe('2027-01-02');
});

it('catches up on resume and schedules the next local midnight', async () => {
  await mount('2026-12-31');
  await act(async () => changeState!('background'));
  expect(vi.getTimerCount()).toBe(0);
  vi.setSystemTime(new Date(2027, 0, 3, 23, 59, 59));
  await act(async () => changeState!('active'));
  expect(dates().date).toBe('2027-01-03');
  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  expect(dates().date).toBe('2027-01-04');
});

it('uses an explicit calendar reference without subscribing to the device clock', async () => {
  await mount(undefined, '2026-03-31');
  expect(changeState).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
  expect(dates().date).toBe('2026-03-31');
  await act(async () => root!.update(<Diary todayDate="2026-04-01" />));
  expect(dates()).toMatchObject({
    date: '2026-04-01',
    resolvedToday: '2026-04-01',
  });
});
