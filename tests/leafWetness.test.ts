import { describe, it, expect, vi, afterEach } from 'vitest';
import type { HourlyData, LeafWetnessSensorReading } from '../types';
import {
  DEFAULT_LEAF_WETNESS_CONFIG,
  normalizeAndValidateLeafWetnessConfig,
  calculateDewPointDepression,
  computeLeafWetness,
  compareLeafWetnessMethods,
} from '../services/leafWetnessEngine';
import { utcSecondsToFieldLocal, fieldLocalToLegacyDate } from '../services/timezoneUtils';
import { WeatherApiError } from '../services/weatherQuality';
import { fetchCombinedWeather } from '../services/weatherEngine';

/**
 * Helper to create a valid HourlyData record at a given UTC timestamp and field timezone.
 */
function makeHour(
  timestampUtc: number,
  overrides: Partial<HourlyData> = {},
  timeZone = 'Europe/Kyiv'
): HourlyData {
  const parts = utcSecondsToFieldLocal(timestampUtc, timeZone);
  const temperature = overrides.temperature !== undefined ? overrides.temperature : 20;
  const dewPoint = overrides.dewPoint !== undefined ? overrides.dewPoint : 15;
  const humidity = overrides.humidity !== undefined ? overrides.humidity : 75;
  const rain = overrides.rain !== undefined ? overrides.rain : 0;
  const precipitation = overrides.precipitation !== undefined ? overrides.precipitation : rain;

  return {
    timestampUtc,
    timestampUtcIso: new Date(timestampUtc * 1000).toISOString(),
    localDate: parts.localDate,
    localHour: parts.localHour,
    localMinute: parts.localMinute,
    localTimeLabel: parts.localTimeLabel,
    date: fieldLocalToLegacyDate(parts.localDate, parts.localHour, parts.localMinute),
    hour: parts.localHour,
    temperature,
    humidity,
    dewPoint,
    precipitation,
    rain,
    windspeed: 5,
    windSpeed: 5,
    windGusts: 10,
    shortwaveRadiation: 100,
    vapourPressureDeficit: 0.4,
    source: 'forecast',
    quality: 'ok',
    dataQuality: 'ok',
    qualityIssues: [],
    leafWetnessState: 'unknown',
    leafWetnessReason: 'unknown',
    wetnessMethod: 'rh90',
    dewPointDepression: calculateDewPointDepression(temperature, dewPoint),
    consecutiveWetHours: 0,
    wetPeriodId: null,
    measurementSource: 'estimated_weather_model',
    ...overrides,
  };
}

/**
 * Generates sequential UTC timestamps starting from a UTC ISO string.
 */
function hoursFrom(startUtcIso: string, count: number): number[] {
  const base = Math.floor(new Date(startUtcIso).getTime() / 1000);
  return Array.from({ length: count }, (_, i) => base + i * 3600);
}

describe('Leaf Wetness Duration (LWD) Engine — Stage 2', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Scenario 1: Dew onset at DPD = 1.5 °C
  it('1. detects probable dew onset when DPD = 1.5 °C (<= 1.8 °C)', () => {
    const [t0] = hoursFrom('2025-06-10T01:00:00Z', 1);
    const hours = [makeHour(t0, { temperature: 16.5, dewPoint: 15.0, rain: 0, humidity: 88 })];

    const res = computeLeafWetness(hours, { method: 'dpd_rain' }, 'Europe/Kyiv');
    expect(res.hourly[0].dewPointDepression).toBe(1.5);
    expect(res.hourly[0].leafWetnessState).toBe('wet');
    expect(res.hourly[0].leafWetnessReason).toBe('probable_dew');
    expect(res.hourly[0].measurementSource).toBe('estimated_weather_model');
    expect(res.hourly[0].consecutiveWetHours).toBe(1);
  });

  // Scenario 2: Retaining wetness at DPD = 2.0 °C after wet hour
  it('2. retains wetness in hysteresis zone (DPD = 2.0 °C) when previous hour was wet', () => {
    const [t0, t1] = hoursFrom('2025-06-10T01:00:00Z', 2);
    const hours = [
      makeHour(t0, { temperature: 16.5, dewPoint: 15.0, rain: 0 }), // DPD = 1.5 -> wet (probable_dew)
      makeHour(t1, { temperature: 17.0, dewPoint: 15.0, rain: 0 }), // DPD = 2.0 -> wet (retained_wetness)
    ];

    const res = computeLeafWetness(hours, { method: 'dpd_rain' }, 'Europe/Kyiv');
    expect(res.hourly[0].leafWetnessState).toBe('wet');
    expect(res.hourly[0].leafWetnessReason).toBe('probable_dew');
    expect(res.hourly[1].dewPointDepression).toBe(2.0);
    expect(res.hourly[1].leafWetnessState).toBe('wet');
    expect(res.hourly[1].leafWetnessReason).toBe('retained_wetness');
    expect(res.hourly[1].consecutiveWetHours).toBe(2);
    expect(res.wetPeriods).toHaveLength(1);
    expect(res.wetPeriods[0].durationHours).toBe(2);
  });

  // Scenario 3: Retaining dryness at DPD = 2.0 °C after dry hour
  it('3. retains dry state in hysteresis zone (DPD = 2.0 °C) when previous hour was dry', () => {
    const [t0, t1] = hoursFrom('2025-06-10T06:00:00Z', 2);
    const hours = [
      makeHour(t0, { temperature: 20.0, dewPoint: 16.0, rain: 0 }), // DPD = 4.0 -> dry
      makeHour(t1, { temperature: 18.0, dewPoint: 16.0, rain: 0 }), // DPD = 2.0 -> stays dry
    ];

    const res = computeLeafWetness(hours, { method: 'dpd_rain' }, 'Europe/Kyiv');
    expect(res.hourly[0].leafWetnessState).toBe('dry');
    expect(res.hourly[1].dewPointDepression).toBe(2.0);
    expect(res.hourly[1].leafWetnessState).toBe('dry');
    expect(res.hourly[1].leafWetnessReason).toBe('dry');
    expect(res.hourly[1].consecutiveWetHours).toBe(0);
    expect(res.wetPeriods).toHaveLength(0);
  });

  // Scenario 4: Drying at DPD = 2.5 °C without precipitation
  it('4. transitions to dry when DPD = 2.5 °C (>= 2.2 °C) and no precipitation', () => {
    const [t0, t1] = hoursFrom('2025-06-10T03:00:00Z', 2);
    const hours = [
      makeHour(t0, { temperature: 16.0, dewPoint: 15.0, rain: 0 }), // DPD = 1.0 -> wet
      makeHour(t1, { temperature: 17.5, dewPoint: 15.0, rain: 0 }), // DPD = 2.5 -> dry
    ];

    const res = computeLeafWetness(hours, { method: 'dpd_rain' }, 'Europe/Kyiv');
    expect(res.hourly[0].leafWetnessState).toBe('wet');
    expect(res.hourly[1].dewPointDepression).toBe(2.5);
    expect(res.hourly[1].leafWetnessState).toBe('dry');
    expect(res.hourly[1].leafWetnessReason).toBe('dry');
    expect(res.wetPeriods).toHaveLength(1);
    expect(res.wetPeriods[0].isTruncatedEnd).toBe(false);
  });

  // Scenario 5: Rain at DPD = 5.0 °C
  it('5. marks leaf as wet due to rain even when DPD = 5.0 °C', () => {
    const [t0] = hoursFrom('2025-06-10T12:00:00Z', 1);
    const hours = [makeHour(t0, { temperature: 25.0, dewPoint: 20.0, rain: 1.4, precipitation: 1.4 })];

    const res = computeLeafWetness(hours, { method: 'dpd_rain' }, 'Europe/Kyiv');
    expect(res.hourly[0].dewPointDepression).toBe(5.0);
    expect(res.hourly[0].leafWetnessState).toBe('wet');
    expect(res.hourly[0].leafWetnessReason).toBe('rain');
  });

  // Scenario 6: Humidity 95% without precipitation in RH90 mode (and not labeled as confirmed dew)
  it('6. marks leaf as wet with reason high_humidity (not dew) at RH = 95% without rain in RH90 mode', () => {
    const [t0] = hoursFrom('2025-06-10T02:00:00Z', 1);
    const hours = [makeHour(t0, { humidity: 95, rain: 0, precipitation: 0, temperature: 18, dewPoint: 17 })];

    const res = computeLeafWetness(hours, { method: 'rh90', rhThreshold: 90 }, 'Europe/Kyiv');
    expect(res.hourly[0].leafWetnessState).toBe('wet');
    expect(res.hourly[0].leafWetnessReason).toBe('high_humidity');
    expect(res.hourly[0].leafWetnessReason).not.toBe('probable_dew');

    // Also verifies custom RH threshold (e.g. 96% makes 95% dry)
    const customRes = computeLeafWetness(hours, { method: 'rh90', rhThreshold: 96 }, 'Europe/Kyiv');
    expect(customRes.hourly[0].leafWetnessState).toBe('dry');
  });

  // Scenario 7: Humidity 80% without precipitation in RH90 mode
  it('7. marks leaf as dry at RH = 80% without precipitation in RH90 mode', () => {
    const [t0] = hoursFrom('2025-06-10T10:00:00Z', 1);
    const hours = [makeHour(t0, { humidity: 80, rain: 0, precipitation: 0 })];

    const res = computeLeafWetness(hours, { method: 'rh90', rhThreshold: 90 }, 'Europe/Kyiv');
    expect(res.hourly[0].leafWetnessState).toBe('dry');
    expect(res.hourly[0].leafWetnessReason).toBe('dry');
    expect(res.wetPeriods).toHaveLength(0);
  });

  // Scenario 8: Continuous wetness crossing midnight
  it('8. preserves continuous wetness and hysteresis across local midnight without resetting', () => {
    // Europe/Kyiv in June is UTC+3. 2025-06-10T19:00:00Z = 22:00 local time on 2025-06-10.
    const ts = hoursFrom('2025-06-10T19:00:00Z', 7);
    const hours = [
      makeHour(ts[0], { temperature: 22.0, dewPoint: 17.0, rain: 0 }), // 22:00 Day 1 -> dry (DPD 5.0)
      makeHour(ts[1], { temperature: 16.5, dewPoint: 15.0, rain: 0 }), // 23:00 Day 1 -> wet (DPD 1.5, onset)
      makeHour(ts[2], { temperature: 17.0, dewPoint: 15.0, rain: 0 }), // 00:00 Day 2 -> wet (DPD 2.0, retained across midnight!)
      makeHour(ts[3], { temperature: 16.2, dewPoint: 15.0, rain: 0 }), // 01:00 Day 2 -> wet (DPD 1.2)
      makeHour(ts[4], { temperature: 16.0, dewPoint: 15.0, rain: 0 }), // 02:00 Day 2 -> wet (DPD 1.0)
      makeHour(ts[5], { temperature: 17.0, dewPoint: 15.0, rain: 0 }), // 03:00 Day 2 -> wet (DPD 2.0, retained)
      makeHour(ts[6], { temperature: 19.0, dewPoint: 15.0, rain: 0 }), // 04:00 Day 2 -> dry (DPD 4.0)
    ];

    const res = computeLeafWetness(hours, { method: 'dpd_rain' }, 'Europe/Kyiv');

    // Midnight hour (ts[2], 00:00 on 2025-06-11) MUST retain wetness from 23:00 on 2025-06-10
    expect(res.hourly[1].localDate).toBe('2025-06-10');
    expect(res.hourly[2].localDate).toBe('2025-06-11');
    expect(res.hourly[2].leafWetnessState).toBe('wet');
    expect(res.hourly[2].leafWetnessReason).toBe('retained_wetness');
    expect(res.hourly[2].consecutiveWetHours).toBe(2);
    expect(res.hourly[5].consecutiveWetHours).toBe(5);

    expect(res.wetPeriods).toHaveLength(1);
    const wp = res.wetPeriods[0];
    expect(wp.crossesMidnight).toBe(true);
    expect(wp.startLocalDate).toBe('2025-06-10');
    expect(wp.startLocalTime).toBe('23:00');
    expect(wp.endLocalDate).toBe('2025-06-11');
    expect(wp.endLocalTime).toBe('03:00');
    expect(wp.durationHours).toBe(5);
    expect(wp.isTruncatedStart).toBe(false);
    expect(wp.isTruncatedEnd).toBe(false);

    // Daily summaries split by local date
    expect(res.dailySummaries['2025-06-10'].totalWetHours).toBe(1);
    expect(res.dailySummaries['2025-06-11'].totalWetHours).toBe(4);
    expect(res.dailySummaries['2025-06-11'].maxConsecutiveWetHours).toBe(4);
  });

  // Scenario 9: Multiple separate wet periods within one calendar day
  it('9. detects multiple separate wet periods within a single calendar day', () => {
    // 2025-06-10T00:00Z = 03:00 local in Kyiv; 12 hours stay on 2025-06-10
    const ts = hoursFrom('2025-06-10T00:00:00Z', 12);
    const pattern: Array<{ rain: number; humidity: number }> = [
      { rain: 0, humidity: 70 }, // dry
      { rain: 0, humidity: 94 }, // wet #1 (1h)
      { rain: 0, humidity: 92 }, // wet #1 (2h)
      { rain: 0, humidity: 70 }, // dry
      { rain: 0, humidity: 65 }, // dry
      { rain: 1.5, humidity: 80 }, // wet #2 (1h)
      { rain: 2.0, humidity: 85 }, // wet #2 (2h)
      { rain: 0.5, humidity: 88 }, // wet #2 (3h)
      { rain: 0, humidity: 60 }, // dry
      { rain: 0, humidity: 95 }, // wet #3 (1h)
      { rain: 0, humidity: 70 }, // dry
      { rain: 0, humidity: 65 }, // dry
    ];

    const hours = ts.map((t, idx) => makeHour(t, pattern[idx], 'Europe/Kyiv'));
    const res = computeLeafWetness(hours, { method: 'rh90', rhThreshold: 90 }, 'Europe/Kyiv');

    expect(res.wetPeriods).toHaveLength(3);
    expect(res.wetPeriods.map((p) => p.durationHours)).toEqual([2, 3, 1]);

    const day = res.dailySummaries['2025-06-10'];
    expect(day.wetPeriodsCount).toBe(3);
    expect(day.totalWetHours).toBe(6);
    expect(day.maxConsecutiveWetHours).toBe(3);
    expect(day.rainWetHours).toBe(3);
    expect(day.highHumidityWetHours).toBe(3);
  });

  // Scenario 10: Missing humidity, temperature, or dew point (never replaced with 0; no silent DPD->RH90 fallback)
  it('10. treats missing humidity, temperature, or dew point as unknown without substituting 0 or silent fallback', () => {
    const ts = hoursFrom('2025-06-10T04:00:00Z', 4);
    const hours = [
      // Missing dewPoint in DPD mode (even though RH is 96%!) -> MUST stay unknown unless explicit opt-in
      makeHour(ts[0], { temperature: 18, dewPoint: null, humidity: 96, rain: 0 }),
      // Missing temperature in DPD mode
      makeHour(ts[1], { temperature: null, dewPoint: 15, humidity: 95, rain: 0 }),
      // Missing humidity in RH90 mode with rain = 0
      makeHour(ts[2], { temperature: 18, dewPoint: 16, humidity: null, rain: 0 }),
      // Missing rain (null) with dry DPD -> cannot confirm dry
      makeHour(ts[3], { temperature: 25, dewPoint: 15, humidity: 60, rain: null, precipitation: null }),
    ];

    const dpdRes = computeLeafWetness(hours, { method: 'dpd_rain' }, 'Europe/Kyiv');
    expect(dpdRes.hourly[0].dewPointDepression).toBeNull();
    expect(dpdRes.hourly[0].leafWetnessState).toBe('unknown');
    expect(dpdRes.hourly[0].leafWetnessReason).toBe('unknown');
    expect(dpdRes.hourly[1].dewPointDepression).toBeNull();
    expect(dpdRes.hourly[1].leafWetnessState).toBe('unknown');
    expect(dpdRes.hourly[3].leafWetnessState).toBe('unknown');

    // Explicit opt-in fallback allows RH90 only when user deliberately enables it
    const explicitFallbackRes = computeLeafWetness(
      [hours[0]],
      { method: 'dpd_rain', allowExplicitDpdFallbackToRh90: true },
      'Europe/Kyiv'
    );
    expect(explicitFallbackRes.hourly[0].leafWetnessState).toBe('wet');
    expect(explicitFallbackRes.hourly[0].leafWetnessReason).toBe('high_humidity');
    expect(explicitFallbackRes.hourly[0].wetnessMethod).toBe('rh90');
    expect(explicitFallbackRes.hourly[0].qualityIssues).toContain('dpd_explicit_fallback_rh90');

    // RH90 mode with missing humidity and no rain -> unknown (not 0%)
    const rhRes = computeLeafWetness([hours[2]], { method: 'rh90' }, 'Europe/Kyiv');
    expect(rhRes.hourly[0].leafWetnessState).toBe('unknown');
  });

  // Scenario 11: Unknown previous state with DPD inside hysteresis band
  it('11. keeps state unknown when previous state is unknown and DPD = 2.0 °C (between 1.8 and 2.2 °C)', () => {
    const [t0, t1, t2] = hoursFrom('2025-06-10T01:00:00Z', 3);
    const hours = [
      makeHour(t0, { temperature: 17.0, dewPoint: 15.0, rain: 0 }), // First hour, prev=unknown, DPD=2.0 -> unknown
      makeHour(t1, { temperature: 17.1, dewPoint: 15.0, rain: 0 }), // prev=unknown, DPD=2.1 -> still unknown
      makeHour(t2, { temperature: 16.5, dewPoint: 15.0, rain: 0 }), // DPD=1.5 -> unambiguous wet
    ];

    const res = computeLeafWetness(hours, { method: 'dpd_rain' }, 'Europe/Kyiv');
    expect(res.hourly[0].leafWetnessState).toBe('unknown');
    expect(res.hourly[1].leafWetnessState).toBe('unknown');
    expect(res.hourly[2].leafWetnessState).toBe('wet');
    expect(res.hourly[2].leafWetnessReason).toBe('probable_dew');
    // Period started immediately after unknown state -> marked truncatedStart
    expect(res.wetPeriods).toHaveLength(1);
    expect(res.wetPeriods[0].isTruncatedStart).toBe(true);
  });

  // Scenario 12: Missing hour gap inside a wet period
  it('12. breaks a wet period when there is a missing hour gap and never bridges across missing data', () => {
    const ts = hoursFrom('2025-06-10T01:00:00Z', 6);
    // Omit ts[2] (1-hour gap between ts[1] and ts[3])
    const hours = [
      makeHour(ts[0], { temperature: 16.0, dewPoint: 15.0, rain: 0 }), // wet
      makeHour(ts[1], { temperature: 16.0, dewPoint: 15.0, rain: 0 }), // wet
      // ts[2] missing!
      makeHour(ts[3], { temperature: 17.0, dewPoint: 15.0, rain: 0 }), // DPD=2.0 after gap -> MUST be unknown (prev reset!)
      makeHour(ts[4], { temperature: 16.0, dewPoint: 15.0, rain: 0 }), // wet (new period)
      makeHour(ts[5], { temperature: 20.0, dewPoint: 15.0, rain: 0 }), // dry
    ];

    const res = computeLeafWetness(hours, { method: 'dpd_rain' }, 'Europe/Kyiv');

    expect(res.hourly[2].timestampUtc).toBe(ts[3]);
    expect(res.hourly[2].leafWetnessState).toBe('unknown');

    expect(res.wetPeriods).toHaveLength(2);
    expect(res.wetPeriods[0].durationHours).toBe(2);
    expect(res.wetPeriods[0].isTruncatedEnd).toBe(true);
    expect(res.wetPeriods[1].durationHours).toBe(1);
    expect(res.wetPeriods[1].isTruncatedStart).toBe(true);
    expect(res.wetPeriods[1].isTruncatedEnd).toBe(false);
  });

  // Scenario 13: DST transitions (23h spring-forward and 25h fall-back days)
  it('13. handles 23h spring-forward and 25h fall-back DST days accurately in Europe/Kyiv', () => {
    // Spring forward: 2025-03-30 in Europe/Kyiv has 23 local hours (2025-03-29T22:00Z .. 2025-03-30T20:00Z)
    const springStart = Math.floor(new Date('2025-03-29T22:00:00Z').getTime() / 1000);
    const springHours: HourlyData[] = [];
    for (let i = 0; i < 23; i++) {
      const ts = springStart + i * 3600;
      const isWetHour = i >= 1 && i <= 4; // spans across 02:00->04:00 spring jump
      springHours.push(
        makeHour(
          ts,
          {
            temperature: isWetHour ? 12.0 : 18.0,
            dewPoint: isWetHour ? 11.0 : 10.0,
            humidity: isWetHour ? 94 : 60,
            rain: 0,
          },
          'Europe/Kyiv'
        )
      );
    }

    const springRes = computeLeafWetness(springHours, { method: 'dpd_rain' }, 'Europe/Kyiv');
    expect(springRes.dailySummaries['2025-03-30'].totalWetHours).toBe(4);
    expect(springRes.dailySummaries['2025-03-30'].unknownWetnessHours).toBe(0);
    expect(springRes.dailySummaries['2025-03-30'].dataCompleteness).toBe(100);
    expect(springRes.dailySummaries['2025-03-30'].isLwdIncomplete).toBe(false);
    expect(springRes.wetPeriods).toHaveLength(1);
    expect(springRes.wetPeriods[0].durationHours).toBe(4);

    // Fall back: 2025-10-26 in Europe/Kyiv has 25 local hours (2025-10-25T21:00Z .. 2025-10-26T21:00Z)
    const fallStart = Math.floor(new Date('2025-10-25T21:00:00Z').getTime() / 1000);
    const fallHours: HourlyData[] = [];
    for (let i = 0; i < 25; i++) {
      const ts = fallStart + i * 3600;
      const isWetHour = i >= 2 && i <= 6; // spans the repeated 03:00 hour
      fallHours.push(
        makeHour(
          ts,
          {
            temperature: isWetHour ? 11.0 : 16.0,
            dewPoint: isWetHour ? 10.0 : 9.0,
            humidity: isWetHour ? 93 : 65,
            rain: 0,
          },
          'Europe/Kyiv'
        )
      );
    }

    const fallRes = computeLeafWetness(fallHours, { method: 'dpd_rain' }, 'Europe/Kyiv');
    expect(fallRes.dailySummaries['2025-10-26'].totalWetHours).toBe(5);
    expect(fallRes.dailySummaries['2025-10-26'].unknownWetnessHours).toBe(0);
    expect(fallRes.dailySummaries['2025-10-26'].dataCompleteness).toBe(100);
    expect(fallRes.dailySummaries['2025-10-26'].isLwdIncomplete).toBe(false);
    expect(fallRes.wetPeriods).toHaveLength(1);
    expect(fallRes.wetPeriods[0].durationHours).toBe(5);
  });

  // Scenario 14: Accurate mean/min/max wet temperature calculation (and null when 0 wet hours)
  it('14. computes accurate mean, min, and max wet temperatures and returns null when there are 0 wet hours', () => {
    const ts = hoursFrom('2025-06-10T01:00:00Z', 5);
    const wetDayHours = [
      makeHour(ts[0], { temperature: 14.0, dewPoint: 13.0, rain: 0 }), // wet, T=14
      makeHour(ts[1], { temperature: 16.0, dewPoint: 15.0, rain: 0 }), // wet, T=16
      makeHour(ts[2], { temperature: 21.0, dewPoint: 20.0, rain: 0 }), // wet, T=21
      makeHour(ts[3], { temperature: 30.0, dewPoint: 20.0, rain: 0 }), // dry (excluded from wet temp!)
      makeHour(ts[4], { temperature: 32.0, dewPoint: 20.0, rain: 0 }), // dry (excluded from wet temp!)
    ];

    const wetRes = computeLeafWetness(wetDayHours, { method: 'dpd_rain' }, 'Europe/Kyiv');
    const summary = wetRes.dailySummaries['2025-06-10'];
    expect(summary.totalWetHours).toBe(3);
    expect(summary.meanWetTemperature).toBe(17); // (14 + 16 + 21) / 3 = 17.0
    expect(summary.minWetTemperature).toBe(14);
    expect(summary.maxWetTemperature).toBe(21);
    expect(wetRes.wetPeriods[0].meanTemperature).toBe(17);
    expect(wetRes.wetPeriods[0].minTemperature).toBe(14);
    expect(wetRes.wetPeriods[0].maxTemperature).toBe(21);

    // Dry day -> mean/min/max wet temperatures MUST be null, never 0
    const dryDayHours = [
      makeHour(ts[0], { temperature: 25.0, dewPoint: 15.0, rain: 0 }),
      makeHour(ts[1], { temperature: 26.0, dewPoint: 15.0, rain: 0 }),
    ];
    const dryRes = computeLeafWetness(dryDayHours, { method: 'dpd_rain' }, 'Europe/Kyiv');
    const drySummary = dryRes.dailySummaries['2025-06-10'];
    expect(drySummary.totalWetHours).toBe(0);
    expect(drySummary.meanWetTemperature).toBeNull();
    expect(drySummary.minWetTemperature).toBeNull();
    expect(drySummary.maxWetTemperature).toBeNull();
  });

  // Config validation: dpdWetThreshold < dpdDryThreshold
  it('validates DPD and RH thresholds and rejects onset >= drying threshold', () => {
    expect(() =>
      normalizeAndValidateLeafWetnessConfig({ dpdWetThreshold: 2.2, dpdDryThreshold: 2.2 })
    ).toThrow(WeatherApiError);

    expect(() =>
      normalizeAndValidateLeafWetnessConfig({ dpdWetThreshold: 2.5, dpdDryThreshold: 2.0 })
    ).toThrow(WeatherApiError);

    expect(() =>
      normalizeAndValidateLeafWetnessConfig({ rhThreshold: 105 })
    ).toThrow(WeatherApiError);

    const valid = normalizeAndValidateLeafWetnessConfig({
      method: 'dpd_rain',
      dpdWetThreshold: 1.5,
      dpdDryThreshold: 2.5,
    });
    expect(valid.dpdWetThreshold).toBe(1.5);
    expect(valid.dpdDryThreshold).toBe(2.5);
    expect(valid.allowExplicitDpdFallbackToRh90).toBe(false);
    expect(DEFAULT_LEAF_WETNESS_CONFIG.method).toBe('rh90');
  });

  // Method C: Physical sensor readiness without fabricating simulated data
  it('supports physical sensor readings when provided and returns unknown when absent without fabricating data', () => {
    const [t0, t1, t2] = hoursFrom('2025-06-10T01:00:00Z', 3);
    const hours = [
      makeHour(t0, { temperature: 25, dewPoint: 15, humidity: 50, rain: 0 }),
      makeHour(t1, { temperature: 16, dewPoint: 15, humidity: 96, rain: 0 }),
      makeHour(t2, { temperature: 16, dewPoint: 15, humidity: 96, rain: 0 }),
    ];

    // No sensor readings -> all unknown, sensorSourceAvailable = false
    const noSensorRes = computeLeafWetness(hours, { method: 'sensor' }, 'Europe/Kyiv');
    expect(noSensorRes.sensorSourceAvailable).toBe(false);
    expect(noSensorRes.hourly.every((h) => h.leafWetnessState === 'unknown')).toBe(true);

    // Partial real sensor readings -> confirmed_sensor_measurement for present timestamps, unknown for missing
    const readings: Record<number, LeafWetnessSensorReading> = {
      [t0]: { timestampUtc: t0, isWet: true, sensorId: 'field-leaf-01' },
      [t1]: { timestampUtc: t1, isWet: false, sensorId: 'field-leaf-01' },
    };
    const sensorRes = computeLeafWetness(hours, { method: 'sensor' }, 'Europe/Kyiv', readings);
    expect(sensorRes.sensorSourceAvailable).toBe(true);
    expect(sensorRes.hourly[0].leafWetnessState).toBe('wet');
    expect(sensorRes.hourly[0].measurementSource).toBe('confirmed_sensor_measurement');
    expect(sensorRes.hourly[1].leafWetnessState).toBe('dry');
    expect(sensorRes.hourly[1].measurementSource).toBe('confirmed_sensor_measurement');
    expect(sensorRes.hourly[2].leafWetnessState).toBe('unknown');
  });

  // Comparison helper: RH90 vs DPD+Rain and keeping RH>=90% separate
  it('compares RH90 vs DPD+Rain side-by-side and keeps rh90PlusHours distinct from DPD wet hours', () => {
    const ts = hoursFrom('2025-06-10T01:00:00Z', 4);
    const hours = [
      // RH 92% (wet in RH90), DPD 2.6°C (dry in DPD+Rain) -> models disagree
      makeHour(ts[0], { temperature: 20.6, dewPoint: 18.0, humidity: 92, rain: 0 }),
      // RH 85% (dry in RH90), DPD 1.5°C (wet in DPD+Rain) -> models disagree
      makeHour(ts[1], { temperature: 16.5, dewPoint: 15.0, humidity: 85, rain: 0 }),
      // Rain 1.0 mm -> both wet (agree)
      makeHour(ts[2], { temperature: 19.0, dewPoint: 15.0, humidity: 82, rain: 1.0 }),
      // RH 60%, DPD 6.0°C -> both dry (agree)
      makeHour(ts[3], { temperature: 24.0, dewPoint: 18.0, humidity: 60, rain: 0 }),
    ];

    const cmp = compareLeafWetnessMethods(hours, 'Europe/Kyiv');
    expect(cmp.comparableHoursCount).toBe(4);
    expect(cmp.hourlyAgreementPercent).toBe(50);
    expect(cmp.dailyComparison).toHaveLength(1);
    expect(cmp.dailyComparison[0].rh90WetHours).toBe(2);
    expect(cmp.dailyComparison[0].dpdWetHours).toBe(2);
    expect(cmp.dailyComparison[0].wetHoursDelta).toBe(0);
    expect(cmp.dailyComparison[0].rh90PlusHours).toBe(1); // Strictly RH >= 90% count
  });

  // Integration with fetchCombinedWeather: DPD+Rain drives wetHours & condHours while keeping rh90Hours separate
  it('integrates DPD+Rain config into fetchCombinedWeather without conflating rh90Hours with totalWetHours', async () => {
    const startUtc = Math.floor(new Date('2025-06-10T00:00:00Z').getTime() / 1000);
    const times: number[] = [];
    const temps: number[] = [];
    const rhs: number[] = [];
    const dews: number[] = [];
    const precips: number[] = [];
    const rains: number[] = [];
    const winds: number[] = [];
    const gusts: number[] = [];
    const rads: number[] = [];
    const vpds: number[] = [];

    // 48 hours: 2025-06-10 & 2025-06-11 in UTC
    for (let i = 0; i < 48; i++) {
      times.push(startUtc + i * 3600);
      // Make hours 0..5 on each day have DPD = 1.5°C (wet in DPD) but RH = 85% (< 90%)
      // Make hours 12..13 on each day have RH = 92% (>= 90%) but DPD = 3.0°C (dry in DPD)
      const hOfDay = i % 24;
      if (hOfDay >= 0 && hOfDay <= 5) {
        temps.push(19.5);
        dews.push(18.0); // DPD = 1.5 -> wet in DPD+Rain
        rhs.push(85); // < 90 -> dry in RH90
      } else if (hOfDay >= 12 && hOfDay <= 13) {
        temps.push(21.0);
        dews.push(18.0); // DPD = 3.0 -> dry in DPD+Rain
        rhs.push(92); // >= 90 -> counted in rh90Hours
      } else {
        temps.push(24.0);
        dews.push(16.0);
        rhs.push(65);
      }
      precips.push(0);
      rains.push(0);
      winds.push(5);
      gusts.push(9);
      rads.push(120);
      vpds.push(0.5);
    }

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        latitude: 46.48,
        longitude: 30.72,
        timezone: 'UTC',
        utc_offset_seconds: 0,
        hourly: {
          time: times,
          temperature_2m: temps,
          relative_humidity_2m: rhs,
          dew_point_2m: dews,
          precipitation: precips,
          rain: rains,
          wind_speed_10m: winds,
          wind_gusts_10m: gusts,
          shortwave_radiation: rads,
          vapour_pressure_deficit: vpds,
        },
        daily: {
          time: ['2025-06-10', '2025-06-11'],
          precipitation_sum: [0, 0],
        },
      }),
    });

    vi.stubGlobal('fetch', mockFetch);

    const bundle = await fetchCombinedWeather(
      46.48,
      30.72,
      '2025-06-10',
      '2025-06-11',
      {
        mode: 'archive',
        fetchImpl: mockFetch as unknown as typeof fetch,
        leafWetnessConfig: {
          method: 'dpd_rain',
          dpdWetThreshold: 1.8,
          dpdDryThreshold: 2.2,
        },
      }
    );

    expect(bundle.meta.leafWetnessConfig.method).toBe('dpd_rain');
    expect(bundle.daily).toHaveLength(2);

    const day1 = bundle.daily[0];
    expect(day1.totalWetHours).toBe(6);
    expect(day1.wetHours).toBe(6);
    expect(day1.rh90Hours).toBe(2); // Kept strictly separate from DPD wetHours!
    expect(day1.meanWetTemperature).toBe(19.5);
    // Late blight favorable hours (10..27°C + wet) must follow DPD wet state (6 hours), not RH90 (2 hours)
    expect(day1.condHours).toBe(6);
    expect(bundle.wetPeriods).toHaveLength(2);
    expect(bundle.wetPeriods[0].durationHours).toBe(6);
  });
});
