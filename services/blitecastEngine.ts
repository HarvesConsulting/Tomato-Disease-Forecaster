import type {
  BlitecastConfig,
  BlitecastDailyPoint,
  BlitecastFirstSignalTrigger,
  BlitecastForecastResult,
  BlitecastMatrixLevel,
  BlitecastMatrixResult,
  BlitecastRiskStatus,
  DailyData,
  HourlyData,
  HyreDailyResult,
  WallinHumidityPeriod,
  WallinTempBand,
} from '../types';
import {
  addCalendarDays,
  compareDateStrings,
  isValidDateString,
} from './timezoneUtils';
import { WeatherApiError } from './weatherQuality';

/**
 * BLITECAST scientific constants (Krause, Massie & Hyre, 1975; Wallin, 1962; Hyre, 1954).
 * Adapted for tomatoes — requires local field validation.
 */
export const BLITECAST_RH_THRESHOLD = 90;
export const BLITECAST_FIRST_SIGNAL_SV = 18;
export const BLITECAST_FIRST_SIGNAL_HYRE_DAYS = 10;
export const BLITECAST_HYRE_MAX_5D_AVG_TEMP_C = 25.5;
export const BLITECAST_HYRE_MIN_10D_RAIN_MM = 30.0;
export const BLITECAST_HYRE_MIN_DAILY_TEMP_C = 7.2;
export const BLITECAST_SYMPTOM_MIN_DAYS = 7;
export const BLITECAST_SYMPTOM_MAX_DAYS = 14;

export const DEFAULT_BLITECAST_CONFIG: Readonly<BlitecastConfig> = {
  vegetationStartDate: undefined,
  confirmedLateBlightNearby: false,
};

function roundTo(value: number, decimals = 1): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/**
 * Normalizes and validates BLITECAST configuration parameters.
 */
export function normalizeAndValidateBlitecastConfig(
  partial?: Partial<BlitecastConfig>
): BlitecastConfig {
  const vegetationStartDate =
    partial?.vegetationStartDate && partial.vegetationStartDate.trim() !== ''
      ? partial.vegetationStartDate.trim()
      : undefined;

  if (vegetationStartDate && !isValidDateString(vegetationStartDate)) {
    throw new WeatherApiError(
      'errorInvalidDates',
      `Invalid BLITECAST vegetationStartDate: ${vegetationStartDate}`
    );
  }

  return {
    vegetationStartDate,
    confirmedLateBlightNearby: Boolean(partial?.confirmedLateBlightNearby),
  };
}

/**
 * Classifies Wallin Severity Value (SV) for a continuous period of RH >= 90%.
 *
 * Rules:
 * - Rounds mean period temperature to 1 decimal place before classification.
 * - Temperature bands:
 *   - 7.2–11.6 °C: K = 4  (0–15h=0, 16–18h=1, 19–21h=2, 22–24h=3, 25–27h=4, ...)
 *   - 11.7–15.0 °C: K = 3 (0–12h=0, 13–15h=1, 16–18h=2, 19–21h=3, 22–24h=4, ...)
 *   - 15.1–26.6 °C: K = 2 (0–9h=0, 10–12h=1, 13–15h=2, 16–18h=3, 19–21h=4, ...)
 * - Outside [7.2, 26.6] °C: SV = 0.
 * - Extended formula (unbounded above 4 SV for long continuous periods):
 *     SV = max(0, floor((H - 1) / 3) - K)
 */
export function calculateWallinPeriodSV(
  durationHours: number,
  meanTemperatureC: number
): {
  sv: number;
  roundedTemperature: number;
  tempBand: WallinTempBand;
  kFactor: number | null;
} {
  const roundedTemperature = roundTo(meanTemperatureC, 1);

  let tempBand: WallinTempBand = 'outside';
  let kFactor: number | null = null;

  if (roundedTemperature >= 7.2 && roundedTemperature <= 11.6) {
    tempBand = '7.2_11.6';
    kFactor = 4;
  } else if (roundedTemperature >= 11.7 && roundedTemperature <= 15.0) {
    tempBand = '11.7_15.0';
    kFactor = 3;
  } else if (roundedTemperature >= 15.1 && roundedTemperature <= 26.6) {
    tempBand = '15.1_26.6';
    kFactor = 2;
  }

  if (kFactor === null || !Number.isFinite(durationHours) || durationHours <= 0) {
    return {
      sv: 0,
      roundedTemperature,
      tempBand,
      kFactor,
    };
  }

  const h = Math.floor(durationHours);
  const sv = Math.max(0, Math.floor((h - 1) / 3) - kFactor);

  return {
    sv,
    roundedTemperature,
    tempBand,
    kFactor,
  };
}

/**
 * Deduplicates hourly records by canonical UTC timestamp (`timestampUtc`) to guarantee
 * idempotency and eliminate double-counting when forecasts refresh or overlap with archive.
 * Priority when identical timestamps occur: valid archive > valid forecast > any record.
 */
function deduplicateHourlyForBlitecast(hourly: HourlyData[]): HourlyData[] {
  const byTs = new Map<number, HourlyData>();

  for (const h of hourly) {
    if (!Number.isFinite(h.timestampUtc)) continue;
    const existing = byTs.get(h.timestampUtc);
    if (!existing) {
      byTs.set(h.timestampUtc, h);
      continue;
    }

    const existingValid =
      existing.humidity !== null &&
      Number.isFinite(existing.humidity) &&
      existing.temperature !== null &&
      Number.isFinite(existing.temperature);
    const incomingValid =
      h.humidity !== null &&
      Number.isFinite(h.humidity) &&
      h.temperature !== null &&
      Number.isFinite(h.temperature);

    if (!existingValid && incomingValid) {
      byTs.set(h.timestampUtc, h);
    } else if (existingValid && incomingValid) {
      // Archive (observed) takes priority over forecast; otherwise prefer latest record
      if (existing.source !== 'archive' && h.source === 'archive') {
        byTs.set(h.timestampUtc, h);
      } else if (existing.source === h.source) {
        byTs.set(h.timestampUtc, h);
      }
    }
  }

  return Array.from(byTs.values()).sort((a, b) => a.timestampUtc - b.timestampUtc);
}

export interface ExtractWallinPeriodsOptions {
  mode?: 'forecast' | 'archive';
  forecastBoundaryDate?: string;
}

export interface ExtractWallinPeriodsResult {
  periods: WallinHumidityPeriod[];
  missingHourlyGapsCount: number;
  totalMissingHours: number;
  unknownHumidityHours: number;
}

/**
 * Extracts continuous periods of RH >= 90% directly from hourly temperature and relative humidity.
 *
 * Strictly does NOT use general Leaf Wetness Duration (LWD) from TOMCAST.
 * Enforces:
 * - Cross-midnight (and multi-day) periods remain intact as one continuous period.
 * - Missing hourly timestamps or null humidity NEVER count as dry and NEVER bridge two periods.
 * - Ongoing periods still open at the end of the series are marked `isOngoing = true` & `isPreliminary = true`.
 * - Each period has a deterministic `id` based on `startTimestampUtc` and is credited once to its `endLocalDate`,
 *   preventing double-counting when forecasts are refreshed or extended.
 */
export function extractWallinPeriods(
  hourly: HourlyData[],
  options?: ExtractWallinPeriodsOptions
): ExtractWallinPeriodsResult {
  if (!hourly || hourly.length === 0) {
    return {
      periods: [],
      missingHourlyGapsCount: 0,
      totalMissingHours: 0,
      unknownHumidityHours: 0,
    };
  }

  const sorted = deduplicateHourlyForBlitecast(hourly);
  const forecastBoundary =
    options?.mode === 'forecast' ? options.forecastBoundaryDate : undefined;

  const periods: WallinHumidityPeriod[] = [];
  let missingHourlyGapsCount = 0;
  let totalMissingHours = 0;
  let unknownHumidityHours = 0;

  interface ActivePeriodBuilder {
    hours: HourlyData[];
    isTruncatedStart: boolean;
  }

  let active: ActivePeriodBuilder | null = null;
  let prevHour: HourlyData | null = null;
  let prevWasMissingOrUnknown = false;

  const finalizePeriod = (
    builder: ActivePeriodBuilder,
    isOngoing: boolean,
    isTruncatedEnd: boolean
  ) => {
    const first = builder.hours[0];
    const last = builder.hours[builder.hours.length - 1];
    const durationHours = builder.hours.length;

    let tempSum = 0;
    let validTempCount = 0;
    let missingTempHours = 0;
    let hasForecastHour = false;

    for (const h of builder.hours) {
      if (h.temperature !== null && Number.isFinite(h.temperature)) {
        tempSum += h.temperature;
        validTempCount++;
      } else {
        missingTempHours++;
      }
      if (forecastBoundary) {
        if (compareDateStrings(h.localDate, forecastBoundary) >= 0) {
          hasForecastHour = true;
        }
      } else if (h.source === 'forecast') {
        hasForecastHour = true;
      }
    }

    const hasMissingTemperature = missingTempHours > 0;
    const meanTemperature = validTempCount > 0 ? roundTo(tempSum / validTempCount, 2) : null;

    let roundedTemperature: number | null = null;
    let tempBand: WallinTempBand = 'outside';
    let kFactor: number | null = null;
    let sv: number | null = null;
    let status: 'ok' | 'incomplete' = 'ok';

    if (meanTemperature === null) {
      // Never substitute missing temperatures with 0
      status = 'incomplete';
      sv = null;
    } else {
      const calc = calculateWallinPeriodSV(durationHours, meanTemperature);
      roundedTemperature = calc.roundedTemperature;
      tempBand = calc.tempBand;
      kFactor = calc.kFactor;
      sv = calc.sv;
      if (hasMissingTemperature || builder.isTruncatedStart || isTruncatedEnd) {
        status = 'incomplete';
      }
    }

    periods.push({
      id: `wallin-${first.timestampUtc}`,
      startTimestampUtc: first.timestampUtc,
      endTimestampUtc: last.timestampUtc,
      startLocalDate: first.localDate,
      startLocalTime: first.localTimeLabel,
      endLocalDate: last.localDate,
      endLocalTime: last.localTimeLabel,
      creditedDate: last.localDate,
      durationHours,
      meanTemperature,
      roundedTemperature,
      tempBand,
      kFactor,
      sv,
      crossesMidnight: first.localDate !== last.localDate,
      isOngoing,
      isPreliminary: isOngoing,
      isForecast: hasForecastHour,
      isTruncatedStart: builder.isTruncatedStart,
      isTruncatedEnd,
      hasMissingTemperature,
      missingTempHours,
      status,
    });
  };

  for (const h of sorted) {
    if (prevHour !== null) {
      const deltaSeconds = h.timestampUtc - prevHour.timestampUtc;
      if (deltaSeconds > 3660) {
        const missingCount = Math.max(1, Math.round(deltaSeconds / 3600) - 1);
        missingHourlyGapsCount++;
        totalMissingHours += missingCount;
        // Never bridge RH >= 90% periods across missing hours
        if (active) {
          finalizePeriod(active, false, true);
          active = null;
        }
        prevWasMissingOrUnknown = true;
      }
    }

    const rhValid = h.humidity !== null && Number.isFinite(h.humidity);
    if (!rhValid) {
      unknownHumidityHours++;
      // Unknown humidity is neither wet nor dry — close active period without merging
      if (active) {
        finalizePeriod(active, false, true);
        active = null;
      }
      prevWasMissingOrUnknown = true;
    } else if (h.humidity! >= BLITECAST_RH_THRESHOLD) {
      if (!active) {
        active = {
          hours: [h],
          isTruncatedStart: prevWasMissingOrUnknown,
        };
      } else {
        active.hours.push(h);
      }
      prevWasMissingOrUnknown = false;
    } else {
      // Confirmed dry hour (RH < 90%) closes active period cleanly
      if (active) {
        finalizePeriod(active, false, false);
        active = null;
      }
      prevWasMissingOrUnknown = false;
    }

    prevHour = h;
  }

  // Any period still open at the end of available hourly records is ongoing & preliminary
  if (active) {
    finalizePeriod(active, true, false);
  }

  return {
    periods,
    missingHourlyGapsCount,
    totalMissingHours,
    unknownHumidityHours,
  };
}

export interface CalculateHyreOptions {
  /**
   * Date from which Hyre favorable days are accumulated (crop vegetation start date).
   */
  accumulationStartDate: string;
  /**
   * Last calendar date to include in the Hyre series.
   */
  endDate: string;
  mode?: 'forecast' | 'archive';
  forecastBoundaryDate?: string;
}

/**
 * Computes daily Hyre (1954) Late Blight favorability from daily weather summaries.
 *
 * Criteria for a Hyre favorable day (all 3 must hold simultaneously with complete data):
 * - 5-day rolling mean air temperature < 25.5 °C
 * - 10-day rolling precipitation sum >= 30.0 mm
 * - Current day minimum air temperature >= 7.2 °C
 *
 * Missing days or null metrics are NEVER substituted with 0 — such days are flagged `'incomplete'`.
 * Tracks both total favorable days and consecutive favorable days as separate counters.
 */
export function calculateHyreDailySeries(
  daily: DailyData[],
  options: CalculateHyreOptions
): HyreDailyResult[] {
  const byDate = new Map<string, DailyData>();
  for (const d of daily) {
    if (d && isValidDateString(d.localDate)) {
      byDate.set(d.localDate, d);
    }
  }

  const forecastBoundary =
    options.mode === 'forecast' ? options.forecastBoundaryDate : undefined;

  const results: HyreDailyResult[] = [];
  let cumulativeFavorableDays = 0;
  let consecutiveFavorableDays = 0;

  let cursor = options.accumulationStartDate;
  // Safety cap against pathological date ranges
  let safetyCounter = 0;
  while (compareDateStrings(cursor, options.endDate) <= 0 && safetyCounter < 1000) {
    safetyCounter++;

    // 1. 5-day average temperature: [cursor - 4 .. cursor]
    let tempSum = 0;
    let tempValidDays = 0;
    for (let offset = -4; offset <= 0; offset++) {
      const d = byDate.get(addCalendarDays(cursor, offset));
      if (d && d.avgTemp !== null && Number.isFinite(d.avgTemp)) {
        tempSum += d.avgTemp;
        tempValidDays++;
      }
    }
    const fiveDayAvgTemp = tempValidDays === 5 ? roundTo(tempSum / 5, 2) : null;

    // 2. 10-day precipitation sum: [cursor - 9 .. cursor]
    let rainSum = 0;
    let rainValidDays = 0;
    for (let offset = -9; offset <= 0; offset++) {
      const d = byDate.get(addCalendarDays(cursor, offset));
      if (!d) continue;
      // Use precipitationSum when present (null explicitly means missing -> never replace with 0!)
      const dayPrecip =
        d.precipitationSum !== undefined
          ? d.precipitationSum
          : typeof d.rain === 'number' && Number.isFinite(d.rain)
            ? d.rain
            : null;
      if (dayPrecip !== null && Number.isFinite(dayPrecip)) {
        rainSum += dayPrecip;
        rainValidDays++;
      }
    }
    const tenDayRainfallMm = rainValidDays === 10 ? roundTo(rainSum, 2) : null;

    // 3. Current day minimum temperature
    const todayData = byDate.get(cursor);
    const dailyMinTemp =
      todayData && todayData.minTemp !== null && Number.isFinite(todayData.minTemp)
        ? roundTo(todayData.minTemp, 2)
        : null;

    const isTempConditionMet =
      fiveDayAvgTemp !== null ? fiveDayAvgTemp < BLITECAST_HYRE_MAX_5D_AVG_TEMP_C : null;
    const isRainConditionMet =
      tenDayRainfallMm !== null ? tenDayRainfallMm >= BLITECAST_HYRE_MIN_10D_RAIN_MM : null;
    const isMinTempConditionMet =
      dailyMinTemp !== null ? dailyMinTemp >= BLITECAST_HYRE_MIN_DAILY_TEMP_C : null;

    let status: HyreDailyResult['status'];
    let isFavorable = false;

    if (
      isTempConditionMet === null ||
      isRainConditionMet === null ||
      isMinTempConditionMet === null
    ) {
      status = 'incomplete';
      isFavorable = false;
      consecutiveFavorableDays = 0;
    } else if (isTempConditionMet && isRainConditionMet && isMinTempConditionMet) {
      status = 'favorable';
      isFavorable = true;
      cumulativeFavorableDays++;
      consecutiveFavorableDays++;
    } else {
      status = 'unfavorable';
      isFavorable = false;
      consecutiveFavorableDays = 0;
    }

    const isForecast = forecastBoundary
      ? compareDateStrings(cursor, forecastBoundary) >= 0
      : false;

    results.push({
      localDate: cursor,
      fiveDayAvgTemp,
      tenDayRainfallMm,
      dailyMinTemp,
      isTempConditionMet,
      isRainConditionMet,
      isMinTempConditionMet,
      isFavorable,
      status,
      cumulativeFavorableDays,
      consecutiveFavorableDays,
      isForecast,
    });

    cursor = addCalendarDays(cursor, 1);
  }

  return results;
}

/**
 * Evaluates the historical BLITECAST post-first-signal risk matrix (Krause, Massie & Hyre, 1975)
 * using rolling 7-day Wallin SV sum and rolling 7-day Hyre favorable days count.
 *
 * Matrix:
 * | Hyre days (7d) | SV 0–2 | SV 3 | SV 4 | SV 5 | SV 6 | SV > 6 |
 * |----------------|--------|------|------|------|------|--------|
 * | 0–4            |  -1    |  -1  |  0   |  1   |  1   |   2    |
 * | 5–7            |  -1    |   0  |  1   |  2   |  2   |   2    |
 *
 * Levels:
 * -1 = no new signal
 *  0 = warning of favorable conditions
 *  1 = elevated infection pressure (historically 7-day interval in 1975 potato model)
 *  2 = high infection pressure (historically 5-day interval in 1975 potato model)
 */
export function evaluateBlitecastPostAlertMatrix(
  last7DaysSV: number,
  last7DaysHyreFavorableDays: number
): BlitecastMatrixResult {
  const sv = Math.max(0, Math.floor(last7DaysSV));
  const hyre = Math.max(0, Math.min(7, Math.floor(last7DaysHyreFavorableDays)));

  const highHyreRow = hyre >= 5;
  let level: BlitecastMatrixLevel;

  if (!highHyreRow) {
    // 0–4 favorable days
    if (sv <= 2) level = -1;
    else if (sv === 3) level = -1;
    else if (sv === 4) level = 0;
    else if (sv === 5 || sv === 6) level = 1;
    else level = 2; // SV > 6
  } else {
    // 5–7 favorable days
    if (sv <= 2) level = -1;
    else if (sv === 3) level = 0;
    else if (sv === 4) level = 1;
    else level = 2; // SV 5, 6, or > 6
  }

  const statusMap: Record<BlitecastMatrixLevel, BlitecastMatrixResult['status']> = {
    [-1]: 'no_signal',
    0: 'warning',
    1: 'elevated_pressure',
    2: 'high_pressure',
  };

  const historicalIntervalMap: Record<BlitecastMatrixLevel, 7 | 5 | null> = {
    [-1]: null,
    0: null,
    1: 7,
    2: 5,
  };

  return {
    level,
    status: statusMap[level],
    last7DaysSV: sv,
    last7DaysHyreFavorableDays: hyre,
    historicalSprayIntervalDays: historicalIntervalMap[level],
  };
}

export interface CalculateBlitecastInput {
  hourly: HourlyData[];
  daily: DailyData[];
  requestedStartDate: string;
  requestedEndDate: string;
  fieldTimeZone: string;
  fieldToday: string;
  mode: 'forecast' | 'archive';
  config?: Partial<BlitecastConfig>;
}

/**
 * Full end-to-end BLITECAST model orchestrator combining Wallin (RH >= 90% periods)
 * and Hyre (5-day temp, 10-day rain, daily min temp) components.
 *
 * Enforces:
 * - Seasonal SV and Hyre accumulation start at `vegetationStartDate` and are NEVER reset after sprays.
 * - Visually & numerically separates historical/observed vs forecasted data.
 * - Prevents double-counting SV across forecast updates via idempotent period recomputation.
 * - Never treats missing values as 0 and surfaces explicit data-quality warnings.
 * - Overrides warning immediately when confirmed Late Blight is reported on field or nearby fields.
 */
export function calculateBlitecastForecast(
  params: CalculateBlitecastInput
): BlitecastForecastResult {
  const config = normalizeAndValidateBlitecastConfig(params.config);
  const vegetationStartMissing = !config.vegetationStartDate;
  const effectiveStartDate = config.vegetationStartDate ?? params.requestedStartDate;
  const effectiveEndDate =
    compareDateStrings(params.requestedEndDate, effectiveStartDate) >= 0
      ? params.requestedEndDate
      : effectiveStartDate;

  const forecastBoundaryDate =
    params.mode === 'forecast' ? params.requestedStartDate : undefined;

  // 1. Extract continuous Wallin RH >= 90% periods directly from hourly T & RH
  const wallinExtraction = extractWallinPeriods(params.hourly, {
    mode: params.mode,
    forecastBoundaryDate,
  });

  // Restrict credited Wallin periods to [effectiveStartDate .. effectiveEndDate]
  const relevantPeriods = wallinExtraction.periods.filter(
    (p) =>
      compareDateStrings(p.creditedDate, effectiveStartDate) >= 0 &&
      compareDateStrings(p.creditedDate, effectiveEndDate) <= 0
  );

  const periodsByDate = new Map<string, WallinHumidityPeriod[]>();
  for (const p of relevantPeriods) {
    const list = periodsByDate.get(p.creditedDate);
    if (list) list.push(p);
    else periodsByDate.set(p.creditedDate, [p]);
  }

  // 2. Compute Hyre daily series starting at effectiveStartDate
  const hyreSeries = calculateHyreDailySeries(params.daily, {
    accumulationStartDate: effectiveStartDate,
    endDate: effectiveEndDate,
    mode: params.mode,
    forecastBoundaryDate,
  });

  // 3. Combine daily Wallin SV + Hyre + First Signal + Post-Alert Matrix chronologically
  const dailySeries: BlitecastDailyPoint[] = [];
  let cumulativeSV = 0;
  let firstSignalReached = false;
  let firstSignalDate: string | null = null;
  let firstSignalIsForecast = false;
  let firstSignalTrigger: BlitecastFirstSignalTrigger = null;
  let maxConsecutiveHyreDays = 0;

  for (let i = 0; i < hyreSeries.length; i++) {
    const hyreDay = hyreSeries[i];
    const dateStr = hyreDay.localDate;
    const dayPeriods = periodsByDate.get(dateStr) ?? [];

    let dailySV = 0;
    let dailyPreliminarySV = 0;
    let hasPreliminaryPeriod = false;
    let hasIncompletePeriod = false;

    for (const p of dayPeriods) {
      if (p.sv !== null) {
        dailySV += p.sv;
        if (p.isPreliminary) {
          dailyPreliminarySV += p.sv;
        }
      }
      if (p.isPreliminary) hasPreliminaryPeriod = true;
      if (p.status === 'incomplete') hasIncompletePeriod = true;
    }

    cumulativeSV += dailySV;
    if (hyreDay.consecutiveFavorableDays > maxConsecutiveHyreDays) {
      maxConsecutiveHyreDays = hyreDay.consecutiveFavorableDays;
    }

    // Rolling 7-day window [i-6 .. i] (inclusive, strictly inside seasonal accumulation)
    let last7DaysSV = dailySV;
    let last7DaysHyreFavorableDays = hyreDay.isFavorable ? 1 : 0;
    for (let j = Math.max(0, i - 6); j < i; j++) {
      last7DaysSV += dailySeries[j].dailySV;
      if (dailySeries[j].hyre.isFavorable) {
        last7DaysHyreFavorableDays++;
      }
    }

    const hitWallin = cumulativeSV >= BLITECAST_FIRST_SIGNAL_SV;
    const hitHyre = hyreDay.cumulativeFavorableDays >= BLITECAST_FIRST_SIGNAL_HYRE_DAYS;

    if (!firstSignalReached && (hitWallin || hitHyre)) {
      firstSignalReached = true;
      firstSignalDate = dateStr;
      firstSignalIsForecast = hyreDay.isForecast;
      firstSignalTrigger =
        hitWallin && hitHyre ? 'both' : hitWallin ? 'wallin_18_sv' : 'hyre_10_days';
    }

    const matrixResult = firstSignalReached
      ? evaluateBlitecastPostAlertMatrix(last7DaysSV, last7DaysHyreFavorableDays)
      : null;

    dailySeries.push({
      localDate: dateStr,
      isForecast: hyreDay.isForecast,
      dailySV,
      dailyPreliminarySV,
      hasPreliminaryPeriod,
      cumulativeSV,
      periodsEndingToday: dayPeriods.length,
      hyre: hyreDay,
      last7DaysSV,
      last7DaysHyreFavorableDays,
      firstSignalActive: firstSignalReached,
      matrixResult,
      hasIncompleteData: hyreDay.status === 'incomplete' || hasIncompletePeriod,
    });
  }

  // 4. Separate historical/observed vs forecasted summary metrics
  const historicalDays = forecastBoundaryDate
    ? dailySeries.filter((d) => compareDateStrings(d.localDate, forecastBoundaryDate) < 0)
    : dailySeries;
  const forecastDays = forecastBoundaryDate
    ? dailySeries.filter((d) => compareDateStrings(d.localDate, forecastBoundaryDate) >= 0)
    : [];

  const lastHistorical = historicalDays[historicalDays.length - 1] ?? null;
  const lastOverall = dailySeries[dailySeries.length - 1] ?? null;

  const historicalCumulativeSV = lastHistorical ? lastHistorical.cumulativeSV : 0;
  const forecastAddedSV = forecastDays.reduce((s, d) => s + d.dailySV, 0);
  const projectedCumulativeSV = lastOverall ? lastOverall.cumulativeSV : 0;
  const wallinProgressBarPercent = Math.min(
    100,
    Math.max(0, roundTo((projectedCumulativeSV / BLITECAST_FIRST_SIGNAL_SV) * 100, 1))
  );

  const historicalHyreFavorableDays = lastHistorical
    ? lastHistorical.hyre.cumulativeFavorableDays
    : 0;
  const projectedHyreFavorableDays = lastOverall
    ? lastOverall.hyre.cumulativeFavorableDays
    : 0;
  const historicalConsecutiveHyreDays = lastHistorical
    ? lastHistorical.hyre.consecutiveFavorableDays
    : 0;
  const projectedConsecutiveHyreDays = lastOverall
    ? lastOverall.hyre.consecutiveFavorableDays
    : 0;

  const currentLast7DaysSV = lastHistorical
    ? lastHistorical.last7DaysSV
    : lastOverall?.last7DaysSV ?? 0;
  const currentLast7DaysHyreDays = lastHistorical
    ? lastHistorical.last7DaysHyreFavorableDays
    : lastOverall?.last7DaysHyreFavorableDays ?? 0;
  const projectedLast7DaysSV = lastOverall?.last7DaysSV ?? 0;
  const projectedLast7DaysHyreDays = lastOverall?.last7DaysHyreFavorableDays ?? 0;

  const firstSignalAlreadyReachedBeforeForecast = Boolean(
    firstSignalDate &&
      forecastBoundaryDate &&
      compareDateStrings(firstSignalDate, forecastBoundaryDate) < 0
  );

  const symptomWindowStartDate = firstSignalDate
    ? addCalendarDays(firstSignalDate, BLITECAST_SYMPTOM_MIN_DAYS)
    : null;
  const symptomWindowEndDate = firstSignalDate
    ? addCalendarDays(firstSignalDate, BLITECAST_SYMPTOM_MAX_DAYS)
    : null;

  const currentMatrixResult = lastHistorical?.matrixResult ?? null;
  const projectedMatrixResult = lastOverall?.matrixResult ?? null;

  const resolveRiskStatus = (
    dayPoint: BlitecastDailyPoint | null
  ): BlitecastRiskStatus => {
    if (config.confirmedLateBlightNearby) {
      return 'confirmed_disease_alert';
    }
    if (!dayPoint || !dayPoint.firstSignalActive) {
      return 'pre_threshold';
    }
    if (dayPoint.localDate === firstSignalDate && dayPoint.matrixResult?.level === -1) {
      return 'first_signal_reached';
    }
    return dayPoint.matrixResult ? dayPoint.matrixResult.status : 'first_signal_reached';
  };

  const currentRiskStatus = resolveRiskStatus(lastHistorical ?? lastOverall);
  const projectedRiskStatus = resolveRiskStatus(lastOverall);

  let explanationCode: BlitecastForecastResult['explanationCode'] = 'pre_threshold_monitoring';
  if (config.confirmedLateBlightNearby) {
    explanationCode = 'confirmed_nearby';
  } else if (projectedMatrixResult?.level === 2) {
    explanationCode = 'high_pressure';
  } else if (projectedMatrixResult?.level === 1) {
    explanationCode = 'elevated_pressure';
  } else if (projectedMatrixResult?.level === 0) {
    explanationCode = 'post_alert_warning';
  } else if (firstSignalReached) {
    if (projectedMatrixResult && firstSignalDate !== lastOverall?.localDate) {
      explanationCode = 'post_alert_no_signal';
    } else if (firstSignalTrigger === 'both') {
      explanationCode = 'first_signal_both';
    } else if (firstSignalTrigger === 'hyre_10_days') {
      explanationCode = 'first_signal_hyre';
    } else {
      explanationCode = 'first_signal_wallin';
    }
  }

  // 5. Display series covering user's requested window
  const displaySeries = dailySeries.filter(
    (d) =>
      compareDateStrings(d.localDate, params.requestedStartDate) >= 0 &&
      compareDateStrings(d.localDate, params.requestedEndDate) <= 0
  );

  // 6. Data quality & reliability tracking
  const sortedAvailableDates = params.daily
    .map((d) => d.localDate)
    .filter(isValidDateString)
    .sort(compareDateStrings);
  const earliestAvailableDate = sortedAvailableDates[0] ?? null;

  // Full Hyre evaluation on effectiveStartDate requires 9 prior days
  const requiredHistoryStartForHyre = addCalendarDays(effectiveStartDate, -9);
  const historyStartsAfterVegetationDate = Boolean(
    earliestAvailableDate &&
      compareDateStrings(earliestAvailableDate, effectiveStartDate) > 0
  );
  const missingHyrePreHistory = Boolean(
    earliestAvailableDate &&
      compareDateStrings(earliestAvailableDate, requiredHistoryStartForHyre) > 0
  );

  const incompleteHyreDaysCount = dailySeries.filter(
    (d) => d.hyre.status === 'incomplete'
  ).length;
  const incompleteWallinPeriodsCount = relevantPeriods.filter(
    (p) => p.status === 'incomplete'
  ).length;
  const hasOngoingPreliminaryPeriod = relevantPeriods.some((p) => p.isOngoing);

  const warnings: BlitecastForecastResult['qualitySummary']['warnings'] = [];
  if (vegetationStartMissing) warnings.push('VEGETATION_START_MISSING');
  if (historyStartsAfterVegetationDate || missingHyrePreHistory) {
    warnings.push('INCOMPLETE_HISTORY_COVERAGE');
  }
  if (
    wallinExtraction.missingHourlyGapsCount > 0 ||
    wallinExtraction.unknownHumidityHours > 0 ||
    incompleteWallinPeriodsCount > 0
  ) {
    warnings.push('MISSING_HOURLY_DATA');
  }
  if (incompleteHyreDaysCount > 0) {
    warnings.push('INCOMPLETE_HYRE_WINDOW');
  }
  if (hasOngoingPreliminaryPeriod) {
    warnings.push('ONGOING_PRELIMINARY_PERIOD');
  }

  const hasIncompleteHistory =
    vegetationStartMissing ||
    historyStartsAfterVegetationDate ||
    missingHyrePreHistory ||
    wallinExtraction.missingHourlyGapsCount > 0 ||
    wallinExtraction.unknownHumidityHours > 0 ||
    incompleteHyreDaysCount > 0 ||
    incompleteWallinPeriodsCount > 0;

  const lastHumidityPeriod =
    relevantPeriods.length > 0
      ? relevantPeriods[relevantPeriods.length - 1]
      : wallinExtraction.periods.length > 0
        ? wallinExtraction.periods[wallinExtraction.periods.length - 1]
        : null;

  return {
    config,
    fieldTimeZone: params.fieldTimeZone,
    effectiveStartDate,
    vegetationStartMissing,
    confirmedLateBlightNearby: Boolean(config.confirmedLateBlightNearby),
    wallinThresholdSV: BLITECAST_FIRST_SIGNAL_SV,
    hyreThresholdDays: BLITECAST_FIRST_SIGNAL_HYRE_DAYS,
    historicalCumulativeSV,
    forecastAddedSV,
    projectedCumulativeSV,
    wallinProgressBarPercent,
    historicalHyreFavorableDays,
    projectedHyreFavorableDays,
    historicalConsecutiveHyreDays,
    projectedConsecutiveHyreDays,
    maxConsecutiveHyreDays,
    currentLast7DaysSV,
    currentLast7DaysHyreDays,
    projectedLast7DaysSV,
    projectedLast7DaysHyreDays,
    firstSignalReached,
    firstSignalAlreadyReachedBeforeForecast,
    firstSignalDate,
    firstSignalIsForecast,
    firstSignalTrigger,
    symptomWindowStartDate,
    symptomWindowEndDate,
    currentMatrixResult,
    projectedMatrixResult,
    currentRiskStatus,
    projectedRiskStatus,
    explanationCode,
    lastHumidityPeriod,
    wallinPeriods: relevantPeriods,
    dailySeries,
    displaySeries,
    qualitySummary: {
      hasIncompleteHistory,
      historyStartsAfterVegetationDate,
      earliestAvailableDate,
      missingHourlyGapsCount: wallinExtraction.missingHourlyGapsCount,
      totalMissingHours: wallinExtraction.totalMissingHours,
      unknownHumidityHours: wallinExtraction.unknownHumidityHours,
      incompleteHyreDaysCount,
      incompleteWallinPeriodsCount,
      hasOngoingPreliminaryPeriod,
      warnings,
    },
  };
}
