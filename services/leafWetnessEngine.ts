import type {
  DailyLeafWetnessSummary,
  HourlyData,
  LeafWetnessConfig,
  LeafWetnessMeasurementSource,
  LeafWetnessMethod,
  LeafWetnessReason,
  LeafWetnessSensorReading,
  LeafWetnessState,
  WetPeriod,
} from '../types';
import { compareDateStrings, getExpectedHoursInLocalDay } from './timezoneUtils';
import { WeatherApiError } from './weatherQuality';

export const DEFAULT_LEAF_WETNESS_CONFIG: Readonly<LeafWetnessConfig> = {
  method: 'rh90',
  rhThreshold: 90,
  dpdWetThreshold: 1.8,
  dpdDryThreshold: 2.2,
  allowExplicitDpdFallbackToRh90: false,
};

/**
 * Scientific provenance descriptor for each implemented LWD method.
 */
export const LEAF_WETNESS_METHOD_INFO: Record<
  LeafWetnessMethod,
  {
    experimental: boolean;
    requiresRealSensor: boolean;
    descriptionKey: string;
  }
> = {
  rh90: {
    experimental: false,
    requiresRealSensor: false,
    descriptionKey: 'lwdMethodRh90Desc',
  },
  dpd_rain: {
    experimental: true,
    requiresRealSensor: false,
    descriptionKey: 'lwdMethodDpdRainDesc',
  },
  sensor: {
    experimental: false,
    requiresRealSensor: true,
    descriptionKey: 'lwdMethodSensorDesc',
  },
};

export interface LeafWetnessComputationResult {
  config: LeafWetnessConfig;
  hourly: HourlyData[];
  wetPeriods: WetPeriod[];
  dailySummaries: Record<string, DailyLeafWetnessSummary>;
  sensorSourceAvailable: boolean;
}

export interface LeafWetnessMethodComparison {
  rh90: LeafWetnessComputationResult;
  dpdRain: LeafWetnessComputationResult;
  hourlyAgreementPercent: number;
  comparableHoursCount: number;
  dailyComparison: {
    localDate: string;
    rh90WetHours: number;
    rh90MeanWetTemp: number | null;
    dpdWetHours: number;
    dpdMeanWetTemp: number | null;
    wetHoursDelta: number; // dpdWetHours - rh90WetHours
    rh90UnknownHours: number;
    dpdUnknownHours: number;
    rh90PlusHours: number; // hours where RH >= 90% (distinct meteorological metric)
  }[];
}

function roundTo(val: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

/**
 * Normalizes and validates a LeafWetnessConfig.
 * Enforces dpdWetThreshold < dpdDryThreshold and valid RH / DPD bounds.
 */
export function normalizeAndValidateLeafWetnessConfig(
  partial?: Partial<LeafWetnessConfig>
): LeafWetnessConfig {
  const config: LeafWetnessConfig = {
    method: partial?.method ?? DEFAULT_LEAF_WETNESS_CONFIG.method,
    rhThreshold: partial?.rhThreshold ?? DEFAULT_LEAF_WETNESS_CONFIG.rhThreshold,
    dpdWetThreshold: partial?.dpdWetThreshold ?? DEFAULT_LEAF_WETNESS_CONFIG.dpdWetThreshold,
    dpdDryThreshold: partial?.dpdDryThreshold ?? DEFAULT_LEAF_WETNESS_CONFIG.dpdDryThreshold,
    allowExplicitDpdFallbackToRh90:
      partial?.allowExplicitDpdFallbackToRh90 ??
      DEFAULT_LEAF_WETNESS_CONFIG.allowExplicitDpdFallbackToRh90,
  };

  if (!Number.isFinite(config.rhThreshold) || config.rhThreshold <= 0 || config.rhThreshold > 100) {
    throw new WeatherApiError(
      'errorInvalidRhThreshold',
      'Relative humidity threshold must be between 1% and 100%.'
    );
  }

  if (
    !Number.isFinite(config.dpdWetThreshold) ||
    !Number.isFinite(config.dpdDryThreshold) ||
    config.dpdWetThreshold < 0 ||
    config.dpdDryThreshold < 0
  ) {
    throw new WeatherApiError(
      'errorInvalidDpdThresholds',
      'DPD thresholds must be non-negative numbers.'
    );
  }

  if (config.dpdWetThreshold >= config.dpdDryThreshold) {
    throw new WeatherApiError(
      'errorInvalidDpdThresholds',
      'DPD wetness onset threshold must be strictly lower than drying threshold.'
    );
  }

  return config;
}

/**
 * Returns liquid rainfall in mm for the hourly interval.
 * Uses Open-Meteo's explicit `rain` variable when present (liquid precipitation),
 * falling back to `precipitation` only when `rain` is unavailable (null).
 * Distinguishes 0 mm (confirmed dry) from null (missing data).
 */
export function getLiquidRainMm(hour: Pick<HourlyData, 'rain' | 'precipitation'>): number | null {
  if (hour.rain !== null && hour.rain !== undefined && Number.isFinite(hour.rain)) {
    return hour.rain;
  }
  if (
    hour.precipitation !== null &&
    hour.precipitation !== undefined &&
    Number.isFinite(hour.precipitation)
  ) {
    return hour.precipitation;
  }
  return null;
}

/**
 * Computes Dew Point Depression: DPD = temperature - dewPoint (°C).
 * Returns null if either air temperature or API dew point is missing.
 */
export function calculateDewPointDepression(
  temperature: number | null,
  dewPoint: number | null
): number | null {
  if (
    temperature === null ||
    dewPoint === null ||
    !Number.isFinite(temperature) ||
    !Number.isFinite(dewPoint)
  ) {
    return null;
  }
  return roundTo(temperature - dewPoint, 3);
}

interface SingleHourEvaluation {
  state: LeafWetnessState;
  reason: LeafWetnessReason;
  effectiveMethod: LeafWetnessMethod;
  measurementSource: LeafWetnessMeasurementSource;
  extraIssue?: string;
}

function evaluateRh90Hour(
  hour: HourlyData,
  liquidRainMm: number | null,
  rhThreshold: number
): SingleHourEvaluation {
  if (liquidRainMm !== null && liquidRainMm > 0) {
    return {
      state: 'wet',
      reason: 'rain',
      effectiveMethod: 'rh90',
      measurementSource: 'estimated_weather_model',
    };
  }

  if (hour.humidity !== null && hour.humidity >= rhThreshold) {
    // High humidity is explicitly tagged as 'high_humidity', NOT confirmed dew.
    return {
      state: 'wet',
      reason: 'high_humidity',
      effectiveMethod: 'rh90',
      measurementSource: 'estimated_weather_model',
    };
  }

  // To confirm dry, we need both confirmed absence of rain and valid RH below threshold
  if (liquidRainMm === 0 && hour.humidity !== null) {
    return {
      state: 'dry',
      reason: 'dry',
      effectiveMethod: 'rh90',
      measurementSource: 'estimated_weather_model',
    };
  }

  return {
    state: 'unknown',
    reason: 'unknown',
    effectiveMethod: 'rh90',
    measurementSource: 'estimated_weather_model',
  };
}

/**
 * Evaluates a single hour using Method B — DPD + Rain (experimental adaptation of
 * published Dew Point Depression model with rainfall override and hysteresis).
 */
function evaluateDpdRainHour(
  hour: HourlyData,
  liquidRainMm: number | null,
  dpd: number | null,
  previousState: LeafWetnessState,
  config: LeafWetnessConfig
): SingleHourEvaluation {
  // 1. Confirmed liquid rain always wets the canopy regardless of DPD
  if (liquidRainMm !== null && liquidRainMm > 0) {
    return {
      state: 'wet',
      reason: 'rain',
      effectiveMethod: 'dpd_rain',
      measurementSource: 'estimated_weather_model',
    };
  }

  // 2. If actual API dew point or temperature is missing, NEVER silently replace with RH90
  if (dpd === null) {
    if (config.allowExplicitDpdFallbackToRh90) {
      const fallback = evaluateRh90Hour(hour, liquidRainMm, config.rhThreshold);
      return {
        ...fallback,
        extraIssue: 'dpd_explicit_fallback_rh90',
      };
    }
    return {
      state: 'unknown',
      reason: 'unknown',
      effectiveMethod: 'dpd_rain',
      measurementSource: 'estimated_weather_model',
    };
  }

  // 3. Dew condensation onset: DPD <= onset threshold (default 1.8 °C)
  if (dpd <= config.dpdWetThreshold) {
    return {
      state: 'wet',
      reason: 'probable_dew',
      effectiveMethod: 'dpd_rain',
      measurementSource: 'estimated_weather_model',
    };
  }

  // 4. Drying condition: DPD >= dry threshold (default 2.2 °C) and confirmed no rain
  if (dpd >= config.dpdDryThreshold) {
    if (liquidRainMm === 0) {
      return {
        state: 'dry',
        reason: 'dry',
        effectiveMethod: 'dpd_rain',
        measurementSource: 'estimated_weather_model',
      };
    }
    // Rain status unknown -> cannot confirm leaf is dry
    return {
      state: 'unknown',
      reason: 'unknown',
      effectiveMethod: 'dpd_rain',
      measurementSource: 'estimated_weather_model',
    };
  }

  // 5. Hysteresis zone: dpdWetThreshold < DPD < dpdDryThreshold
  if (previousState === 'wet') {
    return {
      state: 'wet',
      reason: 'retained_wetness',
      effectiveMethod: 'dpd_rain',
      measurementSource: 'estimated_weather_model',
    };
  }

  if (previousState === 'dry') {
    if (liquidRainMm === 0) {
      return {
        state: 'dry',
        reason: 'dry',
        effectiveMethod: 'dpd_rain',
        measurementSource: 'estimated_weather_model',
      };
    }
    return {
      state: 'unknown',
      reason: 'unknown',
      effectiveMethod: 'dpd_rain',
      measurementSource: 'estimated_weather_model',
    };
  }

  // Previous state is unknown -> keep unknown until unambiguous conditions appear
  return {
    state: 'unknown',
    reason: 'unknown',
    effectiveMethod: 'dpd_rain',
    measurementSource: 'estimated_weather_model',
  };
}

/**
 * Evaluates a single hour using Method C — physical leaf wetness sensor measurements.
 * Never fabricates simulated readings when real measurements are absent.
 */
function evaluateSensorHour(
  hour: HourlyData,
  liquidRainMm: number | null,
  sensorReadings?: Record<number, LeafWetnessSensorReading>
): SingleHourEvaluation {
  const reading = sensorReadings?.[hour.timestampUtc];
  if (!reading || typeof reading.isWet !== 'boolean') {
    return {
      state: 'unknown',
      reason: 'unknown',
      effectiveMethod: 'sensor',
      measurementSource: 'confirmed_sensor_measurement',
    };
  }

  if (reading.isWet) {
    return {
      state: 'wet',
      reason: liquidRainMm !== null && liquidRainMm > 0 ? 'rain' : 'probable_dew',
      effectiveMethod: 'sensor',
      measurementSource: 'confirmed_sensor_measurement',
    };
  }

  return {
    state: 'dry',
    reason: 'dry',
    effectiveMethod: 'sensor',
    measurementSource: 'confirmed_sensor_measurement',
  };
}

/**
 * Computes Leaf Wetness Duration (LWD) across the full chronological hourly series.
 *
 * - Processes hours strictly in chronological UTC order without resetting state at midnight.
 * - Treats timestamp gaps (> 3600s) and unknown hours as continuity breaks (never bridges gaps).
 * - Builds complete cross-midnight continuous WetPeriods with start/end truncation flags.
 * - Aggregates per-local-day LWD summaries with DST-aware completeness percentages.
 */
export function computeLeafWetness(
  inputHourly: HourlyData[],
  configInput?: Partial<LeafWetnessConfig>,
  fieldTimeZone = 'UTC',
  sensorReadings?: Record<number, LeafWetnessSensorReading>
): LeafWetnessComputationResult {
  const config = normalizeAndValidateLeafWetnessConfig(configInput);
  const sensorSourceAvailable =
    !!sensorReadings && Object.keys(sensorReadings).length > 0;

  // Ensure strict chronological sorting by UTC timestamp without mutating caller's array
  const sorted = [...inputHourly].sort((a, b) => a.timestampUtc - b.timestampUtc);
  const enriched: HourlyData[] = [];

  interface ActivePeriodBuilder {
    id: string;
    hours: HourlyData[];
    isTruncatedStart: boolean;
  }

  const finishedBuilders: { builder: ActivePeriodBuilder; isTruncatedEnd: boolean }[] = [];
  let activePeriod: ActivePeriodBuilder | null = null;
  let periodCounter = 0;

  let prevTimestampUtc: number | null = null;
  let prevState: LeafWetnessState = 'unknown';

  const closeActivePeriod = (isTruncatedEnd: boolean) => {
    if (!activePeriod) return;
    finishedBuilders.push({ builder: activePeriod, isTruncatedEnd });
    activePeriod = null;
  };

  for (let i = 0; i < sorted.length; i++) {
    const rawHour = sorted[i];
    const hasTimeGapBefore =
      prevTimestampUtc !== null && rawHour.timestampUtc - prevTimestampUtc > 3600;

    // A missing-hour gap breaks continuity: previous state becomes unknown and any open period ends
    if (hasTimeGapBefore) {
      closeActivePeriod(true);
      prevState = 'unknown';
    }

    const liquidRainMm = getLiquidRainMm(rawHour);
    const dpd = calculateDewPointDepression(rawHour.temperature, rawHour.dewPoint);

    let evaluation: SingleHourEvaluation;
    if (config.method === 'dpd_rain') {
      evaluation = evaluateDpdRainHour(rawHour, liquidRainMm, dpd, prevState, config);
    } else if (config.method === 'sensor') {
      evaluation = evaluateSensorHour(rawHour, liquidRainMm, sensorReadings);
    } else {
      evaluation = evaluateRh90Hour(rawHour, liquidRainMm, config.rhThreshold);
    }

    let wetPeriodId: string | null = null;
    let consecutiveWetHours = 0;

    if (evaluation.state === 'wet') {
      if (!activePeriod) {
        periodCounter++;
        const isTruncatedStart = i === 0 || hasTimeGapBefore || prevState === 'unknown';
        activePeriod = {
          id: `wp-${periodCounter}`,
          hours: [],
          isTruncatedStart,
        };
      }
      wetPeriodId = activePeriod.id;
      consecutiveWetHours = activePeriod.hours.length + 1;
    } else {
      // 'dry' closes cleanly (not truncated); 'unknown' closes with boundary uncertainty (truncated)
      if (activePeriod) {
        closeActivePeriod(evaluation.state === 'unknown');
      }
    }

    const updatedIssues = evaluation.extraIssue
      ? [...(rawHour.qualityIssues ?? []), evaluation.extraIssue]
      : [...(rawHour.qualityIssues ?? [])];

    const record: HourlyData = {
      ...rawHour,
      dataQuality: rawHour.dataQuality ?? rawHour.quality,
      qualityIssues: updatedIssues,
      leafWetnessState: evaluation.state,
      leafWetnessReason: evaluation.reason,
      wetnessMethod: evaluation.effectiveMethod,
      dewPointDepression: dpd,
      consecutiveWetHours,
      wetPeriodId,
      measurementSource: evaluation.measurementSource,
    };

    if (activePeriod && evaluation.state === 'wet') {
      activePeriod.hours.push(record);
    }

    enriched.push(record);
    prevTimestampUtc = rawHour.timestampUtc;
    prevState = evaluation.state;
  }

  // Any wet period still active at the end of the received time series is truncated at the end
  if (activePeriod) {
    closeActivePeriod(true);
  }

  // Finalize WetPeriod summaries
  const wetPeriods: WetPeriod[] = finishedBuilders.map(({ builder, isTruncatedEnd }) => {
    const hrs = builder.hours;
    const first = hrs[0];
    const last = hrs[hrs.length - 1];

    let tempSum = 0;
    let tempCount = 0;
    let minTemp: number | null = null;
    let maxTemp: number | null = null;
    let precipSum = 0;
    let precipCount = 0;
    let completeHours = 0;
    const reasonSet = new Set<LeafWetnessReason>();

    for (const h of hrs) {
      reasonSet.add(h.leafWetnessReason);
      if (h.temperature !== null) {
        tempSum += h.temperature;
        tempCount++;
        if (minTemp === null || h.temperature < minTemp) minTemp = h.temperature;
        if (maxTemp === null || h.temperature > maxTemp) maxTemp = h.temperature;
      }
      const r = getLiquidRainMm(h);
      if (r !== null) {
        precipSum += r;
        precipCount++;
      }
      if (h.temperature !== null && r !== null && h.dataQuality !== 'invalid') {
        completeHours++;
      }
    }

    return {
      id: builder.id,
      startTimestampUtc: first.timestampUtc,
      endTimestampUtc: last.timestampUtc,
      startUtcIso: first.timestampUtcIso,
      endUtcIso: last.timestampUtcIso,
      startLocalDate: first.localDate,
      startLocalTime: first.localTimeLabel,
      endLocalDate: last.localDate,
      endLocalTime: last.localTimeLabel,
      durationHours: hrs.length,
      meanTemperature: tempCount > 0 ? roundTo(tempSum / tempCount, 2) : null,
      minTemperature: minTemp !== null ? roundTo(minTemp, 2) : null,
      maxTemperature: maxTemp !== null ? roundTo(maxTemp, 2) : null,
      precipitationSum: precipCount > 0 ? roundTo(precipSum, 2) : null,
      dataCompleteness: hrs.length > 0 ? roundTo((completeHours / hrs.length) * 100, 1) : 0,
      isTruncatedStart: builder.isTruncatedStart,
      isTruncatedEnd,
      crossesMidnight: first.localDate !== last.localDate,
      reasons: Array.from(reasonSet),
      method: first.wetnessMethod,
      measurementSource: first.measurementSource,
    };
  });

  // Compute daily LWD summaries grouped strictly by field local calendar date
  const byLocalDate = new Map<string, HourlyData[]>();
  for (const h of enriched) {
    let bucket = byLocalDate.get(h.localDate);
    if (!bucket) {
      bucket = [];
      byLocalDate.set(h.localDate, bucket);
    }
    bucket.push(h);
  }

  const dailySummaries: Record<string, DailyLeafWetnessSummary> = {};
  const sortedDates = Array.from(byLocalDate.keys()).sort(compareDateStrings);

  for (const localDate of sortedDates) {
    const dayHours = byLocalDate.get(localDate)!;
    const expectedHours = getExpectedHoursInLocalDay(localDate, fieldTimeZone);
    const missingHours = Math.max(0, expectedHours - dayHours.length);

    let totalWetHours = 0;
    let maxConsecutiveWetHours = 0;
    let currentDayStreak = 0;
    let prevDayTs: number | null = null;

    let wetTempSum = 0;
    let wetTempCount = 0;
    let minWetTemp: number | null = null;
    let maxWetTemp: number | null = null;

    let rainWetHours = 0;
    let estimatedDewHours = 0;
    let highHumidityWetHours = 0;
    let unknownObservedHours = 0;
    let knownValidHours = 0;
    let wetHoursMissingTemp = 0;
    const touchedPeriods = new Set<string>();

    for (const h of dayHours) {
      const gapInsideDay = prevDayTs !== null && h.timestampUtc - prevDayTs > 3600;
      if (gapInsideDay) {
        currentDayStreak = 0;
      }

      if (h.leafWetnessState === 'wet') {
        totalWetHours++;
        currentDayStreak++;
        if (currentDayStreak > maxConsecutiveWetHours) {
          maxConsecutiveWetHours = currentDayStreak;
        }
        if (h.wetPeriodId) touchedPeriods.add(h.wetPeriodId);

        if (h.leafWetnessReason === 'rain') {
          rainWetHours++;
        } else if (
          h.leafWetnessReason === 'probable_dew' ||
          h.leafWetnessReason === 'retained_wetness'
        ) {
          estimatedDewHours++;
        } else if (h.leafWetnessReason === 'high_humidity') {
          highHumidityWetHours++;
        }

        if (h.temperature !== null) {
          wetTempSum += h.temperature;
          wetTempCount++;
          if (minWetTemp === null || h.temperature < minWetTemp) minWetTemp = h.temperature;
          if (maxWetTemp === null || h.temperature > maxWetTemp) maxWetTemp = h.temperature;
          knownValidHours++;
        } else {
          wetHoursMissingTemp++;
        }
      } else if (h.leafWetnessState === 'dry') {
        currentDayStreak = 0;
        knownValidHours++;
      } else {
        currentDayStreak = 0;
        unknownObservedHours++;
      }

      prevDayTs = h.timestampUtc;
    }

    const unknownWetnessHours = unknownObservedHours + missingHours;
    const dataCompleteness = roundTo(
      Math.min(100, (knownValidHours / Math.max(1, expectedHours)) * 100),
      1
    );
    const isLwdIncomplete = unknownWetnessHours > 0 || wetHoursMissingTemp > 0;

    dailySummaries[localDate] = {
      localDate,
      totalWetHours,
      maxConsecutiveWetHours,
      meanWetTemperature: wetTempCount > 0 ? roundTo(wetTempSum / wetTempCount, 2) : null,
      minWetTemperature: minWetTemp !== null ? roundTo(minWetTemp, 2) : null,
      maxWetTemperature: maxWetTemp !== null ? roundTo(maxWetTemp, 2) : null,
      wetPeriodsCount: touchedPeriods.size,
      rainWetHours,
      estimatedDewHours,
      highHumidityWetHours,
      unknownWetnessHours,
      dataCompleteness,
      isLwdIncomplete,
    };
  }

  return {
    config,
    hourly: enriched,
    wetPeriods,
    dailySummaries,
    sensorSourceAvailable,
  };
}

/**
 * Compares RH90 and DPD + Rain leaf wetness models side-by-side on the exact same hourly series.
 */
export function compareLeafWetnessMethods(
  hourly: HourlyData[],
  fieldTimeZone = 'UTC',
  rh90Overrides?: Partial<LeafWetnessConfig>,
  dpdOverrides?: Partial<LeafWetnessConfig>
): LeafWetnessMethodComparison {
  const rh90 = computeLeafWetness(
    hourly,
    { ...DEFAULT_LEAF_WETNESS_CONFIG, ...rh90Overrides, method: 'rh90' },
    fieldTimeZone
  );
  const dpdRain = computeLeafWetness(
    hourly,
    { ...DEFAULT_LEAF_WETNESS_CONFIG, ...dpdOverrides, method: 'dpd_rain' },
    fieldTimeZone
  );

  let comparableHoursCount = 0;
  let agreeingHours = 0;
  const rh90PlusByDate = new Map<string, number>();

  for (let i = 0; i < rh90.hourly.length; i++) {
    const a = rh90.hourly[i];
    const b = dpdRain.hourly[i];
    if (a.humidity !== null && a.humidity >= 90) {
      rh90PlusByDate.set(a.localDate, (rh90PlusByDate.get(a.localDate) ?? 0) + 1);
    }
    if (a.leafWetnessState !== 'unknown' && b.leafWetnessState !== 'unknown') {
      comparableHoursCount++;
      if (a.leafWetnessState === b.leafWetnessState) {
        agreeingHours++;
      }
    }
  }

  const hourlyAgreementPercent =
    comparableHoursCount > 0 ? roundTo((agreeingHours / comparableHoursCount) * 100, 1) : 0;

  const allDates = Array.from(
    new Set([...Object.keys(rh90.dailySummaries), ...Object.keys(dpdRain.dailySummaries)])
  ).sort(compareDateStrings);

  const dailyComparison = allDates.map((localDate) => {
    const r = rh90.dailySummaries[localDate];
    const d = dpdRain.dailySummaries[localDate];
    const rh90WetHours = r?.totalWetHours ?? 0;
    const dpdWetHours = d?.totalWetHours ?? 0;

    return {
      localDate,
      rh90WetHours,
      rh90MeanWetTemp: r?.meanWetTemperature ?? null,
      dpdWetHours,
      dpdMeanWetTemp: d?.meanWetTemperature ?? null,
      wetHoursDelta: dpdWetHours - rh90WetHours,
      rh90UnknownHours: r?.unknownWetnessHours ?? 0,
      dpdUnknownHours: d?.unknownWetnessHours ?? 0,
      rh90PlusHours: rh90PlusByDate.get(localDate) ?? 0,
    };
  });

  return {
    rh90,
    dpdRain,
    hourlyAgreementPercent,
    comparableHoursCount,
    dailyComparison,
  };
}
