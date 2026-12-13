import { z } from 'zod';
import { MAX_STEPS_PER_ENTRY } from '../features/health/activity';
import { enumerateDateRange } from '../features/nutrition/diaryOperations';

// Individual development only. No user-supplied server, proxy or shared API key.
const ORIGIN = 'https://personal.connectapi.garmin.com';
const TOKEN_PATH =
  '/personalapitoken-service/personal-api/personal-api-key/token';
const STEPS_PATH = '/usersummary-service/stats/steps/daily';
const SUMMARY_PATH = '/usersummary-service/usersummary/daily';
const MAX_DAYS = 28;
const MAX_BODY_BYTES = 32 * 1024;
const REQUEST_TIMEOUT_MS = 12_000;

type Failure = 'AUTH' | 'LIMIT' | 'UNAVAILABLE' | 'INVALID_DATA';

export class GarminPersonalError extends Error {
  constructor(public readonly code: Failure) {
    super(code);
    this.name = 'GarminPersonalError';
  }
}

async function boundedText(response: Response): Promise<string> {
  if (Number(response.headers.get('content-length')) > MAX_BODY_BYTES) {
    throw new GarminPersonalError('INVALID_DATA');
  }
  // React Native's standard fetch may have no streaming response body.
  if (!response.body?.getReader) {
    const text = await response.text();
    if (text.length > MAX_BODY_BYTES)
      throw new GarminPersonalError('INVALID_DATA');
    return text;
  }

  const reader = response.body.getReader();
  const bytes = new Uint8Array(MAX_BODY_BYTES);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return new TextDecoder().decode(bytes.subarray(0, length));
      if (length + value.byteLength > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => undefined);
        throw new GarminPersonalError('INVALID_DATA');
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

async function request(
  fetcher: typeof fetch,
  path: string,
  authorization: string,
): Promise<string> {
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
        Accept: tokenRequest ? '*/*' : 'application/json',
        'Cache-Control': 'no-store',
      },
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    });
    if (response.redirected) throw new GarminPersonalError('UNAVAILABLE');
    if (response.status === 401 || response.status === 403) {
      throw new GarminPersonalError('AUTH');
    }
    if (response.status === 429) throw new GarminPersonalError('LIMIT');
    if (!response.ok) throw new GarminPersonalError('UNAVAILABLE');
    if (response.status === 204) return '';
    return boundedText(response);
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
): Promise<unknown> {
  const raw = await request(fetcher, path, bearer);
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
  // Only extract the step count. The other wellness data stays out of Orbit.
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

export async function fetchGarminPersonalSteps(
  key: string,
  startDate: string,
  endDate: string,
  fetcher: typeof fetch = fetch,
): Promise<{ diaryDate: string; steps: number }[]> {
  const apiKey = key.trim();
  if (!/^[\x21-\x7e]{1,8192}$/.test(apiKey))
    throw new GarminPersonalError('AUTH');
  let days: string[];
  try {
    days = enumerateDateRange(startDate, endDate, MAX_DAYS);
  } catch {
    throw new GarminPersonalError('INVALID_DATA');
  }
  // Garmin's token exchange returns a bare JWT, not a JSON response.
  const token = (await request(fetcher, TOKEN_PATH, 'ApiKey ' + apiKey)).trim();
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token))
    throw new GarminPersonalError('INVALID_DATA');
  const bearer = 'Bearer ' + token;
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
