import { describe, it, expect } from 'vitest';
import {
  BACTERIAL_SPOT_THRESHOLD_PRESETS,
  DEFAULT_BACTERIAL_SPOT_CONFIG,
  calculateDailyMarcuzzoSE,
  calculateBacterialSpotForecast,
} from '../services/bacterialSpotEngine';
import { calculateBacterialSpeckForecast } from '../services/bacterialSpeckEngine';
import { calculateBotrytisForecast } from '../services/botrytisEngine';
import { calculateLeafMoldForecast } from '../services/leafMoldEngine';
import { calculatePowderyMildewForecast } from '../services/powderyMildewEngine';
import { computeLeafWetness, calculateDewPointDepression } from '../services/leafWetnessEngine';
import { buildDailyAggregates } from '../services/weatherQuality';
import { utcSecondsToFieldLocal, fieldLocalToLegacyDate } from '../services/timezoneUtils';
import { buildPredictionResult } from '../hooks/usePredictionEngine';
import { weatherExtraTranslations, type SupportedLang } from '../i18nWeatherExtras';
import type { CombinedWeatherResult } from '../services/weatherEngine';
import type { DailyData, HourlyData, PredictionInput } from '../types';

function makeHourlyDay(
  localDate: string,
  dayIndex: number,
  opts: {
    tempC?: number | null;
    humidity?: number | null;
    dewPoint?: number | null;
    rain?: number | null;
    wetHours?: number;
    wetStartHour?: number;
    leafStateOverride?: 'wet' | 'dry' | 'unknown';
    missingHours?: number[];
  } = {}
): HourlyData[] {
  const baseEpoch = Date.UTC(2025, 5, 1) / 1000 + dayIndex * 86400; // 2025-06-01 + dayIndex
  const wetHours = opts.wetHours ?? 0;
  const wetStart = opts.wetStartHour ?? 0;
  const missingSet = new Set(opts.missingHours ?? []);
  const hours: HourlyData[] = [];

  for (let h = 0; h < 24; h++) {
    const timestampUtc = baseEpoch + h * 3600;
    const parts = utcSecondsToFieldLocal(timestampUtc, 'UTC');
    const isMissing = missingSet.has(h);
    const isWetWindow = h >= wetStart && h < wetStart + wetHours;
    const temp = isMissing ? null : opts.tempC !== undefined ? opts.tempC : 22;
    const rh = isMissing
      ? null
      : opts.humidity !== undefined
        ? opts.humidity
        : isWetWindow
          ? 94
          : 65;
    const dp = isMissing
      ? null
      : opts.dewPoint !== undefined
        ? opts.dewPoint
        : temp !== null && rh !== null
          ? Number((temp - (100 - rh) / 5).toFixed(1))
          : null;
    const rainVal = isMissing ? null : opts.rain !== undefined ? opts.rain : 0;
    const state = isMissing
      ? 'unknown'
      : opts.leafStateOverride ?? (isWetWindow || (rainVal !== null && rainVal > 0) ? 'wet' : 'dry');

    hours.push({
      timestampUtc,
      timestampUtcIso: new Date(timestampUtc * 1000).toISOString(),
      localDate,
      localHour: parts.localHour,
      localMinute: parts.localMinute,
      localTimeLabel: parts.localTimeLabel,
      date: fieldLocalToLegacyDate(localDate, parts.localHour, parts.localMinute),
      hour: parts.localHour,
      temperature: temp,
      humidity: rh,
      dewPoint: dp,
      precipitation: rainVal,
      rain: rainVal,
      windspeed: 5,
      windSpeed: 5,
      windGusts: 10,
      shortwaveRadiation: 250,
      vapourPressureDeficit: 0.8,
      source: 'forecast',
      quality: isMissing ? 'missing' : 'ok',
      dataQuality: isMissing ? 'missing' : 'ok',
      qualityIssues: [],
      leafWetnessState: state,
      leafWetnessReason: state === 'wet' ? 'high_humidity' : state === 'dry' ? 'dry' : 'unknown',
      wetnessMethod: 'rh90',
      dewPointDepression: calculateDewPointDepression(temp, dp),
      consecutiveWetHours: 0,
      wetPeriodId: null,
      measurementSource: 'estimated_weather_model',
    });
  }
  return hours;
}

function makeDailyFromConfig(
  localDate: string,
  avgTemp: number | null,
  totalWetHours: number,
  opts?: { isIncomplete?: boolean; minTemp?: number; maxTemp?: number }
): DailyData {
  const isIncomplete = Boolean(opts?.isIncomplete);
  const status = isIncomplete ? 'insufficient_data' : 'ok';
  return {
    date: fieldLocalToLegacyDate(localDate, 0, 0),
    localDate,
    wetHours: totalWetHours,
    condHours: 0,
    grayMoldFavorableHours: 0,
    alternariaFavorableHours: 0,
    bacteriosisFavorableHours: 0,
    rain: 0,
    minTemp: opts?.minTemp ?? (avgTemp !== null ? avgTemp - 4 : null),
    maxTemp: opts?.maxTemp ?? (avgTemp !== null ? avgTemp + 4 : null),
    avgTemp,
    minHumidity: 55,
    maxHumidity: 95,
    avgHumidity: 80,
    precipitationSum: 0,
    apiDailyPrecipitationSum: 0,
    precipitationConsistency: 'consistent',
    precipitationDiscrepancyMm: 0,
    rh90Hours: totalWetHours,
    rainHours: 0,
    expectedHours: 24,
    observedHours: isIncomplete ? 18 : 24,
    validCoreHours: isIncomplete ? 18 : 24,
    completenessPercent: isIncomplete ? 75 : 100,
    modelDataStatus: {
      'Phytophthora infestans': status,
      'Botrytis cinerea': status,
      'Alternaria solani': status,
      'Septoria lycopersici': status,
      'Colletotrichum spp.': status,
      'Xanthomonas campestris': status,
    },
    totalWetHours,
    maxConsecutiveWetHours: totalWetHours,
    meanWetTemperature: totalWetHours > 0 ? avgTemp : null,
    minWetTemperature: totalWetHours > 0 ? avgTemp : null,
    maxWetTemperature: totalWetHours > 0 ? avgTemp : null,
    wetPeriodsCount: totalWetHours > 0 ? 1 : 0,
    rainWetHours: 0,
    estimatedDewHours: 0,
    highHumidityWetHours: totalWetHours,
    unknownWetnessHours: isIncomplete ? 6 : 0,
    dataCompleteness: isIncomplete ? 75 : 100,
    isLwdIncomplete: isIncomplete,
  };
}

describe('1. Bacterial Spot (Xanthomonas spp.) — Marcuzzo, Fernandes & Becker (2009)', () => {
  it('matches exact published Marcuzzo (2009) reference values', () => {
    // T = 25 °C, H = 12 h -> SE ≈ 0.077764
    const ref1 = calculateDailyMarcuzzoSE(25, 12);
    expect(ref1.status).toBe('ok');
    expect(ref1.outsideModelRange).toBe(false);
    expect(ref1.isExtrapolated).toBe(false);
    expect(ref1.se).not.toBeNull();
    expect(ref1.se!).toBeCloseTo(0.077764, 5);

    // T = 25 °C, H = 24 h -> SE ≈ 0.216640
    const ref2 = calculateDailyMarcuzzoSE(25, 24);
    expect(ref2.status).toBe('ok');
    expect(ref2.isExtrapolated).toBe(false);
    expect(ref2.se!).toBeCloseTo(0.21664, 5);

    // T = 20 °C, H = 12 h -> SE ≈ 0.047952
    const ref3 = calculateDailyMarcuzzoSE(20, 12);
    expect(ref3.status).toBe('ok');
    expect(ref3.isExtrapolated).toBe(false);
    expect(ref3.se!).toBeCloseTo(0.047952, 5);
  });

  it('handles temperatures outside model domain (T <= 8 °C or T >= 32 °C) without NaN or negatives', () => {
    for (const badT of [-5, 0, 8, 32, 35, 42]) {
      const res = calculateDailyMarcuzzoSE(badT, 12);
      expect(res.se).toBe(0);
      expect(Number.isNaN(res.se)).toBe(false);
      expect(res.outsideModelRange).toBe(true);
      expect(res.status).toBe('outside_model_range');
    }
  });

  it('flags experimental extrapolation outside T ∈ [15, 30] °C or H ∈ [6, 48] h', () => {
    const lowTemp = calculateDailyMarcuzzoSE(12, 12);
    expect(lowTemp.status).toBe('ok');
    expect(lowTemp.isExtrapolated).toBe(true);
    expect(lowTemp.se!).toBeGreaterThan(0);

    const highTemp = calculateDailyMarcuzzoSE(31, 12);
    expect(highTemp.status).toBe('ok');
    expect(highTemp.isExtrapolated).toBe(true);
    expect(highTemp.se!).toBeGreaterThan(0);

    const shortWet = calculateDailyMarcuzzoSE(25, 3);
    expect(shortWet.status).toBe('ok');
    expect(shortWet.isExtrapolated).toBe(true);
    expect(shortWet.se!).toBeGreaterThan(0);

    const zeroWet = calculateDailyMarcuzzoSE(25, 0);
    expect(zeroWet.se).toBe(0);
    expect(zeroWet.isExtrapolated).toBe(false);
  });

  it('never replaces missing weather data with zero (returns null & incomplete)', () => {
    const missingT = calculateDailyMarcuzzoSE(null, 12);
    expect(missingT.se).toBeNull();
    expect(missingT.status).toBe('incomplete');

    const missingH = calculateDailyMarcuzzoSE(25, null);
    expect(missingH.se).toBeNull();
    expect(missingH.status).toBe('incomplete');

    const incompleteDay = calculateDailyMarcuzzoSE(25, 12, { isIncomplete: true });
    expect(incompleteDay.se).toBeNull();
    expect(incompleteDay.status).toBe('incomplete');
  });

  it('supports all 4 threshold presets (0.05, 0.10, 0.15 default, 0.25) and never auto-resets without confirmed spray', () => {
    expect(BACTERIAL_SPOT_THRESHOLD_PRESETS).toEqual([0.05, 0.1, 0.15, 0.25]);
    expect(DEFAULT_BACTERIAL_SPOT_CONFIG.threshold).toBe(0.15);

    const daily: DailyData[] = [
      makeDailyFromConfig('2025-06-01', 25, 12), // ~0.077764
      makeDailyFromConfig('2025-06-02', 25, 12), // cum ~0.155528 -> crosses 0.15
      makeDailyFromConfig('2025-06-03', 25, 12), // cum ~0.233292 -> MUST continue accumulating (NO auto-reset!)
      makeDailyFromConfig('2025-06-04', 25, 12), // cum ~0.311056
    ];

    const noSpray = calculateBacterialSpotForecast({
      daily,
      requestedStartDate: '2025-06-01',
      requestedEndDate: '2025-06-04',
      mode: 'archive',
      config: { threshold: 0.15, vegetationStartDate: '2025-06-01' },
    });

    expect(noSpray.scientificTier).toBe('validated_model');
    expect(noSpray.thresholdReached).toBe(true);
    expect(noSpray.thresholdCrossingDate).toBe('2025-06-02');
    // Continues accumulating past 0.15 without resetting
    expect(noSpray.projectedCycleSE).toBeCloseTo(0.077764 * 4, 4);
    expect(noSpray.seasonAccumulatedSE).toBeCloseTo(0.077764 * 4, 4);

    // Conservative 0.05 threshold crosses on day 1
    const conservative = calculateBacterialSpotForecast({
      daily,
      requestedStartDate: '2025-06-01',
      requestedEndDate: '2025-06-04',
      mode: 'archive',
      config: { threshold: 0.05, vegetationStartDate: '2025-06-01' },
    });
    expect(conservative.thresholdCrossingDate).toBe('2025-06-01');

    // Less sensitive 0.25 threshold crosses on day 4
    const lessSensitive = calculateBacterialSpotForecast({
      daily,
      requestedStartDate: '2025-06-01',
      requestedEndDate: '2025-06-04',
      mode: 'archive',
      config: { threshold: 0.25, vegetationStartDate: '2025-06-01' },
    });
    expect(lessSensitive.thresholdCrossingDate).toBe('2025-06-04');
  });

  it('resets cycle SE ONLY after confirmed protective application while preserving seasonAccumulatedSE', () => {
    const daily: DailyData[] = [
      makeDailyFromConfig('2025-06-01', 25, 12), // 0.077764
      makeDailyFromConfig('2025-06-02', 25, 12), // 0.077764 (confirmed spray on this date)
      makeDailyFromConfig('2025-06-03', 25, 12), // new cycle day 1 -> 0.077764
      makeDailyFromConfig('2025-06-04', null, 0, { isIncomplete: true }), // missing data -> NOT 0
    ];

    const withSpray = calculateBacterialSpotForecast({
      daily,
      requestedStartDate: '2025-06-03',
      requestedEndDate: '2025-06-04',
      mode: 'forecast',
      config: {
        threshold: 0.15,
        vegetationStartDate: '2025-06-01',
        lastConfirmedApplicationDate: '2025-06-02',
      },
    });

    // Cycle starts day after confirmed spray (2025-06-03), so only 1 complete day in cycle
    expect(withSpray.projectedCycleSE).toBeCloseTo(0.077764, 5);
    expect(withSpray.thresholdReached).toBe(false);
    // Season total keeps all 3 complete days (never resets)
    expect(withSpray.seasonAccumulatedSE).toBeCloseTo(0.077764 * 3, 4);
    expect(withSpray.reasonCodes).toContain('BSPOT_REASON_CYCLE_AFTER_APPLICATION');
    // Missing day flagged cleanly
    expect(withSpray.qualitySummary.incompleteDaysCount).toBe(1);
    expect(withSpray.qualitySummary.warnings).toContain('BSPOT_INCOMPLETE_DAYS');
    expect(withSpray.dailySeries[3].dailySE).toBeNull();
    expect(withSpray.dailySeries[3].status).toBe('incomplete');
    // Required DOIs included
    expect(
      withSpray.scientificSources.some((s) => s.includes('10.1590/S0100-54052009000300013'))
    ).toBe(true);
    expect(withSpray.scientificSources.some((s) => s.includes('10.1590/0100-5405/1918'))).toBe(true);
  });
});

describe('2. Bacterial Speck (Pseudomonas syringae pv. tomato) — Heuristic Model', () => {
  it('evaluates cool wet 13–25 °C (optimal 18–24 °C), rain splash, overhead irrigation, and 24/48/72h windows', () => {
    const hourly: HourlyData[] = [
      ...makeHourlyDay('2025-06-01', 0, { tempC: 20, wetHours: 10, rain: 1.2 }),
      ...makeHourlyDay('2025-06-02', 1, { tempC: 21, wetHours: 10, rain: 0.5 }),
      ...makeHourlyDay('2025-06-03', 2, { tempC: 19, wetHours: 8, rain: 0 }),
    ];

    const res = calculateBacterialSpeckForecast({
      hourly,
      requestedStartDate: '2025-06-02',
      requestedEndDate: '2025-06-03',
      mode: 'forecast',
      cultivationContext: { cultivationType: 'open_field', overheadIrrigation: true },
    });

    expect(res.scientificTier).toBe('heuristic_model');
    expect(res.projectedPeakFavorable24h).toBeGreaterThanOrEqual(10);
    expect(res.projectedPeakFavorable48h).toBeGreaterThanOrEqual(18);
    expect(res.projectedPeakFavorable72h).toBeGreaterThanOrEqual(26);
    expect(res.optimalHours48h).toBeGreaterThan(0);
    expect(res.rainSplashHours72h).toBeGreaterThan(0);
    expect(res.projectedLevel).toBe('elevated');
    expect(res.reasonCodes).toContain('BSPECK_REASON_OVERHEAD_IRRIGATION');
    expect(res.reasonCodes).toContain('BSPECK_REASON_RAIN_SPLASH');
    expect(res.reasonCodes).toContain('BSPECK_REASON_OPTIMAL_18_24');
  });

  it('does NOT use Marcuzzo formula (warm 28 °C wet weather yields 0 Bacterial Speck favorable hours)', () => {
    const hourly: HourlyData[] = [
      ...makeHourlyDay('2025-06-01', 0, { tempC: 28, wetHours: 16, rain: 0 }),
      ...makeHourlyDay('2025-06-02', 1, { tempC: 28, wetHours: 16, rain: 0 }),
    ];

    const res = calculateBacterialSpeckForecast({
      hourly,
      requestedStartDate: '2025-06-01',
      requestedEndDate: '2025-06-02',
      mode: 'archive',
    });

    expect(res.projectedPeakFavorable48h).toBe(0);
    expect(res.projectedLevel).toBe('low');
  });
});

describe('3. Gray Mold (Botrytis cinerea) — Heuristic Indicators', () => {
  it('tracks 18–24 °C wet hours (24/48h), condensation, flowering, damaged tissues, and greenhouse warning', () => {
    const hourly: HourlyData[] = [
      ...makeHourlyDay('2025-06-01', 0, { tempC: 20, wetHours: 8 }),
      ...makeHourlyDay('2025-06-02', 1, { tempC: 21, wetHours: 8 }),
    ];

    const res = calculateBotrytisForecast({
      hourly,
      requestedStartDate: '2025-06-01',
      requestedEndDate: '2025-06-02',
      mode: 'archive',
      cultivationContext: {
        cultivationType: 'greenhouse',
        cropStage: 'flowering',
        damagedTissuesPresent: true,
      },
    });

    expect(res.scientificTier).toBe('heuristic_model');
    expect(res.projectedPeakWet18to24_24h).toBe(8);
    expect(res.projectedPeakWet18to24_48h).toBe(16);
    expect(res.condensationHours48h).toBeGreaterThan(0);
    expect(res.projectedLevel).toBe('elevated');
    expect(res.reasonCodes).toContain('BOTRYTIS_REASON_FLOWERING');
    expect(res.reasonCodes).toContain('BOTRYTIS_REASON_DAMAGED_TISSUES');
    expect(res.reasonCodes).toContain('BOTRYTIS_REASON_CONDENSATION');
    expect(res.reasonCodes).toContain('BOTRYTIS_REASON_GREENHOUSE_HUMIDITY');
    expect(res.usesIndoorSensorData).toBe(false);
    expect(res.qualitySummary.warnings).toContain('GREENHOUSE_OUTDOOR_WEATHER_LIMITATION');
  });
});

describe('4. Leaf Mold (Passalora fulva) — Heuristic Indicators & Greenhouse Sensor Priority', () => {
  it('tracks RH >= 85%, RH >= 85% at 20–25 °C (24/48/72h), and notes 85% RH is not an absolute boundary', () => {
    const hourly: HourlyData[] = [
      ...makeHourlyDay('2025-06-01', 0, { tempC: 22, humidity: 88, wetHours: 0 }),
      ...makeHourlyDay('2025-06-02', 1, { tempC: 23, humidity: 90, wetHours: 0 }),
    ];

    const res = calculateLeafMoldForecast({
      hourly,
      requestedStartDate: '2025-06-01',
      requestedEndDate: '2025-06-02',
      mode: 'archive',
      cultivationContext: { cultivationType: 'open_field' },
    });

    expect(res.scientificTier).toBe('heuristic_model');
    expect(res.currentRh85Hours24h).toBe(24);
    expect(res.projectedPeakFavorable48h).toBe(48);
    expect(res.maxContinuousHighRhHours).toBe(48);
    expect(res.projectedLevel).toBe('elevated');
    expect(res.qualitySummary.warnings).toContain('LEAFMOLD_RH85_NOT_ABSOLUTE_BOUNDARY');
  });

  it('prioritizes indoor greenhouse T/RH sensors when available instead of outdoor weather', () => {
    // Outdoor weather is dry & cool (14 °C, 50% RH), but indoor greenhouse sensors measure 23 °C & 91% RH
    const hourly = makeHourlyDay('2025-06-01', 0, { tempC: 14, humidity: 50, wetHours: 0 });
    const greenhouseSensorReadings: Record<
      number,
      { timestampUtc: number; temperatureC: number; relativeHumidity: number }
    > = {};
    for (const h of hourly) {
      greenhouseSensorReadings[h.timestampUtc] = {
        timestampUtc: h.timestampUtc,
        temperatureC: 23,
        relativeHumidity: 91,
      };
    }

    const res = calculateLeafMoldForecast({
      hourly,
      requestedStartDate: '2025-06-01',
      requestedEndDate: '2025-06-01',
      mode: 'archive',
      cultivationContext: {
        cultivationType: 'greenhouse',
        greenhouseSensorReadings,
      },
    });

    expect(res.usesIndoorSensorData).toBe(true);
    expect(res.currentFavorable24h).toBe(24);
    expect(res.projectedLevel).toBe('elevated');
    expect(res.reasonCodes).toContain('LEAFMOLD_REASON_INDOOR_SENSORS_USED');
    expect(res.qualitySummary.warnings).not.toContain('GREENHOUSE_OUTDOOR_WEATHER_LIMITATION');
  });
});

describe('5. Powdery Mildew (Leveillula taurica) — No Leaf Wetness Required', () => {
  it('identifies favorable warm, moderate-RH conditions even when leaves are 100% dry', () => {
    const hourly: HourlyData[] = [
      ...makeHourlyDay('2025-06-01', 0, {
        tempC: 25,
        humidity: 60,
        rain: 0,
        wetHours: 0,
        leafStateOverride: 'dry',
      }),
      ...makeHourlyDay('2025-06-02', 1, {
        tempC: 26,
        humidity: 58,
        rain: 0,
        wetHours: 0,
        leafStateOverride: 'dry',
      }),
    ];

    const res = calculatePowderyMildewForecast({
      hourly,
      requestedStartDate: '2025-06-01',
      requestedEndDate: '2025-06-02',
      mode: 'archive',
      cultivationContext: { cultivationType: 'open_field', cropStage: 'fruiting' },
    });

    expect(res.scientificTier).toBe('heuristic_model');
    expect(res.currentFavorable24h).toBe(24);
    expect(res.currentFavorable48h).toBe(48);
    expect(res.maxContinuousFavorableHours).toBe(48);
    expect(res.projectedLevel).toBe('elevated');
    expect(res.reasonCodes).toContain('PMILDEW_REASON_WARM_MODERATE_RH');
    expect(res.reasonCodes).toContain('PMILDEW_REASON_OPTIMAL_20_28');
    expect(res.reasonCodes).toContain('PMILDEW_REASON_MATURE_STAGE');
    expect(res.qualitySummary.warnings).toContain('PMILDEW_INDICATORS_ONLY_NO_WETNESS_REQUIRED');
  });
});

describe('6. Integration & Regression Invariance (TOMCAST & BLITECAST untouched)', () => {
  it('runs all 5 new engines inside buildPredictionResult without altering TOMCAST or BLITECAST outputs', () => {
    const rawHourly: HourlyData[] = [
      ...makeHourlyDay('2025-06-01', 0, { tempC: 22, wetHours: 12, rain: 2 }),
      ...makeHourlyDay('2025-06-02', 1, { tempC: 23, wetHours: 14, rain: 3 }),
      ...makeHourlyDay('2025-06-03', 2, { tempC: 21, wetHours: 10, rain: 1 }),
    ];
    const lwd = computeLeafWetness(rawHourly, { method: 'rh90', rhThreshold: 90 }, 'UTC');
    const { daily, rain } = buildDailyAggregates(lwd.hourly, { fieldTimeZone: 'UTC' });

    const weather: CombinedWeatherResult = {
      daily,
      hourly: lwd.hourly,
      rain,
      wetPeriods: lwd.wetPeriods,
      meta: {
        latitude: 46.75,
        longitude: 33.36,
        timezone: 'UTC',
        timezoneAbbreviation: 'UTC',
        utcOffsetSeconds: 0,
        fetchedAtUtc: '2025-06-01T00:00:00Z',
        fieldToday: '2025-06-01',
        requestedPeriod: { startDate: '2025-06-01', endDate: '2025-06-03' },
        contextPeriod: { startDate: '2025-06-01', endDate: '2025-06-03' },
        sourcesUsed: ['forecast'],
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

    const baseInput: PredictionInput = {
      mode: 'forecast',
      lat: 46.75,
      lon: 33.36,
      plantingDate: '2025-06-01',
      harvestDate: '2025-06-03',
      selectedDiseases: ['Phytophthora infestans', 'Alternaria solani'],
      tomcastConfig: {
        strategy: 'intensive',
        firstApplicationThreshold: 35,
        subsequentApplicationThreshold: 15,
        dayBoundary: 'midnight',
        cropPlantingDate: '2025-06-01',
      },
      blitecastConfig: {
        vegetationStartDate: '2025-06-01',
        confirmedLateBlightNearby: false,
      },
    };

    const extendedInput: PredictionInput = {
      ...baseInput,
      selectedDiseases: [
        'Phytophthora infestans',
        'Alternaria solani',
        'Xanthomonas campestris',
        'Pseudomonas syringae pv. tomato',
        'Botrytis cinerea',
        'Passalora fulva',
        'Leveillula taurica',
      ],
      cultivationContext: {
        cultivationType: 'open_field',
        cropStage: 'flowering',
        overheadIrrigation: true,
        damagedTissuesPresent: false,
      },
      bacterialSpotConfig: {
        threshold: 0.15,
        vegetationStartDate: '2025-06-01',
      },
    };

    const baseRes = buildPredictionResult(baseInput, weather);
    const extRes = buildPredictionResult(extendedInput, weather);

    // TOMCAST & BLITECAST outputs must remain completely unchanged
    expect(extRes.tomcast).toEqual(baseRes.tomcast);
    expect(extRes.blitecast).toEqual(baseRes.blitecast);

    // All 5 new models are populated in otherDiseaseModels
    expect(extRes.otherDiseaseModels?.bacterialSpot?.scientificTier).toBe('validated_model');
    expect(extRes.otherDiseaseModels?.bacterialSpeck?.scientificTier).toBe('heuristic_model');
    expect(extRes.otherDiseaseModels?.botrytis?.scientificTier).toBe('heuristic_model');
    expect(extRes.otherDiseaseModels?.leafMold?.scientificTier).toBe('heuristic_model');
    expect(extRes.otherDiseaseModels?.powderyMildew?.scientificTier).toBe('heuristic_model');
  });

  it('maintains 100% i18n key parity across all 8 languages including new disease models', () => {
    const langs: SupportedLang[] = ['uk', 'en', 'az', 'es', 'pt', 'fr', 'kk', 'sw'];
    const baseKeys = Object.keys(weatherExtraTranslations.uk).sort();
    for (const lang of langs) {
      expect(Object.keys(weatherExtraTranslations[lang]).sort()).toEqual(baseKeys);
    }
  });
});
