import { describe, expect, it, vi } from 'vitest';
import {
  GarminPersonalError,
  fetchGarminPersonalSteps,
} from '../src/providers/garminPersonal';

const start = '2024-02-28';
const end = '2024-03-01';
const key = 'fixture-personal-key';
const jwt = 'fixture.header.signature';
const total = { calendarDate: end, totalSteps: 8941 };

function withSteps(response: Response) {
  return vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(jwt + '\n'))
    .mockResolvedValueOnce(response);
}

describe('Garmin Connect Personal daily steps', () => {
  it('exchanges the key directly and sends only the short-lived token to the steps resource', async () => {
    const http = withSteps(
      Response.json([
        { ...total, stepGoal: 10_000, totalDistance: 6500 },
        { calendarDate: '2024-02-29', totalSteps: null },
        { calendarDate: start, totalSteps: 0 },
      ]),
    );
    expect(
      await fetchGarminPersonalSteps(' ' + key + ' ', start, end, http),
    ).toEqual([
      { diaryDate: start, steps: 0 },
      { diaryDate: end, steps: 8941 },
    ]);
    expect(http).toHaveBeenCalledTimes(2);
    expect(http).toHaveBeenNthCalledWith(
      1,
      'https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token',
      expect.objectContaining({
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        headers: expect.objectContaining({
          Accept: '*/*',
          Authorization: 'ApiKey ' + key,
        }),
      }),
    );
    expect(http).toHaveBeenNthCalledWith(
      2,
      'https://personal.connectapi.garmin.com/usersummary-service/stats/steps/daily/2024-02-28/2024-03-01',
      expect.objectContaining({
        method: 'GET',
        credentials: 'omit',
        redirect: 'error',
        headers: expect.objectContaining({
          Accept: 'application/json',
          Authorization: 'Bearer ' + jwt,
        }),
      }),
    );
  });

  it('accepts 28 calendar days and treats 204 from both resources as no data', async () => {
    const http = withSteps(
      new Response(null, { status: 204 }),
    ).mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(
      await fetchGarminPersonalSteps(key, '2024-02-03', end, http),
    ).toEqual([]);
    expect(http).toHaveBeenCalledTimes(3);
  });

  it('uses the same bearer for a missing final day and keeps only steps from the summary', async () => {
    const http = withSteps(
      Response.json([
        { calendarDate: start, totalSteps: 1800 },
        { calendarDate: '2024-02-29', stepGoal: 6000 },
      ]),
    ).mockResolvedValueOnce(
      Response.json({ ...total, totalKilocalories: 1000, userProfileId: 123 }),
    );
    expect(await fetchGarminPersonalSteps(key, start, end, http)).toEqual([
      { diaryDate: start, steps: 1800 },
      { diaryDate: end, steps: 8941 },
    ]);
    expect(http).toHaveBeenCalledTimes(3);
    expect(http).toHaveBeenNthCalledWith(
      3,
      'https://personal.connectapi.garmin.com/usersummary-service/usersummary/daily?calendarDate=2024-03-01',
      expect.objectContaining({
        method: 'GET',
        credentials: 'omit',
        redirect: 'error',
        headers: expect.objectContaining({
          Accept: 'application/json',
          Authorization: 'Bearer ' + jwt,
        }),
      }),
    );
  });

  it.each([
    { range: [{ calendarDate: end, totalSteps: null }] },
    { range: [{ calendarDate: end }] },
    { range: [] },
    { range: null },
  ])(
    'checks the summary for a missing reading and accepts an explicit zero %#',
    async ({ range }) => {
      const http = withSteps(Response.json(range)).mockResolvedValueOnce(
        Response.json({ calendarDate: end, totalSteps: 0 }),
      );
      expect(await fetchGarminPersonalSteps(key, start, end, http)).toEqual([
        { diaryDate: end, steps: 0 },
      ]);
    },
  );

  it('never replaces an explicit zero from the range with another reading', async () => {
    const http = withSteps(
      Response.json([{ calendarDate: end, totalSteps: 0 }]),
    );
    expect(await fetchGarminPersonalSteps(key, end, end, http)).toEqual([
      { diaryDate: end, steps: 0 },
    ]);
    expect(http).toHaveBeenCalledTimes(2);
  });

  it.each([
    null,
    {},
    { calendarDate: end },
    { calendarDate: end, totalSteps: null },
  ])('does not invent a reading for an empty summary %#', async (summary) => {
    const http = withSteps(Response.json([])).mockResolvedValueOnce(
      Response.json(summary),
    );
    expect(await fetchGarminPersonalSteps(key, start, end, http)).toEqual([]);
  });

  it.each([
    { totalSteps: 100 },
    { ...total, calendarDate: start },
    { ...total, totalSteps: -1 },
    { ...total, totalSteps: 1.5 },
    { ...total, totalSteps: 250001 },
    { ...total, totalSteps: '300' },
  ])(
    'requires a valid count and an exact date from the daily summary %#',
    async (summary) => {
      const http = withSteps(Response.json([])).mockResolvedValueOnce(
        Response.json(summary),
      );
      await expect(
        fetchGarminPersonalSteps(key, start, end, http),
      ).rejects.toMatchObject({ code: 'INVALID_DATA' });
    },
  );

  it.each([401, 403])(
    'reports a summary authentication error %s even with valid previous days',
    async (status) => {
      const http = withSteps(
        Response.json([{ calendarDate: start, totalSteps: 1100 }]),
      ).mockResolvedValueOnce(new Response(key, { status }));
      await expect(
        fetchGarminPersonalSteps(key, start, end, http),
      ).rejects.toMatchObject({ code: 'AUTH', message: 'AUTH' });
    },
  );

  it.each([429, 503])(
    'retains previous days on summary outage %s but surfaces the failure if no valid days exist',
    async (status) => {
      const http = withSteps(
        Response.json([{ calendarDate: start, totalSteps: 1100 }]),
      ).mockResolvedValueOnce(new Response(jwt, { status }));
      expect(await fetchGarminPersonalSteps(key, start, end, http)).toEqual([
        { diaryDate: start, steps: 1100 },
      ]);
      const noDays = withSteps(Response.json([])).mockResolvedValueOnce(
        new Response(jwt, { status }),
      );
      await expect(
        fetchGarminPersonalSteps(key, start, end, noDays),
      ).rejects.toMatchObject({
        code: status === 429 ? 'LIMIT' : 'UNAVAILABLE',
      });
    },
  );

  it.each([
    ['2024-02-02', end],
    ['2023-02-29', '2023-03-01'],
    [end, start],
    [start, end + '/extra'],
  ])(
    'rejects invalid date ranges %s – %s before making requests',
    async (from, to) => {
      const http = vi.fn<typeof fetch>();
      await expect(
        fetchGarminPersonalSteps(key, from, to, http),
      ).rejects.toMatchObject({ code: 'INVALID_DATA' });
      expect(http).not.toHaveBeenCalled();
    },
  );

  it('rejects malformed personal keys before making requests', async () => {
    const http = vi.fn<typeof fetch>();
    await expect(
      fetchGarminPersonalSteps('abc\r\nOther: header', start, end, http),
    ).rejects.toMatchObject({ code: 'AUTH' });
    expect(http).not.toHaveBeenCalled();
  });

  it.each([
    [401, 'AUTH'],
    [403, 'AUTH'],
    [429, 'LIMIT'],
    [500, 'UNAVAILABLE'],
  ])(
    'maps HTTP %s errors for either request without forwarding response content',
    async (status, code) => {
      for (const http of [
        vi
          .fn<typeof fetch>()
          .mockResolvedValueOnce(new Response(key, { status })),
        withSteps(new Response(jwt, { status })),
      ]) {
        await expect(
          fetchGarminPersonalSteps(key, start, end, http),
        ).rejects.toMatchObject({ code, message: code });
      }
    },
  );

  it('refuses to pass an HTML page on as a token', async () => {
    const http = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('<html>Page</html>'));
    await expect(
      fetchGarminPersonalSteps(key, start, end, http),
    ).rejects.toMatchObject({ code: 'INVALID_DATA' });
    expect(http).toHaveBeenCalledTimes(1);
  });

  it.each([
    { bad: [total, total] },
    { bad: [total, { calendarDate: '2024-03-02', totalSteps: 2 }] },
    { bad: [total, { calendarDate: '2024-02-30', totalSteps: 3 }] },
    { bad: [total, { calendarDate: start, totalSteps: 1.5 }] },
    { bad: [total, { calendarDate: start, totalSteps: 250001 }] },
    { bad: [total, { calendarDate: start, totalSteps: -5 }] },
    { bad: [{ calendarDate: start, totalSteps: '22' }] },
    { bad: [{ totalSteps: 22 }] },
    { bad: { steps: [total] } },
  ])('does not partially import a bad response %#', async ({ bad }) => {
    const http = withSteps(Response.json(bad));
    await expect(
      fetchGarminPersonalSteps(key, start, end, http),
    ).rejects.toMatchObject({ code: 'INVALID_DATA' });
  });

  it('rejects oversized JSON, including streamed content with no declared size', async () => {
    const http = withSteps(
      Response.json([{ ...total, metadata: 'a'.repeat(50_000) }]),
    );
    await expect(
      fetchGarminPersonalSteps(key, start, end, http),
    ).rejects.toMatchObject({ code: 'INVALID_DATA' });
  });

  it('supports React Native fetch responses without a body stream', async () => {
    const response = Response.json([total]);
    const raw = await response.text();
    Object.defineProperties(response, {
      body: { value: undefined },
      text: { value: async () => raw },
    });
    const http = withSteps(response);
    expect(await fetchGarminPersonalSteps(key, end, end, http)).toEqual([
      { diaryDate: end, steps: 8941 },
    ]);
  });

  it('aborts stalled requests even if the transport ignores cancellation', async () => {
    vi.useFakeTimers();
    try {
      const http = vi
        .fn<typeof fetch>()
        .mockImplementation(() => new Promise<Response>(() => {}));
      const check = expect(
        fetchGarminPersonalSteps(key, start, end, http),
      ).rejects.toMatchObject({ code: 'UNAVAILABLE' });
      await vi.advanceTimersByTimeAsync(15_000);
      await check;
      expect(http).toHaveBeenCalledTimes(1);
      expect(http.mock.calls[0]![1]?.signal?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not leak transport errors', async () => {
    const http = vi.fn<typeof fetch>().mockRejectedValue(new Error(key));
    const error = await fetchGarminPersonalSteps(key, start, end, http).catch(
      (err: unknown) => err,
    );
    expect(error).toBeInstanceOf(GarminPersonalError);
    expect(JSON.stringify(error)).not.toContain(key);
    expect(String(error)).not.toContain(key);
  });
});
