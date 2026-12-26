import type {
  HourlyData,
  LeafWetnessMethod,
  TomcastAccumulatedDay,
  TomcastConditionalScenario,
  TomcastConfig,
  TomcastDailyDSVResult,
  TomcastDailyPeriodInput,
  TomcastDataProvenance,
  TomcastDayBoundary,
  TomcastDiseaseKey,
  TomcastForecastResult,
  TomcastStrategyPreset,
  TomcastThresholdCrossing,
  TomcastThresholdStatus,
} from '../types';
import {
  addCalendarDays,
  compareDateStrings,
  getExpectedHoursInLocalDay,
  isValidDateString,
} from './timezoneUtils';
import { WeatherApiError } from './weatherQuality';

export const TOMCAST_DISEASES: readonly TomcastDiseaseKey[] = [
  'Alternaria solani',
  'Septoria lycopersici',
  'Colletotrichum spp.',
] as const;

export const TOMCAST_STRATEGY_PRESETS: Record<
  Exclude<TomcastStrategyPreset, 'custom'>,
  { first: number; subsequent: number }
> = {
  intensive: { first: 35, subsequent: 15 },
  standard: { first: 35, subsequent: 20 },
  less_intensive: { first: 35, subsequent: 25 },
};

export const DEFAULT_TOMCAST_CONFIG: Readonly<TomcastConfig> = {
  strategy: 'intensive',
  firstApplicationThreshold: 35,
  subsequentApplicationThreshold: 15,
  dayBoundary: 'midnight',
  cropPlantingDate: undefined,
  lastTomcastApplicationDate: undefined,
  initialAccumulatedDSV: null,
};

/**
 * Published TOMCAST DSV matrix in °C (Madden et al. 1978; Pitblado 1988, 1992).
 *
 * Rounding rule:
 * Mean wet-hour temperature (°C) is rounded to the nearest integer using standard
 * half-away-from-zero rounding (`Math.round`), and then matched strictly against
 * the four published integer °C bands: 13–17, 18–20, 21–25, and 26–29 °C.
 * Temperatures outside [13, 29] °C after rounding are flagged `outsideModelRange`
 * rather than extrapolated or silently treated as zero risk.
 */
export interface TomcastMatrixBand {
  minTempC: number;
  maxTempC: number;
  labelC: string;
  ranges: {
    dsv: 0 | 1 | 2 | 3 | 4;
    minHours: number;
    maxHours: number | null; // null means open-ended (>= minHours)
  }[];
}

export const TOMCAST_MATRIX_CELSIUS: readonly TomcastMatrixBand[] = [
  {
    minTempC: 13,
    maxTempC: 17,
    labelC: '13–17 °C',
    ranges: [
      { dsv: 0, minHours: 0, maxHours: 6 },
      { dsv: 1, minHours: 7, maxHours: 15 },
      { dsv: 2, minHours: 16, maxHours: 20 },
      { dsv: 3, minHours: 21, maxHours: null },
    ],
  },
  {
    minTempC: 18,
    maxTempC: 20,
    labelC: '18–20 °C',
    ranges: [
      { dsv: 0, minHours: 0, maxHours: 3 },
      { dsv: 1, minHours: 4, maxHours: 8 },
      { dsv: 2, minHours: 9, maxHours: 15 },
      { dsv: 3, minHours: 16, maxHours: 22 },
      { dsv: 4, minHours: 23, maxHours: null },
    ],
  },
  {
    minTempC: 21,
    maxTempC: 25,
    labelC: '21–25 °C',
    ranges: [
      { dsv: 0, minHours: 0, maxHours: 2 },
      { dsv: 1, minHours: 3, maxHours: 5 },
      { dsv: 2, minHours: 6, maxHours: 12 },
      { dsv: 3, minHours: 13, maxHours: 20 },
      { dsv: 4, minHours: 21, maxHours: null },
    ],
  },
  {
    minTempC: 26,
    maxTempC: 29,
    labelC: '26–29 °C',
    ranges: [
      { dsv: 0, minHours: 0, maxHours: 3 },
      { dsv: 1, minHours: 4, maxHours: 8 },
      { dsv: 2, minHours: 9, maxHours: 15 },
      { dsv: 3, minHours: 16, maxHours: 22 },
      { dsv: 4, minHours: 23, maxHours: null },
    ],
  },
] as const;

export const TOMCAST_MIN_TEMP_C = 13;
export const TOMCAST_MAX_TEMP_C = 29;
export const TOMCAST_MAX_DAILY_DSV = 4;

function roundTo(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function isTomcastDisease(disease: string): disease is TomcastDiseaseKey {
  return (TOMCAST_DISEASES as readonly string[]).includes(disease);
}

/**
 * Normalizes and validates TOMCAST configuration parameters.
 */
export function normalizeAndValidateTomcastConfig(
  partial?: Partial<TomcastConfig>
): TomcastConfig {
  const strategy: TomcastStrategyPreset =
    partial?.strategy &&
    (['intensive', 'standard', 'less_intensive', 'custom'] as const).includes(partial.strategy)
      ? partial.strategy
      : DEFAULT_TOMCAST_CONFIG.strategy;

  const presetThresholds =
    strategy !== 'custom' ? TOMCAST_STRATEGY_PRESETS[strategy] : null;

  const firstApplicationThreshold =
    strategy === 'custom'
      ? Number(partial?.firstApplicationThreshold ?? DEFAULT_TOMCAST_CONFIG.firstApplicationThreshold)
      : presetThresholds!.first;

  const subsequentApplicationThreshold =
    strategy === 'custom'
      ? Number(
          partial?.subsequentApplicationThreshold ??
            DEFAULT_TOMCAST_CONFIG.subsequentApplicationThreshold
        )
      : presetThresholds!.subsequent;

  if (
    !Number.isFinite(firstApplicationThreshold) ||
    firstApplicationThreshold < 1 ||
    firstApplicationThreshold > 200 ||
    !Number.isFinite(subsequentApplicationThreshold) ||
    subsequentApplicationThreshold < 1 ||
    subsequentApplicationThreshold > 200
  ) {
    throw new WeatherApiError(
      'errorInvalidTomcastThresholds',
      'TOMCAST DSV thresholds must be finite positive numbers between 1 and 200.'
    );
  }

  const dayBoundary: TomcastDayBoundary =
    partial?.dayBoundary === 'cornell_11am' ? 'cornell_11am' : 'midnight';

  const cropPlantingDate =
    partial?.cropPlantingDate && partial.cropPlantingDate.trim() !== ''
      ? partial.cropPlantingDate.trim()
      : undefined;
  if (cropPlantingDate && !isValidDateString(cropPlantingDate)) {
    throw new WeatherApiError('errorInvalidDates', `Invalid cropPlantingDate: ${cropPlantingDate}`);
  }

  const lastTomcastApplicationDate =
    partial?.lastTomcastApplicationDate && partial.lastTomcastApplicationDate.trim() !== ''
      ? partial.lastTomcastApplicationDate.trim()
      : undefined;
  if (lastTomcastApplicationDate && !isValidDateString(lastTomcastApplicationDate)) {
    throw new WeatherApiError(
      'errorInvalidDates',
      `Invalid lastTomcastApplicationDate: ${lastTomcastApplicationDate}`
    );
  }

  let initialAccumulatedDSV: number | null = null;
  if (
    partial?.initialAccumulatedDSV !== undefined &&
    partial.initialAccumulatedDSV !== null &&
    String(partial.initialAccumulatedDSV) !== ''
  ) {
    const parsedInitial = Number(partial.initialAccumulatedDSV);
    if (!Number.isFinite(parsedInitial) || parsedInitial < 0 || parsedInitial > 500) {
      throw new WeatherApiError(
        'errorInvalidInitialDsv',
        'Initial accumulated DSV must be a non-negative number (0..500).'
      );
    }
    initialAccumulatedDSV = roundTo(parsedInitial, 1);
  }

  return {
    strategy,
    firstApplicationThreshold: Math.round(firstApplicationThreshold),
    subsequentApplicationThreshold: Math.round(subsequentApplicationThreshold),
    dayBoundary,
    cropPlantingDate,
    lastTomcastApplicationDate,
    initialAccumulatedDSV,
  };
}

/**
 * Classifies threshold proximity status from accumulated DSV and active threshold.
 * Note: progress percentage represents share of the DSV threshold, NOT infection probability.
 */
export function classifyThresholdProgressStatus(
  accumulatedDSV: number,
  activeThreshold: number,
  options?: { isIncompleteAccumulation?: boolean; baselineUnknown?: boolean }
): TomcastThresholdStatus {
  const progress = activeThreshold > 0 ? (accumulatedDSV / activeThreshold) * 100 : 0;

  // Threshold already exceeded even with known points -> always warn immediately
  if (progress >= 100) {
    return 'reached';
  }
  if (options?.baselineUnknown) {
    return 'unknown_baseline';
  }
  if (progress >= 80) {
    return 'approaching';
  }
  if (progress >= 50) {
    return 'accumulating';
  }
  // Never declare "far / low risk" solely on the basis of incomplete data
  if (options?.isIncompleteAccumulation) {
    return 'incomplete';
  }
  return 'far';
}

/**
 * Looks up a single daily DSV value (0..4) from the published TOMCAST matrix in °C.
 *
 * Rules enforced:
 * - Mean wet-hour temperature is rounded to the nearest integer °C (`Math.round`).
 * - If wetHours === 0 and data are complete, DSV = 0.
 * - If data are incomplete / unknown hours exist / wet temperature is missing when wetHours > 0,
 *   DSV is `null` (NEVER replaced with 0) and status is `'incomplete'` or `'unknown'`.
 * - If rounded wet-hour temperature is outside [13, 29] °C (with wetHours > 0),
 *   `outsideModelRange = true`, `status = 'outside_model_range'`, and `dsv = null`
 *   (NEVER extrapolated or silently treated as zero risk).
 */
export function calculateDailyDSV(input: TomcastDailyPeriodInput): TomcastDailyDSVResult {
  const base: Omit<
    TomcastDailyDSVResult,
    'roundedWetTemperature' | 'dsv' | 'status' | 'outsideModelRange'
  > = {
    periodDate: input.periodDate,
    dayBoundary: input.dayBoundary,
    wetHours: input.wetHours,
    meanWetTemperature:
      input.meanWetTemperature !== null && Number.isFinite(input.meanWetTemperature)
        ? roundTo(input.meanWetTemperature, 2)
        : null,
    dataCompleteness: roundTo(input.dataCompleteness, 1),
    unknownWetnessHours: input.unknownWetnessHours,
    wetnessMethod: input.wetnessMethod,
    provenance: input.provenance,
    isForecast: input.isForecast,
  };

  if (input.observedHours <= 0) {
    return {
      ...base,
      roundedWetTemperature: null,
      dsv: null,
      status: 'unknown',
      outsideModelRange: false,
    };
  }

  const hasMissingData =
    input.isIncomplete ||
    input.unknownWetnessHours > 0 ||
    input.observedHours < input.expectedHours ||
    (input.wetHours > 0 && base.meanWetTemperature === null);

  if (hasMissingData) {
    const rounded =
      base.meanWetTemperature !== null ? Math.round(base.meanWetTemperature) : null;
    const isOutOfRange =
      input.wetHours > 0 &&
      rounded !== null &&
      (rounded < TOMCAST_MIN_TEMP_C || rounded > TOMCAST_MAX_TEMP_C);
    return {
      ...base,
      roundedWetTemperature: rounded,
      dsv: null,
      status: 'incomplete',
      outsideModelRange: isOutOfRange,
    };
  }

  // Complete day with 0 wet hours -> 0 DSV
  if (input.wetHours <= 0) {
    return {
      ...base,
      roundedWetTemperature: null,
      dsv: 0,
      status: 'ok',
      outsideModelRange: false,
    };
  }

  // Complete day with wetHours > 0 and valid meanWetTemperature
  const roundedWetTemp = Math.round(base.meanWetTemperature!);

  if (roundedWetTemp < TOMCAST_MIN_TEMP_C || roundedWetTemp > TOMCAST_MAX_TEMP_C) {
    return {
      ...base,
      roundedWetTemperature: roundedWetTemp,
      dsv: null,
      status: 'outside_model_range',
      outsideModelRange: true,
    };
  }

  const band = TOMCAST_MATRIX_CELSIUS.find(
    (row) => roundedWetTemp >= row.minTempC && roundedWetTemp <= row.maxTempC
  );

  if (!band) {
    return {
      ...base,
      roundedWetTemperature: roundedWetTemp,
      dsv: null,
      status: 'outside_model_range',
      outsideModelRange: true,
    };
  }

  const matchedRange = band.ranges.find(
    (r) =>
      input.wetHours >= r.minHours && (r.maxHours === null || input.wetHours <= r.maxHours)
  );

  const dsv = matchedRange ? Math.min(TOMCAST_MAX_DAILY_DSV, matchedRange.dsv) : 0;

  return {
    ...base,
    roundedWetTemperature: roundedWetTemp,
    dsv,
    status: 'ok',
    outsideModelRange: false,
  };
}

/**
 * Aggregates chronological hourly LWD data into TOMCAST daily periods according to
 * the chosen field-local day boundary:
 * - `'midnight'`: 00:00..23:59 of localDate `D`
 * - `'cornell_11am'`: 11:00 of `D-1` through 10:59 of `D` (period ending at 11:00 local time)
 *
 * Uses strictly wet-hour temperature (never daily mean temperature).
 * Properly handles 23h/25h DST transitions in the field's local timezone.
 */
export function buildTomcastDailyPeriods(
  hourly: HourlyData[],
  dayBoundary: TomcastDayBoundary,
  fieldTimeZone = 'UTC',
  fieldToday?: string
): TomcastDailyPeriodInput[] {
  if (!hourly || hourly.length === 0) return [];

  const sorted = [...hourly].sort((a, b) => a.timestampUtc - b.timestampUtc);
  const buckets = new Map<string, HourlyData[]>();

  for (const h of sorted) {
    // Under Cornell 11:00 boundary, hours >= 11:00 belong to the next calendar date's 11:00-ending period
    const periodDate =
      dayBoundary === 'cornell_11am' && h.localHour >= 11
        ? addCalendarDays(h.localDate, 1)
        : h.localDate;

    let list = buckets.get(periodDate);
    if (!list) {
      list = [];
      buckets.set(periodDate, list);
    }
    list.push(h);
  }

  const periodDates = Array.from(buckets.keys()).sort(compareDateStrings);
  const results: TomcastDailyPeriodInput[] = [];

  for (const periodDate of periodDates) {
    const hours = buckets.get(periodDate)!;
    // DST shifts occur overnight (00:00–04:00 local), which lies inside both [00:00..24:00) of D
    // and [11:00 D-1 .. 11:00 D), so expected hours in the period equals expected hours of local day D.
    const expectedHours = getExpectedHoursInLocalDay(periodDate, fieldTimeZone);
    const observedHours = hours.length;
    const missingHours = Math.max(0, expectedHours - observedHours);

    let wetHours = 0;
    let wetTempSum = 0;
    let wetTempCount = 0;
    let unknownObserved = 0;
    let validKnownHours = 0;
    let wetHoursMissingTemp = 0;

    let sensorHours = 0;
    let archiveHours = 0;
    let forecastFutureHours = 0;

    for (const h of hours) {
      if (h.measurementSource === 'confirmed_sensor_measurement') {
        sensorHours++;
      } else if (h.source === 'archive') {
        archiveHours++;
      } else {
        // Forecast API hours: distinguish past/observed bridge vs true future forecast
        if (fieldToday && compareDateStrings(h.localDate, fieldToday) >= 0) {
          forecastFutureHours++;
        } else {
          archiveHours++;
        }
      }

      if (h.leafWetnessState === 'wet') {
        wetHours++;
        if (h.temperature !== null && Number.isFinite(h.temperature)) {
          wetTempSum += h.temperature;
          wetTempCount++;
          validKnownHours++;
        } else {
          wetHoursMissingTemp++;
        }
      } else if (h.leafWetnessState === 'dry') {
        validKnownHours++;
      } else {
        unknownObserved++;
      }
    }

    const unknownWetnessHours = unknownObserved + missingHours;
    const dataCompleteness = roundTo(
      Math.min(100, (validKnownHours / Math.max(1, expectedHours)) * 100),
      1
    );
    const isIncomplete = unknownWetnessHours > 0 || wetHoursMissingTemp > 0;

    let provenance: TomcastDataProvenance = 'historical_model';
    if (sensorHours === observedHours && observedHours > 0) {
      provenance = 'confirmed_sensor';
    } else if (forecastFutureHours > 0 && archiveHours === 0 && sensorHours === 0) {
      provenance = 'forecast_model';
    } else if (
      (forecastFutureHours > 0 && (archiveHours > 0 || sensorHours > 0)) ||
      (sensorHours > 0 && archiveHours > 0)
    ) {
      provenance = 'mixed';
    }

    const isForecast =
      fieldToday !== undefined
        ? compareDateStrings(periodDate, fieldToday) >= 0 && forecastFutureHours > 0
        : hours.some((h) => h.source === 'forecast');

    const wetnessMethod: LeafWetnessMethod = hours[0]?.wetnessMethod ?? 'rh90';

    results.push({
      periodDate,
      dayBoundary,
      wetHours,
      meanWetTemperature: wetTempCount > 0 ? roundTo(wetTempSum / wetTempCount, 2) : null,
      unknownWetnessHours,
      expectedHours,
      observedHours,
      dataCompleteness,
      isIncomplete,
      wetnessMethod,
      provenance,
      isForecast,
    });
  }

  return results;
}

export interface AccumulateDSVOptions {
  activeThreshold: number;
  firstApplicationThreshold?: number;
  initialCycleDSV?: number;
  initialSeasonDSV?: number;
  cycleStartDate?: string | null;
  seasonStartDate?: string | null;
  lastActualApplicationDate?: string | null;
  baselineUnknown?: boolean;
  trackHistoricalCycles?: boolean;
  /**
   * Optional list of CONFIRMED past actual application dates (YYYY-MM-DD) within the series.
   * Per documented date-only convention, a new full accumulation cycle begins the NEXT day
   * after an actual application, and the application date itself is flagged as uncertain.
   * Planned / unexecuted sprays must NEVER be passed here.
   */
  actualApplicationDates?: string[];
}

/**
 * Accumulates daily DSV chronologically into both current cycle and full season totals.
 *
 * Enforces:
 * - Never mixes daily periods calculated under different day boundaries (`midnight` vs `cornell_11am`).
 * - Never resets cycle accumulation for planned/unexecuted sprays (only confirmed actual applications).
 * - Preserves real thresholdProgress even above 100%, capping only `barProgressPercent` at 100%.
 * - Tracks `isIncompleteAccumulation` when any day in the cycle has missing data or outsideModelRange.
 */
export function calculateAccumulatedDSV(
  dailyResults: TomcastDailyDSVResult[],
  options: AccumulateDSVOptions
): TomcastAccumulatedDay[] {
  if (dailyResults.length === 0) return [];

  // Guard against mixing different day boundaries in a single accumulation
  const firstBoundary = dailyResults[0].dayBoundary;
  for (const d of dailyResults) {
    if (d.dayBoundary !== firstBoundary) {
      throw new WeatherApiError(
        'errorMixedTomcastDayBoundary',
        `Cannot mix TOMCAST day boundaries (${firstBoundary} and ${d.dayBoundary}) in a single accumulation.`
      );
    }
  }

  const sorted = [...dailyResults].sort((a, b) =>
    compareDateStrings(a.periodDate, b.periodDate)
  );

  const actualApps = new Set<string>(options.actualApplicationDates ?? []);
  if (options.lastActualApplicationDate) {
    actualApps.add(options.lastActualApplicationDate);
  }

  const subsequentThreshold = Math.max(1, options.activeThreshold);
  const initialThreshold = Math.max(
    1,
    options.firstApplicationThreshold ?? options.activeThreshold
  );
  let cycleDSV = options.initialCycleDSV ?? 0;
  let seasonDSV = options.initialSeasonDSV ?? cycleDSV;
  let cycleIncomplete = Boolean(options.baselineUnknown);
  let hadExecutedSprayInSeries = false;

  const accumulated: TomcastAccumulatedDay[] = [];

  for (const day of sorted) {
    const isSeasonActive =
      !options.seasonStartDate ||
      compareDateStrings(day.periodDate, options.seasonStartDate) >= 0;
    const isCycleActive = options.trackHistoricalCycles
      ? isSeasonActive
      : !options.cycleStartDate ||
        compareDateStrings(day.periodDate, options.cycleStartDate) >= 0;

    const isAppDay = actualApps.has(day.periodDate);
    const knownContribution = day.dsv !== null ? day.dsv : 0;

    if (isSeasonActive) {
      seasonDSV = roundTo(seasonDSV + knownContribution, 1);
    }

    if (isAppDay) {
      // Documented convention for date-only applications:
      // Reset cycle at end of application day so the new full 24h cycle begins on the NEXT day,
      // while seasonDSV NEVER resets. Explicitly mark application-day DSV uncertainty.
      cycleDSV = 0;
      cycleIncomplete = false;
      hadExecutedSprayInSeries = true;
    } else if (isCycleActive) {
      cycleDSV = roundTo(cycleDSV + knownContribution, 1);
      if (day.status !== 'ok') {
        cycleIncomplete = true;
      }
    }

    const dayThreshold =
      options.trackHistoricalCycles && !hadExecutedSprayInSeries
        ? initialThreshold
        : subsequentThreshold;

    const thresholdProgress = roundTo((cycleDSV / dayThreshold) * 100, 1);
    const barProgressPercent = Math.min(100, Math.max(0, thresholdProgress));
    const remainingToThreshold = Math.max(0, roundTo(dayThreshold - cycleDSV, 1));

    const thresholdStatus = classifyThresholdProgressStatus(cycleDSV, dayThreshold, {
      isIncompleteAccumulation: cycleIncomplete,
      baselineUnknown: options.baselineUnknown && !isAppDay,
    });

    accumulated.push({
      ...day,
      isApplicationDayUncertain: isAppDay || undefined,
      dailyKnownDsvContribution: knownContribution,
      cycleAccumulatedDSV: cycleDSV,
      seasonAccumulatedDSV: seasonDSV,
      activeThreshold: dayThreshold,
      remainingToThreshold,
      thresholdProgress,
      barProgressPercent,
      thresholdStatus,
      isIncompleteAccumulation: cycleIncomplete,
    });
  }

  return accumulated;
}

/**
 * Detects when the TOMCAST DSV threshold is crossed within the available time series.
 *
 * Rules enforced:
 * - Never fabricates a crossing date beyond the available forecast horizon.
 * - If the threshold was already reached/exceeded before the forecast window begins,
 *   reports `alreadyReachedBeforeForecast: true` and status `'reached'` immediately
 *   (never shifting the alert to a future wet day).
 */
export function detectThresholdCrossing(
  accumulatedSeries: TomcastAccumulatedDay[],
  activeThreshold: number,
  options?: {
    forecastStartDate?: string;
    cycleStartDate?: string | null;
    historicalAccumulatedDSV?: number;
    baselineUnknown?: boolean;
    hasIncompleteAccumulation?: boolean;
  }
): TomcastThresholdCrossing {
  const forecastStartDate = options?.forecastStartDate;
  const cycleStartDate = options?.cycleStartDate ?? null;
  const activeCycleSeries = cycleStartDate
    ? accumulatedSeries.filter((d) => compareDateStrings(d.periodDate, cycleStartDate) >= 0)
    : accumulatedSeries;

  // Check if threshold was already reached prior to forecastStartDate
  if (
    options?.historicalAccumulatedDSV !== undefined &&
    options.historicalAccumulatedDSV >= activeThreshold
  ) {
    const firstHistoricalCross = activeCycleSeries.find(
      (d) =>
        (!forecastStartDate || compareDateStrings(d.periodDate, forecastStartDate) < 0) &&
        d.cycleAccumulatedDSV >= activeThreshold
    );

    return {
      alreadyReachedBeforeForecast: true,
      reachedInWindow: true,
      crossingDate: firstHistoricalCross?.periodDate ?? null,
      crossingIsForecast: false,
      crossingDSV: firstHistoricalCross?.cycleAccumulatedDSV ?? options.historicalAccumulatedDSV,
      activeThreshold,
      status: 'reached',
    };
  }

  // Otherwise scan chronologically for the first crossing within the active cycle
  const crossing = activeCycleSeries.find((d) => d.cycleAccumulatedDSV >= activeThreshold);
  if (crossing) {
    const isForecastCross = forecastStartDate
      ? compareDateStrings(crossing.periodDate, forecastStartDate) >= 0
      : crossing.isForecast;

    return {
      alreadyReachedBeforeForecast: !isForecastCross && Boolean(forecastStartDate),
      reachedInWindow: true,
      crossingDate: crossing.periodDate,
      crossingIsForecast: isForecastCross,
      crossingDSV: crossing.cycleAccumulatedDSV,
      activeThreshold,
      status: 'reached',
    };
  }

  // Not reached within the available horizon — NEVER extrapolate a date past the horizon!
  const lastDay = activeCycleSeries[activeCycleSeries.length - 1] ?? accumulatedSeries[accumulatedSeries.length - 1];
  const latestDSV = lastDay?.cycleAccumulatedDSV ?? options?.historicalAccumulatedDSV ?? 0;

  return {
    alreadyReachedBeforeForecast: false,
    reachedInWindow: false,
    crossingDate: null,
    crossingIsForecast: false,
    crossingDSV: null,
    activeThreshold,
    status: classifyThresholdProgressStatus(latestDSV, activeThreshold, {
      baselineUnknown: options?.baselineUnknown,
      isIncompleteAccumulation:
        options?.hasIncompleteAccumulation ?? lastDay?.isIncompleteAccumulation,
    }),
  };
}

export interface CalculateTomcastForecastInput {
  hourly: HourlyData[];
  selectedDiseases: string[];
  requestedStartDate: string;
  requestedEndDate: string;
  fieldTimeZone: string;
  fieldToday: string;
  mode: 'forecast' | 'archive';
  config?: Partial<TomcastConfig>;
  /**
   * Optional list of confirmed EXECUTED fungicide application dates targeting TOMCAST diseases
   * (sourced from the unified Fungicide Journal). Planned sprays MUST NEVER be passed here.
   */
  actualApplicationDates?: string[];
  /**
   * Optional hypothetical future application date for a clearly labeled CONDITIONAL scenario.
   * Never alters or mixes with actual accumulation.
   */
  conditionalAssumedApplicationDate?: string;
}

/**
 * Full end-to-end TOMCAST calculation orchestrating daily period aggregation,
 * daily DSV lookup, actual cycle & season accumulation, threshold crossing detection,
 * historical vs forecast separation, and optional conditional scenario projection.
 */
export function calculateTomcastForecast(
  params: CalculateTomcastForecastInput
): TomcastForecastResult {
  const config = normalizeAndValidateTomcastConfig(params.config);
  const selectedTomcastDiseases = params.selectedDiseases.filter(isTomcastDisease);

  const allDailyPeriods = buildTomcastDailyPeriods(
    params.hourly,
    config.dayBoundary,
    params.fieldTimeZone,
    params.mode === 'forecast' ? params.fieldToday : undefined
  );

  // Under Cornell 11:00 boundary, a trailing partial period past requestedEndDate can be created
  // from afternoon hours of requestedEndDate -> keep periods <= requestedEndDate.
  const boundedPeriods = allDailyPeriods.filter(
    (p) => compareDateStrings(p.periodDate, params.requestedEndDate) <= 0
  );

  const dailyResults = boundedPeriods.map((period) => calculateDailyDSV(period));

  // Merge executed TOMCAST application dates from unified journal + config.lastTomcastApplicationDate
  const mergedExecutedDates = Array.from(
    new Set(
      [
        ...(params.actualApplicationDates ?? []),
        ...(config.lastTomcastApplicationDate ? [config.lastTomcastApplicationDate] : []),
      ].filter(
        (d): d is string =>
          Boolean(d) &&
          isValidDateString(d) &&
          compareDateStrings(d, params.requestedEndDate) <= 0
      )
    )
  ).sort(compareDateStrings);

  const effectiveLastAppDate =
    mergedExecutedDates.length > 0
      ? mergedExecutedDates[mergedExecutedDates.length - 1]
      : undefined;

  const effectiveConfig: TomcastConfig = {
    ...config,
    ...(effectiveLastAppDate ? { lastTomcastApplicationDate: effectiveLastAppDate } : {}),
  };

  // Determine accumulation start anchor (NEVER using forecast start date as crop planting date!)
  const hasLastApp = Boolean(effectiveLastAppDate);
  const hasPlanting = Boolean(effectiveConfig.cropPlantingDate);
  const hasManualInitial =
    effectiveConfig.initialAccumulatedDSV !== null &&
    effectiveConfig.initialAccumulatedDSV !== undefined;

  const activeThreshold = hasLastApp
    ? effectiveConfig.subsequentApplicationThreshold
    : effectiveConfig.firstApplicationThreshold;

  let accumulationAnchorType: TomcastForecastResult['accumulationAnchorType'] = 'unknown_baseline';
  let cycleStartDate: string | null = null;
  let seasonStartDate: string | null = effectiveConfig.cropPlantingDate ?? null;
  let baselineUnknown = false;
  let initialCycleDSV = 0;

  const earliestAvailablePeriod = dailyResults[0]?.periodDate ?? null;

  if (hasLastApp) {
    accumulationAnchorType = 'last_application';
    // Documented convention: new full daily cycle starts the day AFTER date-only application
    cycleStartDate = addCalendarDays(effectiveLastAppDate!, 1);
    if (!seasonStartDate) {
      seasonStartDate = cycleStartDate;
    }
    // Check whether weather history actually covers the full period since cycleStartDate
    if (
      earliestAvailablePeriod &&
      compareDateStrings(earliestAvailablePeriod, cycleStartDate) > 0
    ) {
      if (hasManualInitial) {
        initialCycleDSV = effectiveConfig.initialAccumulatedDSV!;
      } else {
        baselineUnknown = true;
      }
    }
  } else if (hasPlanting) {
    accumulationAnchorType = 'crop_planting';
    cycleStartDate = effectiveConfig.cropPlantingDate!;
    seasonStartDate = effectiveConfig.cropPlantingDate!;
    // Check whether weather history actually covers the full period since cropPlantingDate
    if (
      earliestAvailablePeriod &&
      compareDateStrings(earliestAvailablePeriod, cycleStartDate) > 0
    ) {
      if (hasManualInitial) {
        initialCycleDSV = effectiveConfig.initialAccumulatedDSV!;
      } else {
        baselineUnknown = true;
      }
    }
  } else if (hasManualInitial) {
    accumulationAnchorType = 'manual_initial';
    cycleStartDate = params.requestedStartDate;
    seasonStartDate = params.requestedStartDate;
    initialCycleDSV = effectiveConfig.initialAccumulatedDSV!;
  } else {
    // Neither planting date, last application date, nor manual initial DSV was supplied:
    // Do NOT silently assume baseline is 0!
    accumulationAnchorType = 'unknown_baseline';
    cycleStartDate = params.requestedStartDate;
    seasonStartDate = params.requestedStartDate;
    baselineUnknown = true;
  }

  // Filter daily results relevant from earliest anchor (or requestedStartDate)
  const effectiveSeriesStart = [
    seasonStartDate,
    cycleStartDate,
    ...mergedExecutedDates,
    params.requestedStartDate,
  ]
    .filter((d): d is string => Boolean(d))
    .sort(compareDateStrings)[0];

  const relevantDaily = dailyResults.filter(
    (d) => compareDateStrings(d.periodDate, effectiveSeriesStart) >= 0
  );

  // Track historical cycles cleanly when cropPlantingDate is known alongside executed sprays
  const trackHistoricalCycles = Boolean(hasPlanting && mergedExecutedDates.length > 0);

  // If manual initial DSV was provided when history didn't reach cycleStartDate, apply it before the first available day
  const accumulatedSeries = calculateAccumulatedDSV(relevantDaily, {
    activeThreshold,
    firstApplicationThreshold: effectiveConfig.firstApplicationThreshold,
    initialCycleDSV,
    initialSeasonDSV: initialCycleDSV,
    cycleStartDate,
    seasonStartDate,
    lastActualApplicationDate: effectiveLastAppDate ?? null,
    actualApplicationDates: mergedExecutedDates,
    baselineUnknown,
    trackHistoricalCycles,
  });

  // Separate historical/observed accumulation from forecast-period additions
  const forecastBoundaryDate =
    params.mode === 'forecast' ? params.requestedStartDate : undefined;

  const historicalDays = forecastBoundaryDate
    ? accumulatedSeries.filter(
        (d) => compareDateStrings(d.periodDate, forecastBoundaryDate) < 0
      )
    : accumulatedSeries;

  const forecastDays = forecastBoundaryDate
    ? accumulatedSeries.filter(
        (d) => compareDateStrings(d.periodDate, forecastBoundaryDate) >= 0
      )
    : [];

  const lastHistoricalDay = historicalDays[historicalDays.length - 1];
  const lastOverallDay = accumulatedSeries[accumulatedSeries.length - 1];

  const historicalAccumulatedDSV = lastHistoricalDay
    ? lastHistoricalDay.cycleAccumulatedDSV
    : initialCycleDSV;

  const forecastAddedDSV = roundTo(
    forecastDays.reduce((sum, d) => {
      if (cycleStartDate && compareDateStrings(d.periodDate, cycleStartDate) < 0) return sum;
      if (d.isApplicationDayUncertain) return sum;
      return sum + d.dailyKnownDsvContribution;
    }, 0),
    1
  );

  const projectedTotalCycleDSV = lastOverallDay
    ? lastOverallDay.cycleAccumulatedDSV
    : historicalAccumulatedDSV;

  const seasonAccumulatedDSV = lastOverallDay
    ? lastOverallDay.seasonAccumulatedDSV
    : historicalAccumulatedDSV;

  const historicalIncomplete =
    baselineUnknown ||
    historicalDays.some(
      (d) =>
        (!cycleStartDate || compareDateStrings(d.periodDate, cycleStartDate) >= 0) &&
        !d.isApplicationDayUncertain &&
        d.status !== 'ok'
    );

  const overallIncomplete =
    baselineUnknown || Boolean(lastOverallDay?.isIncompleteAccumulation);

  const historicalThresholdProgress = roundTo(
    (historicalAccumulatedDSV / activeThreshold) * 100,
    1
  );
  const projectedThresholdProgress = roundTo(
    (projectedTotalCycleDSV / activeThreshold) * 100,
    1
  );

  const remainingFromHistorical = Math.max(
    0,
    roundTo(activeThreshold - historicalAccumulatedDSV, 1)
  );
  const remainingFromProjected = Math.max(
    0,
    roundTo(activeThreshold - projectedTotalCycleDSV, 1)
  );

  const currentStatus = classifyThresholdProgressStatus(
    historicalAccumulatedDSV,
    activeThreshold,
    {
      baselineUnknown,
      isIncompleteAccumulation: historicalIncomplete,
    }
  );

  const projectedStatus = classifyThresholdProgressStatus(
    projectedTotalCycleDSV,
    activeThreshold,
    {
      baselineUnknown,
      isIncompleteAccumulation: overallIncomplete,
    }
  );

  const thresholdCrossing = detectThresholdCrossing(accumulatedSeries, activeThreshold, {
    forecastStartDate: forecastBoundaryDate,
    cycleStartDate,
    historicalAccumulatedDSV: forecastBoundaryDate ? historicalAccumulatedDSV : undefined,
    baselineUnknown,
    hasIncompleteAccumulation: overallIncomplete,
  });

  // Display series covers the requested analysis/forecast window
  const displaySeries = accumulatedSeries.filter(
    (d) =>
      compareDateStrings(d.periodDate, params.requestedStartDate) >= 0 &&
      compareDateStrings(d.periodDate, params.requestedEndDate) <= 0
  );

  // Optional conditional scenario assuming a hypothetical future treatment (strictly separated!)
  let conditionalScenario: TomcastConditionalScenario | null = null;
  if (
    params.conditionalAssumedApplicationDate &&
    isValidDateString(params.conditionalAssumedApplicationDate)
  ) {
    const assumedDate = params.conditionalAssumedApplicationDate;
    const condSeries = calculateAccumulatedDSV(relevantDaily, {
      activeThreshold: config.subsequentApplicationThreshold,
      initialCycleDSV,
      initialSeasonDSV: initialCycleDSV,
      cycleStartDate,
      seasonStartDate,
      lastActualApplicationDate: config.lastTomcastApplicationDate ?? null,
      actualApplicationDates: [assumedDate],
      baselineUnknown,
    });
    const postAssumed = condSeries.filter(
      (d) => compareDateStrings(d.periodDate, assumedDate) > 0
    );
    const condCrossing = postAssumed.find(
      (d) => d.cycleAccumulatedDSV >= config.subsequentApplicationThreshold
    );
    const condLast = condSeries[condSeries.length - 1];
    conditionalScenario = {
      assumedApplicationDate: assumedDate,
      dailySeries: condSeries,
      projectedCycleDSV: condLast?.cycleAccumulatedDSV ?? 0,
      crossingDate: condCrossing?.periodDate ?? null,
      isConditional: true,
    };
  }

  // Quality summary across active accumulation series
  const activeQualityDays = accumulatedSeries.filter(
    (d) =>
      (!cycleStartDate || compareDateStrings(d.periodDate, cycleStartDate) >= 0) &&
      !d.isApplicationDayUncertain
  );
  const completeDays = activeQualityDays.filter((d) => d.status === 'ok').length;
  const incompleteDays = activeQualityDays.filter(
    (d) => d.status === 'incomplete' || d.status === 'unknown'
  ).length;
  const outsideModelRangeDays = activeQualityDays.filter((d) => d.outsideModelRange).length;
  const completenessSum = activeQualityDays.reduce((s, d) => s + d.dataCompleteness, 0);
  const dataCompletenessPercent =
    activeQualityDays.length > 0 ? roundTo(completenessSum / activeQualityDays.length, 1) : 0;

  let sensorDays = 0;
  let historicalModelDays = 0;
  let forecastModelDays = 0;
  for (const d of activeQualityDays) {
    if (d.provenance === 'confirmed_sensor') sensorDays++;
    else if (d.isForecast) forecastModelDays++;
    else historicalModelDays++;
  }

  const wetnessMethod: LeafWetnessMethod =
    accumulatedSeries[0]?.wetnessMethod ?? params.hourly[0]?.wetnessMethod ?? 'rh90';

  return {
    config: effectiveConfig,
    selectedTomcastDiseases,
    fieldTimeZone: params.fieldTimeZone,
    dayBoundary: effectiveConfig.dayBoundary,
    wetnessMethod,
    cycleStartDate,
    accumulationAnchorType,
    baselineUnknown,
    applicationDayUncertaintyDate: effectiveLastAppDate ?? null,
    activeThreshold,
    historicalAccumulatedDSV,
    forecastAddedDSV,
    projectedTotalCycleDSV,
    seasonAccumulatedDSV,
    historicalThresholdProgress,
    projectedThresholdProgress,
    remainingFromHistorical,
    remainingFromProjected,
    currentStatus,
    projectedStatus,
    thresholdCrossing,
    dailySeries: accumulatedSeries,
    displaySeries,
    conditionalScenario,
    qualitySummary: {
      totalDays: activeQualityDays.length,
      completeDays,
      incompleteDays,
      outsideModelRangeDays,
      hasIncompleteAccumulation: overallIncomplete,
      dataCompletenessPercent,
      provenanceBreakdown: {
        sensorDays,
        historicalDays: historicalModelDays,
        forecastDays: forecastModelDays,
      },
    },
  };
}
