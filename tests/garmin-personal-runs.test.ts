import { describe, expect, it, vi } from 'vitest';
import {
  fetchGarminRunFile,
  fetchGarminRunList,
} from '../src/providers/garminPersonal';

const origin = 'https://personal.connectapi.garmin.com';
const key = 'fixture-personal-key';
const jwt = 'fixture.header.signature';
const day = '2026-08-31';
const activity = {
  activityId: 12345678901,
  activityType: { typeKey: 'running', typeId: 1, parentTypeId: 17 },
  activityName: '  Sortie du soir ',
  startTimeLocal: day + ' 22:15:04',
  startTimeGMT: '2026-09-01 03:15:04',
  duration: 2400.93,
  elapsedDuration: 2601,
  distance: 8143.2,
};

function withData(response: Response) {
  return vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(jwt))
    .mockResolvedValueOnce(response);
}

describe('Garmin Connect Personal running summaries', () => {
  it('uses the local date, UTC start, timer time and running cadence in steps/min', async () => {
    const http = withData(
      Response.json([
        {
          ...activity,
          averageHR: 143.8,
          maxHR: 172,
          averageRunningCadenceInStepsPerMinute: 166.1,
          calories: 312,
          caloriesEstimated: 1306,
          elevationGain: 27,
          ownerDisplayName: 'private',
          startLatitude: 30,
        },
      ]),
    );
    await expect(
      fetchGarminRunList(key, day, day, http),
    ).resolves.toStrictEqual([
      {
        id: '12345678901',
        title: 'Sortie du soir',
        date: day,
        startedAt: '2026-09-01T03:15:04.000Z',
        seconds: 2401,
        meters: 8143.2,
        calories: 312,
        avgHeartRate: 144,
        maxHeartRate: 172,
        avgCadence: 166,
        gain: 27,
      },
    ]);
    expect(http).toHaveBeenCalledTimes(2);
    expect(http).toHaveBeenNthCalledWith(
      2,
      origin +
        '/activitylist-service/activities/search/activities?activityType=running&startDate=' +
        day +
        '&endDate=' +
        day +
        '&limit=25&start=0',
      expect.objectContaining({
        method: 'GET',
        credentials: 'omit',
        redirect: 'error',
        headers: expect.objectContaining({
          Authorization: 'Bearer ' + jwt,
          Accept: 'application/json',
        }),
      }),
    );
  });

  it('keeps running subtypes, omits missing measurements and excludes other sports and empty runs', async () => {
    const http = withData(
      Response.json([
        {
          ...activity,
          activityType: { typeKey: 'trail_running', parentTypeId: 1 },
          averageHR: null,
          maxHR: 0,
          calories: 0,
          elevationGain: 0,
        },
        { ...activity, activityId: 2, activityType: { typeKey: 'cycling' } },
        { ...activity, activityId: 3, distance: null },
        { ...activity, activityId: 4, duration: 0 },
      ]),
    );
    const runs = await fetchGarminRunList(key, day, day, http);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      id: String(activity.activityId),
      calories: 0,
      gain: 0,
    });
    expect(runs[0]).not.toHaveProperty('avgHeartRate');
    expect(runs[0]).not.toHaveProperty('maxHeartRate');
    expect(runs[0]).not.toHaveProperty('avgCadence');
  });

  it('paginates using one bearer and deduplicates overlapping results', async () => {
    const first = Array.from({ length: 25 }, (_, i) => ({
      ...activity,
      activityId: i + 1,
    }));
    const http = withData(Response.json(first)).mockResolvedValueOnce(
      Response.json([first.at(-1), activity]),
    );
    const runs = await fetchGarminRunList(key, day, day, http);
    expect(runs).toHaveLength(26);
    expect(runs.at(-1)?.id).toBe('12345678901');
    expect(http).toHaveBeenCalledTimes(3);
    expect(http.mock.calls[2]![0]).toContain('&start=25');
  });

  it.each([
    { activityId: Number.MAX_SAFE_INTEGER + 1 },
    { activityId: '4/other' },
    { startTimeGMT: '2026-02-29 12:00:00' },
    { startTimeLocal: '2026-09-01 02:00:00' },
    { distance: -1 },
  ])('rejects invalid summaries %#', async (patch) => {
    const http = withData(Response.json([{ ...activity, ...patch }]));
    await expect(fetchGarminRunList(key, day, day, http)).rejects.toMatchObject(
      { code: 'INVALID_DATA' },
    );
  });

  it('checks dates and keys before contacting Garmin', async () => {
    const http = vi.fn<typeof fetch>();
    await expect(
      fetchGarminRunList(key, day, day + '&extra', http),
    ).rejects.toMatchObject({ code: 'INVALID_DATA' });
    await expect(
      fetchGarminRunList('bad\nkey', day, day, http),
    ).rejects.toMatchObject({ code: 'AUTH' });
    expect(http).not.toHaveBeenCalled();
  });
});

describe('Garmin Connect Personal activity download', () => {
  it('fetches the original ZIP as binary bytes on non-streaming transports', async () => {
    const bytes = Uint8Array.of(0x50, 0x4b, 3, 4, 0xf0, 0x80);
    const response = new Response(bytes);
    Object.defineProperties(response, {
      body: { value: undefined },
      arrayBuffer: { value: async () => bytes.buffer },
    });
    const http = withData(response);
    expect(await fetchGarminRunFile(key, '57', http)).toEqual(bytes);
    expect(http).toHaveBeenNthCalledWith(
      2,
      origin + '/download-service/files/activity/57',
      expect.objectContaining({
        credentials: 'omit',
        redirect: 'error',
        method: 'GET',
        headers: expect.objectContaining({
          Accept: expect.stringContaining('application/x-zip-compressed'),
          Authorization: 'Bearer ' + jwt,
        }),
      }),
    );
  });

  it('preserves a raw FIT payload for the downstream decoder', async () => {
    const bytes = Uint8Array.of(
      14,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0x2e,
      0x46,
      0x49,
      0x54,
      0,
      0,
    );
    expect(
      await fetchGarminRunFile(key, '1', withData(new Response(bytes))),
    ).toEqual(bytes);
  });

  it.each(['../1', '0', '-1', '2?a=3', ' 4', '9223372036854775808'])(
    'rejects invalid int64 activity IDs %s without sending the key',
    async (id) => {
      const http = vi.fn<typeof fetch>();
      await expect(fetchGarminRunFile(key, id, http)).rejects.toMatchObject({
        code: 'INVALID_DATA',
      });
      expect(http).not.toHaveBeenCalled();
    },
  );

  it('rejects redirects, invalid file data and oversized responses without leaking their content', async () => {
    const redirected = new Response(key);
    Object.defineProperty(redirected, 'url', {
      value: 'https://other.invalid/activity',
    });
    for (const [response, code] of [
      [redirected, 'UNAVAILABLE'],
      [new Response(key, { status: 403 }), 'AUTH'],
      [new Response(key, { status: 429 }), 'LIMIT'],
      [new Response('<html>' + key), 'INVALID_DATA'],
      [
        new Response(key, { headers: { 'Content-Length': '8388609' } }),
        'INVALID_DATA',
      ],
      [new Response(new Uint8Array(8388609)), 'INVALID_DATA'],
    ] as const) {
      await expect(
        fetchGarminRunFile(key, '57', withData(response)),
      ).rejects.toMatchObject({ code, message: code });
    }
  });
});
