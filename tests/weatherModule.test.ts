import { describe, it, expect, vi } from 'vitest';
import {
  addCalendarDays,
  diffCalendarDays,
  getExpectedHoursInLocalDay,
  getLocalDayStartUtcMs,
  getTodayInTimezone,
  utcSecondsToFieldLocal,
} from '../services/timezoneUtils';
import {
  WeatherApiError,
  buildDailyAggregates,
  detectMissingHours,
  mergeHourlySeries,
  parseOpenMeteoResponse,
  toValidNumber,
  validateCoordinates,
} from '../services/weatherQuality';
import {
  computeMultiSpraySchedule,
  extractSuitableSprayHours,
  fetchCombinedWeather,
} from '../services/weatherEngine';
import {
  evaluateAlternariaDay,
  evaluateBacterialDay,
  evaluateGrayMoldDay,
  evaluateLateBlightDay,
} from '../services/diseaseModels';
import { buildPredictionResult } from '../hooks/usePredictionEngine';
import { weatherExtraTranslations, type SupportedLang } from '../i18nWeatherExtras';
import type { HourlyData, PredictionInput } from '../types';

/**
 * Helper to synthesize realistic Open-Meteo JSON payloads with unixtime + timezone metadata.
 */
function buildMockOpenMeteoPayload(params: {
  timezone: string;
  utcOffsetSeconds: number;
  startLocalDate: string;
  endLocalDate: string;
  hourlyOverrides?: (unixSec: number, localDate: string, localHour: number) => Partial<{
    temperature_2m: number | null;
    relative_humidity_2m: number | null;
    dew_point_2m: number | null;
    precipitation: number | null;
    rain: number | null;
    wind_speed_10m: number | null;
    wind_gusts_10m: number | null;
    shortwave_radiation: number | null;
    vapour_pressure_deficit: number | null;
  }>;
  dailyPrecipOverride?: Record<string, number | null>;
}) {
  const startUtcMs = getLocalDayStartUtcMs(params.startLocalDate, params.timezone);
  const endNextLocalDate = addCalendarDays(params.endLocalDate, 1);
  const endUtcMs = getLocalDayStartUtcMs(endNextLocalDate, params.timezone);

  const time: number[] = [];
  const temperature_2m: (number | null)[] = [];
  const relative_humidity_2m: (number | null)[] = [];
  const dew_point_2m: (number | null)[] = [];
  const precipitation: (number | null)[] = [];
  const rain: (number | null)[] = [];
  const wind_speed_10m: (number | null)[] = [];
  const wind_gusts_10m: (number | null)[] = [];
  const shortwave_radiation: (number | null)[] = [];
  const vapour_pressure_deficit: (number | null)[] = [];

  const dailyTotals = new Map<string, number>();

  for (let tsMs = startUtcMs; tsMs < endUtcMs; tsMs += 3_600_000) {
    const unixSec = Math.floor(tsMs / 1000);
    const local = utcSecondsToFieldLocal(unixSec, params.timezone);
    const ov = params.hourlyOverrides?.(unixSec, local.localDate, local.localHour) ?? {};

    const temp = 'temperature_2m' in ov ? ov.temperature_2m! : 20;
    const rh = 'relative_humidity_2m' in ov ? ov.relative_humidity_2m! : 75;
    const dp = 'dew_point_2m' in ov ? ov.dew_point_2m! : 15;
    const precip = 'precipitation' in ov ? ov.precipitation! : 0;
    const r = 'rain' in ov ? ov.rain! : precip;
    const ws = 'wind_speed_10m' in ov ? ov.wind_speed_10m! : 8;
    const wg = 'wind_gusts_10m' in ov ? ov.wind_gusts_10m! : 14;
    const rad = 'shortwave_radiation' in ov ? ov.shortwave_radiation! : 350;
    const vpd = 'vapour_pressure_deficit' in ov ? ov.vapour_pressure_deficit! : 0.65;

    time.push(unixSec);
    temperature_2m.push(temp);
    relative_humidity_2m.push(rh);
    dew_point_2m.push(dp);
    precipitation.push(precip);
    rain.push(r);
    wind_speed_10m.push(ws);
    wind_gusts_10m.push(wg);
    shortwave_radiation.push(rad);
    vapour_pressure_deficit.push(vpd);

    dailyTotals.set(local.localDate, (dailyTotals.get(local.localDate) ?? 0) + (precip ?? 0));
  }

  const dailyTime: number[] = [];
  const dailyPrecip: (number | null)[] = [];
  let cursor = params.startLocalDate;
  while (cursor <= params.endLocalDate) {
    dailyTime.push(Math.floor(getLocalDayStartUtcMs(cursor, params.timezone) / 1000));
    if (params.dailyPrecipOverride && cursor in params.dailyPrecipOverride) {
      dailyPrecip.push(params.dailyPrecipOverride[cursor]);
    } else {
      dailyPrecip.push(Math.round((dailyTotals.get(cursor) ?? 0) * 100) / 100);
    }
    cursor = addCalendarDays(cursor, 1);
  }

  return {
    latitude: 0,
    longitude: 0,
    timezone: params.timezone,
    timezone_abbreviation: params.timezone,
    utc_offset_seconds: params.utcOffsetSeconds,
    hourly: {
      time,
      temperature_2m,
      relative_humidity_2m,
      dew_point_2m,
      precipitation,
      rain,
      wind_speed_10m,
      wind_gusts_10m,
      shortwave_radiation,
      vapour_pressure_deficit,
    },
    daily: {
      time: dailyTime,
      precipitation_sum: dailyPrecip,
    },
  };
}

function makeResponse(body: any, status = 200, headers: Record<string, string> = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (k: string) => headers[k] ?? headers[k.toLowerCase()] ?? null,
    },
    json: async () => body,
  } as unknown as Response;
}

describe('1. Timezones & 5 Target Regions (Ukraine, India, Kenya, USA, UK)', () => {
  const regions = [
    { name: 'Ukraine', lat: 46.75, lon: 33.36, tz: 'Europe/Kyiv', offset: 10800 },
    { name: 'India', lat: 19.076, lon: 72.8777, tz: 'Asia/Kolkata', offset: 19800 },
    { name: 'Kenya', lat: 0.0, lon: 36.8219, tz: 'Africa/Nairobi', offset: 10800 },
    { name: 'USA', lat: 41.8781, lon: -87.6298, tz: 'America/Chicago', offset: -18000 },
    { name: 'United Kingdom', lat: 51.5074, lon: 0.0, tz: 'Europe/London', offset: 3600 },
  ];

  for (const region of regions) {
    it(`fetches and normalizes weather accurately in ${region.name} (${region.tz}) using timezone=auto & unixtime`, async () => {
      const nowMs = Date.UTC(2025, 6, 15, 12, 0, 0); // 2025-07-15 12:00 UTC
      const fieldToday = getTodayInTimezone(region.tz, nowMs);
      const startDate = fieldToday;
      const endDate = addCalendarDays(fieldToday, 5);
      const contextStart = addCalendarDays(fieldToday, -7);

      const capturedUrls: string[] = [];
      const mockFetch = vi.fn(async (url: string | URL | Request) => {
        const urlStr = String(url);
        capturedUrls.push(urlStr);
        const payload = buildMockOpenMeteoPayload({
          timezone: region.tz,
          utcOffsetSeconds: region.offset,
          startLocalDate: contextStart,
          endLocalDate: endDate,
        });
        return makeResponse(payload);
      }) as unknown as typeof fetch;

      const result = await fetchCombinedWeather(region.lat, region.lon, startDate, endDate, {
        mode: 'forecast',
        nowMs,
        fetchImpl: mockFetch,
        retryDelayMs: 0,
      });

      // Verify Open-Meteo query parameters
      expect(capturedUrls.length).toBeGreaterThanOrEqual(1);
      const parsedUrl = new URL(capturedUrls[0]);
      expect(parsedUrl.searchParams.get('timezone')).toBe('auto');
      expect(parsedUrl.searchParams.get('timeformat')).toBe('unixtime');
      expect(parsedUrl.searchParams.get('temperature_unit')).toBe('celsius');
      expect(parsedUrl.searchParams.get('wind_speed_unit')).toBe('kmh');
      expect(parsedUrl.searchParams.get('precipitation_unit')).toBe('mm');
      const hourlyParam = parsedUrl.searchParams.get('hourly')!;
      for (const reqField of [
        'temperature_2m',
        'relative_humidity_2m',
        'dew_point_2m',
        'precipitation',
        'rain',
        'wind_speed_10m',
        'wind_gusts_10m',
        'shortwave_radiation',
        'vapour_pressure_deficit',
      ]) {
        expect(hourlyParam).toContain(reqField);
      }

      // Verify timezone metadata & completeness
      expect(result.meta.timezone).toBe(region.tz);
      expect(result.meta.qualitySummary.completenessPercent).toBe(100);
      expect(result.meta.contextPeriod).toEqual({
        startDate: contextStart,
        endDate: addCalendarDays(startDate, -1),
      });
      // 7 context days + 6 requested days (inclusive) = 13 daily summaries
      expect(result.daily.length).toBe(13);
      expect(result.hourly[0].dewPoint).toBe(15);
      expect(result.hourly[0].windGusts).toBe(14);
      expect(result.hourly[0].shortwaveRadiation).toBe(350);
      expect(result.hourly[0].vapourPressureDeficit).toBe(0.65);
    });
  }
});

describe('2. Zero Coordinates & Validation', () => {
  it('accepts zero latitude (Kenya equator) and zero longitude (UK prime meridian)', () => {
    expect(() => validateCoordinates(0, 36.82)).not.toThrow();
    expect(() => validateCoordinates(51.5074, 0)).not.toThrow();
    expect(() => validateCoordinates(0, 0)).not.toThrow();
  });

  it('rejects out-of-range or NaN coordinates', () => {
    expect(() => validateCoordinates(91, 0)).toThrow(WeatherApiError);
    expect(() => validateCoordinates(-90.1, 10)).toThrow(WeatherApiError);
    expect(() => validateCoordinates(10, 181)).toThrow(WeatherApiError);
    expect(() => validateCoordinates(Number.NaN, 0)).toThrow(WeatherApiError);
  });
});

describe('3. Midnight Crossing & Half-Hour Offsets', () => {
  it('converts UTC timestamps across midnight accurately for positive (+5:30 India, +3 Kyiv) and negative (-5 Chicago) timezones', () => {
    // 2025-07-15 22:30:00 UTC
    const unixSec = Math.floor(Date.UTC(2025, 6, 15, 22, 30, 0) / 1000);

    // India (UTC+5:30) -> already 2025-07-16 04:00
    const india = utcSecondsToFieldLocal(unixSec, 'Asia/Kolkata');
    expect(india.localDate).toBe('2025-07-16');
    expect(india.localHour).toBe(4);
    expect(india.localMinute).toBe(0);

    // Kyiv summer (UTC+3) -> already 2025-07-16 01:30
    const kyiv = utcSecondsToFieldLocal(unixSec, 'Europe/Kyiv');
    expect(kyiv.localDate).toBe('2025-07-16');
    expect(kyiv.localHour).toBe(1);

    // Chicago summer (CDT, UTC-5) -> still 2025-07-15 17:30
    const chicago = utcSecondsToFieldLocal(unixSec, 'America/Chicago');
    expect(chicago.localDate).toBe('2025-07-15');
    expect(chicago.localHour).toBe(17);

    // Next hour (2025-07-16 04:30:00 UTC) -> still 2025-07-15 23:30 in Chicago, then 05:30 UTC is 2025-07-16 00:30
    const beforeChicagoMidnight = utcSecondsToFieldLocal(
      Math.floor(Date.UTC(2025, 6, 16, 4, 0, 0) / 1000),
      'America/Chicago'
    );
    const afterChicagoMidnight = utcSecondsToFieldLocal(
      Math.floor(Date.UTC(2025, 6, 16, 5, 0, 0) / 1000),
      'America/Chicago'
    );
    expect(beforeChicagoMidnight.localDate).toBe('2025-07-15');
    expect(beforeChicagoMidnight.localHour).toBe(23);
    expect(afterChicagoMidnight.localDate).toBe('2025-07-16');
    expect(afterChicagoMidnight.localHour).toBe(0);
  });
});

describe('4. Daylight Saving Time (DST) Transitions', () => {
  it('calculates 23h spring-forward and 25h fall-back local day durations accurately', () => {
    // Ukraine (Europe/Kyiv) 2025: spring forward Mar 30 (23h), fall back Oct 26 (25h)
    expect(getExpectedHoursInLocalDay('2025-03-29', 'Europe/Kyiv')).toBe(24);
    expect(getExpectedHoursInLocalDay('2025-03-30', 'Europe/Kyiv')).toBe(23);
    expect(getExpectedHoursInLocalDay('2025-10-26', 'Europe/Kyiv')).toBe(25);

    // UK (Europe/London) 2025: Mar 30 (23h), Oct 26 (25h)
    expect(getExpectedHoursInLocalDay('2025-03-30', 'Europe/London')).toBe(23);
    expect(getExpectedHoursInLocalDay('2025-10-26', 'Europe/London')).toBe(25);

    // USA (America/Chicago) 2025: Mar 9 (23h), Nov 2 (25h)
    expect(getExpectedHoursInLocalDay('2025-03-09', 'America/Chicago')).toBe(23);
    expect(getExpectedHoursInLocalDay('2025-11-02', 'America/Chicago')).toBe(25);

    // Kenya & India (no DST): always 24h
    expect(getExpectedHoursInLocalDay('2025-03-30', 'Africa/Nairobi')).toBe(24);
    expect(getExpectedHoursInLocalDay('2025-10-26', 'Asia/Kolkata')).toBe(24);
  });

  it('computes 100% completeness for 23-hour spring-forward and 25-hour fall-back days', () => {
    const springPayload = buildMockOpenMeteoPayload({
      timezone: 'Europe/Kyiv',
      utcOffsetSeconds: 10800,
      startLocalDate: '2025-03-30',
      endLocalDate: '2025-03-30',
    });
    expect(springPayload.hourly.time.length).toBe(23);
    const parsedSpring = parseOpenMeteoResponse(springPayload, 'archive', 'Europe/Kyiv');
    const aggSpring = buildDailyAggregates(parsedSpring.hourly, { fieldTimeZone: 'Europe/Kyiv' });
    expect(aggSpring.daily[0].expectedHours).toBe(23);
    expect(aggSpring.daily[0].observedHours).toBe(23);
    expect(aggSpring.daily[0].completenessPercent).toBe(100);

    const fallPayload = buildMockOpenMeteoPayload({
      timezone: 'Europe/Kyiv',
      utcOffsetSeconds: 7200,
      startLocalDate: '2025-10-26',
      endLocalDate: '2025-10-26',
    });
    expect(fallPayload.hourly.time.length).toBe(25);
    const parsedFall = parseOpenMeteoResponse(fallPayload, 'archive', 'Europe/Kyiv');
    const aggFall = buildDailyAggregates(parsedFall.hourly, { fieldTimeZone: 'Europe/Kyiv' });
    expect(aggFall.daily[0].expectedHours).toBe(25);
    expect(aggFall.daily[0].observedHours).toBe(25);
    expect(aggFall.daily[0].completenessPercent).toBe(100);
  });
});

describe('5. Merging History & Forecast, Source Priority, Duplicates & Missing Hours', () => {
  it('merges archive and forecast series, deduplicates overlaps with deterministic priority, and fills archive lag nulls', () => {
    const tz = 'Europe/Kyiv';
    const fieldToday = '2025-07-15';

    // Archive covers July 13..14, but July 14 has null core values (simulating ERA5 reanalysis lag)
    const archivePayload = buildMockOpenMeteoPayload({
      timezone: tz,
      utcOffsetSeconds: 10800,
      startLocalDate: '2025-07-13',
      endLocalDate: '2025-07-14',
      hourlyOverrides: (_u, date) =>
        date === '2025-07-14'
          ? { temperature_2m: null, relative_humidity_2m: null, precipitation: null }
          : { temperature_2m: 19.5 },
    });

    // Forecast covers July 13..15 with temperature 21.0
    const forecastPayload = buildMockOpenMeteoPayload({
      timezone: tz,
      utcOffsetSeconds: 10800,
      startLocalDate: '2025-07-13',
      endLocalDate: '2025-07-15',
      hourlyOverrides: () => ({ temperature_2m: 21.0 }),
    });

    const parsedArchive = parseOpenMeteoResponse(archivePayload, 'archive', tz);
    const parsedForecast = parseOpenMeteoResponse(forecastPayload, 'forecast', tz);

    const merged = mergeHourlySeries([parsedArchive.hourly, parsedForecast.hourly], { fieldToday });

    // 72 unique hours total (July 13, 14, 15), 48 duplicates removed from overlap
    expect(merged.hourly.length).toBe(72);
    expect(merged.duplicateRecordsRemoved).toBe(48);

    // July 13: archive valid -> archive wins (19.5°C)
    const jul13 = merged.hourly.filter((h) => h.localDate === '2025-07-13');
    expect(jul13.every((h) => h.source === 'archive' && h.temperature === 19.5)).toBe(true);

    // July 14: archive had nulls -> forecast fills lag gap (21.0°C, source='forecast')
    const jul14 = merged.hourly.filter((h) => h.localDate === '2025-07-14');
    expect(jul14.every((h) => h.source === 'forecast' && h.temperature === 21.0)).toBe(true);

    // July 15 (today): forecast wins
    const jul15 = merged.hourly.filter((h) => h.localDate === '2025-07-15');
    expect(jul15.every((h) => h.source === 'forecast')).toBe(true);
  });

  it('removes intra-source duplicate timestamps and detects missing-hour gaps', () => {
    const tz = 'Europe/London';
    const base = buildMockOpenMeteoPayload({
      timezone: tz,
      utcOffsetSeconds: 3600,
      startLocalDate: '2025-07-10',
      endLocalDate: '2025-07-10',
    });

    // Duplicate hour index 2 and remove hours 10, 11, 12 (3 missing hours)
    const dupIdx = 2;
    const removedIndices = new Set([10, 11, 12]);
    const modified: any = { ...base, hourly: {} };
    for (const [k, arr] of Object.entries(base.hourly)) {
      const list = (arr as any[]).filter((_, idx) => !removedIndices.has(idx));
      list.splice(dupIdx, 0, (arr as any[])[dupIdx]);
      modified.hourly[k] = list;
    }

    const parsed = parseOpenMeteoResponse(modified, 'forecast', tz);
    expect(parsed.duplicateRecordsRemoved).toBe(1);
    expect(parsed.hourly.length).toBe(21);

    const gaps = detectMissingHours(parsed.hourly);
    expect(gaps.missingHoursCount).toBe(3);
    expect(gaps.missingRanges.length).toBe(1);
    expect(gaps.missingRanges[0].missingHours).toBe(3);
  });
});

describe('6. Null / Invalid Values vs 0 & Insufficient Data QC', () => {
  it('distinguishes 0 from null, undefined, NaN, and non-numeric values', () => {
    expect(toValidNumber(0)).toBe(0);
    expect(toValidNumber('0')).toBe(0);
    expect(toValidNumber(null)).toBeNull();
    expect(toValidNumber(undefined)).toBeNull();
    expect(toValidNumber('')).toBeNull();
    expect(toValidNumber(Number.NaN)).toBeNull();
    expect(toValidNumber('N/A')).toBeNull();
  });

  it('rejects out-of-range humidity/wind/precip/VPD without turning them into 0, and marks incomplete days as insufficient_data', () => {
    const tz = 'Europe/Kyiv';
    const payload = buildMockOpenMeteoPayload({
      timezone: tz,
      utcOffsetSeconds: 10800,
      startLocalDate: '2025-07-10',
      endLocalDate: '2025-07-10',
      hourlyOverrides: (_u, _d, hour) => {
        if (hour === 0) {
          // Valid zeros must be preserved!
          return {
            temperature_2m: 0,
            relative_humidity_2m: 0,
            precipitation: 0,
            wind_speed_10m: 0,
            vapour_pressure_deficit: 0,
          };
        }
        if (hour >= 1 && hour <= 10) {
          // 10 hours missing/invalid (14/24 = 58.3% completeness < 80%)
          return {
            temperature_2m: null,
            relative_humidity_2m: 125, // invalid > 100
            precipitation: -2,         // invalid < 0
            wind_speed_10m: -5,        // invalid < 0
            vapour_pressure_deficit: -0.3, // invalid < 0
          };
        }
        return { temperature_2m: 20, relative_humidity_2m: 60, precipitation: 0 };
      },
    });

    const parsed = parseOpenMeteoResponse(payload, 'forecast', tz);
    // Hour 0 preserved exact zeros
    expect(parsed.hourly[0].temperature).toBe(0);
    expect(parsed.hourly[0].humidity).toBe(0);
    expect(parsed.hourly[0].precipitation).toBe(0);
    expect(parsed.hourly[0].windspeed).toBe(0);
    expect(parsed.hourly[0].vapourPressureDeficit).toBe(0);

    // Hour 1 rejected invalid values as null (NEVER 0!)
    expect(parsed.hourly[1].temperature).toBeNull();
    expect(parsed.hourly[1].humidity).toBeNull();
    expect(parsed.hourly[1].precipitation).toBeNull();
    expect(parsed.hourly[1].windspeed).toBeNull();
    expect(parsed.hourly[1].vapourPressureDeficit).toBeNull();
    expect(parsed.invalidValuesCount).toBeGreaterThanOrEqual(40);

    const agg = buildDailyAggregates(parsed.hourly, { fieldTimeZone: tz });
    const day = agg.daily[0];
    expect(day.validCoreHours).toBe(14);
    expect(day.completenessPercent).toBeCloseTo(58.3, 1);

    // Must report 'insufficient_data', NOT 'no_risk'
    expect(evaluateLateBlightDay(day)).toBe('insufficient_data');
    expect(evaluateGrayMoldDay(day)).toBe('insufficient_data');
    expect(evaluateAlternariaDay(day)).toBe('insufficient_data');
    expect(evaluateBacterialDay(day)).toBe('insufficient_data');

    // Suitable spray hours must exclude hours with null temp/wind/precip
    const suitable = extractSuitableSprayHours(parsed.hourly);
    expect(suitable['10.07.2025']).not.toContain('01:00');
    expect(suitable['10.07.2025']).not.toContain('10:00');
  });
});

describe('7. API Error Handling, Bounded Retries & Single-Source Unavailability', () => {
  it('returns available Forecast data with a specific period warning when Archive source is unavailable', async () => {
    const nowMs = Date.UTC(2025, 6, 20, 10, 0, 0);
    let archiveAttempts = 0;
    let forecastAttempts = 0;

    const mockFetch = vi.fn(async (url: string | URL | Request) => {
      const urlStr = String(url);
      if (urlStr.includes('archive-api.open-meteo.com')) {
        archiveAttempts++;
        return makeResponse({ error: true }, 503);
      }
      forecastAttempts++;
      return makeResponse(
        buildMockOpenMeteoPayload({
          timezone: 'Europe/Kyiv',
          utcOffsetSeconds: 10800,
          startLocalDate: '2025-07-10',
          endLocalDate: '2025-07-27',
        })
      );
    }) as unknown as typeof fetch;

    const result = await fetchCombinedWeather(46.75, 33.36, '2025-07-20', '2025-07-27', {
      mode: 'forecast',
      lastApplicationDate: '2025-07-01', // Requires Archive API for July 1..9
      nowMs,
      fetchImpl: mockFetch,
      maxRetries: 2,
      retryDelayMs: 0,
    });

    // Bounded retries: 1 initial + 2 retries = 3 attempts (NOT infinite)
    expect(archiveAttempts).toBe(3);
    expect(forecastAttempts).toBe(1);
    expect(result.meta.sourcesUsed).toEqual(['forecast']);
    const archiveWarning = result.meta.warnings.find(
      (w) => w.code === 'ARCHIVE_SOURCE_UNAVAILABLE'
    );
    expect(archiveWarning).toBeDefined();
    expect(archiveWarning?.periodStart).toBe('2025-07-01');
    expect(archiveWarning?.periodEnd).toBe('2025-07-09');
  });

  it('retries HTTP 429 transiently and succeeds, and does NOT retry HTTP 400', async () => {
    const nowMs = Date.UTC(2025, 6, 20, 10, 0, 0);
    let attempts = 0;

    const rateLimitThenOk = vi.fn(async () => {
      attempts++;
      if (attempts === 1) {
        return makeResponse({}, 429, { 'Retry-After': '0' });
      }
      return makeResponse(
        buildMockOpenMeteoPayload({
          timezone: 'Europe/Kyiv',
          utcOffsetSeconds: 10800,
          startLocalDate: '2025-07-13',
          endLocalDate: '2025-07-25',
        })
      );
    }) as unknown as typeof fetch;

    const res = await fetchCombinedWeather(46.75, 33.36, '2025-07-20', '2025-07-25', {
      mode: 'forecast',
      nowMs,
      fetchImpl: rateLimitThenOk,
      maxRetries: 2,
      retryDelayMs: 0,
    });
    expect(attempts).toBe(2);
    expect(res.daily.length).toBeGreaterThan(0);

    // Permanent 400 should not retry
    let badReqAttempts = 0;
    const badReqFetch = vi.fn(async () => {
      badReqAttempts++;
      return makeResponse({}, 400);
    }) as unknown as typeof fetch;

    await expect(
      fetchCombinedWeather(46.75, 33.36, '2025-05-01', '2025-05-10', {
        mode: 'archive',
        nowMs,
        fetchImpl: badReqFetch,
        maxRetries: 2,
        retryDelayMs: 0,
      })
    ).rejects.toThrow(WeatherApiError);
    expect(badReqAttempts).toBe(1);
  });
});

describe('8. lastApplicationDate, Context Period & No Past Dates in Future Recommendations', () => {
  it('loads historical context from lastApplicationDate and NEVER includes past dates in future spray recommendations', async () => {
    const nowMs = Date.UTC(2025, 6, 20, 12, 0, 0); // Field today = 2025-07-20
    const requestedUrls: string[] = [];

    const mockFetch = vi.fn(async (url: string | URL | Request) => {
      const urlStr = String(url);
      requestedUrls.push(urlStr);
      if (urlStr.includes('archive-api.open-meteo.com')) {
        // Every historical day has HIGH disease pressure (RH=95%, T=20°C all day!)
        return makeResponse(
          buildMockOpenMeteoPayload({
            timezone: 'Europe/Kyiv',
            utcOffsetSeconds: 10800,
            startLocalDate: '2025-07-05',
            endLocalDate: '2025-07-19',
            hourlyOverrides: () => ({
              temperature_2m: 20,
              relative_humidity_2m: 95,
              precipitation: 1.0,
            }),
          })
        );
      }
      // Forecast API covers July 10..30, also high disease pressure
      return makeResponse(
        buildMockOpenMeteoPayload({
          timezone: 'Europe/Kyiv',
          utcOffsetSeconds: 10800,
          startLocalDate: '2025-07-10',
          endLocalDate: '2025-07-30',
          hourlyOverrides: () => ({
            temperature_2m: 20,
            relative_humidity_2m: 95,
            precipitation: 0.5,
          }),
        })
      );
    }) as unknown as typeof fetch;

    const inputs: PredictionInput = {
      lat: 46.75,
      lon: 33.36,
      plantingDate: '2025-07-20',
      harvestDate: '2025-07-30',
      selectedDiseases: [
        'Phytophthora infestans',
        'Botrytis cinerea',
        'Alternaria solani',
        'Xanthomonas campestris',
      ],
      mode: 'forecast',
      lastApplicationDate: '2025-07-05', // 15 days before forecast start!
    };

    const weather = await fetchCombinedWeather(
      inputs.lat,
      inputs.lon,
      inputs.plantingDate,
      inputs.harvestDate,
      {
        mode: 'forecast',
        lastApplicationDate: inputs.lastApplicationDate,
        nowMs,
        fetchImpl: mockFetch,
        retryDelayMs: 0,
      }
    );

    // Archive API must have been called starting from lastApplicationDate (2025-07-05)
    const archiveUrl = requestedUrls.find((u) => u.includes('archive-api.open-meteo.com'));
    expect(archiveUrl).toBeDefined();
    expect(new URL(archiveUrl!).searchParams.get('start_date')).toBe('2025-07-05');

    // Context period is clearly separated from requested forecast period
    expect(weather.meta.contextPeriod).toEqual({
      startDate: '2025-07-05',
      endDate: '2025-07-19',
    });
    expect(weather.meta.requestedPeriod).toEqual({
      startDate: '2025-07-20',
      endDate: '2025-07-30',
    });

    const prediction = buildPredictionResult(inputs, weather);

    // ZERO past dates (< 2025-07-20) in any recommended future treatments!
    expect(prediction.lateBlight.length).toBeGreaterThan(0);
    for (const tr of prediction.lateBlight) {
      expect(tr.localDate! >= '2025-07-20').toBe(true);
    }
    for (const group of prediction.otherDiseases) {
      for (const tr of group.entries) {
        expect(tr.localDate! >= '2025-07-20').toBe(true);
      }
    }
    for (const tr of prediction.integratedSystem) {
      expect(tr.localDate! >= '2025-07-20').toBe(true);
    }
  });

  it('respects 7-day protective period when lastApplicationDate is recent (e.g. 3 days ago)', () => {
    const tz = 'Europe/Kyiv';
    const payload = buildMockOpenMeteoPayload({
      timezone: tz,
      utcOffsetSeconds: 10800,
      startLocalDate: '2025-07-13',
      endLocalDate: '2025-07-28',
      hourlyOverrides: () => ({
        temperature_2m: 20,
        relative_humidity_2m: 95,
        precipitation: 0,
      }),
    });
    const parsed = parseOpenMeteoResponse(payload, 'forecast', tz);
    const { daily, rain } = buildDailyAggregates(parsed.hourly, { fieldTimeZone: tz });

    // Today is 2025-07-20; last application was 2025-07-17 -> next spray must be >= 2025-07-24
    const sprays = computeMultiSpraySchedule(
      daily,
      rain,
      '2025-07-20',
      'forecast',
      '2025-07-17',
      '2025-07-20'
    );
    expect(sprays.length).toBeGreaterThan(0);
    const firstDateStr = `${sprays[0].getFullYear()}-${String(sprays[0].getMonth() + 1).padStart(2, '0')}-${String(sprays[0].getDate()).padStart(2, '0')}`;
    expect(firstDateStr).toBe('2025-07-24');
  });
});

describe('9. Archive Mode Never Presents Future Forecast Data as Historical', () => {
  it('clamps future archive end dates to fieldToday and rejects purely future archive ranges', async () => {
    const nowMs = Date.UTC(2025, 6, 15, 12, 0, 0); // Field today = 2025-07-15

    const mockFetch = vi.fn(async () =>
      makeResponse(
        buildMockOpenMeteoPayload({
          timezone: 'Europe/Kyiv',
          utcOffsetSeconds: 10800,
          startLocalDate: '2025-07-10',
          endLocalDate: '2025-07-16',
        })
      )
    ) as unknown as typeof fetch;

    const result = await fetchCombinedWeather(46.75, 33.36, '2025-07-10', '2025-07-20', {
      mode: 'archive',
      nowMs,
      fetchImpl: mockFetch,
      retryDelayMs: 0,
    });

    // No hourly or daily record beyond fieldToday (2025-07-15)
    expect(result.daily.every((d) => d.localDate <= '2025-07-15')).toBe(true);
    expect(result.hourly.every((h) => h.localDate <= '2025-07-15')).toBe(true);
    expect(result.meta.warnings.some((w) => w.code === 'ARCHIVE_FUTURE_CLAMPED')).toBe(true);

    // Purely future archive request must throw errorArchiveFutureDate
    await expect(
      fetchCombinedWeather(46.75, 33.36, '2025-07-20', '2025-07-25', {
        mode: 'archive',
        nowMs,
        fetchImpl: mockFetch,
        retryDelayMs: 0,
      })
    ).rejects.toMatchObject({ errorKey: 'errorArchiveFutureDate' });
  });
});

describe('10. Daily Aggregates & Precipitation Consistency Verification', () => {
  it('computes daily min/max/avg temp & RH, RH>=90h, rain hours, and verifies precipitation consistency (including preceding-hour shift)', () => {
    const tz = 'Europe/Kyiv';
    // Day 1: 2mm at 00:00 + 3mm at 12:00 => same-day sum = 5mm;
    // Day 2: 4mm at 00:00 => shifted sum for Day 1 (01:00 D1..00:00 D2) = 3 + 4 = 7mm.
    const payload = buildMockOpenMeteoPayload({
      timezone: tz,
      utcOffsetSeconds: 10800,
      startLocalDate: '2025-07-10',
      endLocalDate: '2025-07-11',
      hourlyOverrides: (_u, date, hour) => {
        if (date === '2025-07-10' && hour === 0) {
          return { temperature_2m: 12, relative_humidity_2m: 95, precipitation: 2 };
        }
        if (date === '2025-07-10' && hour === 12) {
          return { temperature_2m: 28, relative_humidity_2m: 50, precipitation: 3 };
        }
        if (date === '2025-07-11' && hour === 0) {
          return { temperature_2m: 15, relative_humidity_2m: 92, precipitation: 4 };
        }
        return { temperature_2m: 20, relative_humidity_2m: 70, precipitation: 0 };
      },
      dailyPrecipOverride: {
        '2025-07-10': 7.0,  // Matches preceding-hour shifted accumulation (3 + 4 = 7mm)
        '2025-07-11': 25.0, // Real mismatch vs hourly sum (4mm)
      },
    });

    const parsed = parseOpenMeteoResponse(payload, 'archive', tz);
    const agg = buildDailyAggregates(parsed.hourly, {
      fieldTimeZone: tz,
      apiDailyPrecipMap: parsed.dailyPrecipMap,
    });

    const day1 = agg.daily[0];
    expect(day1.minTemp).toBe(12);
    expect(day1.maxTemp).toBe(28);
    expect(day1.minHumidity).toBe(50);
    expect(day1.maxHumidity).toBe(95);
    expect(day1.rh90Hours).toBe(1);
    expect(day1.rainHours).toBe(2);
    expect(day1.precipitationSum).toBe(5);
    expect(day1.precipitationConsistency).toBe('consistent');

    const day2 = agg.daily[1];
    expect(day2.precipitationConsistency).toBe('mismatch');
    expect(agg.precipitationMismatchDays).toEqual(['2025-07-11']);
  });
});

describe('11. Multilingual Error & UI Key Coverage', () => {
  it('provides complete Stage 1 translations across all 8 languages', () => {
    const langs: SupportedLang[] = ['uk', 'en', 'az', 'es', 'pt', 'fr', 'kk', 'sw'];
    const baseKeys = Object.keys(weatherExtraTranslations.uk).sort();
    for (const lang of langs) {
      expect(Object.keys(weatherExtraTranslations[lang]).sort()).toEqual(baseKeys);
      for (const k of baseKeys) {
        expect(weatherExtraTranslations[lang][k].trim().length).toBeGreaterThan(0);
      }
    }
  });
});
