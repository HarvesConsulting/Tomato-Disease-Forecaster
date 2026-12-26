import type {
  BacterialSpotConfig,
  BacterialSpotDailyPoint,
  BacterialSpotForecastResult,
  BacterialSpotThresholdPreset,
  CultivationContext,
  DailyData,
} from '../types';
import {
  addCalendarDays,
  compareDateStrings,
  isValidDateString,
} from './timezoneUtils';
import { WeatherApiError } from './weatherQuality';

/**
 * Bacterial Spot of Tomato (Xanthomonas spp.) — Marcuzzo, Fernandes & Becker (2009)
 * Field-validated mathematical severity estimation (SE) model.
 *
 * Scientific references:
 * - Marcuzzo, L. L., Fernandes, J. M. C., & Becker, W. F. (2009).
 *   DOI: 10.1590/S0100-54052009000300013
 * - Validation of a forecast system for tomato bacterial spot (2015).
 *   DOI: 10.1590/0100-5405/1918
 */
export const BACTERIAL_SPOT_THRESHOLD_PRESETS: readonly BacterialSpotThresholdPreset[] = [
  0.05,
  0.1,
  0.15,
  0.25,
] as const;

export const DEFAULT_BACTERIAL_SPOT_CONFIG: Readonly<BacterialSpotConfig> = {
  threshold: 0.15, // Default experimental starting threshold
  vegetationStartDate: undefined,
  lastConfirmedApplicationDate: undefined,
};

export const BACTERIAL_SPOT_SOURCES: readonly string[] = [
  'Marcuzzo, Fernandes & Becker (2009), DOI: 10.1590/S0100-54052009000300013',
  'Validation of a forecast system for tomato bacterial spot (2015), DOI: 10.1590/0100-5405/1918',
  'UC IPM Tomato Pest Management Guidelines',
];

// Model mathematical domain and experimental calibration bounds
const MODEL_MIN_TEMP_C = 8;
const MODEL_MAX_TEMP_C = 32;
const EXP_MIN_TEMP_C = 15;
const EXP_MAX_TEMP_C = 30;
const EXP_MIN_WET_HOURS = 6;
const EXP_MAX_WET_HOURS = 48;

function roundTo(value: number, decimals = 6): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function normalizeAndValidateBacterialSpotConfig(
  partial?: Partial<BacterialSpotConfig>
): BacterialSpotConfig {
  const rawThreshold = partial?.threshold ?? DEFAULT_BACTERIAL_SPOT_CONFIG.threshold;
  const threshold: BacterialSpotThresholdPreset = (
    BACTERIAL_SPOT_THRESHOLD_PRESETS as readonly number[]
  ).includes(Number(rawThreshold))
    ? (Number(rawThreshold) as BacterialSpotThresholdPreset)
    : DEFAULT_BACTERIAL_SPOT_CONFIG.threshold;

  const vegetationStartDate =
    partial?.vegetationStartDate && partial.vegetationStartDate.trim() !== ''
      ? partial.vegetationStartDate.trim()
      : undefined;
  if (vegetationStartDate && !isValidDateString(vegetationStartDate)) {
    throw new WeatherApiError(
      'errorInvalidDates',
      `Invalid bacterial spot vegetationStartDate: ${vegetationStartDate}`
    );
  }

  const lastConfirmedApplicationDate =
    partial?.lastConfirmedApplicationDate && partial.lastConfirmedApplicationDate.trim() !== ''
      ? partial.lastConfirmedApplicationDate.trim()
      : undefined;
  if (lastConfirmedApplicationDate && !isValidDateString(lastConfirmedApplicationDate)) {
    throw new WeatherApiError(
      'errorInvalidDates',
      `Invalid bacterial spot lastConfirmedApplicationDate: ${lastConfirmedApplicationDate}`
    );
  }

  return {
    threshold,
    vegetationStartDate,
    lastConfirmedApplicationDate,
  };
}

export interface DailyMarcuzzoSEResult {
  se: number | null;
  outsideModelRange: boolean;
  isExtrapolated: boolean;
  status: 'ok' | 'outside_model_range' | 'incomplete';
}

/**
 * Computes daily Severity Estimate (SE) for Xanthomonas spp. using Marcuzzo, Fernandes & Becker (2009):
 *
 *   SE = 0.0001538 * (T - 8)^2.4855647 * (32 - T)^0.7091962 * (0.64289 / (1 + 21.26122 * exp(-0.12435 * H)))
 *
 * Rules enforced:
 * - Missing/non-finite T or H or incomplete day -> se = null, status = 'incomplete' (NEVER replaced with 0 or NaN).
 * - T <= 8 °C or T >= 32 °C -> se = 0, outsideModelRange = true, status = 'outside_model_range'.
 * - H <= 0 -> se = 0 (no free leaf wetness).
 * - Experimental bounds: T in [15, 30] °C and H in [6, 48] h. Valid calculations outside these bounds
 *   are flagged `isExtrapolated = true`.
 * - Never returns NaN or negative values.
 * - SE is an estimated disease favorability/severity index, NOT infection probability or measured % severity.
 */
export function calculateDailyMarcuzzoSE(
  meanTempC: number | null,
  leafWetnessHours: number | null,
  options?: { isIncomplete?: boolean }
): DailyMarcuzzoSEResult {
  if (
    options?.isIncomplete ||
    meanTempC === null ||
    leafWetnessHours === null ||
    !Number.isFinite(meanTempC) ||
    !Number.isFinite(leafWetnessHours) ||
    leafWetnessHours < 0
  ) {
    return {
      se: null,
      outsideModelRange: false,
      isExtrapolated: false,
      status: 'incomplete',
    };
  }

  if (meanTempC <= MODEL_MIN_TEMP_C || meanTempC >= MODEL_MAX_TEMP_C) {
    return {
      se: 0,
      outsideModelRange: true,
      isExtrapolated: false,
      status: 'outside_model_range',
    };
  }

  if (leafWetnessHours === 0) {
    return {
      se: 0,
      outsideModelRange: false,
      isExtrapolated: false,
      status: 'ok',
    };
  }

  const rawSE =
    0.0001538 *
    Math.pow(meanTempC - 8, 2.4855647) *
    Math.pow(32 - meanTempC, 0.7091962) *
    (0.64289 / (1 + 21.26122 * Math.exp(-0.12435 * leafWetnessHours)));

  if (!Number.isFinite(rawSE) || rawSE < 0) {
    return {
      se: 0,
      outsideModelRange: false,
      isExtrapolated: true,
      status: 'ok',
    };
  }

  const isExtrapolated =
    meanTempC < EXP_MIN_TEMP_C ||
    meanTempC > EXP_MAX_TEMP_C ||
    leafWetnessHours < EXP_MIN_WET_HOURS ||
    leafWetnessHours > EXP_MAX_WET_HOURS;

  return {
    se: roundTo(rawSE, 6),
    outsideModelRange: false,
    isExtrapolated,
    status: 'ok',
  };
}

export interface CalculateBacterialSpotInput {
  daily: DailyData[];
  requestedStartDate: string;
  requestedEndDate: string;
  mode: 'forecast' | 'archive';
  config?: Partial<BacterialSpotConfig>;
  cultivationContext?: Partial<CultivationContext>;
  /**
   * Optional confirmed EXECUTED application dates targeting Xanthomonas campestris from the unified journal.
   * Planned sprays MUST NEVER be passed here.
   */
  executedApplicationDates?: string[];
}

/**
 * Full end-to-end Bacterial Spot (Xanthomonas spp.) Marcuzzo (2009) forecast engine.
 *
 * Enforces:
 * - Uses daily mean temperature (`avgTemp`) and daily Leaf Wetness Duration (`totalWetHours`) from Leaf Wetness Engine.
 * - Accumulates SE from `vegetationStartDate` or resets current cycle ONLY after confirmed executed bactericide
 *   applications (explicitly flagged as experimental post-application cycle reset; new cycle starts next day).
 * - NEVER resets cycle SE simply upon reaching the threshold without a confirmed application.
 * - Preserves `seasonAccumulatedSE` separately without resetting during the season.
 */
export function calculateBacterialSpotForecast(
  params: CalculateBacterialSpotInput
): BacterialSpotForecastResult {
  const baseConfig = normalizeAndValidateBacterialSpotConfig(params.config);
  const executedDates = Array.from(
    new Set(
      [
        ...(params.executedApplicationDates ?? []),
        ...(baseConfig.lastConfirmedApplicationDate
          ? [baseConfig.lastConfirmedApplicationDate]
          : []),
      ].filter(
        (d): d is string =>
          Boolean(d) &&
          isValidDateString(d) &&
          compareDateStrings(d, params.requestedEndDate) <= 0
      )
    )
  ).sort(compareDateStrings);

  const effectiveLastConfirmedDate =
    executedDates.length > 0 ? executedDates[executedDates.length - 1] : undefined;

  const config: BacterialSpotConfig = {
    ...baseConfig,
    ...(effectiveLastConfirmedDate
      ? { lastConfirmedApplicationDate: effectiveLastConfirmedDate }
      : {}),
  };

  const executedDatesSet = new Set<string>(executedDates);
  const isExperimentalCycleReset = executedDates.length > 0;

  const cultivationType = params.cultivationContext?.cultivationType ?? 'open_field';
  const usesIndoorSensorData =
    cultivationType === 'greenhouse' &&
    Boolean(
      params.cultivationContext?.greenhouseSensorReadings &&
        Object.keys(params.cultivationContext.greenhouseSensorReadings).length > 0
    );

  const forecastBoundary =
    params.mode === 'forecast' ? params.requestedStartDate : undefined;

  const sortedDaily = [...params.daily]
    .filter((d) => isValidDateString(d.localDate))
    .sort((a, b) => compareDateStrings(a.localDate, b.localDate));

  const effectiveStartDate =
    config.vegetationStartDate ??
    (effectiveLastConfirmedDate ? effectiveLastConfirmedDate : params.requestedStartDate);

  const cycleStartDate = effectiveLastConfirmedDate
    ? addCalendarDays(effectiveLastConfirmedDate, 1)
    : effectiveStartDate;

  const seriesStart = [
    effectiveStartDate,
    ...executedDates,
    params.requestedStartDate,
  ]
    .filter((d): d is string => Boolean(d))
    .sort(compareDateStrings)[0];

  const relevantDaily = sortedDaily.filter(
    (d) =>
      compareDateStrings(d.localDate, seriesStart) >= 0 &&
      compareDateStrings(d.localDate, params.requestedEndDate) <= 0
  );

  let cycleSE = 0;
  let seasonSE = 0;
  let incompleteDaysCount = 0;
  let extrapolatedDaysCount = 0;
  let outsideModelRangeDaysCount = 0;
  let completenessSum = 0;

  const dailySeries: BacterialSpotDailyPoint[] = [];

  for (const d of relevantDaily) {
    const isForecast = forecastBoundary
      ? compareDateStrings(d.localDate, forecastBoundary) >= 0
      : false;
    const isConfirmedAppDay = executedDatesSet.has(d.localDate);

    const wetHours = Number.isFinite(d.totalWetHours) ? d.totalWetHours : null;
    const isDayIncomplete =
      d.isLwdIncomplete ||
      d.avgTemp === null ||
      wetHours === null ||
      d.completenessPercent < 80;

    const evalRes = calculateDailyMarcuzzoSE(d.avgTemp, wetHours, {
      isIncomplete: isDayIncomplete,
    });

    if (evalRes.status === 'incomplete') incompleteDaysCount++;
    if (evalRes.isExtrapolated) extrapolatedDaysCount++;
    if (evalRes.outsideModelRange) outsideModelRangeDaysCount++;
    completenessSum += d.completenessPercent ?? 0;

    const knownSE = evalRes.se ?? 0;

    if (compareDateStrings(d.localDate, effectiveStartDate) >= 0) {
      seasonSE = roundTo(seasonSE + knownSE, 6);
    }

    if (isConfirmedAppDay) {
      // Experimental post-application cycle reset: resets ONLY active cycle, NEVER seasonSE
      cycleSE = 0;
    } else if (
      compareDateStrings(d.localDate, effectiveStartDate) >= 0 ||
      compareDateStrings(d.localDate, cycleStartDate) >= 0
    ) {
      cycleSE = roundTo(cycleSE + knownSE, 6);
    }

    dailySeries.push({
      localDate: d.localDate,
      isForecast,
      meanTempC: d.avgTemp,
      leafWetnessHours: wetHours,
      dailySE: evalRes.se,
      cycleAccumulatedSE: cycleSE,
      seasonAccumulatedSE: seasonSE,
      isExtrapolated: evalRes.isExtrapolated,
      outsideModelRange: evalRes.outsideModelRange,
      isConfirmedApplicationDay: isConfirmedAppDay,
      status: evalRes.status,
    });
  }

  const historicalDays = forecastBoundary
    ? dailySeries.filter((d) => compareDateStrings(d.localDate, forecastBoundary) < 0)
    : dailySeries;
  const forecastDays = forecastBoundary
    ? dailySeries.filter((d) => compareDateStrings(d.localDate, forecastBoundary) >= 0)
    : [];

  const lastHistorical = historicalDays[historicalDays.length - 1] ?? null;
  const lastOverall = dailySeries[dailySeries.length - 1] ?? null;

  const historicalCycleSE = lastHistorical ? lastHistorical.cycleAccumulatedSE : 0;
  const forecastAddedSE = roundTo(
    forecastDays.reduce((sum, d) => {
      if (d.isConfirmedApplicationDay) return sum;
      if (compareDateStrings(d.localDate, cycleStartDate) < 0) return sum;
      return sum + (d.dailySE ?? 0);
    }, 0),
    6
  );
  const projectedCycleSE = lastOverall ? lastOverall.cycleAccumulatedSE : historicalCycleSE;
  const seasonAccumulatedSE = lastOverall ? lastOverall.seasonAccumulatedSE : 0;

  const firstCross = dailySeries.find(
    (d) =>
      compareDateStrings(d.localDate, cycleStartDate) >= 0 &&
      d.cycleAccumulatedSE >= config.threshold
  );

  const thresholdReached = Boolean(firstCross);
  const thresholdCrossingDate = firstCross?.localDate ?? null;
  const thresholdCrossingIsForecast = firstCross ? firstCross.isForecast : false;
  const thresholdAlreadyReachedBeforeForecast = Boolean(
    firstCross && forecastBoundary && compareDateStrings(firstCross.localDate, forecastBoundary) < 0
  );

  const displaySeries = dailySeries.filter(
    (d) =>
      compareDateStrings(d.localDate, params.requestedStartDate) >= 0 &&
      compareDateStrings(d.localDate, params.requestedEndDate) <= 0
  );

  const earliestDate = sortedDaily[0]?.localDate ?? null;
  const historyStartsAfterAnchor = Boolean(
    earliestDate && compareDateStrings(earliestDate, cycleStartDate) > 0
  );

  const warnings: string[] = [];
  if (!config.vegetationStartDate && !config.lastConfirmedApplicationDate) {
    warnings.push('BSPOT_ANCHOR_MISSING');
  }
  if (historyStartsAfterAnchor) {
    warnings.push('BSPOT_INCOMPLETE_HISTORY');
  }
  if (incompleteDaysCount > 0) {
    warnings.push('BSPOT_INCOMPLETE_DAYS');
  }
  if (extrapolatedDaysCount > 0) {
    warnings.push('BSPOT_EXTRAPOLATED_DAYS');
  }
  if (outsideModelRangeDaysCount > 0) {
    warnings.push('BSPOT_OUTSIDE_TEMP_RANGE');
  }
  if (cultivationType === 'greenhouse' && !usesIndoorSensorData) {
    warnings.push('GREENHOUSE_OUTDOOR_WEATHER_LIMITATION');
  }

  const reasonCodes: string[] = [];
  if (thresholdReached) {
    reasonCodes.push('BSPOT_REASON_THRESHOLD_REACHED');
  } else if (projectedCycleSE >= config.threshold * 0.7) {
    reasonCodes.push('BSPOT_REASON_APPROACHING_THRESHOLD');
  } else {
    reasonCodes.push('BSPOT_REASON_BELOW_THRESHOLD');
  }
  if (forecastAddedSE > 0.01) {
    reasonCodes.push('BSPOT_REASON_WET_WARM_FORECAST');
  }
  if (config.lastConfirmedApplicationDate) {
    reasonCodes.push('BSPOT_REASON_CYCLE_AFTER_APPLICATION');
  }

  const dataCompletenessPercent =
    relevantDaily.length > 0 ? roundTo(completenessSum / relevantDaily.length, 1) : 0;

  return {
    modelId: 'bacterial_spot_marcuzzo_2009',
    scientificTier: 'validated_model',
    config,
    cultivationType,
    usesIndoorSensorData,
    activeThreshold: config.threshold,
    effectiveStartDate,
    cycleStartDate,
    isExperimentalCycleReset,
    executedApplicationDatesUsed: executedDates,
    historicalCycleSE,
    forecastAddedSE,
    projectedCycleSE,
    seasonAccumulatedSE,
    thresholdReached,
    thresholdAlreadyReachedBeforeForecast,
    thresholdCrossingDate,
    thresholdCrossingIsForecast,
    trend: forecastAddedSE > 0.005 ? 'increasing' : 'stable',
    dailySeries,
    displaySeries,
    reasonCodes,
    scientificSources: [...BACTERIAL_SPOT_SOURCES],
    qualitySummary: {
      dataCompletenessPercent,
      incompleteDaysCount,
      extrapolatedDaysCount,
      outsideModelRangeDaysCount,
      hasIncompleteHistory:
        historyStartsAfterAnchor ||
        incompleteDaysCount > 0 ||
        (!config.vegetationStartDate && !config.lastConfirmedApplicationDate),
      warnings,
    },
  };
}
