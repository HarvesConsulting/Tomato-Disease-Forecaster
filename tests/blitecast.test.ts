import { describe, it, expect } from 'vitest';
import type { HourlyData, PredictionInput } from '../types';
import {
  calculateWallinPeriodSV,
  extractWallinPeriods,
  calculateHyreDailySeries,
  evaluateBlitecastPostAlertMatrix,
  calculateBlitecastForecast,
} from '../services/blitecastEngine';
import { buildDailyAggregates } from '../services/weatherQuality';
import { computeLeafWetness, calculateDewPointDepression } from '../services/leafWetnessEngine';
import {
  utcSecondsToFieldLocal,
  fieldLocalToLegacyDate,
  addCalendarDays,
} from '../services/timezoneUtils';
import type { CombinedWeatherResult } from '../services/weatherEngine';
import {
  buildPredictionResult,
  resolveBlitecastContextStartDate,
} from '../hooks/usePredictionEngine';

function makeHour(
  timestampUtc: number,
  overrides: Partial<HourlyData> = {},
  timeZone = 'UTC'
): HourlyData {
  const parts = utcSecondsToFieldLocal(timestampUtc, timeZone);
  const temperature = overrides.temperature !== undefined ? overrides.temperature : 18;
  const humidity = overrides.humidity !== undefined ? overrides.humidity : 70;
  const dewPoint =
    overrides.dewPoint !== undefined
      ? overrides.dewPoint
      : temperature !== null
        ? temperature - 3
        : null;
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
    windspeed: 4,
    windSpeed: 4,
    windGusts: 8,
    shortwaveRadiation: 100,
    vapourPressureDeficit: 0.3,
    source: 'archive',
    quality: 'ok',
    dataQuality: 'ok',
    qualityIssues: [],
    leafWetnessState: 'dry',
    leafWetnessReason: 'dry',
    wetnessMethod: 'rh90',
    dewPointDepression: calculateDewPointDepression(temperature, dewPoint),
    consecutiveWetHours: 0,
    wetPeriodId: null,
    measurementSource: 'estimated_weather_model',
    ...overrides,
  };
}

function buildHourlySequence(
  startUtcIso: string,
  specs: Array<{
    hours: number;
    temp: number | null;
    rh: number | null;
    rain?: number;
    source?: 'archive' | 'forecast';
    leafWetnessState?: 'wet' | 'dry' | 'unknown';
    skipGapHoursAfter?: number;
  }>,
  timeZone = 'UTC'
): HourlyData[] {
  let cursorTs = Math.floor(new Date(startUtcIso).getTime() / 1000);
  const out: HourlyData[] = [];

  for (const block of specs) {
    for (let i = 0; i < block.hours; i++) {
      out.push(
        makeHour(
          cursorTs,
          {
            temperature: block.temp,
            humidity: block.rh,
            rain: block.rain ?? 0,
            precipitation: block.rain ?? 0,
            source: block.source ?? 'archive',
            leafWetnessState: block.leafWetnessState ?? (block.rh !== null && block.rh >= 90 ? 'wet' : 'dry'),
          },
          timeZone
        )
      );
      cursorTs += 3600;
    }
    if (block.skipGapHoursAfter) {
      cursorTs += block.skipGapHoursAfter * 3600;
    }
  }
  return out;
}

function buildDailyFromUniformDays(
  startDate: string,
  days: Array<{
    minTemp: number | null;
    avgTemp: number | null;
    precip: number | null;
    source?: 'archive' | 'forecast';
    rhHoursHigh?: number;
    highRhTemp?: number;
  }>
) {
  const hourly: HourlyData[] = [];
  for (let i = 0; i < days.length; i++) {
    const dStr = addCalendarDays(startDate, i);
    const spec = days[i];
    const baseTs = Math.floor(new Date(`${dStr}T00:00:00Z`).getTime() / 1000);
    const highHours = spec.rhHoursHigh ?? 0;

    for (let h = 0; h < 24; h++) {
      const isHigh = h < highHours;
      // Keep daily minTemp & avgTemp deterministic when non-null
      let temp: number | null = spec.avgTemp;
      if (isHigh && spec.highRhTemp !== undefined) {
        temp = spec.highRhTemp;
      } else if (spec.minTemp !== null && spec.avgTemp !== null) {
        // Hour 0 = minTemp, hour 1 = 2*avgTemp - minTemp so daily mean stays avgTemp
        if (h === 0) temp = spec.minTemp;
        else if (h === 1) temp = 2 * spec.avgTemp - spec.minTemp;
        else temp = spec.avgTemp;
      }

      const precipHour =
        spec.precip === null ? null : h === 0 ? spec.precip : 0;

      hourly.push(
        makeHour(
          baseTs + h * 3600,
          {
            temperature: temp,
            humidity: isHigh ? 95 : 70,
            rain: precipHour,
            precipitation: precipHour,
            source: spec.source ?? 'archive',
          },
          'UTC'
        )
      );
    }
  }

  const agg = buildDailyAggregates(hourly, { fieldTimeZone: 'UTC' });
  // Ensure exact minTemp/avgTemp/precipitationSum when explicitly testing null daily metrics
  const daily = agg.daily.map((d, idx) => {
    const spec = days[idx];
    if (!spec) return d;
    return {
      ...d,
      minTemp: spec.minTemp,
      avgTemp: spec.avgTemp,
      precipitationSum: spec.precip,
      rain: spec.precip ?? 0,
    };
  });

  return { hourly, daily, rain: agg.rain };
}

describe('BLITECAST Engine — Late Blight (Phytophthora infestans)', () => {
  describe('1. Wallin SV Matrix, Temperature Rounding & Extended Formula', () => {
    it.each<[number, number, number]>([
      [18, 8, 0],   // 18°C, RH 95%, 8h -> 0 SV
      [18, 12, 1],  // 18°C, RH 95%, 12h -> 1 SV
      [18, 14, 2],  // 18°C, RH 95%, 14h -> 2 SV
      [18, 18, 3],  // 18°C, RH 95%, 18h -> 3 SV
      [18, 24, 5],  // 18°C, RH 95%, 24h -> 5 SV (unbounded above 4!)
      [10, 18, 1],  // 10°C, RH 95%, 18h -> 1 SV
    ])('evaluates %f °C, RH 95%%, %i hours -> %i SV via full period extraction', (temp, hours, expectedSv) => {
      const hourly = buildHourlySequence('2025-07-01T00:00:00Z', [
        { hours: 2, temp: 18, rh: 70 },
        { hours, temp, rh: 95 },
        { hours: 2, temp: 18, rh: 70 },
      ]);

      const extracted = extractWallinPeriods(hourly);
      expect(extracted.periods).toHaveLength(1);
      expect(extracted.periods[0].durationHours).toBe(hours);
      expect(extracted.periods[0].roundedTemperature).toBe(temp);
      expect(extracted.periods[0].sv).toBe(expectedSv);
      expect(extracted.periods[0].isOngoing).toBe(false);
    });

    it('verifies all Wallin matrix bands, 0.1°C rounding boundaries, and out-of-range = 0 SV', () => {
      // Out of range (< 7.2°C or > 26.6°C after rounding to 0.1°C) -> 0 SV
      expect(calculateWallinPeriodSV(24, 7.14).sv).toBe(0);
      expect(calculateWallinPeriodSV(24, 26.66).sv).toBe(0);
      expect(calculateWallinPeriodSV(24, 5.0).sv).toBe(0);
      expect(calculateWallinPeriodSV(24, 28.0).sv).toBe(0);

      // 7.16 -> 7.2°C (K=4): 15h=0, 16h=1, 27h=4, 28h=5
      expect(calculateWallinPeriodSV(15, 7.16).sv).toBe(0);
      expect(calculateWallinPeriodSV(16, 7.16).sv).toBe(1);
      expect(calculateWallinPeriodSV(27, 7.16).sv).toBe(4);
      expect(calculateWallinPeriodSV(28, 7.16).sv).toBe(5);

      // 11.64 -> 11.6°C (K=4) vs 11.66 -> 11.7°C (K=3) at 13h
      expect(calculateWallinPeriodSV(13, 11.64).sv).toBe(0);
      expect(calculateWallinPeriodSV(13, 11.66).sv).toBe(1);

      // 15.04 -> 15.0°C (K=3) vs 15.06 -> 15.1°C (K=2) at 10h
      expect(calculateWallinPeriodSV(10, 15.04).sv).toBe(0);
      expect(calculateWallinPeriodSV(10, 15.06).sv).toBe(1);

      // 26.64 -> 26.6°C (K=2): 21h=4, 24h=5
      expect(calculateWallinPeriodSV(21, 26.64).sv).toBe(4);
      expect(calculateWallinPeriodSV(24, 26.64).sv).toBe(5);
    });

    it('scores three separate 6-hour periods at 18°C (RH 95%) as 0 SV total', () => {
      const hourly = buildHourlySequence('2025-07-01T00:00:00Z', [
        { hours: 6, temp: 18, rh: 95 },
        { hours: 3, temp: 18, rh: 70 },
        { hours: 6, temp: 18, rh: 95 },
        { hours: 3, temp: 18, rh: 70 },
        { hours: 6, temp: 18, rh: 95 },
        { hours: 2, temp: 18, rh: 70 },
      ]);

      const extracted = extractWallinPeriods(hourly);
      expect(extracted.periods).toHaveLength(3);
      const totalSV = extracted.periods.reduce((s, p) => s + (p.sv ?? 0), 0);
      expect(totalSV).toBe(0);
    });

    it('uses strictly RH >= 90% and does NOT use TOMCAST leafWetnessState', () => {
      // 18 hours marked leafWetnessState='wet' (e.g., from DPD/rain) but RH = 84% -> MUST NOT create a Wallin period!
      const hourly = buildHourlySequence('2025-07-01T00:00:00Z', [
        { hours: 18, temp: 19, rh: 84, rain: 1.0, leafWetnessState: 'wet' },
      ]);
      const extracted = extractWallinPeriods(hourly);
      expect(extracted.periods).toHaveLength(0);
    });
  });

  describe('2. Cross-Midnight Periods, Preliminary Ongoing Periods & Missing Hourly Data', () => {
    it('tracks a continuous period crossing midnight as a single period credited once', () => {
      // Starts 2025-07-01 20:00 (4h on July 1) + continues 2025-07-02 00:00..13:00 (14h on July 2) = 18h @ 18°C -> 3 SV
      const hourly = buildHourlySequence('2025-07-01T18:00:00Z', [
        { hours: 2, temp: 18, rh: 70 }, // 18:00, 19:00
        { hours: 18, temp: 18, rh: 95 }, // 20:00 July 1 .. 13:00 July 2
        { hours: 4, temp: 18, rh: 70 }, // 14:00..17:00 July 2
      ]);

      const extracted = extractWallinPeriods(hourly);
      expect(extracted.periods).toHaveLength(1);
      const p = extracted.periods[0];
      expect(p.crossesMidnight).toBe(true);
      expect(p.startLocalDate).toBe('2025-07-01');
      expect(p.endLocalDate).toBe('2025-07-02');
      expect(p.creditedDate).toBe('2025-07-02');
      expect(p.durationHours).toBe(18);
      expect(p.sv).toBe(3);

      // Verify in full forecast that July 1 has 0 SV and July 2 has 3 SV (total = 3 SV, never split or doubled)
      const agg = buildDailyAggregates(hourly, { fieldTimeZone: 'UTC' });
      const res = calculateBlitecastForecast({
        hourly,
        daily: agg.daily,
        requestedStartDate: '2025-07-01',
        requestedEndDate: '2025-07-02',
        fieldTimeZone: 'UTC',
        fieldToday: '2025-07-02',
        mode: 'archive',
        config: { vegetationStartDate: '2025-07-01' },
      });

      const day1 = res.dailySeries.find((d) => d.localDate === '2025-07-01')!;
      const day2 = res.dailySeries.find((d) => d.localDate === '2025-07-02')!;
      expect(day1.dailySV).toBe(0);
      expect(day2.dailySV).toBe(3);
      expect(res.projectedCumulativeSV).toBe(3);
    });

    it('marks unfinished RH >= 90% periods at series end as preliminary (isOngoing)', () => {
      const hourly = buildHourlySequence('2025-07-01T12:00:00Z', [
        { hours: 12, temp: 18, rh: 95, source: 'forecast' },
      ]);
      const extracted = extractWallinPeriods(hourly);
      expect(extracted.periods).toHaveLength(1);
      expect(extracted.periods[0].isOngoing).toBe(true);
      expect(extracted.periods[0].isPreliminary).toBe(true);
      expect(extracted.periods[0].sv).toBe(1);
    });

    it('handles missing hourly data without merging RH >= 90% periods or substituting 0', () => {
      // 7h RH 95% -> 2-hour timestamp GAP -> 7h RH 95%
      // Must NOT merge into 14h (2 SV); instead splits into two 7h segments (0 SV each) + flags missing data!
      const hourlyWithGap = buildHourlySequence('2025-07-01T00:00:00Z', [
        { hours: 7, temp: 18, rh: 95, skipGapHoursAfter: 2 },
        { hours: 7, temp: 18, rh: 95 },
        { hours: 2, temp: 18, rh: 70 },
      ]);

      const resGap = extractWallinPeriods(hourlyWithGap);
      expect(resGap.missingHourlyGapsCount).toBe(1);
      expect(resGap.totalMissingHours).toBe(2);
      expect(resGap.periods).toHaveLength(2);
      expect(resGap.periods[0].durationHours).toBe(7);
      expect(resGap.periods[0].isTruncatedEnd).toBe(true);
      expect(resGap.periods[0].status).toBe('incomplete');
      expect(resGap.periods[1].durationHours).toBe(7);
      expect(resGap.periods[1].isTruncatedStart).toBe(true);
      expect(resGap.periods[1].status).toBe('incomplete');

      // Null humidity hour also must NOT bridge periods
      const hourlyWithNullRh = buildHourlySequence('2025-07-02T00:00:00Z', [
        { hours: 7, temp: 18, rh: 95 },
        { hours: 1, temp: 18, rh: null },
        { hours: 7, temp: 18, rh: 95 },
        { hours: 2, temp: 18, rh: 70 },
      ]);
      const resNullRh = extractWallinPeriods(hourlyWithNullRh);
      expect(resNullRh.unknownHumidityHours).toBe(1);
      expect(resNullRh.periods).toHaveLength(2);
      expect(resNullRh.periods[0].sv).toBe(0);
      expect(resNullRh.periods[1].sv).toBe(0);

      // Missing temperature during RH >= 90% period -> sv = null (NEVER replaced with 0!)
      const hourlyNoTemp = buildHourlySequence('2025-07-03T00:00:00Z', [
        { hours: 14, temp: null, rh: 95 },
        { hours: 2, temp: 18, rh: 70 },
      ]);
      const resNoTemp = extractWallinPeriods(hourlyNoTemp);
      expect(resNoTemp.periods).toHaveLength(1);
      expect(resNoTemp.periods[0].meanTemperature).toBeNull();
      expect(resNoTemp.periods[0].sv).toBeNull();
      expect(resNoTemp.periods[0].status).toBe('incomplete');
    });
  });

  describe('3. Reaching 18 SV, Hyre 10 Favorable Days, Post-Alert Matrix & No Double-Counting', () => {
    it('triggers first BLITECAST signal upon reaching 18 SV, calculates 7-14d symptom window, and evaluates post-alert matrix', () => {
      // 10 pre-history dry days + 10 vegetation days:
      // Days 1..6 of vegetation: 18h @ 18°C RH 95% each day = 3 SV/day -> Day 6 reaches 18 SV!
      // Days 7..10 of vegetation: 12h @ 18°C RH 95% each day = 1 SV/day (still accumulates, never resets!)
      const days = [
        // 9 pre-history days (2025-06-22 .. 2025-06-30): dry, 20°C
        ...Array.from({ length: 9 }, () => ({
          minTemp: 12,
          avgTemp: 20,
          precip: 0,
          source: 'archive' as const,
        })),
        // Vegetation days 1..6 (2025-07-01 .. 2025-07-06): 3 SV/day -> cumulative 18 SV on 2025-07-06
        ...Array.from({ length: 6 }, () => ({
          minTemp: 14,
          avgTemp: 18,
          precip: 0,
          rhHoursHigh: 18,
          highRhTemp: 18,
          source: 'archive' as const,
        })),
        // Vegetation days 7..10 (2025-07-07 .. 2025-07-10): 1 SV/day (forecast)
        ...Array.from({ length: 4 }, () => ({
          minTemp: 14,
          avgTemp: 18,
          precip: 0,
          rhHoursHigh: 12,
          highRhTemp: 18,
          source: 'forecast' as const,
        })),
      ];

      const { hourly, daily } = buildDailyFromUniformDays('2025-06-22', days);

      const forecast = calculateBlitecastForecast({
        hourly,
        daily,
        requestedStartDate: '2025-07-07',
        requestedEndDate: '2025-07-10',
        fieldTimeZone: 'UTC',
        fieldToday: '2025-07-07',
        mode: 'forecast',
        config: { vegetationStartDate: '2025-07-01' },
      });

      expect(forecast.firstSignalReached).toBe(true);
      expect(forecast.firstSignalTrigger).toBe('wallin_18_sv');
      expect(forecast.firstSignalDate).toBe('2025-07-06');
      expect(forecast.firstSignalAlreadyReachedBeforeForecast).toBe(true);
      expect(forecast.firstSignalIsForecast).toBe(false);
      // 7–14 days after 2025-07-06 => 2025-07-13 .. 2025-07-20
      expect(forecast.symptomWindowStartDate).toBe('2025-07-13');
      expect(forecast.symptomWindowEndDate).toBe('2025-07-20');

      // Historical (July 1..6) = 18 SV; Forecast (July 7..10) = +4 SV -> Projected = 22 SV (never reset!)
      expect(forecast.historicalCumulativeSV).toBe(18);
      expect(forecast.forecastAddedSV).toBe(4);
      expect(forecast.projectedCumulativeSV).toBe(22);

      // Last 7 days on 2025-07-10 = July 4(3) + July 5(3) + July 6(3) + July 7..10(4*1) = 13 SV, 0 Hyre days -> Matrix Level 2
      expect(forecast.projectedLast7DaysSV).toBe(13);
      expect(forecast.projectedLast7DaysHyreDays).toBe(0);
      expect(forecast.projectedMatrixResult?.level).toBe(2);
      expect(forecast.projectedRiskStatus).toBe('high_pressure');
    });

    it('evaluates Hyre (30 mm 10-day rain, 5d temp < 25.5°C, minT >= 7.2°C) and triggers first signal at 10 favorable days', () => {
      // 9 pre-history days (2025-06-22 .. 2025-06-30) with 3.5 mm/day => 10d sum >= 35 mm >= 30 mm!
      // 12 vegetation days (2025-07-01 .. 2025-07-12):
      //   Days 1..5 favorable (streak 5)
      //   Day 6 unfavorable (minTemp = 6.0 < 7.2°C -> breaks consecutive streak!)
      //   Days 7..11 favorable (total reaches 10 on Day 11 = 2025-07-11, consecutive streak = 5!)
      //   Day 12 unfavorable (avgTemp too hot -> 5d avg check / or minT < 7.2)
      // Wallin RH is kept at 70% (0 SV) so Hyre alone triggers first signal!
      const days = [
        ...Array.from({ length: 9 }, () => ({
          minTemp: 12,
          avgTemp: 20,
          precip: 3.5,
          rhHoursHigh: 0,
        })),
        // Vegetation days 1..5 (favorable)
        ...Array.from({ length: 5 }, () => ({
          minTemp: 11,
          avgTemp: 19,
          precip: 3.5,
          rhHoursHigh: 0,
        })),
        // Vegetation day 6 (minTemp = 6.5 < 7.2 -> unfavorable)
        { minTemp: 6.5, avgTemp: 19, precip: 3.5, rhHoursHigh: 0 },
        // Vegetation days 7..11 (favorable -> total hits 10 on day 11 = 2025-07-11)
        ...Array.from({ length: 5 }, () => ({
          minTemp: 12,
          avgTemp: 20,
          precip: 3.5,
          rhHoursHigh: 0,
        })),
      ];

      const { hourly, daily } = buildDailyFromUniformDays('2025-06-22', days);

      const hyreSeries = calculateHyreDailySeries(daily, {
        accumulationStartDate: '2025-07-01',
        endDate: '2025-07-11',
      });

      expect(hyreSeries).toHaveLength(11);
      // Day 5: total = 5, consecutive = 5
      expect(hyreSeries[4].cumulativeFavorableDays).toBe(5);
      expect(hyreSeries[4].consecutiveFavorableDays).toBe(5);
      // Day 6 (cold minTemp 6.5°C): unfavorable -> total stays 5, consecutive resets to 0
      expect(hyreSeries[5].isFavorable).toBe(false);
      expect(hyreSeries[5].cumulativeFavorableDays).toBe(5);
      expect(hyreSeries[5].consecutiveFavorableDays).toBe(0);
      // Day 11 (2025-07-11): total = 10, consecutive = 5 (kept strictly separate!)
      expect(hyreSeries[10].cumulativeFavorableDays).toBe(10);
      expect(hyreSeries[10].consecutiveFavorableDays).toBe(5);

      const forecast = calculateBlitecastForecast({
        hourly,
        daily,
        requestedStartDate: '2025-07-01',
        requestedEndDate: '2025-07-11',
        fieldTimeZone: 'UTC',
        fieldToday: '2025-07-11',
        mode: 'archive',
        config: { vegetationStartDate: '2025-07-01' },
      });

      expect(forecast.projectedCumulativeSV).toBe(0);
      expect(forecast.projectedHyreFavorableDays).toBe(10);
      expect(forecast.projectedConsecutiveHyreDays).toBe(5);
      expect(forecast.firstSignalReached).toBe(true);
      expect(forecast.firstSignalTrigger).toBe('hyre_10_days');
      expect(forecast.firstSignalDate).toBe('2025-07-11');
      expect(forecast.symptomWindowStartDate).toBe('2025-07-18');
      expect(forecast.symptomWindowEndDate).toBe('2025-07-25');
    });

    it('verifies every cell of the historical post-first-signal BLITECAST matrix', () => {
      // Row 0–4 Hyre days: SV 0-2=-1, 3=-1, 4=0, 5=1, 6=1, >6=2
      expect(evaluateBlitecastPostAlertMatrix(0, 0).level).toBe(-1);
      expect(evaluateBlitecastPostAlertMatrix(2, 4).level).toBe(-1);
      expect(evaluateBlitecastPostAlertMatrix(3, 4).level).toBe(-1);
      expect(evaluateBlitecastPostAlertMatrix(4, 2).level).toBe(0);
      expect(evaluateBlitecastPostAlertMatrix(5, 3).level).toBe(1);
      expect(evaluateBlitecastPostAlertMatrix(6, 4).level).toBe(1);
      expect(evaluateBlitecastPostAlertMatrix(7, 0).level).toBe(2);
      expect(evaluateBlitecastPostAlertMatrix(12, 4).level).toBe(2);

      // Row 5–7 Hyre days: SV 0-2=-1, 3=0, 4=1, 5=2, 6=2, >6=2
      expect(evaluateBlitecastPostAlertMatrix(2, 5).level).toBe(-1);
      expect(evaluateBlitecastPostAlertMatrix(3, 5).level).toBe(0);
      expect(evaluateBlitecastPostAlertMatrix(4, 6).level).toBe(1);
      expect(evaluateBlitecastPostAlertMatrix(5, 5).level).toBe(2);
      expect(evaluateBlitecastPostAlertMatrix(6, 7).level).toBe(2);
      expect(evaluateBlitecastPostAlertMatrix(9, 7).level).toBe(2);
    });

    it('prevents double-counting SV when forecast updates extend an ongoing period or overlap timestamps', () => {
      // Run 1: Ongoing 12h period at 18°C RH 95% (2025-07-01 12:00..23:00) -> 1 SV preliminary
      const run1Hourly = buildHourlySequence('2025-07-01T12:00:00Z', [
        { hours: 12, temp: 18, rh: 95, source: 'forecast' },
      ]);
      const run1Agg = buildDailyAggregates(run1Hourly, { fieldTimeZone: 'UTC' });
      const run1 = calculateBlitecastForecast({
        hourly: run1Hourly,
        daily: run1Agg.daily,
        requestedStartDate: '2025-07-01',
        requestedEndDate: '2025-07-01',
        fieldTimeZone: 'UTC',
        fieldToday: '2025-07-01',
        mode: 'forecast',
        config: { vegetationStartDate: '2025-07-01' },
      });
      expect(run1.projectedCumulativeSV).toBe(1);
      expect(run1.wallinPeriods[0].isPreliminary).toBe(true);

      // Run 2 (forecast updated / refreshed with overlapping duplicate archive+forecast hours + 6 more wet hours = 18h total + dry closing)
      const archiveConfirmedFirst12h = buildHourlySequence('2025-07-01T12:00:00Z', [
        { hours: 12, temp: 18, rh: 95, source: 'archive' },
      ]);
      const nextHours = buildHourlySequence('2025-07-02T00:00:00Z', [
        { hours: 6, temp: 18, rh: 95, source: 'forecast' },
        { hours: 4, temp: 18, rh: 70, source: 'forecast' },
      ]);
      // Intentionally pass BOTH run1Hourly (old forecast) AND archiveConfirmedFirst12h (overlapping timestamps) + nextHours!
      const refreshedHourly = [...run1Hourly, ...archiveConfirmedFirst12h, ...nextHours];
      const run2Agg = buildDailyAggregates(refreshedHourly, { fieldTimeZone: 'UTC' });
      const run2 = calculateBlitecastForecast({
        hourly: refreshedHourly,
        daily: run2Agg.daily,
        requestedStartDate: '2025-07-01',
        requestedEndDate: '2025-07-02',
        fieldTimeZone: 'UTC',
        fieldToday: '2025-07-02',
        mode: 'forecast',
        config: { vegetationStartDate: '2025-07-01' },
      });

      // Exact 18h period = 3 SV total (NEVER 1 + 3 = 4 SV, NEVER duplicated by overlapping timestamps!)
      expect(run2.wallinPeriods).toHaveLength(1);
      expect(run2.wallinPeriods[0].durationHours).toBe(18);
      expect(run2.wallinPeriods[0].sv).toBe(3);
      expect(run2.projectedCumulativeSV).toBe(3);
    });

    it('warns immediately when confirmed Late Blight on field or nearby fields is toggled, even at 0 SV / 0 Hyre', () => {
      const { hourly, daily } = buildDailyFromUniformDays('2025-07-01', [
        { minTemp: 15, avgTemp: 22, precip: 0, rhHoursHigh: 0 },
        { minTemp: 15, avgTemp: 22, precip: 0, rhHoursHigh: 0 },
      ]);

      const forecast = calculateBlitecastForecast({
        hourly,
        daily,
        requestedStartDate: '2025-07-01',
        requestedEndDate: '2025-07-02',
        fieldTimeZone: 'UTC',
        fieldToday: '2025-07-01',
        mode: 'forecast',
        config: {
          vegetationStartDate: '2025-07-01',
          confirmedLateBlightNearby: true,
        },
      });

      expect(forecast.projectedCumulativeSV).toBe(0);
      expect(forecast.projectedHyreFavorableDays).toBe(0);
      expect(forecast.confirmedLateBlightNearby).toBe(true);
      expect(forecast.currentRiskStatus).toBe('confirmed_disease_alert');
      expect(forecast.projectedRiskStatus).toBe('confirmed_disease_alert');
      expect(forecast.explanationCode).toBe('confirmed_nearby');
    });

    it('integrates cleanly with buildPredictionResult and resolves 9-day Hyre pre-history lookback', () => {
      const days = Array.from({ length: 14 }, () => ({
        minTemp: 13,
        avgTemp: 19,
        precip: 4.0,
        rhHoursHigh: 12,
        highRhTemp: 18,
      }));
      const { hourly: rawHourly, daily, rain } = buildDailyFromUniformDays('2025-06-22', days);
      const lwd = computeLeafWetness(rawHourly, { method: 'rh90', rhThreshold: 90 }, 'UTC');

      const weather: CombinedWeatherResult = {
        daily,
        hourly: lwd.hourly,
        rain,
        wetPeriods: lwd.wetPeriods,
        meta: {
          latitude: 49.0,
          longitude: 32.0,
          timezone: 'UTC',
          timezoneAbbreviation: 'UTC',
          utcOffsetSeconds: 0,
          fetchedAtUtc: '2025-07-03T00:00:00Z',
          fieldToday: '2025-07-03',
          requestedPeriod: { startDate: '2025-07-03', endDate: '2025-07-05' },
          contextPeriod: { startDate: '2025-06-22', endDate: '2025-07-02' },
          sourcesUsed: ['archive', 'forecast'],
          leafWetnessConfig: lwd.config,
          units: {
            temperature: '°C',
            humidity: '%',
            dewPoint: '°C',
            precipitation: 'mm',
            rain: 'mm',
            windSpeed: 'km/h',
            windGusts: 'km/h',
            shortwaveRadiation: 'W/m²',
            vapourPressureDeficit: 'kPa',
          },
          qualitySummary: {
            totalExpectedHours: lwd.hourly.length,
            totalObservedHours: lwd.hourly.length,
            totalValidCoreHours: lwd.hourly.length,
            completenessPercent: 100,
            duplicateRecordsRemoved: 0,
            missingHoursCount: 0,
            missingRanges: [],
            invalidValuesCount: 0,
            insufficientDataDaysCount: 0,
            precipitationMismatchDays: [],
          },
          warnings: [],
        },
      };

      const inputs: PredictionInput = {
        mode: 'forecast',
        lat: 49.0,
        lon: 32.0,
        plantingDate: '2025-07-03',
        harvestDate: '2025-07-05',
        selectedDiseases: ['Phytophthora infestans'],
        blitecastConfig: {
          vegetationStartDate: '2025-07-01',
          confirmedLateBlightNearby: false,
        },
      };

      // 9-day lookback prior to 2025-07-01 = 2025-06-22
      expect(resolveBlitecastContextStartDate(inputs)).toBe('2025-06-22');

      const result = buildPredictionResult(inputs, weather);
      expect(result.blitecast).toBeDefined();
      expect(result.blitecast!.effectiveStartDate).toBe('2025-07-01');
      // 5 days (July 1..5) * 1 SV/day = 5 SV, 5 Hyre favorable days (full 10-day window covered!)
      expect(result.blitecast!.projectedCumulativeSV).toBe(5);
      expect(result.blitecast!.projectedHyreFavorableDays).toBe(5);
      expect(result.blitecast!.qualitySummary.incompleteHyreDaysCount).toBe(0);
    });
  });
});
