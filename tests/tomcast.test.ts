import { describe, it, expect } from 'vitest';
import i18n from '../i18n';
import type {
  DailyData,
  HourlyData,
  PredictionInput,
  RainData,
  TomcastDailyPeriodInput,
} from '../types';
import {
  TOMCAST_DISEASES,
  TOMCAST_STRATEGY_PRESETS,
  calculateDailyDSV,
  buildTomcastDailyPeriods,
  calculateAccumulatedDSV,
  detectThresholdCrossing,
  calculateTomcastForecast,
  classifyThresholdProgressStatus,
  normalizeAndValidateTomcastConfig,
} from '../services/tomcastEngine';
import { computeLeafWetness, calculateDewPointDepression } from '../services/leafWetnessEngine';
import {
  utcSecondsToFieldLocal,
  fieldLocalToLegacyDate,
  addCalendarDays,
} from '../services/timezoneUtils';
import { WeatherApiError, buildDailyAggregates } from '../services/weatherQuality';
import type { CombinedWeatherResult } from '../services/weatherEngine';
import {
  buildPredictionResult,
  resolveTomcastContextStartDate,
} from '../hooks/usePredictionEngine';

function makePeriod(overrides: Partial<TomcastDailyPeriodInput> = {}): TomcastDailyPeriodInput {
  return {
    periodDate: '2025-07-10',
    dayBoundary: 'midnight',
    wetHours: 0,
    meanWetTemperature: null,
    unknownWetnessHours: 0,
    expectedHours: 24,
    observedHours: 24,
    dataCompleteness: 100,
    isIncomplete: false,
    wetnessMethod: 'rh90',
    provenance: 'historical_model',
    isForecast: false,
    ...overrides,
  };
}

function makeHour(
  timestampUtc: number,
  overrides: Partial<HourlyData> = {},
  timeZone = 'Europe/Kyiv'
): HourlyData {
  const parts = utcSecondsToFieldLocal(timestampUtc, timeZone);
  const temperature = overrides.temperature !== undefined ? overrides.temperature : 22;
  const dewPoint = overrides.dewPoint !== undefined ? overrides.dewPoint : 18;
  const humidity = overrides.humidity !== undefined ? overrides.humidity : 75;
  const rain = overrides.rain !== undefined ? overrides.rain : 0;
  const precipitation = overrides.precipitation !== undefined ? overrides.precipitation : rain;
  const leafWetnessState = overrides.leafWetnessState ?? 'dry';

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
    shortwaveRadiation: 120,
    vapourPressureDeficit: 0.35,
    source: 'archive',
    quality: 'ok',
    dataQuality: 'ok',
    qualityIssues: [],
    leafWetnessState,
    leafWetnessReason: leafWetnessState === 'wet' ? 'high_humidity' : leafWetnessState === 'dry' ? 'dry' : 'unknown',
    wetnessMethod: 'rh90',
    dewPointDepression: calculateDewPointDepression(temperature, dewPoint),
    consecutiveWetHours: leafWetnessState === 'wet' ? 1 : 0,
    wetPeriodId: leafWetnessState === 'wet' ? 'wp-1' : null,
    measurementSource: 'estimated_weather_model',
    ...overrides,
  };
}

/**
 * Generates synthetic continuous hourly data for `dayCount` local days in UTC (clean 24h days),
 * with per-day wet hours and wet temperature.
 */
function buildUtcSyntheticHourlySeries(
  startDate: string,
  daySpecs: Array<{
    wetHours: number;
    wetTemp: number;
    dryTemp?: number;
    source?: 'archive' | 'forecast';
    unknownHours?: number;
    missingHours?: number;
  }>
): HourlyData[] {
  const result: HourlyData[] = [];
  for (let dIdx = 0; dIdx < daySpecs.length; dIdx++) {
    const dateStr = addCalendarDays(startDate, dIdx);
    const spec = daySpecs[dIdx];
    const baseUtc = Math.floor(new Date(`${dateStr}T00:00:00Z`).getTime() / 1000);
    const totalHours = 24 - (spec.missingHours ?? 0);
    const unknownHours = spec.unknownHours ?? 0;

    for (let h = 0; h < totalHours; h++) {
      const ts = baseUtc + h * 3600;
      let leafWetnessState: 'wet' | 'dry' | 'unknown' = 'dry';
      let temperature = spec.dryTemp ?? 14;
      let humidity = 65;

      if (h < spec.wetHours) {
        leafWetnessState = 'wet';
        temperature = spec.wetTemp;
        humidity = 95;
      } else if (h >= totalHours - unknownHours) {
        leafWetnessState = 'unknown';
      }

      result.push(
        makeHour(
          ts,
          {
            temperature,
            humidity,
            dewPoint: temperature - (leafWetnessState === 'wet' ? 0.5 : 5),
            leafWetnessState,
            source: spec.source ?? 'archive',
          },
          'UTC'
        )
      );
    }
  }
  return result;
}

describe('TOMCAST Engine — Stage 3', () => {
  describe('1. Published °C TOMCAST DSV Matrix — All 9 Reference Cases & Boundary Checks', () => {
    const referenceCases: Array<[number, number, number]> = [
      [16, 5, 0],
      [16, 18, 2],
      [20, 4, 1],
      [23, 2, 0],
      [23, 5, 1],
      [23, 8, 2],
      [23, 18, 3],
      [23, 24, 4],
      [28, 23, 4],
    ];

    it.each(referenceCases)(
      'calculates %i °C with %i wet hours = %i DSV',
      (temp, wetHours, expectedDsv) => {
        const res = calculateDailyDSV(
          makePeriod({ wetHours, meanWetTemperature: temp })
        );
        expect(res.status).toBe('ok');
        expect(res.outsideModelRange).toBe(false);
        expect(res.roundedWetTemperature).toBe(temp);
        expect(res.dsv).toBe(expectedDsv);
      }
    );

    const boundaryCases: Array<[number, number, number]> = [
      // Band 13–17 °C
      [13, 6, 0],
      [13, 7, 1],
      [17, 15, 1],
      [17, 16, 2],
      [15, 20, 2],
      [15, 21, 3],
      [15, 24, 3], // Max in 13–17 °C band is 3
      // Band 18–20 °C
      [18, 3, 0],
      [18, 4, 1],
      [20, 8, 1],
      [20, 9, 2],
      [19, 15, 2],
      [19, 16, 3],
      [19, 22, 3],
      [19, 23, 4],
      // Band 21–25 °C
      [21, 2, 0],
      [21, 3, 1],
      [25, 5, 1],
      [25, 6, 2],
      [22, 12, 2],
      [22, 13, 3],
      [22, 20, 3],
      [22, 21, 4],
      [22, 25, 4], // Never exceeds max daily DSV of 4 (even on 25h DST day)
      // Band 26–29 °C
      [26, 3, 0],
      [26, 4, 1],
      [29, 8, 1],
      [29, 9, 2],
      [27, 15, 2],
      [27, 16, 3],
      [27, 22, 3],
      [27, 23, 4],
    ];

    it.each(boundaryCases)(
      'verifies boundary: %i °C, %i h => %i DSV',
      (temp, wetHours, expectedDsv) => {
        const res = calculateDailyDSV(
          makePeriod({ wetHours, meanWetTemperature: temp, expectedHours: Math.max(24, wetHours), observedHours: Math.max(24, wetHours) })
        );
        expect(res.status).toBe('ok');
        expect(res.dsv).toBe(expectedDsv);
        expect(res.dsv).toBeLessThanOrEqual(4);
      }
    );
  });

  describe('2. Wet-Hour Temperature Rounding, Zero Wetness, Out-of-Range & Missing Data', () => {
    it('rounds fractional mean wet-hour temperature to nearest integer °C before lookup', () => {
      // 17.4 -> 17 (13-17 band): 6h => 0 DSV
      expect(calculateDailyDSV(makePeriod({ wetHours: 6, meanWetTemperature: 17.4 })).dsv).toBe(0);
      // 17.5 -> 18 (18-20 band): 6h => 1 DSV
      expect(calculateDailyDSV(makePeriod({ wetHours: 6, meanWetTemperature: 17.5 })).dsv).toBe(1);
      // 20.4 -> 20 (18-20 band): 3h => 0 DSV
      expect(calculateDailyDSV(makePeriod({ wetHours: 3, meanWetTemperature: 20.4 })).dsv).toBe(0);
      // 20.5 -> 21 (21-25 band): 3h => 1 DSV
      expect(calculateDailyDSV(makePeriod({ wetHours: 3, meanWetTemperature: 20.5 })).dsv).toBe(1);
      // 25.4 -> 25 (21-25 band): 6h => 2 DSV
      expect(calculateDailyDSV(makePeriod({ wetHours: 6, meanWetTemperature: 25.4 })).dsv).toBe(2);
      // 25.5 -> 26 (26-29 band): 6h => 1 DSV
      expect(calculateDailyDSV(makePeriod({ wetHours: 6, meanWetTemperature: 25.5 })).dsv).toBe(1);
      // 12.5 -> 13 (inside 13-17 band): 8h => 1 DSV
      const edgeLowIn = calculateDailyDSV(makePeriod({ wetHours: 8, meanWetTemperature: 12.5 }));
      expect(edgeLowIn.outsideModelRange).toBe(false);
      expect(edgeLowIn.dsv).toBe(1);
      // 29.4 -> 29 (inside 26-29 band): 9h => 2 DSV
      const edgeHighIn = calculateDailyDSV(makePeriod({ wetHours: 9, meanWetTemperature: 29.4 }));
      expect(edgeHighIn.outsideModelRange).toBe(false);
      expect(edgeHighIn.dsv).toBe(2);
    });

    it('returns 0 DSV when wetHours === 0 and daily data are complete', () => {
      const res = calculateDailyDSV(
        makePeriod({ wetHours: 0, meanWetTemperature: null, isIncomplete: false })
      );
      expect(res.status).toBe('ok');
      expect(res.dsv).toBe(0);
      expect(res.outsideModelRange).toBe(false);
    });

    it('marks rounded wet temperature < 13 °C or > 29 °C as outside_model_range with dsv = null (never 0)', () => {
      const cold = calculateDailyDSV(makePeriod({ wetHours: 10, meanWetTemperature: 12.4 }));
      expect(cold.outsideModelRange).toBe(true);
      expect(cold.status).toBe('outside_model_range');
      expect(cold.roundedWetTemperature).toBe(12);
      expect(cold.dsv).toBeNull();

      const hot = calculateDailyDSV(makePeriod({ wetHours: 10, meanWetTemperature: 29.5 }));
      expect(hot.outsideModelRange).toBe(true);
      expect(hot.status).toBe('outside_model_range');
      expect(hot.roundedWetTemperature).toBe(30);
      expect(hot.dsv).toBeNull();
    });

    it('never replaces missing/incomplete daily data with 0 DSV', () => {
      const missingHours = calculateDailyDSV(
        makePeriod({
          wetHours: 0,
          meanWetTemperature: null,
          observedHours: 20,
          expectedHours: 24,
          unknownWetnessHours: 4,
          dataCompleteness: 83.3,
          isIncomplete: true,
        })
      );
      expect(missingHours.status).toBe('incomplete');
      expect(missingHours.dsv).toBeNull();

      const noObserved = calculateDailyDSV(
        makePeriod({
          observedHours: 0,
          unknownWetnessHours: 24,
          dataCompleteness: 0,
          isIncomplete: true,
        })
      );
      expect(noObserved.status).toBe('unknown');
      expect(noObserved.dsv).toBeNull();

      // Incomplete accumulation must never report 'far' (low risk)
      const status = classifyThresholdProgressStatus(2, 35, { isIncompleteAccumulation: true });
      expect(status).toBe('incomplete');
    });

    it('uses strictly wet-hour mean temperature and ignores dry-hour temperatures', () => {
      // 6 wet hours at 23 °C (band 21-25 => 2 DSV), 18 dry hours at 5 °C (would drag daily mean to 9.5 °C!)
      const hourly = buildUtcSyntheticHourlySeries('2025-07-01', [
        { wetHours: 6, wetTemp: 23, dryTemp: 5 },
      ]);
      const periods = buildTomcastDailyPeriods(hourly, 'midnight', 'UTC');
      expect(periods).toHaveLength(1);
      expect(periods[0].wetHours).toBe(6);
      expect(periods[0].meanWetTemperature).toBe(23);

      const dsv = calculateDailyDSV(periods[0]);
      expect(dsv.status).toBe('ok');
      expect(dsv.dsv).toBe(2);
    });
  });

  describe('3. Accumulation, Planting Anchor, Threshold Crossing & Actual Application Reset', () => {
    it('accumulates DSV from cropPlantingDate and detects first 35 DSV crossing accurately', () => {
      // 12 days at 23 °C with 21 wet hours => 4 DSV/day -> Day 9 reaches 36 DSV (>= 35)
      const specs = Array.from({ length: 12 }, (_, idx) => ({
        wetHours: 21,
        wetTemp: 23,
        source: (idx < 6 ? 'archive' : 'forecast') as 'archive' | 'forecast',
      }));
      const hourly = buildUtcSyntheticHourlySeries('2025-06-01', specs);

      const forecast = calculateTomcastForecast({
        hourly,
        selectedDiseases: ['Alternaria solani'],
        requestedStartDate: '2025-06-07',
        requestedEndDate: '2025-06-12',
        fieldTimeZone: 'UTC',
        fieldToday: '2025-06-07',
        mode: 'forecast',
        config: {
          strategy: 'intensive',
          cropPlantingDate: '2025-06-01',
          dayBoundary: 'midnight',
        },
      });

      expect(forecast.accumulationAnchorType).toBe('crop_planting');
      expect(forecast.activeThreshold).toBe(35);
      expect(forecast.baselineUnknown).toBe(false);
      // 6 historical days (June 1..6) * 4 DSV = 24 DSV
      expect(forecast.historicalAccumulatedDSV).toBe(24);
      // 6 forecast days (June 7..12) * 4 DSV = 24 DSV
      expect(forecast.forecastAddedDSV).toBe(24);
      expect(forecast.projectedTotalCycleDSV).toBe(48);
      expect(forecast.seasonAccumulatedDSV).toBe(48);
      // Day 9 = 2025-06-09 reaches 36 DSV
      expect(forecast.thresholdCrossing.alreadyReachedBeforeForecast).toBe(false);
      expect(forecast.thresholdCrossing.reachedInWindow).toBe(true);
      expect(forecast.thresholdCrossing.crossingDate).toBe('2025-06-09');
      expect(forecast.thresholdCrossing.crossingIsForecast).toBe(true);
      expect(forecast.thresholdCrossing.crossingDSV).toBe(36);
      // Preserves real threshold progress > 100% while capping barProgressPercent at 100%
      expect(forecast.projectedThresholdProgress).toBeGreaterThan(100);
      const lastDay = forecast.dailySeries[forecast.dailySeries.length - 1];
      expect(lastDay.thresholdProgress).toBeCloseTo((48 / 35) * 100, 1);
      expect(lastDay.barProgressPercent).toBe(100);
    });

    it('reports alreadyReachedBeforeForecast immediately without shifting alert to a future wet day', () => {
      // Historical June 1..10: 10 days * 4 DSV = 40 DSV (already >= 35 before June 11 forecast)
      // Forecast June 11..13: completely dry (0 wet hours, 0 DSV)
      const specs = [
        ...Array.from({ length: 10 }, () => ({ wetHours: 21, wetTemp: 23, source: 'archive' as const })),
        ...Array.from({ length: 3 }, () => ({ wetHours: 0, wetTemp: 23, source: 'forecast' as const })),
      ];
      const hourly = buildUtcSyntheticHourlySeries('2025-06-01', specs);

      const forecast = calculateTomcastForecast({
        hourly,
        selectedDiseases: ['Alternaria solani'],
        requestedStartDate: '2025-06-11',
        requestedEndDate: '2025-06-13',
        fieldTimeZone: 'UTC',
        fieldToday: '2025-06-11',
        mode: 'forecast',
        config: {
          strategy: 'intensive',
          cropPlantingDate: '2025-06-01',
        },
      });

      expect(forecast.historicalAccumulatedDSV).toBe(40);
      expect(forecast.forecastAddedDSV).toBe(0);
      expect(forecast.currentStatus).toBe('reached');
      expect(forecast.projectedStatus).toBe('reached');
      expect(forecast.thresholdCrossing.alreadyReachedBeforeForecast).toBe(true);
      expect(forecast.thresholdCrossing.crossingIsForecast).toBe(false);
      expect(forecast.thresholdCrossing.crossingDate).toBe('2025-06-09');
      expect(forecast.thresholdCrossing.status).toBe('reached');
    });

    it('does NOT extrapolate crossing date when threshold is not reached within horizon', () => {
      // 5 days * 1 DSV/day = 5 DSV (far from 35)
      const specs = Array.from({ length: 5 }, () => ({
        wetHours: 4,
        wetTemp: 23,
        source: 'forecast' as const,
      }));
      const hourly = buildUtcSyntheticHourlySeries('2025-07-01', specs);

      const forecast = calculateTomcastForecast({
        hourly,
        selectedDiseases: ['Septoria lycopersici'],
        requestedStartDate: '2025-07-01',
        requestedEndDate: '2025-07-05',
        fieldTimeZone: 'UTC',
        fieldToday: '2025-07-01',
        mode: 'forecast',
        config: {
          strategy: 'standard',
          cropPlantingDate: '2025-07-01',
        },
      });

      expect(forecast.projectedTotalCycleDSV).toBe(5);
      expect(forecast.thresholdCrossing.reachedInWindow).toBe(false);
      expect(forecast.thresholdCrossing.crossingDate).toBeNull();
      expect(forecast.thresholdCrossing.crossingDSV).toBeNull();
      expect(forecast.projectedStatus).toBe('far');
    });

    it('resets current cycle on NEXT day after confirmed actual application and switches to subsequent threshold while keeping season DSV', () => {
      // June 1..10: 4 DSV/day; actual application on June 5
      // Cycle resets at end of June 5 (marked isApplicationDayUncertain: true)
      // New cycle starts June 6: June 6 (4), June 7 (8), June 8 (12), June 9 (16 >= 15 intensive threshold)
      // Season total continues across all 10 days = 40 DSV
      const specs = Array.from({ length: 10 }, (_, idx) => ({
        wetHours: 21,
        wetTemp: 23,
        source: (idx < 7 ? 'archive' : 'forecast') as 'archive' | 'forecast',
      }));
      const hourly = buildUtcSyntheticHourlySeries('2025-06-01', specs);

      const forecast = calculateTomcastForecast({
        hourly,
        selectedDiseases: ['Colletotrichum spp.'],
        requestedStartDate: '2025-06-08',
        requestedEndDate: '2025-06-10',
        fieldTimeZone: 'UTC',
        fieldToday: '2025-06-08',
        mode: 'forecast',
        config: {
          strategy: 'intensive', // subsequent threshold = 15
          cropPlantingDate: '2025-06-01',
          lastTomcastApplicationDate: '2025-06-05',
        },
      });

      expect(forecast.accumulationAnchorType).toBe('last_application');
      expect(forecast.activeThreshold).toBe(TOMCAST_STRATEGY_PRESETS.intensive.subsequent); // 15
      expect(forecast.cycleStartDate).toBe('2025-06-06');
      expect(forecast.applicationDayUncertaintyDate).toBe('2025-06-05');

      const appDay = forecast.dailySeries.find((d) => d.periodDate === '2025-06-05')!;
      expect(appDay.isApplicationDayUncertain).toBe(true);
      expect(appDay.cycleAccumulatedDSV).toBe(0);

      // Historical days after June 5 before June 8: June 6 (4) + June 7 (4) = 8 DSV
      expect(forecast.historicalAccumulatedDSV).toBe(8);
      // Forecast days June 8..10: 3 * 4 = 12 DSV -> cycle projected = 20 DSV
      expect(forecast.projectedTotalCycleDSV).toBe(20);
      // Season total across all 10 days = 40 DSV
      expect(forecast.seasonAccumulatedDSV).toBe(40);
      // Crosses 15 DSV on June 9 (16 DSV)
      expect(forecast.thresholdCrossing.crossingDate).toBe('2025-06-09');
      expect(forecast.thresholdCrossing.crossingDSV).toBe(16);
    });

    it('keeps conditional future-spray scenario strictly separated without resetting actual accumulation', () => {
      const specs = Array.from({ length: 10 }, (_, idx) => ({
        wetHours: 21,
        wetTemp: 23,
        source: (idx < 3 ? 'archive' : 'forecast') as 'archive' | 'forecast',
      }));
      const hourly = buildUtcSyntheticHourlySeries('2025-07-01', specs);

      const forecast = calculateTomcastForecast({
        hourly,
        selectedDiseases: ['Alternaria solani'],
        requestedStartDate: '2025-07-04',
        requestedEndDate: '2025-07-10',
        fieldTimeZone: 'UTC',
        fieldToday: '2025-07-04',
        mode: 'forecast',
        config: {
          strategy: 'intensive',
          cropPlantingDate: '2025-07-01',
        },
        conditionalAssumedApplicationDate: '2025-07-05',
      });

      // Actual accumulation is untouched (10 * 4 = 40 DSV)
      expect(forecast.projectedTotalCycleDSV).toBe(40);
      // Conditional scenario resets after 2025-07-05 -> July 6..10 = 5 * 4 = 20 DSV, crosses 15 on July 9
      expect(forecast.conditionalScenario).not.toBeNull();
      expect(forecast.conditionalScenario!.isConditional).toBe(true);
      expect(forecast.conditionalScenario!.assumedApplicationDate).toBe('2025-07-05');
      expect(forecast.conditionalScenario!.projectedCycleDSV).toBe(20);
      expect(forecast.conditionalScenario!.crossingDate).toBe('2025-07-09');
    });

    it('flags unknown_baseline instead of silently assuming 0 when no anchor is supplied, and honors manual initialAccumulatedDSV', () => {
      const specs = Array.from({ length: 4 }, () => ({
        wetHours: 6,
        wetTemp: 23,
        source: 'forecast' as const,
      }));
      const hourly = buildUtcSyntheticHourlySeries('2025-07-10', specs);

      const unknownRes = calculateTomcastForecast({
        hourly,
        selectedDiseases: ['Alternaria solani'],
        requestedStartDate: '2025-07-10',
        requestedEndDate: '2025-07-13',
        fieldTimeZone: 'UTC',
        fieldToday: '2025-07-10',
        mode: 'forecast',
        config: { strategy: 'intensive' },
      });
      expect(unknownRes.baselineUnknown).toBe(true);
      expect(unknownRes.accumulationAnchorType).toBe('unknown_baseline');
      expect(unknownRes.projectedStatus).toBe('unknown_baseline');

      const manualRes = calculateTomcastForecast({
        hourly,
        selectedDiseases: ['Alternaria solani'],
        requestedStartDate: '2025-07-10',
        requestedEndDate: '2025-07-13',
        fieldTimeZone: 'UTC',
        fieldToday: '2025-07-10',
        mode: 'forecast',
        config: {
          strategy: 'intensive',
          initialAccumulatedDSV: 30,
        },
      });
      expect(manualRes.baselineUnknown).toBe(false);
      expect(manualRes.accumulationAnchorType).toBe('manual_initial');
      expect(manualRes.historicalAccumulatedDSV).toBe(30);
      // 4 days * 2 DSV = 8 -> 38 >= 35 (crossed on day 3 = 2025-07-12 at 36 DSV)
      expect(manualRes.projectedTotalCycleDSV).toBe(38);
      expect(manualRes.thresholdCrossing.crossingDate).toBe('2025-07-12');
    });

    it('classifies all 4 threshold progress status zones accurately', () => {
      expect(classifyThresholdProgressStatus(10, 35)).toBe('far'); // 28.6%
      expect(classifyThresholdProgressStatus(18, 35)).toBe('accumulating'); // 51.4%
      expect(classifyThresholdProgressStatus(28, 35)).toBe('approaching'); // 80.0%
      expect(classifyThresholdProgressStatus(35, 35)).toBe('reached'); // 100.0%
      expect(classifyThresholdProgressStatus(45, 35)).toBe('reached'); // 128.6%
    });
  });

  describe('4. Daily Boundaries (Midnight vs Cornell 11:00) & DST Transitions', () => {
    it('aggregates 11:00..10:59 local periods under cornell_11am boundary', () => {
      // Day 1 (2025-07-01) 11:00..23:00 (13h wet @ 23°C) + Day 2 (2025-07-02) 00:00..10:00 (11h dry @ 14°C)
      // Under cornell_11am, all 24 hours belong to periodDate '2025-07-02' => 13 wet hours @ 23°C => 3 DSV!
      const baseUtc = Math.floor(new Date('2025-07-01T11:00:00Z').getTime() / 1000);
      const hours: HourlyData[] = [];
      for (let i = 0; i < 24; i++) {
        const isWet = i < 13;
        hours.push(
          makeHour(
            baseUtc + i * 3600,
            {
              temperature: isWet ? 23 : 14,
              leafWetnessState: isWet ? 'wet' : 'dry',
              source: 'archive',
            },
            'UTC'
          )
        );
      }

      const cornellPeriods = buildTomcastDailyPeriods(hours, 'cornell_11am', 'UTC');
      expect(cornellPeriods).toHaveLength(1);
      expect(cornellPeriods[0].periodDate).toBe('2025-07-02');
      expect(cornellPeriods[0].observedHours).toBe(24);
      expect(cornellPeriods[0].wetHours).toBe(13);
      expect(cornellPeriods[0].meanWetTemperature).toBe(23);
      expect(cornellPeriods[0].isIncomplete).toBe(false);

      const dsv = calculateDailyDSV(cornellPeriods[0]);
      expect(dsv.status).toBe('ok');
      expect(dsv.dsv).toBe(3);

      // Under midnight boundary, the same 24 hours are split across two partial days (13h and 11h) -> both incomplete!
      const midnightPeriods = buildTomcastDailyPeriods(hours, 'midnight', 'UTC');
      expect(midnightPeriods).toHaveLength(2);
      expect(midnightPeriods[0].isIncomplete).toBe(true);
      expect(midnightPeriods[1].isIncomplete).toBe(true);
    });

    it('rejects mixing midnight and cornell_11am periods in calculateAccumulatedDSV', () => {
      const p1 = calculateDailyDSV(makePeriod({ periodDate: '2025-07-01', dayBoundary: 'midnight', wetHours: 6, meanWetTemperature: 23 }));
      const p2 = calculateDailyDSV(makePeriod({ periodDate: '2025-07-02', dayBoundary: 'cornell_11am', wetHours: 6, meanWetTemperature: 23 }));

      expect(() =>
        calculateAccumulatedDSV([p1, p2], { activeThreshold: 35 })
      ).toThrow(WeatherApiError);
    });

    it('handles 23-hour spring-forward and 25-hour fall-back DST days in Europe/Kyiv without false incompleteness', () => {
      // Europe/Kyiv spring forward: 2025-03-30 (23 local hours: 2025-03-29T22:00Z .. 2025-03-30T20:00Z)
      const springStart = Math.floor(new Date('2025-03-29T22:00:00Z').getTime() / 1000);
      const springHours: HourlyData[] = Array.from({ length: 23 }, (_, i) =>
        makeHour(
          springStart + i * 3600,
          {
            temperature: 22,
            leafWetnessState: i < 8 ? 'wet' : 'dry',
            source: 'archive',
          },
          'Europe/Kyiv'
        )
      );
      const springPeriods = buildTomcastDailyPeriods(springHours, 'midnight', 'Europe/Kyiv');
      expect(springPeriods).toHaveLength(1);
      expect(springPeriods[0].periodDate).toBe('2025-03-30');
      expect(springPeriods[0].expectedHours).toBe(23);
      expect(springPeriods[0].observedHours).toBe(23);
      expect(springPeriods[0].isIncomplete).toBe(false);
      expect(calculateDailyDSV(springPeriods[0]).dsv).toBe(2); // 22°C, 8h => 2 DSV

      // Europe/Kyiv fall back: 2025-10-26 (25 local hours: 2025-10-25T21:00Z .. 2025-10-26T21:00Z)
      const fallStart = Math.floor(new Date('2025-10-25T21:00:00Z').getTime() / 1000);
      const fallHours: HourlyData[] = Array.from({ length: 25 }, (_, i) =>
        makeHour(
          fallStart + i * 3600,
          {
            temperature: 23,
            leafWetnessState: 'wet',
            source: 'archive',
          },
          'Europe/Kyiv'
        )
      );
      const fallPeriods = buildTomcastDailyPeriods(fallHours, 'midnight', 'Europe/Kyiv');
      expect(fallPeriods).toHaveLength(1);
      expect(fallPeriods[0].periodDate).toBe('2025-10-26');
      expect(fallPeriods[0].expectedHours).toBe(25);
      expect(fallPeriods[0].observedHours).toBe(25);
      expect(fallPeriods[0].isIncomplete).toBe(false);
      expect(calculateDailyDSV(fallPeriods[0]).dsv).toBe(4); // 23°C, 25h => capped at 4 DSV
    });

    it('validates custom TOMCAST thresholds and rejects invalid config values', () => {
      expect(() =>
        normalizeAndValidateTomcastConfig({
          strategy: 'custom',
          firstApplicationThreshold: 0,
          subsequentApplicationThreshold: 15,
        })
      ).toThrow(WeatherApiError);

      expect(() =>
        normalizeAndValidateTomcastConfig({
          initialAccumulatedDSV: -5,
        })
      ).toThrow(WeatherApiError);
    });
  });

  describe('5. Planner Integration (No Duplicate Treatments, No Auto-Assigned Fungicide) & Language Invariance', () => {
    it('emits at most ONE shared TOMCAST advisory when all 3 TOMCAST diseases are selected, never auto-assigning a product', () => {
      // 10 days of 23°C, 21 wet hours (4 DSV/day -> crosses 35 DSV on day 9 = 2025-07-09)
      const rawHourly = buildUtcSyntheticHourlySeries(
        '2025-07-01',
        Array.from({ length: 10 }, (_, idx) => ({
          wetHours: 21,
          wetTemp: 23,
          source: (idx < 6 ? 'archive' : 'forecast') as 'archive' | 'forecast',
        }))
      );
      const lwd = computeLeafWetness(rawHourly, { method: 'rh90', rhThreshold: 90 }, 'UTC');

      const agg = buildDailyAggregates(lwd.hourly, {
        fieldTimeZone: 'UTC',
        requestedStartDate: '2025-07-07',
        dailyLwdSummaries: lwd.dailySummaries,
      });

      const weather: CombinedWeatherResult = {
        daily: agg.daily,
        hourly: lwd.hourly,
        rain: agg.rain,
        wetPeriods: lwd.wetPeriods,
        meta: {
          latitude: 49.0,
          longitude: 32.0,
          timezone: 'UTC',
          timezoneAbbreviation: 'UTC',
          utcOffsetSeconds: 0,
          fetchedAtUtc: '2025-07-07T00:00:00Z',
          fieldToday: '2025-07-07',
          requestedPeriod: { startDate: '2025-07-07', endDate: '2025-07-10' },
          contextPeriod: { startDate: '2025-07-01', endDate: '2025-07-06' },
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
        plantingDate: '2025-07-07',
        harvestDate: '2025-07-10',
        selectedDiseases: [
          'Alternaria solani',
          'Septoria lycopersici',
          'Colletotrichum spp.',
        ],
        tomcastConfig: {
          strategy: 'intensive',
          cropPlantingDate: '2025-07-01',
          dayBoundary: 'midnight',
        },
      };

      expect(resolveTomcastContextStartDate(inputs)).toBe('2025-07-01');

      const result = buildPredictionResult(inputs, weather);

      expect(result.tomcast).toBeDefined();
      expect(result.tomcast!.selectedTomcastDiseases).toEqual([...TOMCAST_DISEASES]);
      expect(result.tomcast!.thresholdCrossing.crossingDate).toBe('2025-07-09');

      // Only ONE shared TOMCAST advisory across integratedSystem & otherDiseases (NEVER 3 duplicates!)
      expect(result.integratedSystem).toHaveLength(1);
      expect(result.integratedSystem[0].Препарат).toBe('__TOMCAST_PRELIMINARY_ASSESSMENT__');
      expect(result.integratedSystem[0].Хвороби).toContain('Alternaria solani');
      expect(result.integratedSystem[0].Хвороби).toContain('Septoria lycopersici');
      expect(result.integratedSystem[0].Хвороби).toContain('Colletotrichum spp.');

      expect(result.otherDiseases).toHaveLength(1);
      expect(result.otherDiseases[0].entries).toHaveLength(1);
      expect(result.otherDiseases[0].entries[0].Препарат).toBe(
        '__TOMCAST_PRELIMINARY_ASSESSMENT__'
      );
    });

    it('produces byte-for-byte identical TOMCAST mathematical results across all 8 UI languages', async () => {
      const specs = Array.from({ length: 8 }, (_, idx) => ({
        wetHours: 14,
        wetTemp: 22.4,
        source: (idx < 4 ? 'archive' : 'forecast') as 'archive' | 'forecast',
      }));
      const hourly = buildUtcSyntheticHourlySeries('2025-07-01', specs);

      const languages = ['uk', 'en', 'az', 'es', 'pt', 'fr', 'kk', 'sw'];
      const snapshots: string[] = [];

      for (const lng of languages) {
        await i18n.changeLanguage(lng);
        const res = calculateTomcastForecast({
          hourly,
          selectedDiseases: ['Alternaria solani', 'Septoria lycopersici', 'Colletotrichum spp.'],
          requestedStartDate: '2025-07-05',
          requestedEndDate: '2025-07-08',
          fieldTimeZone: 'UTC',
          fieldToday: '2025-07-05',
          mode: 'forecast',
          config: {
            strategy: 'standard',
            cropPlantingDate: '2025-07-01',
            dayBoundary: 'midnight',
          },
        });
        snapshots.push(JSON.stringify(res));
      }

      for (let i = 1; i < snapshots.length; i++) {
        expect(snapshots[i]).toBe(snapshots[0]);
      }
      await i18n.changeLanguage('uk');
    });
  });
});
