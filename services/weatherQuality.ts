import type {
  DailyData,
  DailyLeafWetnessSummary,
  DiseaseKey,
  HourlyData,
  HourlyQualityStatus,
  LeafWetnessReason,
  LeafWetnessState,
  MissingHourRange,
  ModelDataStatus,
  PrecipitationConsistency,
  RainData,
  WeatherDataSource,
  WeatherWarning,
} from '../types';
import {
  addCalendarDays,
  compareDateStrings,
  diffCalendarDays,
  fieldLocalToLegacyDate,
  getExpectedHoursInLocalDay,
  isValidDateString,
  utcSecondsToFieldLocal,
} from './timezoneUtils';

export const OPEN_METEO_HOURLY_FIELDS = [
  'temperature_2m',
  'relative_humidity_2m',
  'dew_point_2m',
  'precipitation',
  'rain',
  'wind_speed_10m',
  'wind_gusts_10m',
  'shortwave_radiation',
  'vapour_pressure_deficit',
] as const;

export const MIN_DAILY_COMPLETENESS_PERCENT = 80;

export class WeatherApiError extends Error {
  public readonly errorKey: string;
  public readonly errorParams?: Record<string, string | number>;
  public readonly statusCode?: number;

  constructor(
    errorKey: string,
    message?: string,
    errorParams?: Record<string, string | number>,
    statusCode?: number
  ) {
    super(message || errorKey);
    this.name = 'WeatherApiError';
    this.errorKey = errorKey;
    this.errorParams = errorParams;
    this.statusCode = statusCode;
  }
}

/**
 * Strictly converts a raw value to a finite number or null.
 * Distinguishes 0 (valid number) from null, undefined, '', NaN, and non-numeric values.
 * NEVER auto-replaces missing values with 0.
 */
export function toValidNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
    return null;
  }
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return null;
  }
  return num;
}

/**
 * Validates geographic coordinates. Explicitly accepts 0 latitude (equator) and 0 longitude (prime meridian).
 */
export function validateCoordinates(lat: number, lon: number): void {
  if (
    typeof lat !== 'number' ||
    typeof lon !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    throw new WeatherApiError('errorInvalidCoordinates', 'Invalid geographic coordinates.');
  }
}

/**
 * Validates canonical YYYY-MM-DD dates and their ordering/span.
 */
export function validateDateRange(
  startDateStr: string,
  endDateStr: string,
  lastApplicationDateStr?: string
): void {
  if (!isValidDateString(startDateStr) || !isValidDateString(endDateStr)) {
    throw new WeatherApiError('errorInvalidDates', 'Invalid start or end date.');
  }
  if (compareDateStrings(startDateStr, endDateStr) > 0) {
    throw new WeatherApiError('errorDateOrder', 'Start date must be before or equal to end date.');
  }
  if (diffCalendarDays(endDateStr, startDateStr) > 365) {
    throw new WeatherApiError('errorDateRangeTooLarge', 'Date range cannot exceed 365 days.');
  }
  if (lastApplicationDateStr !== undefined && lastApplicationDateStr !== '') {
    if (!isValidDateString(lastApplicationDateStr)) {
      throw new WeatherApiError('errorInvalidDates', 'Invalid last application date.');
    }
  }
}

export interface ParsedSourceResult {
  hourly: HourlyData[];
  dailyPrecipMap: Map<string, number | null>;
  invalidValuesCount: number;
  duplicateRecordsRemoved: number;
  arrayLengthMismatches: string[];
}

function readArrayValue(arr: unknown, index: number): unknown {
  if (!Array.isArray(arr) || index < 0 || index >= arr.length) {
    return undefined;
  }
  return arr[index];
}

function validateMetricRange(
  raw: unknown,
  fieldName: string,
  issues: string[],
  min?: number,
  max?: number
): { value: number | null; wasInvalid: boolean } {
  const num = toValidNumber(raw);
  if (num === null) {
    if (raw !== null && raw !== undefined) {
      issues.push(`${fieldName}:non_numeric`);
      return { value: null, wasInvalid: true };
    }
    return { value: null, wasInvalid: false };
  }
  if (min !== undefined && num < min) {
    issues.push(`${fieldName}:below_min(${num})`);
    return { value: null, wasInvalid: true };
  }
  if (max !== undefined && num > max) {
    issues.push(`${fieldName}:above_max(${num})`);
    return { value: null, wasInvalid: true };
  }
  return { value: num, wasInvalid: false };
}

function computeBaselineRh90State(
  humidity: number | null,
  rain: number | null,
  precipitation: number | null
): { state: LeafWetnessState; reason: LeafWetnessReason } {
  const liquidRain = rain !== null ? rain : precipitation;
  if (liquidRain !== null && liquidRain > 0) {
    return { state: 'wet', reason: 'rain' };
  }
  if (humidity !== null && humidity >= 90) {
    return { state: 'wet', reason: 'high_humidity' };
  }
  if (liquidRain === 0 && humidity !== null) {
    return { state: 'dry', reason: 'dry' };
  }
  return { state: 'unknown', reason: 'unknown' };
}

/**
 * Parses a raw Open-Meteo JSON response (with timeformat=unixtime, timezone=auto)
 * into normalized HourlyData records in the field's local timezone with strict QC.
 */
export function parseOpenMeteoResponse(
  raw: any,
  source: WeatherDataSource,
  fieldTimeZone: string
): ParsedSourceResult {
  if (!raw || typeof raw !== 'object' || !raw.hourly || !Array.isArray(raw.hourly.time)) {
    throw new WeatherApiError(
      'errorIncompleteWeatherResponse',
      `Incomplete weather API response from ${source}.`,
      { source }
    );
  }

  const timeArray: unknown[] = raw.hourly.time;
  const expectedLen = timeArray.length;
  const arrayLengthMismatches: string[] = [];

  for (const field of OPEN_METEO_HOURLY_FIELDS) {
    const arr = raw.hourly[field];
    if (field === 'wind_speed_10m' && !Array.isArray(arr) && Array.isArray(raw.hourly.windspeed_10m)) {
      if (raw.hourly.windspeed_10m.length !== expectedLen) {
        arrayLengthMismatches.push(`windspeed_10m:${raw.hourly.windspeed_10m.length}!=${expectedLen}`);
      }
      continue;
    }
    if (Array.isArray(arr) && arr.length !== expectedLen) {
      arrayLengthMismatches.push(`${field}:${arr.length}!=${expectedLen}`);
    }
  }

  const windArr = Array.isArray(raw.hourly.wind_speed_10m)
    ? raw.hourly.wind_speed_10m
    : raw.hourly.windspeed_10m;

  let invalidValuesCount = 0;
  let duplicateRecordsRemoved = 0;
  const byTimestamp = new Map<number, HourlyData>();

  for (let i = 0; i < expectedLen; i++) {
    const rawTime = timeArray[i];
    let timestampUtc: number | null = null;

    if (typeof rawTime === 'number' && Number.isFinite(rawTime)) {
      timestampUtc = Math.round(rawTime);
    } else if (typeof rawTime === 'string') {
      const parsedMs = Date.parse(rawTime);
      if (Number.isFinite(parsedMs)) {
        timestampUtc = Math.round(parsedMs / 1000);
      }
    }

    if (timestampUtc === null) {
      invalidValuesCount++;
      continue;
    }

    const issues: string[] = [];

    const tempCheck = validateMetricRange(
      readArrayValue(raw.hourly.temperature_2m, i),
      'temperature_2m',
      issues,
      -90,
      70
    );
    const humCheck = validateMetricRange(
      readArrayValue(raw.hourly.relative_humidity_2m, i),
      'relative_humidity_2m',
      issues,
      0,
      100
    );
    const dewCheck = validateMetricRange(
      readArrayValue(raw.hourly.dew_point_2m, i),
      'dew_point_2m',
      issues,
      -100,
      60
    );
    const precipCheck = validateMetricRange(
      readArrayValue(raw.hourly.precipitation, i),
      'precipitation',
      issues,
      0
    );
    const rainCheck = validateMetricRange(
      readArrayValue(raw.hourly.rain, i),
      'rain',
      issues,
      0
    );
    const windCheck = validateMetricRange(
      readArrayValue(windArr, i),
      'wind_speed_10m',
      issues,
      0
    );
    const gustsCheck = validateMetricRange(
      readArrayValue(raw.hourly.wind_gusts_10m, i),
      'wind_gusts_10m',
      issues,
      0
    );
    const radCheck = validateMetricRange(
      readArrayValue(raw.hourly.shortwave_radiation, i),
      'shortwave_radiation',
      issues,
      0
    );
    const vpdCheck = validateMetricRange(
      readArrayValue(raw.hourly.vapour_pressure_deficit, i),
      'vapour_pressure_deficit',
      issues,
      0
    );

    const checks = [
      tempCheck,
      humCheck,
      dewCheck,
      precipCheck,
      rainCheck,
      windCheck,
      gustsCheck,
      radCheck,
      vpdCheck,
    ];
    for (const c of checks) {
      if (c.wasInvalid) invalidValuesCount++;
    }

    const hasCoreAll =
      tempCheck.value !== null && humCheck.value !== null && precipCheck.value !== null;
    const hasCoreAny =
      tempCheck.value !== null || humCheck.value !== null || precipCheck.value !== null;
    const hasAnyInvalid = checks.some((c) => c.wasInvalid);
    const hasAllExtended =
      dewCheck.value !== null &&
      rainCheck.value !== null &&
      windCheck.value !== null &&
      gustsCheck.value !== null &&
      radCheck.value !== null &&
      vpdCheck.value !== null;

    let quality: HourlyQualityStatus;
    if (!hasCoreAny && !hasAnyInvalid) {
      quality = 'missing';
    } else if (hasAnyInvalid && !hasCoreAll) {
      quality = 'invalid';
    } else if (!hasCoreAll || !hasAllExtended || hasAnyInvalid) {
      quality = 'partial';
    } else {
      quality = 'ok';
    }

    const local = utcSecondsToFieldLocal(timestampUtc, fieldTimeZone);
    const baselineLwd = computeBaselineRh90State(
      humCheck.value,
      rainCheck.value,
      precipCheck.value
    );
    const dpd =
      tempCheck.value !== null && dewCheck.value !== null
        ? Math.round((tempCheck.value - dewCheck.value) * 1000) / 1000
        : null;

    const record: HourlyData = {
      timestampUtc,
      timestampUtcIso: new Date(timestampUtc * 1000).toISOString(),
      localDate: local.localDate,
      localHour: local.localHour,
      localMinute: local.localMinute,
      localTimeLabel: local.localTimeLabel,
      date: fieldLocalToLegacyDate(local.localDate, local.localHour, local.localMinute),
      hour: local.localHour,
      temperature: tempCheck.value,
      humidity: humCheck.value,
      dewPoint: dewCheck.value,
      precipitation: precipCheck.value,
      rain: rainCheck.value,
      windspeed: windCheck.value,
      windSpeed: windCheck.value,
      windGusts: gustsCheck.value,
      shortwaveRadiation: radCheck.value,
      vapourPressureDeficit: vpdCheck.value,
      source,
      quality,
      dataQuality: quality,
      qualityIssues: issues,
      leafWetnessState: baselineLwd.state,
      leafWetnessReason: baselineLwd.reason,
      wetnessMethod: 'rh90',
      dewPointDepression: dpd,
      consecutiveWetHours: 0,
      wetPeriodId: null,
      measurementSource: 'estimated_weather_model',
    };

    const existing = byTimestamp.get(timestampUtc);
    if (existing) {
      duplicateRecordsRemoved++;
      if (scoreHourlyCompleteness(record) > scoreHourlyCompleteness(existing)) {
        byTimestamp.set(timestampUtc, record);
      }
    } else {
      byTimestamp.set(timestampUtc, record);
    }
  }

  // Parse daily precipitation_sum map (converting unixtime or ISO date keys into field localDate)
  const dailyPrecipMap = new Map<string, number | null>();
  if (raw.daily && Array.isArray(raw.daily.time) && Array.isArray(raw.daily.precipitation_sum)) {
    for (let i = 0; i < raw.daily.time.length; i++) {
      const rawDay = raw.daily.time[i];
      let dateKey: string | null = null;
      if (typeof rawDay === 'number' && Number.isFinite(rawDay)) {
        dateKey = utcSecondsToFieldLocal(Math.round(rawDay), fieldTimeZone).localDate;
      } else if (typeof rawDay === 'string' && isValidDateString(rawDay)) {
        dateKey = rawDay;
      }
      if (!dateKey) continue;

      const rawVal = readArrayValue(raw.daily.precipitation_sum, i);
      const val = toValidNumber(rawVal);
      dailyPrecipMap.set(dateKey, val !== null && val >= 0 ? val : null);
    }
  }

  const hourly = Array.from(byTimestamp.values()).sort((a, b) => a.timestampUtc - b.timestampUtc);
  return {
    hourly,
    dailyPrecipMap,
    invalidValuesCount,
    duplicateRecordsRemoved,
    arrayLengthMismatches,
  };
}

function hasValidCoreMetrics(record: HourlyData): boolean {
  return (
    record.temperature !== null &&
    record.humidity !== null &&
    record.precipitation !== null
  );
}

function scoreHourlyCompleteness(record: HourlyData): number {
  let score = 0;
  if (record.temperature !== null) score += 4;
  if (record.humidity !== null) score += 4;
  if (record.precipitation !== null) score += 4;
  if (record.windSpeed !== null) score += 2;
  if (record.dewPoint !== null) score += 1;
  if (record.rain !== null) score += 1;
  if (record.windGusts !== null) score += 1;
  if (record.shortwaveRadiation !== null) score += 1;
  if (record.vapourPressureDeficit !== null) score += 1;
  return score;
}

export interface MergeHourlyOptions {
  fieldToday: string;
  historicalPriority?: WeatherDataSource[];
}

export interface MergedHourlyResult {
  hourly: HourlyData[];
  duplicateRecordsRemoved: number;
}

/**
 * Merges hourly records from multiple weather sources into a single sorted,
 * deduplicated UTC time series with deterministic source priority.
 */
export function mergeHourlySeries(
  seriesList: HourlyData[][],
  options: MergeHourlyOptions
): MergedHourlyResult {
  const map = new Map<number, HourlyData>();
  let duplicateRecordsRemoved = 0;
  const historicalPriority = options.historicalPriority ?? ['archive', 'forecast'];

  const pickPreferred = (existing: HourlyData, candidate: HourlyData): HourlyData => {
    const existingCore = hasValidCoreMetrics(existing);
    const candidateCore = hasValidCoreMetrics(candidate);

    if (candidateCore && !existingCore) return candidate;
    if (existingCore && !candidateCore) return existing;

    if (!existingCore && !candidateCore) {
      return scoreHourlyCompleteness(candidate) > scoreHourlyCompleteness(existing)
        ? candidate
        : existing;
    }

    const isHistorical = compareDateStrings(candidate.localDate, options.fieldToday) < 0;
    const priorityOrder: WeatherDataSource[] = isHistorical
      ? historicalPriority
      : ['forecast', 'archive'];

    const existingRank = priorityOrder.indexOf(existing.source);
    const candidateRank = priorityOrder.indexOf(candidate.source);

    if (candidateRank !== -1 && (existingRank === -1 || candidateRank < existingRank)) {
      return candidate;
    }
    if (existingRank !== -1 && (candidateRank === -1 || existingRank < candidateRank)) {
      return existing;
    }

    return scoreHourlyCompleteness(candidate) > scoreHourlyCompleteness(existing)
      ? candidate
      : existing;
  };

  for (const series of seriesList) {
    for (const record of series) {
      const existing = map.get(record.timestampUtc);
      if (!existing) {
        map.set(record.timestampUtc, record);
      } else {
        duplicateRecordsRemoved++;
        map.set(record.timestampUtc, pickPreferred(existing, record));
      }
    }
  }

  const hourly = Array.from(map.values()).sort((a, b) => a.timestampUtc - b.timestampUtc);
  return { hourly, duplicateRecordsRemoved };
}

/**
 * Checks a sorted hourly series for missing hours (gaps > 3600 seconds between consecutive timestamps).
 */
export function detectMissingHours(hourly: HourlyData[]): {
  missingHoursCount: number;
  missingRanges: MissingHourRange[];
} {
  if (hourly.length < 2) {
    return { missingHoursCount: 0, missingRanges: [] };
  }

  let missingHoursCount = 0;
  const missingRanges: MissingHourRange[] = [];

  for (let i = 1; i < hourly.length; i++) {
    const prev = hourly[i - 1].timestampUtc;
    const curr = hourly[i].timestampUtc;
    const diffSec = curr - prev;

    if (diffSec > 3600) {
      const gapHours = Math.round(diffSec / 3600) - 1;
      if (gapHours > 0) {
        missingHoursCount += gapHours;
        missingRanges.push({
          startUtcIso: new Date((prev + 3600) * 1000).toISOString(),
          endUtcIso: new Date((curr - 3600) * 1000).toISOString(),
          missingHours: gapHours,
        });
      }
    }
  }

  return { missingHoursCount, missingRanges };
}

function roundTo(val: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

/**
 * Evaluates whether a day has sufficient meteorological & LWD data to reliably conclude
 * risk vs no-risk for each disease model.
 */
function evaluateDailyModelStatuses(params: {
  expectedHours: number;
  validCoreHours: number;
  completenessPercent: number;
  unknownWetnessHours: number;
  condHours: number;
  grayMoldFavorableHours: number;
  alternariaFavorableHours: number;
  bacteriosisFavorableHours: number;
  wetHours: number;
  precipitationSum: number | null;
}): Record<DiseaseKey, ModelDataStatus> {
  const missingCoreHours = Math.max(
    params.unknownWetnessHours,
    Math.max(0, params.expectedHours - params.validCoreHours)
  );
  const lowCompleteness =
    params.validCoreHours === 0 || params.completenessPercent < MIN_DAILY_COMPLETENESS_PERCENT;

  const evalCountModel = (observedFavorable: number, threshold: number): ModelDataStatus => {
    if (observedFavorable >= threshold) return 'ok';
    if (lowCompleteness) return 'insufficient_data';
    if (missingCoreHours > 0 && observedFavorable + missingCoreHours >= threshold) {
      return 'insufficient_data';
    }
    return 'ok';
  };

  // Bacteriosis: (bacteriosisFavorableHours > 0) && (rain >= 3 || wetHours >= 5)
  let bacteriosisStatus: ModelDataStatus;
  const bacteriosisTriggered =
    params.bacteriosisFavorableHours > 0 &&
    ((params.precipitationSum !== null && params.precipitationSum >= 3) || params.wetHours >= 5);

  if (bacteriosisTriggered) {
    bacteriosisStatus = 'ok';
  } else if (lowCompleteness || params.precipitationSum === null) {
    bacteriosisStatus = 'insufficient_data';
  } else if (
    missingCoreHours > 0 &&
    params.bacteriosisFavorableHours + missingCoreHours >= 1 &&
    (params.precipitationSum >= 3 || params.wetHours + missingCoreHours >= 5)
  ) {
    bacteriosisStatus = 'insufficient_data';
  } else {
    bacteriosisStatus = 'ok';
  }

  const tomcastDataStatus: ModelDataStatus =
    lowCompleteness || missingCoreHours > 0 ? 'insufficient_data' : 'ok';

  return {
    'Phytophthora infestans': evalCountModel(params.condHours, 3),
    'Botrytis cinerea': evalCountModel(params.grayMoldFavorableHours, 6),
    'Alternaria solani': tomcastDataStatus,
    'Septoria lycopersici': tomcastDataStatus,
    'Colletotrichum spp.': tomcastDataStatus,
    'Xanthomonas campestris': bacteriosisStatus,
  };
}

export interface BuildDailyOptions {
  fieldTimeZone: string;
  apiDailyPrecipMap?: Map<string, number | null>;
  requestedStartDate?: string;
  dailyLwdSummaries?: Record<string, DailyLeafWetnessSummary>;
}

/**
 * Aggregates a unified hourly time series into daily summaries grouped strictly by
 * the field's local calendar date.
 *
 * Stage 2 integration:
 * - Uses hourly `leafWetnessState` (from leafWetnessEngine) to evaluate disease favorable hours
 *   without changing existing Stage-0 temperature thresholds.
 * - Keeps `wetHours` synced with `totalWetHours` from the selected LWD method while keeping
 *   `rh90Hours` strictly separate for future BLITECAST integration.
 */
export function buildDailyAggregates(
  hourly: HourlyData[],
  options: BuildDailyOptions
): {
  daily: DailyData[];
  rain: RainData[];
  precipitationMismatchDays: string[];
  warnings: WeatherWarning[];
} {
  const grouped = new Map<string, HourlyData[]>();
  for (const h of hourly) {
    let bucket = grouped.get(h.localDate);
    if (!bucket) {
      bucket = [];
      grouped.set(h.localDate, bucket);
    }
    bucket.push(h);
  }

  const sortedDates = Array.from(grouped.keys()).sort(compareDateStrings);
  const daily: DailyData[] = [];
  const rain: RainData[] = [];
  const precipitationMismatchDays: string[] = [];
  const warnings: WeatherWarning[] = [];

  for (const localDate of sortedDates) {
    const hours = grouped.get(localDate)!;
    const expectedHours = getExpectedHoursInLocalDay(localDate, options.fieldTimeZone);

    let minTemp: number | null = null;
    let maxTemp: number | null = null;
    let tempSum = 0;
    let tempCount = 0;

    let minHumidity: number | null = null;
    let maxHumidity: number | null = null;
    let humSum = 0;
    let humCount = 0;

    let precipSum = 0;
    let precipValidCount = 0;
    let rh90Hours = 0;
    let rainHours = 0;

    let fallbackWetHours = 0;
    let fallbackMaxConsecutive = 0;
    let fallbackCurrentStreak = 0;
    let fallbackPrevTs: number | null = null;
    let fallbackWetTempSum = 0;
    let fallbackWetTempCount = 0;
    let fallbackMinWetTemp: number | null = null;
    let fallbackMaxWetTemp: number | null = null;
    let fallbackRainWetHours = 0;
    let fallbackEstDewHours = 0;
    let fallbackHighHumWetHours = 0;
    let fallbackUnknownObsHours = 0;
    let fallbackKnownValidHours = 0;
    let fallbackWetMissingTemp = 0;
    const fallbackTouchedPeriods = new Set<string>();

    let condHours = 0;
    let grayMoldFavorableHours = 0;
    let alternariaFavorableHours = 0;
    let bacteriosisFavorableHours = 0;
    let validCoreHours = 0;

    for (const h of hours) {
      const gapInside = fallbackPrevTs !== null && h.timestampUtc - fallbackPrevTs > 3600;
      if (gapInside) fallbackCurrentStreak = 0;

      if (h.temperature !== null) {
        if (minTemp === null || h.temperature < minTemp) minTemp = h.temperature;
        if (maxTemp === null || h.temperature > maxTemp) maxTemp = h.temperature;
        tempSum += h.temperature;
        tempCount++;
      }

      if (h.humidity !== null) {
        if (minHumidity === null || h.humidity < minHumidity) minHumidity = h.humidity;
        if (maxHumidity === null || h.humidity > maxHumidity) maxHumidity = h.humidity;
        humSum += h.humidity;
        humCount++;
        // Strictly separate meteorological counter: hours where RH >= 90% (for future BLITECAST)
        if (h.humidity >= 90) rh90Hours++;
      }

      if (h.precipitation !== null) {
        precipSum += h.precipitation;
        precipValidCount++;
        if (h.precipitation > 0) rainHours++;
      }

      const lwdState = h.leafWetnessState;
      if (lwdState === 'wet') {
        fallbackWetHours++;
        fallbackCurrentStreak++;
        if (fallbackCurrentStreak > fallbackMaxConsecutive) {
          fallbackMaxConsecutive = fallbackCurrentStreak;
        }
        if (h.wetPeriodId) fallbackTouchedPeriods.add(h.wetPeriodId);

        if (h.leafWetnessReason === 'rain') {
          fallbackRainWetHours++;
        } else if (
          h.leafWetnessReason === 'probable_dew' ||
          h.leafWetnessReason === 'retained_wetness'
        ) {
          fallbackEstDewHours++;
        } else if (h.leafWetnessReason === 'high_humidity') {
          fallbackHighHumWetHours++;
        }

        if (h.temperature !== null) {
          fallbackWetTempSum += h.temperature;
          fallbackWetTempCount++;
          if (fallbackMinWetTemp === null || h.temperature < fallbackMinWetTemp) {
            fallbackMinWetTemp = h.temperature;
          }
          if (fallbackMaxWetTemp === null || h.temperature > fallbackMaxWetTemp) {
            fallbackMaxWetTemp = h.temperature;
          }
          fallbackKnownValidHours++;
        } else {
          fallbackWetMissingTemp++;
        }
      } else if (lwdState === 'dry') {
        fallbackCurrentStreak = 0;
        fallbackKnownValidHours++;
      } else {
        fallbackCurrentStreak = 0;
        fallbackUnknownObsHours++;
      }

      // Disease favorable hours — driven by leafWetnessState + temperature (exact existing thresholds)
      if (h.temperature !== null && lwdState !== 'unknown') {
        validCoreHours++;
        if (lwdState === 'wet') {
          if (h.temperature >= 13 && h.temperature <= 26) {
            condHours++;
          }
          if (h.temperature >= 15 && h.temperature <= 28) {
            grayMoldFavorableHours++;
          }
          if (h.temperature >= 15 && h.temperature <= 30) {
            alternariaFavorableHours++;
          }
          if (h.temperature >= 20 && h.temperature <= 32) {
            bacteriosisFavorableHours++;
          }
        }
      }

      fallbackPrevTs = h.timestampUtc;
    }

    const hourlyPrecipSum = precipValidCount > 0 ? roundTo(precipSum, 2) : null;
    const apiDailyPrecip = options.apiDailyPrecipMap?.get(localDate) ?? null;

    let precipitationConsistency: PrecipitationConsistency = 'unavailable';
    let precipitationDiscrepancyMm: number | null = null;

    if (apiDailyPrecip !== null && hourlyPrecipSum !== null && precipValidCount === expectedHours) {
      const tolerance = Math.max(0.5, apiDailyPrecip * 0.05);
      const directDiff = Math.abs(apiDailyPrecip - hourlyPrecipSum);

      if (directDiff <= tolerance) {
        precipitationConsistency = 'consistent';
        precipitationDiscrepancyMm = roundTo(directDiff, 2);
      } else {
        const nextDate = addCalendarDays(localDate, 1);
        const nextDayHours = grouped.get(nextDate);
        const nextMidnight = nextDayHours?.find((h) => h.localHour === 0 && h.localMinute === 0);
        const currentMidnight = hours.find((h) => h.localHour === 0 && h.localMinute === 0);

        if (
          nextMidnight &&
          nextMidnight.precipitation !== null &&
          currentMidnight &&
          currentMidnight.precipitation !== null
        ) {
          const shiftedSum = roundTo(
            hourlyPrecipSum - currentMidnight.precipitation + nextMidnight.precipitation,
            2
          );
          const shiftedDiff = Math.abs(apiDailyPrecip - shiftedSum);
          if (shiftedDiff <= tolerance) {
            precipitationConsistency = 'consistent';
            precipitationDiscrepancyMm = roundTo(shiftedDiff, 2);
          } else {
            precipitationConsistency = 'mismatch';
            precipitationDiscrepancyMm = roundTo(Math.min(directDiff, shiftedDiff), 2);
            precipitationMismatchDays.push(localDate);
          }
        } else {
          precipitationConsistency = 'mismatch';
          precipitationDiscrepancyMm = roundTo(directDiff, 2);
          precipitationMismatchDays.push(localDate);
        }
      }
    }

    const effectivePrecipSum =
      precipValidCount === expectedHours
        ? hourlyPrecipSum
        : apiDailyPrecip !== null
          ? roundTo(apiDailyPrecip, 2)
          : hourlyPrecipSum;

    const missingHours = Math.max(0, expectedHours - hours.length);
    const providedLwd = options.dailyLwdSummaries?.[localDate];

    const totalWetHours = providedLwd ? providedLwd.totalWetHours : fallbackWetHours;
    const maxConsecutiveWetHours = providedLwd
      ? providedLwd.maxConsecutiveWetHours
      : fallbackMaxConsecutive;
    const meanWetTemperature = providedLwd
      ? providedLwd.meanWetTemperature
      : fallbackWetTempCount > 0
        ? roundTo(fallbackWetTempSum / fallbackWetTempCount, 2)
        : null;
    const minWetTemperature = providedLwd
      ? providedLwd.minWetTemperature
      : fallbackMinWetTemp !== null
        ? roundTo(fallbackMinWetTemp, 2)
        : null;
    const maxWetTemperature = providedLwd
      ? providedLwd.maxWetTemperature
      : fallbackMaxWetTemp !== null
        ? roundTo(fallbackMaxWetTemp, 2)
        : null;
    const wetPeriodsCount = providedLwd
      ? providedLwd.wetPeriodsCount
      : fallbackTouchedPeriods.size;
    const rainWetHours = providedLwd ? providedLwd.rainWetHours : fallbackRainWetHours;
    const estimatedDewHours = providedLwd ? providedLwd.estimatedDewHours : fallbackEstDewHours;
    const highHumidityWetHours = providedLwd
      ? providedLwd.highHumidityWetHours
      : fallbackHighHumWetHours;
    const unknownWetnessHours = providedLwd
      ? providedLwd.unknownWetnessHours
      : fallbackUnknownObsHours + missingHours;
    const dataCompleteness = providedLwd
      ? providedLwd.dataCompleteness
      : roundTo(Math.min(100, (fallbackKnownValidHours / Math.max(1, expectedHours)) * 100), 1);
    const isLwdIncomplete = providedLwd
      ? providedLwd.isLwdIncomplete
      : unknownWetnessHours > 0 || fallbackWetMissingTemp > 0;

    const completenessPercent = roundTo(
      Math.min(100, (validCoreHours / Math.max(1, expectedHours)) * 100),
      1
    );

    const modelDataStatus = evaluateDailyModelStatuses({
      expectedHours,
      validCoreHours,
      completenessPercent,
      unknownWetnessHours,
      condHours,
      grayMoldFavorableHours,
      alternariaFavorableHours,
      bacteriosisFavorableHours,
      wetHours: totalWetHours,
      precipitationSum: effectivePrecipSum,
    });

    const isContextDay = options.requestedStartDate
      ? compareDateStrings(localDate, options.requestedStartDate) < 0
      : false;

    const legacyDate = fieldLocalToLegacyDate(localDate, 12, 0);

    daily.push({
      date: legacyDate,
      localDate,
      wetHours: totalWetHours,
      condHours,
      grayMoldFavorableHours,
      alternariaFavorableHours,
      bacteriosisFavorableHours,
      rain: effectivePrecipSum !== null ? effectivePrecipSum : undefined,
      minTemp: minTemp !== null ? roundTo(minTemp, 2) : null,
      maxTemp: maxTemp !== null ? roundTo(maxTemp, 2) : null,
      avgTemp: tempCount > 0 ? roundTo(tempSum / tempCount, 2) : null,
      minHumidity: minHumidity !== null ? roundTo(minHumidity, 1) : null,
      maxHumidity: maxHumidity !== null ? roundTo(maxHumidity, 1) : null,
      avgHumidity: humCount > 0 ? roundTo(humSum / humCount, 1) : null,
      precipitationSum: effectivePrecipSum,
      apiDailyPrecipitationSum: apiDailyPrecip !== null ? roundTo(apiDailyPrecip, 2) : null,
      precipitationConsistency,
      precipitationDiscrepancyMm,
      rh90Hours,
      rainHours,
      expectedHours,
      observedHours: hours.length,
      validCoreHours,
      completenessPercent,
      isContextDay,
      modelDataStatus,
      totalWetHours,
      maxConsecutiveWetHours,
      meanWetTemperature,
      minWetTemperature,
      maxWetTemperature,
      wetPeriodsCount,
      rainWetHours,
      estimatedDewHours,
      highHumidityWetHours,
      unknownWetnessHours,
      dataCompleteness,
      isLwdIncomplete,
    });

    rain.push({
      date: legacyDate,
      localDate,
      rain: effectivePrecipSum ?? 0,
      precipitationSum: effectivePrecipSum,
    });
  }

  if (precipitationMismatchDays.length > 0) {
    warnings.push({
      code: 'PRECIPITATION_MISMATCH',
      periodStart: precipitationMismatchDays[0],
      periodEnd: precipitationMismatchDays[precipitationMismatchDays.length - 1],
      count: precipitationMismatchDays.length,
    });
  }

  return { daily, rain, precipitationMismatchDays, warnings };
}
