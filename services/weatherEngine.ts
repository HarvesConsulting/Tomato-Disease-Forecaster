import type {
  DailyData,
  HourlyData,
  LeafWetnessConfig,
  LeafWetnessSensorReading,
  RainData,
  WeatherDataSource,
  WeatherMetadata,
  WeatherWarning,
  WetPeriod,
} from '../types';
import {
  addCalendarDays,
  compareDateStrings,
  diffCalendarDays,
  fieldLocalToLegacyDate,
  formatCalendarDateDDMMYYYY,
  getTodayInTimezone,
  isValidTimeZone,
  utcSecondsToFieldLocal,
} from './timezoneUtils';
import {
  OPEN_METEO_HOURLY_FIELDS,
  WeatherApiError,
  buildDailyAggregates,
  detectMissingHours,
  mergeHourlySeries,
  parseOpenMeteoResponse,
  validateCoordinates,
  validateDateRange,
} from './weatherQuality';
import {
  computeLeafWetness,
  normalizeAndValidateLeafWetnessConfig,
} from './leafWetnessEngine';

const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_RETRIES = 2; // 3 total attempts max — strictly bounded
const DEFAULT_RETRY_DELAY_MS = 600;
const MAX_FORECAST_DAYS = 16;
const MAX_FORECAST_PAST_DAYS = 92;
const RECENT_PAST_DAYS_FOR_FORECAST_BRIDGE = 10; // Bridges 2-5 day ERA5 Archive delay with overlap
const MIN_FORECAST_CONTEXT_DAYS = 7;
const ARCHIVE_REANALYSIS_LAG_DAYS = 5;

export interface FetchWeatherOptions {
  mode?: 'forecast' | 'archive';
  lastApplicationDate?: string;
  contextDays?: number;
  nowMs?: number;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  leafWetnessConfig?: Partial<LeafWetnessConfig>;
  sensorReadings?: Record<number, LeafWetnessSensorReading>;
  tomcastContextStartDate?: string;
}

export interface CombinedWeatherResult {
  daily: DailyData[];
  hourly: HourlyData[];
  rain: RainData[];
  wetPeriods: WetPeriod[];
  meta: WeatherMetadata;
}

function isTransientStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const seconds = Number(headerVal);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 10_000);
  }
  const dateMs = Date.parse(headerVal);
  if (Number.isFinite(dateMs)) {
    return Math.min(Math.max(0, dateMs - Date.now()), 10_000);
  }
  return null;
}

export async function fetchJsonWithRetry(
  url: string,
  source: WeatherDataSource,
  options: {
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    maxRetries?: number;
    retryDelayMs?: number;
    periodStart?: string;
    periodEnd?: string;
  } = {}
): Promise<any> {
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = Math.min(Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES), 3);
  const baseDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;

  let lastError: WeatherApiError | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchFn(url, { signal: controller.signal });
      clearTimeout(timer);

      if (!response.ok) {
        if (response.status === 429) {
          lastError = new WeatherApiError(
            'errorWeatherRateLimit',
            `Rate limit exceeded (HTTP 429) from ${source}.`,
            {
              source,
              periodStart: options.periodStart ?? '',
              periodEnd: options.periodEnd ?? '',
            },
            429
          );
          if (attempt < maxRetries) {
            const retryAfter = parseRetryAfterMs(response.headers?.get?.('Retry-After') ?? null);
            await sleep(retryAfter ?? baseDelayMs * Math.pow(2, attempt));
            continue;
          }
          throw lastError;
        }

        if (isTransientStatus(response.status)) {
          lastError = new WeatherApiError(
            'errorWeatherHttpTransient',
            `Weather service temporarily unavailable (HTTP ${response.status}) from ${source}.`,
            {
              source,
              status: response.status,
              periodStart: options.periodStart ?? '',
              periodEnd: options.periodEnd ?? '',
            },
            response.status
          );
          if (attempt < maxRetries) {
            await sleep(baseDelayMs * Math.pow(2, attempt));
            continue;
          }
          throw lastError;
        }

        // Permanent 4xx client error -> do NOT retry
        throw new WeatherApiError(
          'errorWeatherHttpClient',
          `Weather request rejected (HTTP ${response.status}) by ${source}.`,
          {
            source,
            status: response.status,
            periodStart: options.periodStart ?? '',
            periodEnd: options.periodEnd ?? '',
          },
          response.status
        );
      }

      const json = await response.json();
      if (!json || typeof json !== 'object') {
        throw new WeatherApiError(
          'errorIncompleteWeatherResponse',
          `Malformed weather response from ${source}.`,
          { source }
        );
      }
      if (json.error === true) {
        throw new WeatherApiError(
          'errorWeatherApiReason',
          json.reason || `Open-Meteo returned an error from ${source}.`,
          { source, reason: String(json.reason || '') }
        );
      }
      return json;
    } catch (err: any) {
      clearTimeout(timer);

      if (err instanceof WeatherApiError) {
        // Non-transient API errors abort immediately
        if (!err.statusCode || !isTransientStatus(err.statusCode)) {
          throw err;
        }
        lastError = err;
        if (attempt >= maxRetries) throw err;
        continue;
      }

      const isTimeout = err?.name === 'AbortError';
      lastError = new WeatherApiError(
        isTimeout ? 'errorWeatherTimeout' : 'errorWeatherNetwork',
        isTimeout
          ? `Weather request timed out for ${source}.`
          : `Network error while contacting ${source}: ${err?.message || 'unknown'}`,
        {
          source,
          periodStart: options.periodStart ?? '',
          periodEnd: options.periodEnd ?? '',
        }
      );

      if (attempt < maxRetries) {
        await sleep(baseDelayMs * Math.pow(2, attempt));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError ?? new WeatherApiError('errorFetchWeather', 'Failed to fetch weather data.');
}

function buildBaseParams(lat: number, lon: number): Record<string, string> {
  return {
    latitude: String(lat),
    longitude: String(lon),
    hourly: OPEN_METEO_HOURLY_FIELDS.join(','),
    daily: 'precipitation_sum',
    timezone: 'auto',
    timeformat: 'unixtime',
    temperature_unit: 'celsius',
    wind_speed_unit: 'kmh',
    precipitation_unit: 'mm',
  };
}

function extractTimezoneMetadata(raw: any): {
  timezone: string;
  timezoneAbbreviation: string;
  utcOffsetSeconds: number;
} {
  const tz = typeof raw?.timezone === 'string' && isValidTimeZone(raw.timezone)
    ? raw.timezone
    : 'UTC';
  const abbr = typeof raw?.timezone_abbreviation === 'string' ? raw.timezone_abbreviation : tz;
  const offset = typeof raw?.utc_offset_seconds === 'number' && Number.isFinite(raw.utc_offset_seconds)
    ? raw.utc_offset_seconds
    : 0;
  return {
    timezone: tz,
    timezoneAbbreviation: abbr,
    utcOffsetSeconds: offset,
  };
}

export async function fetchCombinedWeather(
  lat: number,
  lon: number,
  startDateStr: string,
  endDateStr: string,
  options: FetchWeatherOptions = {}
): Promise<CombinedWeatherResult> {
  validateCoordinates(lat, lon);
  validateDateRange(startDateStr, endDateStr, options.lastApplicationDate);
  const validatedLwdConfig = normalizeAndValidateLeafWetnessConfig(options.leafWetnessConfig);

  const nowMs = options.nowMs ?? Date.now();
  const nowUtcSec = Math.floor(nowMs / 1000);
  const utcToday = utcSecondsToFieldLocal(nowUtcSec, 'UTC').localDate;
  const mode: 'forecast' | 'archive' =
    options.mode ?? (compareDateStrings(endDateStr, utcToday) >= 0 ? 'forecast' : 'archive');

  const fetchOpts = {
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs,
    maxRetries: options.maxRetries,
    retryDelayMs: options.retryDelayMs,
  };

  const baseParams = buildBaseParams(lat, lon);
  const warnings: WeatherWarning[] = [];
  const sourcesUsed: WeatherDataSource[] = [];

  let rawForecast: any = null;
  let rawArchive: any = null;
  let forecastError: WeatherApiError | null = null;
  let archiveError: WeatherApiError | null = null;

  let fieldTzMeta = {
    timezone: 'UTC',
    timezoneAbbreviation: 'UTC',
    utcOffsetSeconds: 0,
  };

  let fieldToday = utcToday;
  let effectiveRequestedStart = startDateStr;
  let effectiveRequestedEnd = endDateStr;
  let contextStartDate: string | null = null;

  if (mode === 'forecast') {
    const contextDays = Math.max(MIN_FORECAST_CONTEXT_DAYS, options.contextDays ?? MIN_FORECAST_CONTEXT_DAYS);
    const defaultContextStart = addCalendarDays(startDateStr, -contextDays);
    contextStartDate = defaultContextStart;
    if (
      options.lastApplicationDate &&
      compareDateStrings(options.lastApplicationDate, contextStartDate) < 0
    ) {
      contextStartDate = options.lastApplicationDate;
    }
    if (
      options.tomcastContextStartDate &&
      compareDateStrings(options.tomcastContextStartDate, contextStartDate) < 0
    ) {
      contextStartDate = options.tomcastContextStartDate;
    }

    // 1. Fetch Forecast API first with timezone=auto & past_days so we obtain the authoritative
    //    field timezone and uninterrupted recent past + future weather.
    const approxNeededPastDays = Math.max(
      contextDays,
      diffCalendarDays(utcToday, contextStartDate) + 1
    );
    const approxForecastDaysNeeded = Math.max(
      1,
      diffCalendarDays(endDateStr, utcToday) + 2 // +1 inclusive, +1 for timezone offset cushion
    );

    const forecastPastDays =
      approxNeededPastDays <= RECENT_PAST_DAYS_FOR_FORECAST_BRIDGE
        ? Math.min(MAX_FORECAST_PAST_DAYS, approxNeededPastDays)
        : RECENT_PAST_DAYS_FOR_FORECAST_BRIDGE;
    const forecastDays = Math.min(MAX_FORECAST_DAYS, approxForecastDaysNeeded);

    const forecastParams = new URLSearchParams({
      ...baseParams,
      past_days: String(forecastPastDays),
      forecast_days: String(forecastDays),
    });

    try {
      rawForecast = await fetchJsonWithRetry(`${FORECAST_URL}?${forecastParams.toString()}`, 'forecast', {
        ...fetchOpts,
        periodStart: startDateStr,
        periodEnd: endDateStr,
      });
      fieldTzMeta = extractTimezoneMetadata(rawForecast);
      fieldToday = getTodayInTimezone(fieldTzMeta.timezone, nowMs);
      sourcesUsed.push('forecast');
    } catch (err: any) {
      forecastError =
        err instanceof WeatherApiError
          ? err
          : new WeatherApiError('errorFetchWeather', err?.message);
    }

    // Recompute exact field-local boundaries once we know the field's timezone
    effectiveRequestedStart =
      compareDateStrings(startDateStr, fieldToday) >= 0 ? startDateStr : fieldToday;
    effectiveRequestedEnd =
      compareDateStrings(endDateStr, effectiveRequestedStart) >= 0
        ? endDateStr
        : effectiveRequestedStart;

    const minContextStartForField = addCalendarDays(effectiveRequestedStart, -contextDays);
    let desiredContextStart = minContextStartForField;
    if (
      options.lastApplicationDate &&
      compareDateStrings(options.lastApplicationDate, desiredContextStart) < 0
    ) {
      desiredContextStart = options.lastApplicationDate;
    }
    if (
      options.tomcastContextStartDate &&
      compareDateStrings(options.tomcastContextStartDate, desiredContextStart) < 0
    ) {
      desiredContextStart = options.tomcastContextStartDate;
    }
    contextStartDate = desiredContextStart;

    // Determine earliest local date actually covered by Forecast API response
    let earliestForecastLocalDate: string | null = null;
    if (rawForecast?.hourly?.time?.length) {
      const firstTs = rawForecast.hourly.time[0];
      if (typeof firstTs === 'number' && Number.isFinite(firstTs)) {
        earliestForecastLocalDate = utcSecondsToFieldLocal(Math.round(firstTs), fieldTzMeta.timezone).localDate;
      }
    }

    // 2. Fetch Historical Archive API if contextStartDate precedes Forecast API's coverage
    //    (or if Forecast API failed and we still have historical context dates to fetch)
    const needsArchive =
      (!rawForecast && compareDateStrings(contextStartDate, addCalendarDays(fieldToday, -1)) <= 0) ||
      (earliestForecastLocalDate !== null &&
        compareDateStrings(contextStartDate, earliestForecastLocalDate) < 0);

    if (needsArchive) {
      const archiveEndDate = rawForecast
        ? addCalendarDays(fieldToday, -1) // Include overlap days so Archive priority + lag fallback work smoothly
        : compareDateStrings(endDateStr, addCalendarDays(fieldToday, -1)) < 0
          ? endDateStr
          : addCalendarDays(fieldToday, -1);

      if (compareDateStrings(contextStartDate, archiveEndDate) <= 0) {
        const archiveParams = new URLSearchParams({
          ...baseParams,
          start_date: contextStartDate,
          end_date: archiveEndDate,
        });

        try {
          rawArchive = await fetchJsonWithRetry(`${ARCHIVE_URL}?${archiveParams.toString()}`, 'archive', {
            ...fetchOpts,
            periodStart: contextStartDate,
            periodEnd: archiveEndDate,
          });
          if (!rawForecast) {
            fieldTzMeta = extractTimezoneMetadata(rawArchive);
            fieldToday = getTodayInTimezone(fieldTzMeta.timezone, nowMs);
          }
          sourcesUsed.push('archive');
        } catch (err: any) {
          archiveError =
            err instanceof WeatherApiError
              ? err
              : new WeatherApiError('errorFetchWeather', err?.message);
          warnings.push({
            code: 'ARCHIVE_SOURCE_UNAVAILABLE',
            source: 'archive',
            periodStart: contextStartDate,
            periodEnd: earliestForecastLocalDate
              ? addCalendarDays(earliestForecastLocalDate, -1)
              : archiveEndDate,
            details: archiveError.message,
          });
        }
      }
    }

    if (forecastError && rawArchive) {
      warnings.push({
        code: 'FORECAST_SOURCE_UNAVAILABLE',
        source: 'forecast',
        periodStart: effectiveRequestedStart,
        periodEnd: effectiveRequestedEnd,
        details: forecastError.message,
      });
    }

    if (!rawForecast && !rawArchive) {
      throw forecastError ?? archiveError ?? new WeatherApiError('errorFetchWeather');
    }
  } else {
    // --- ARCHIVE MODE ---
    // Never request far-future dates from Archive API; clamp request to at most utcToday + 1
    // until we learn the field's exact local today from the API timezone.
    const maxSafeArchiveDate = addCalendarDays(utcToday, 1);
    if (compareDateStrings(startDateStr, maxSafeArchiveDate) > 0) {
      throw new WeatherApiError(
        'errorArchiveFutureDate',
        'Archive mode cannot analyze future dates.',
        { periodStart: startDateStr, periodEnd: endDateStr }
      );
    }

    const requestArchiveStart =
      options.tomcastContextStartDate &&
      compareDateStrings(options.tomcastContextStartDate, startDateStr) < 0
        ? options.tomcastContextStartDate
        : startDateStr;

    if (compareDateStrings(requestArchiveStart, startDateStr) < 0) {
      contextStartDate = requestArchiveStart;
    }

    const requestArchiveEnd =
      compareDateStrings(endDateStr, maxSafeArchiveDate) <= 0 ? endDateStr : maxSafeArchiveDate;

    const archiveParams = new URLSearchParams({
      ...baseParams,
      start_date: requestArchiveStart,
      end_date: requestArchiveEnd,
    });

    try {
      rawArchive = await fetchJsonWithRetry(`${ARCHIVE_URL}?${archiveParams.toString()}`, 'archive', {
        ...fetchOpts,
        periodStart: requestArchiveStart,
        periodEnd: requestArchiveEnd,
      });
      fieldTzMeta = extractTimezoneMetadata(rawArchive);
      fieldToday = getTodayInTimezone(fieldTzMeta.timezone, nowMs);
      sourcesUsed.push('archive');
    } catch (err: any) {
      archiveError =
        err instanceof WeatherApiError
          ? err
          : new WeatherApiError('errorFetchWeather', err?.message);
    }

    // Re-check strict historical boundary in field's local timezone
    if (compareDateStrings(startDateStr, fieldToday) > 0) {
      throw new WeatherApiError(
        'errorArchiveFutureDate',
        'Archive mode cannot analyze future dates in the field timezone.',
        { periodStart: startDateStr, periodEnd: endDateStr }
      );
    }

    if (compareDateStrings(endDateStr, fieldToday) > 0) {
      warnings.push({
        code: 'ARCHIVE_FUTURE_CLAMPED',
        periodStart: addCalendarDays(fieldToday, 1),
        periodEnd: endDateStr,
      });
      effectiveRequestedEnd = fieldToday;
    }

    // Handle ERA5 reanalysis delay (last ~5 days) in Archive mode:
    // If endDate is within the last ARCHIVE_REANALYSIS_LAG_DAYS days of fieldToday and Archive
    // failed or returned nulls for recent observed days, optionally backfill ONLY past/observed
    // hours (timestampUtc <= nowUtcSec and localDate <= fieldToday) via Forecast API past_days,
    // explicitly tagged source='forecast' (NEVER presenting future forecast data as historical!).
    const daysFromTodayToEnd = diffCalendarDays(fieldToday, effectiveRequestedEnd);
    const touchesRecentLagWindow = daysFromTodayToEnd <= ARCHIVE_REANALYSIS_LAG_DAYS;

    if (touchesRecentLagWindow) {
      let archiveHasRecentNulls = !rawArchive;
      if (rawArchive) {
        const preliminary = parseOpenMeteoResponse(rawArchive, 'archive', fieldTzMeta.timezone);
        const recentLagStart = addCalendarDays(fieldToday, -ARCHIVE_REANALYSIS_LAG_DAYS);
        const recentHours = preliminary.hourly.filter(
          (h) =>
            compareDateStrings(h.localDate, startDateStr) >= 0 &&
            compareDateStrings(h.localDate, effectiveRequestedEnd) <= 0 &&
            compareDateStrings(h.localDate, recentLagStart) >= 0 &&
            h.timestampUtc <= nowUtcSec
        );
        archiveHasRecentNulls =
          recentHours.length === 0 ||
          recentHours.some(
            (h) => h.temperature === null || h.humidity === null || h.precipitation === null
          );
      }

      if (archiveHasRecentNulls) {
        const pastDaysToBackfill = Math.min(
          MAX_FORECAST_PAST_DAYS,
          Math.max(7, diffCalendarDays(fieldToday, startDateStr) + 1)
        );
        // Only backfill recent lag window (up to 14 days back) via Forecast past_days
        const cappedPastDays = Math.min(14, pastDaysToBackfill);
        const backfillParams = new URLSearchParams({
          ...baseParams,
          past_days: String(cappedPastDays),
          forecast_days: '1',
        });

        try {
          rawForecast = await fetchJsonWithRetry(
            `${FORECAST_URL}?${backfillParams.toString()}`,
            'forecast',
            {
              ...fetchOpts,
              periodStart: addCalendarDays(fieldToday, -cappedPastDays),
              periodEnd: effectiveRequestedEnd,
            }
          );
          if (!rawArchive) {
            fieldTzMeta = extractTimezoneMetadata(rawForecast);
            fieldToday = getTodayInTimezone(fieldTzMeta.timezone, nowMs);
            if (compareDateStrings(effectiveRequestedEnd, fieldToday) > 0) {
              effectiveRequestedEnd = fieldToday;
            }
            warnings.push({
              code: 'ARCHIVE_SOURCE_UNAVAILABLE',
              source: 'archive',
              periodStart: startDateStr,
              periodEnd: effectiveRequestedEnd,
              details: archiveError?.message,
            });
          } else {
            warnings.push({
              code: 'ARCHIVE_DELAY_GAP',
              source: 'archive',
              periodStart: addCalendarDays(fieldToday, -ARCHIVE_REANALYSIS_LAG_DAYS),
              periodEnd: effectiveRequestedEnd,
            });
          }
          sourcesUsed.push('forecast');
        } catch {
          if (!rawArchive) {
            throw archiveError ?? new WeatherApiError('errorFetchWeather');
          }
          warnings.push({
            code: 'ARCHIVE_DELAY_GAP',
            source: 'archive',
            periodStart: addCalendarDays(fieldToday, -ARCHIVE_REANALYSIS_LAG_DAYS),
            periodEnd: effectiveRequestedEnd,
          });
        }
      }
    }

    if (!rawArchive && !rawForecast) {
      throw archiveError ?? new WeatherApiError('errorFetchWeather');
    }
  }

  // --- Parse each fetched source into field-local HourlyData ---
  const parsedSeries: HourlyData[][] = [];
  const mergedDailyPrecip = new Map<string, number | null>();
  let totalInvalidValues = 0;
  let totalDuplicatesRemoved = 0;

  if (rawArchive) {
    const parsedArchive = parseOpenMeteoResponse(rawArchive, 'archive', fieldTzMeta.timezone);
    // Archive must never carry future dates
    const archiveFiltered = parsedArchive.hourly.filter(
      (h) => compareDateStrings(h.localDate, fieldToday) <= 0
    );
    parsedSeries.push(archiveFiltered);
    totalInvalidValues += parsedArchive.invalidValuesCount;
    totalDuplicatesRemoved += parsedArchive.duplicateRecordsRemoved;
    parsedArchive.dailyPrecipMap.forEach((val, key) => {
      if (compareDateStrings(key, fieldToday) <= 0) {
        mergedDailyPrecip.set(key, val);
      }
    });
  }

  if (rawForecast) {
    const parsedForecast = parseOpenMeteoResponse(rawForecast, 'forecast', fieldTzMeta.timezone);
    // In archive mode, strictly exclude any future timestamps (> nowUtcSec or > fieldToday)
    // so future forecast data is NEVER presented as historical observations!
    const forecastFiltered =
      mode === 'archive'
        ? parsedForecast.hourly.filter(
            (h) =>
              h.timestampUtc <= nowUtcSec &&
              compareDateStrings(h.localDate, fieldToday) <= 0
          )
        : parsedForecast.hourly;

    parsedSeries.push(forecastFiltered);
    totalInvalidValues += parsedForecast.invalidValuesCount;
    totalDuplicatesRemoved += parsedForecast.duplicateRecordsRemoved;
    parsedForecast.dailyPrecipMap.forEach((val, key) => {
      if (mode === 'archive' && compareDateStrings(key, fieldToday) > 0) return;
      const existing = mergedDailyPrecip.get(key);
      // Historical dates keep archive daily precip if valid; otherwise use forecast
      const isHistorical = compareDateStrings(key, fieldToday) < 0;
      if (!isHistorical || existing === undefined || existing === null) {
        mergedDailyPrecip.set(key, val);
      }
    });
  }

  // --- Merge & deduplicate into unified UTC-sorted series ---
  const merged = mergeHourlySeries(parsedSeries, { fieldToday });
  totalDuplicatesRemoved += merged.duplicateRecordsRemoved;

  // Keep relevant window: [overallStart, overallEnd] plus next-day 00:00 temporarily for precip shift check
  const overallStart = contextStartDate ?? effectiveRequestedStart;
  const overallEnd = effectiveRequestedEnd;
  const nextAfterEnd = addCalendarDays(overallEnd, 1);

  const rawWindowedForCheck = merged.hourly.filter(
    (h) =>
      compareDateStrings(h.localDate, overallStart) >= 0 &&
      (compareDateStrings(h.localDate, overallEnd) <= 0 ||
        (h.localDate === nextAfterEnd && h.localHour === 0 && h.localMinute === 0))
  );

  // Run independent Leaf Wetness Duration (LWD) engine chronologically across full window
  // (including context period) so hysteresis and cross-midnight periods are continuous.
  const lwdResult = computeLeafWetness(
    rawWindowedForCheck,
    validatedLwdConfig,
    fieldTzMeta.timezone,
    options.sensorReadings
  );

  // Mark context period hours and trim to [overallStart, overallEnd]
  const windowedHourly: HourlyData[] = lwdResult.hourly
    .filter(
      (h) =>
        compareDateStrings(h.localDate, overallStart) >= 0 &&
        compareDateStrings(h.localDate, overallEnd) <= 0
    )
    .map((h) => ({
      ...h,
      isContextPeriod: compareDateStrings(h.localDate, effectiveRequestedStart) < 0,
    }));

  // Recompute wetPeriods strictly on the final [overallStart, overallEnd] series so truncation flags match
  const finalLwd = computeLeafWetness(
    windowedHourly,
    validatedLwdConfig,
    fieldTzMeta.timezone,
    options.sensorReadings
  );
  const finalHourly = finalLwd.hourly.map((h) => ({
    ...h,
    isContextPeriod: compareDateStrings(h.localDate, effectiveRequestedStart) < 0,
  }));

  // Detect missing hours in the windowed series
  const { missingHoursCount, missingRanges } = detectMissingHours(finalHourly);
  if (missingHoursCount > 0) {
    warnings.push({
      code: 'MISSING_HOURS',
      count: missingHoursCount,
      periodStart: utcSecondsToFieldLocal(
        Math.floor(Date.parse(missingRanges[0].startUtcIso) / 1000),
        fieldTzMeta.timezone
      ).localDate,
      periodEnd: utcSecondsToFieldLocal(
        Math.floor(Date.parse(missingRanges[missingRanges.length - 1].endUtcIso) / 1000),
        fieldTzMeta.timezone
      ).localDate,
    });
  }

  // Build daily aggregates (pass lwdResult.hourly so shifted-hour precip check can see next-day 00:00, then filter to overallEnd)
  const aggregated = buildDailyAggregates(lwdResult.hourly, {
    fieldTimeZone: fieldTzMeta.timezone,
    apiDailyPrecipMap: mergedDailyPrecip,
    requestedStartDate: effectiveRequestedStart,
    dailyLwdSummaries: finalLwd.dailySummaries,
  });

  const daily = aggregated.daily.filter(
    (d) =>
      compareDateStrings(d.localDate, overallStart) >= 0 &&
      compareDateStrings(d.localDate, overallEnd) <= 0
  );
  const rain = aggregated.rain.filter(
    (r) =>
      compareDateStrings(r.localDate, overallStart) >= 0 &&
      compareDateStrings(r.localDate, overallEnd) <= 0
  );
  warnings.push(...aggregated.warnings);

  const totalExpectedHours = daily.reduce((sum, d) => sum + d.expectedHours, 0);
  const totalObservedHours = daily.reduce((sum, d) => sum + d.observedHours, 0);
  const totalValidCoreHours = daily.reduce((sum, d) => sum + d.validCoreHours, 0);
  const completenessPercent =
    totalExpectedHours > 0
      ? Math.round(Math.min(100, (totalValidCoreHours / totalExpectedHours) * 100) * 10) / 10
      : 0;

  const insufficientDataDays = daily.filter(
    (d) =>
      d.isLwdIncomplete ||
      Object.values(d.modelDataStatus).some((s) => s === 'insufficient_data')
  );

  if (insufficientDataDays.length > 0) {
    warnings.push({
      code: 'INCOMPLETE_DATA',
      count: insufficientDataDays.length,
      periodStart: insufficientDataDays[0].localDate,
      periodEnd: insufficientDataDays[insufficientDataDays.length - 1].localDate,
    });
  }

  const contextPeriod =
    contextStartDate && compareDateStrings(contextStartDate, effectiveRequestedStart) < 0
      ? {
          startDate: contextStartDate,
          endDate: addCalendarDays(effectiveRequestedStart, -1),
        }
      : null;

  const meta: WeatherMetadata = {
    timezone: fieldTzMeta.timezone,
    timezoneAbbreviation: fieldTzMeta.timezoneAbbreviation,
    utcOffsetSeconds: fieldTzMeta.utcOffsetSeconds,
    latitude: lat,
    longitude: lon,
    sourcesUsed,
    fetchedAtUtc: new Date(nowMs).toISOString(),
    fieldToday,
    contextPeriod,
    requestedPeriod: {
      startDate: effectiveRequestedStart,
      endDate: effectiveRequestedEnd,
    },
    leafWetnessConfig: finalLwd.config,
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
      totalExpectedHours,
      totalObservedHours,
      totalValidCoreHours,
      completenessPercent,
      duplicateRecordsRemoved: totalDuplicatesRemoved,
      missingHoursCount,
      missingRanges,
      invalidValuesCount: totalInvalidValues,
      insufficientDataDaysCount: insufficientDataDays.length,
      precipitationMismatchDays: aggregated.precipitationMismatchDays.filter(
        (d) => compareDateStrings(d, overallEnd) <= 0
      ),
    },
    warnings,
  };

  return {
    daily,
    hourly: finalHourly,
    rain,
    wetPeriods: finalLwd.wetPeriods,
    meta,
  };
}

function getLocalDateKey(item: { date: Date; localDate?: string }): string {
  if (item.localDate) return item.localDate;
  const d = item.date;
  return `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dateToLocalKey(d: Date): string {
  return `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * "Conditional" model for Late Blight, based on favorable hours and rain intervals.
 * Preserves exact Stage-0 thresholds (COND_HOURS_TRIGGER = 3, RAIN_HIGH_THRESHOLD_MM = 12.7, 5/7 day intervals),
 * while operating on canonical field-local dates and guaranteeing no past dates are recommended in forecast mode.
 */
export function computeMultiSpraySchedule(
  dailyData: DailyData[],
  rainData: RainData[],
  plantingDate: Date | string,
  mode: 'forecast' | 'archive',
  lastApplicationDate?: Date | string,
  minRecommendedDateStr?: string
): Date[] {
  const COND_HOURS_TRIGGER = 3;
  const RAIN_HIGH_THRESHOLD_MM = 12.7;
  const hasCond = (day: DailyData) => (day.condHours || 0) >= COND_HOURS_TRIGGER;

  const plantingDateStr =
    typeof plantingDate === 'string' ? plantingDate : dateToLocalKey(plantingDate);
  const lastAppDateStr = lastApplicationDate
    ? typeof lastApplicationDate === 'string'
      ? lastApplicationDate
      : dateToLocalKey(lastApplicationDate)
    : undefined;

  // In forecast mode, never recommend sprays before the effective forecast start date (today or later in field TZ)
  const earliestAllowedDateStr =
    mode === 'forecast'
      ? minRecommendedDateStr && compareDateStrings(minRecommendedDateStr, plantingDateStr) > 0
        ? minRecommendedDateStr
        : plantingDateStr
      : addCalendarDays(plantingDateStr, 7);

  const sprays: string[] = [];
  let lastSprayForLoop: string | undefined;

  if (mode === 'forecast' && lastAppDateStr) {
    lastSprayForLoop = lastAppDateStr;
  } else {
    const firstSprayDay = dailyData.find(
      (day) => compareDateStrings(getLocalDateKey(day), earliestAllowedDateStr) >= 0 && hasCond(day)
    );

    if (firstSprayDay) {
      const firstKey = getLocalDateKey(firstSprayDay);
      sprays.push(firstKey);
      lastSprayForLoop = firstKey;
    }
  }

  if (!lastSprayForLoop) {
    return sprays.map((ds) => fieldLocalToLegacyDate(ds, 12, 0));
  }

  let currentLastSpray = lastSprayForLoop;

  while (true) {
    const fiveDaysLater = addCalendarDays(currentLastSpray, 5);
    const sevenDaysLater = addCalendarDays(currentLastSpray, 7);

    const hadHeavyRain = rainData.some((rainDay) => {
      const rKey = getLocalDateKey(rainDay);
      const rainMm = rainDay.precipitationSum ?? rainDay.rain;
      return (
        compareDateStrings(rKey, currentLastSpray) > 0 &&
        compareDateStrings(rKey, fiveDaysLater) <= 0 &&
        rainMm !== null &&
        rainMm >= RAIN_HIGH_THRESHOLD_MM
      );
    });

    const isFirstRunAfterUserInput = sprays.length === 0 && mode === 'forecast' && !!lastAppDateStr;
    const rawSearchStartDate = isFirstRunAfterUserInput
      ? sevenDaysLater
      : hadHeavyRain
        ? fiveDaysLater
        : sevenDaysLater;

    // Never schedule a recommended future treatment in the past in forecast mode
    const searchStartDate =
      mode === 'forecast' && compareDateStrings(rawSearchStartDate, earliestAllowedDateStr) < 0
        ? earliestAllowedDateStr
        : rawSearchStartDate;

    const nextCandidate = dailyData.find(
      (day) => compareDateStrings(getLocalDateKey(day), searchStartDate) >= 0 && hasCond(day)
    );

    if (nextCandidate) {
      const nextSprayKey = getLocalDateKey(nextCandidate);
      if (compareDateStrings(nextSprayKey, currentLastSpray) <= 0) break;

      sprays.push(nextSprayKey);
      currentLastSpray = nextSprayKey;
    } else {
      break;
    }
  }

  return sprays.map((ds) => fieldLocalToLegacyDate(ds, 12, 0));
}

/**
 * Extracts suitable spray hours strictly using the field's local date and hour.
 * Hours with missing (null) temperature, windspeed, or precipitation are never treated as suitable.
 */
export function extractSuitableSprayHours(hourlyData: HourlyData[]): Record<string, string[]> {
  const suitableHours: Record<string, string[]> = {};

  for (const hour of hourlyData) {
    const dateKey = hour.localDate
      ? formatCalendarDateDDMMYYYY(hour.localDate)
      : formatCalendarDateDDMMYYYY(dateToLocalKey(hour.date));

    if (!suitableHours[dateKey]) {
      suitableHours[dateKey] = [];
    }

    if (
      hour.temperature === null ||
      hour.windspeed === null ||
      hour.precipitation === null
    ) {
      continue;
    }

    const isGoodTemp = hour.temperature >= 10 && hour.temperature <= 28;
    const isLowWind = hour.windspeed <= 15; // km/h
    const noRain = hour.precipitation === 0;

    if (isGoodTemp && isLowWind && noRain) {
      const timeLabel = hour.localTimeLabel || `${String(hour.hour).padStart(2, '0')}:00`;
      suitableHours[dateKey].push(timeLabel);
    }
  }

  return suitableHours;
}