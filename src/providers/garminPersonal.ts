import { z } from 'zod';
import {
  MAX_ACTIVITY_CALORIES,
  MAX_ACTIVITY_DISTANCE_METERS,
  MAX_ACTIVITY_DURATION_MINUTES,
  MAX_STEPS_PER_ENTRY,
} from '../features/health/activity';
import { enumerateDateRange } from '../features/nutrition/diaryOperations';

// Individual development only. No user-supplied server, proxy or shared API key.
const ORIGIN = 'https://personal.connectapi.garmin.com';
const TOKEN_PATH =
  '/personalapitoken-service/personal-api/personal-api-key/token';
const STEPS_PATH = '/usersummary-service/stats/steps/daily';
const SUMMARY_PATH = '/usersummary-service/usersummary/daily';
const ACTIVITIES_PATH = '/activitylist-service/activities/search/activities';
const ACTIVITY_FILE_PATH = '/download-service/files/activity';
const MAX_DAYS = 28;
const MAX_BODY_BYTES = 32 * 1024;
const MAX_PAGE_BYTES = 1024 * 1024;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const PAGE_SIZE = 25;
const MAX_PAGES = 8;
const REQUEST_TIMEOUT_MS = 12_000;

type Failure = 'AUTH' | 'LIMIT' | 'UNAVAILABLE' | 'INVALID_DATA';

export class GarminPersonalError extends Error {
  constructor(public readonly code: Failure) {
    super(code);
    this.name = 'GarminPersonalError';
  }
}

async function boundedBytes(
  response: Response,
  limit: number,
): Promise<Uint8Array> {
  if (Number(response.headers.get('content-length')) > limit) {
    throw new GarminPersonalError('INVALID_DATA');
  }
  // React Native's standard fetch may have no streaming response body.
  if (!response.body?.getReader) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > limit) throw new GarminPersonalError('INVALID_DATA');
    return bytes;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > limit) {
        void reader.cancel().catch(() => undefined);
        throw new GarminPersonalError('INVALID_DATA');
      }
      chunks.push(value);
      length += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function boundedText(response: Response, limit = MAX_BODY_BYTES) {
  if (response.status === 204) return '';
  if (!response.body?.getReader) {
    if (Number(response.headers.get('content-length')) > limit)
      throw new GarminPersonalError('INVALID_DATA');
    const text = await response.text();
    if (
      text.length > limit ||
      new TextEncoder().encode(text).byteLength > limit
    )
      throw new GarminPersonalError('INVALID_DATA');
    return text;
  }
  return new TextDecoder().decode(await boundedBytes(response, limit));
}

async function request<T>(
  fetcher: typeof fetch,
  path: string,
  authorization: string,
  readBody: (response: Response) => Promise<T>,
  accept = 'application/json',
): Promise<T> {
  const tokenRequest = path === TOKEN_PATH;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new GarminPersonalError('UNAVAILABLE'));
    }, REQUEST_TIMEOUT_MS);
  });
  const read = async () => {
    const response = await fetcher(ORIGIN + path, {
      method: tokenRequest ? 'POST' : 'GET',
      headers: {
        Authorization: authorization,
        Accept: tokenRequest ? '*/*' : accept,
        'Cache-Control': 'no-store',
      },
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    });
    if (response.redirected || (response.url && response.url !== ORIGIN + path))
      throw new GarminPersonalError('UNAVAILABLE');
    if (response.status === 401 || response.status === 403) {
      throw new GarminPersonalError('AUTH');
    }
    if (response.status === 429) throw new GarminPersonalError('LIMIT');
    if (!response.ok) throw new GarminPersonalError('UNAVAILABLE');
    return readBody(response);
  };
  try {
    return await Promise.race([read(), timeout]);
  } catch (error) {
    controller.abort();
    // Never propagate request headers, response bodies, or fetch error details.
    if (error instanceof GarminPersonalError) throw error;
    throw new GarminPersonalError('UNAVAILABLE');
  } finally {
    clearTimeout(timer);
  }
}

async function getData(
  fetcher: typeof fetch,
  path: string,
  bearer: string,
  limit = MAX_BODY_BYTES,
): Promise<unknown> {
  const raw = await request(fetcher, path, bearer, (response) =>
    boundedText(response, limit),
  );
  if (!raw.trim()) return null;
  try {
    return JSON.parse(raw);
  } catch {
    throw new GarminPersonalError('INVALID_DATA');
  }
}

// StepsDailyStatDTO and UserDailySummaryDto share these fields.
// https://developer.garmin.com/gc-developer-program/personal/swagger-docs/
const reading = z.object({
  calendarDate: z.string(),
  totalSteps: z.number().int().min(0).max(MAX_STEPS_PER_ENTRY).nullish(),
});
const dailySteps = z.array(reading).max(MAX_DAYS);
const dailySummary = reading.partial();

async function getSummarySteps(
  fetcher: typeof fetch,
  date: string,
  bearer: string,
) {
  // Only extract the step count. The other wellness data stays out of Cime.
  const raw = await getData(
    fetcher,
    SUMMARY_PATH + '?calendarDate=' + date,
    bearer,
  );
  if (raw === null) return;
  const summary = dailySummary.safeParse(raw);
  if (!summary.success) throw new GarminPersonalError('INVALID_DATA');
  const { calendarDate, totalSteps } = summary.data;
  if (totalSteps == null) return;
  if (calendarDate !== date) throw new GarminPersonalError('INVALID_DATA');
  return totalSteps;
}

function dateRange(startDate: string, endDate: string) {
  try {
    return enumerateDateRange(startDate, endDate, MAX_DAYS);
  } catch {
    throw new GarminPersonalError('INVALID_DATA');
  }
}

async function getBearer(key: string, fetcher: typeof fetch) {
  const apiKey = key.trim();
  if (!/^[\x21-\x7e]{1,8192}$/.test(apiKey))
    throw new GarminPersonalError('AUTH');
  // Garmin's token exchange returns a bare JWT, not a JSON response.
  const token = (
    await request(fetcher, TOKEN_PATH, 'ApiKey ' + apiKey, boundedText)
  ).trim();
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token))
    throw new GarminPersonalError('INVALID_DATA');
  return 'Bearer ' + token;
}

export async function fetchGarminPersonalSteps(
  key: string,
  startDate: string,
  endDate: string,
  fetcher: typeof fetch = fetch,
): Promise<{ diaryDate: string; steps: number }[]> {
  const days = dateRange(startDate, endDate);
  const bearer = await getBearer(key, fetcher);
  const raw = await getData(
    fetcher,
    [STEPS_PATH, startDate, endDate].join('/'),
    bearer,
  );
  const range = dailySteps.safeParse(raw ?? []);
  if (!range.success) throw new GarminPersonalError('INVALID_DATA');
  const remaining = new Set(days);
  const result: { diaryDate: string; steps: number }[] = [];
  for (const { calendarDate, totalSteps } of range.data) {
    if (!remaining.delete(calendarDate))
      throw new GarminPersonalError('INVALID_DATA');
    // A missing reading must never reset a previously synchronized total.
    if (totalSteps != null)
      result.push({ diaryDate: calendarDate, steps: totalSteps });
  }
  if (!result.some(({ diaryDate }) => diaryDate === endDate)) {
    try {
      const steps = await getSummarySteps(fetcher, endDate, bearer);
      if (steps != null) result.push({ diaryDate: endDate, steps });
    } catch (error) {
      // An optional summary outage should not prevent importing valid days.
      if (
        !result.length ||
        !(error instanceof GarminPersonalError) ||
        error.code === 'AUTH'
      )
        throw error;
    }
  }
  return result.sort((a, b) => a.diaryDate.localeCompare(b.diaryDate));
}

export type GarminRunSummary = {
  id: string;
  title: string;
  date: string;
  startedAt: string;
  seconds: number;
  meters: number;
  calories?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  avgCadence?: number;
  gain?: number;
};

// Garmin Connect Personal API v1, Activity > SummarizedActivityDTO.
// https://developer.garmin.com/gc-developer-program/personal/swagger-docs/
// Never round a JSON int64 ID into a different activity's download URL.
const activityId = z
  .string()
  .regex(/^[1-9]\d{0,18}$/)
  .refine((id) => id.length < 19 || id <= '9223372036854775807');
const activityTime = z
  .string()
  .transform((value) => value.replace(' ', 'T'))
  .pipe(z.iso.datetime({ local: true, precision: 0 }));
const activityPage = z
  .array(
    z.object({
      activityId: z.union([z.int().positive().transform(String), activityId]),
      activityName: z.string().trim().nullish(),
      activityType: z.object({
        typeKey: z.string(),
        parentTypeId: z.int().nullish(),
      }),
      startTimeLocal: activityTime,
      startTimeGMT: activityTime,
      duration: z
        .number()
        .nonnegative()
        .max(MAX_ACTIVITY_DURATION_MINUTES * 60)
        .nullish(),
      distance: z
        .number()
        .nonnegative()
        .max(MAX_ACTIVITY_DISTANCE_METERS)
        .nullish(),
      calories: z.number().nonnegative().max(MAX_ACTIVITY_CALORIES).nullish(),
      averageHR: z.number().nonnegative().max(255).nullish(),
      maxHR: z.number().nonnegative().max(255).nullish(),
      averageRunningCadenceInStepsPerMinute: z
        .number()
        .nonnegative()
        .max(500)
        .nullish(),
      elevationGain: z
        .number()
        .nonnegative()
        .max(MAX_ACTIVITY_DISTANCE_METERS)
        .nullish(),
    }),
  )
  .max(PAGE_SIZE);

export async function fetchGarminRunList(
  key: string,
  startDate: string,
  endDate: string,
  fetcher: typeof fetch = fetch,
): Promise<GarminRunSummary[]> {
  const days = new Set(dateRange(startDate, endDate));
  const bearer = await getBearer(key, fetcher);
  const runs = new Map<string, GarminRunSummary>();
  const path =
    ACTIVITIES_PATH +
    '?activityType=running&startDate=' +
    startDate +
    '&endDate=' +
    endDate +
    '&limit=' +
    PAGE_SIZE;
  for (let page = 0; page < MAX_PAGES; page++) {
    const raw = await getData(
      fetcher,
      path + '&start=' + page * PAGE_SIZE,
      bearer,
      MAX_PAGE_BYTES,
    );
    const parsed = activityPage.safeParse(raw ?? []);
    if (!parsed.success) throw new GarminPersonalError('INVALID_DATA');
    for (const activity of parsed.data) {
      const { activityId: id, activityType, duration, distance } = activity;
      // Garmin's running type has id 1. Trail and treadmill runs are subtypes.
      if (
        activityType.typeKey !== 'running' &&
        activityType.parentTypeId !== 1 &&
        !activityType.typeKey.endsWith('_running')
      )
        continue;
      // The local calendar day may differ from the UTC day or the phone's day.
      const date = activity.startTimeLocal.slice(0, 10);
      if (!days.has(date)) throw new GarminPersonalError('INVALID_DATA');
      if (!duration || Math.round(duration) === 0 || !distance || runs.has(id))
        continue;
      const avgHeartRate =
        activity.averageHR != null ? Math.round(activity.averageHR) : 0;
      const maxHeartRate =
        activity.maxHR != null ? Math.round(activity.maxHR) : 0;
      const avgCadence =
        activity.averageRunningCadenceInStepsPerMinute != null
          ? Math.round(activity.averageRunningCadenceInStepsPerMinute)
          : 0;
      runs.set(id, {
        id,
        title: activity.activityName?.slice(0, 160) || 'Garmin',
        date,
        startedAt: activity.startTimeGMT.slice(0, 19) + '.000Z',
        seconds: Math.round(duration),
        meters: distance,
        ...(activity.calories != null && { calories: activity.calories }),
        ...(avgHeartRate > 0 && { avgHeartRate }),
        ...(maxHeartRate > 0 && { maxHeartRate }),
        ...(avgCadence > 0 && { avgCadence }),
        ...(activity.elevationGain != null && { gain: activity.elevationGain }),
      });
    }
    if (parsed.data.length < PAGE_SIZE) return [...runs.values()];
  }
  throw new GarminPersonalError('LIMIT');
}

// GET /download-service/files/activity/{activityId} returns the original
// activity in an application/x-zip-compressed archive. The importer handles
// extraction and FIT validation. Never follow a download URL from a response.
export async function fetchGarminRunFile(
  key: string,
  id: string,
  fetcher: typeof fetch = fetch,
): Promise<Uint8Array> {
  if (!activityId.safeParse(id).success)
    throw new GarminPersonalError('INVALID_DATA');
  const bearer = await getBearer(key, fetcher);
  const bytes = await request(
    fetcher,
    ACTIVITY_FILE_PATH + '/' + id,
    bearer,
    (response) => boundedBytes(response, MAX_FILE_BYTES),
    'application/x-zip-compressed, application/zip, application/octet-stream',
  );
  const zip =
    bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
  const fit =
    bytes[8] === 0x2e &&
    bytes[9] === 0x46 &&
    bytes[10] === 0x49 &&
    bytes[11] === 0x54;
  if (!zip && !fit) throw new GarminPersonalError('INVALID_DATA');
  return bytes;
}
