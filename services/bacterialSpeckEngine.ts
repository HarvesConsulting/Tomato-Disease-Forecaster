import type {
  BacterialSpeckForecastResult,
  CultivationContext,
  HeuristicRiskLevel,
  HourlyData,
} from '../types';
import { compareDateStrings } from './timezoneUtils';

/**
 * Bacterial Speck of Tomato (Pseudomonas syringae pv. tomato) — Heuristic Agrometeorological Indicator Engine.
 *
 * Scientific tier: `heuristic_model` (condition favorability indicators, NOT a validated infection threshold model).
 * Strictly does NOT use the Marcuzzo (2009) formula developed for Xanthomonas spp.
 *
 * Biology & references (UC IPM; Ontario Crop IPM; University of Minnesota Extension):
 * - Cool, wet weather favors development: favorable 13–25 °C, optimal 18–24 °C.
 * - Free leaf moisture, prolonged continuous wet periods, rain splash, and overhead irrigation
 *   drive bacterial dispersal and stomatal entry.
 */
export const BACTERIAL_SPECK_SOURCES: readonly string[] = [
  'UC IPM Tomato Pest Management Guidelines (Bacterial Speck)',
  'Ontario Crop IPM — Tomatoes (Bacterial Speck)',
  'University of Minnesota Extension — Tomato Diseases',
];

export const DEFAULT_BACTERIAL_SPECK_THRESHOLD_48H = 12;

function roundTo(value: number, decimals = 1): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export interface CalculateBacterialSpeckInput {
  hourly: HourlyData[];
  requestedStartDate: string;
  requestedEndDate: string;
  mode: 'forecast' | 'archive';
  cultivationContext?: Partial<CultivationContext>;
  warningThreshold48h?: number;
}

function resolveHourlyWithIndoorSensor(
  hourly: HourlyData[],
  ctx?: Partial<CultivationContext>
): { records: HourlyData[]; usesIndoorSensorData: boolean } {
  const sensors = ctx?.greenhouseSensorReadings;
  if (ctx?.cultivationType !== 'greenhouse' || !sensors || Object.keys(sensors).length === 0) {
    return { records: hourly, usesIndoorSensorData: false };
  }
  let matched = 0;
  const mapped = hourly.map((h) => {
    const s = sensors[h.timestampUtc];
    if (!s) return h;
    matched++;
    return {
      ...h,
      temperature: s.temperatureC !== null ? s.temperatureC : h.temperature,
      humidity: s.relativeHumidity !== null ? s.relativeHumidity : h.humidity,
      leafWetnessState: s.leafWetnessState ?? h.leafWetnessState,
    };
  });
  return { records: mapped, usesIndoorSensorData: matched > 0 };
}

export function calculateBacterialSpeckForecast(
  params: CalculateBacterialSpeckInput
): BacterialSpeckForecastResult {
  const cultivationType = params.cultivationContext?.cultivationType ?? 'open_field';
  const overheadIrrigation = Boolean(params.cultivationContext?.overheadIrrigation);
  const warningThreshold48h = Math.max(
    1,
    Math.round(params.warningThreshold48h ?? DEFAULT_BACTERIAL_SPECK_THRESHOLD_48H)
  );

  const { records, usesIndoorSensorData } = resolveHourlyWithIndoorSensor(
    params.hourly,
    params.cultivationContext
  );

  const sorted = [...records]
    .filter((h) => compareDateStrings(h.localDate, params.requestedEndDate) <= 0)
    .sort((a, b) => a.timestampUtc - b.timestampUtc);

  const forecastBoundary =
    params.mode === 'forecast' ? params.requestedStartDate : undefined;

  let missingOrUnknownHours = 0;
  let validHours = 0;

  interface EvaluatedHour {
    ts: number;
    localDate: string;
    isForecast: boolean;
    isFavorable: boolean; // 13–25°C + wet or rain/splash
    isOptimal: boolean;   // 18–24°C + wet or rain/splash
    isRainSplash: boolean;
    isWet: boolean;
    isUnknown: boolean;
  }

  const evaluated: EvaluatedHour[] = [];
  let currentWetStreak = 0;
  let maxContinuousWetHours = 0;
  let latestContinuousWetHours = 0;

  for (let i = 0; i < sorted.length; i++) {
    const h = sorted[i];
    const hasGapBefore = i > 0 && h.timestampUtc - sorted[i - 1].timestampUtc > 3660;
    if (hasGapBefore) {
      currentWetStreak = 0;
    }

    const isForecast = forecastBoundary
      ? compareDateStrings(h.localDate, forecastBoundary) >= 0
      : false;

    const tempValid = h.temperature !== null && Number.isFinite(h.temperature);
    const wetKnown = h.leafWetnessState === 'wet' || h.leafWetnessState === 'dry';
    const rainVal = h.rain ?? h.precipitation;
    const isRainSplash = rainVal !== null && Number.isFinite(rainVal) && rainVal > 0;

    if (!tempValid || !wetKnown) {
      missingOrUnknownHours++;
      currentWetStreak = 0;
      evaluated.push({
        ts: h.timestampUtc,
        localDate: h.localDate,
        isForecast,
        isFavorable: false,
        isOptimal: false,
        isRainSplash,
        isWet: false,
        isUnknown: true,
      });
      continue;
    }

    validHours++;
    const t = h.temperature!;
    const isWet = h.leafWetnessState === 'wet' || isRainSplash;

    if (isWet) {
      currentWetStreak++;
      if (currentWetStreak > maxContinuousWetHours) {
        maxContinuousWetHours = currentWetStreak;
      }
      latestContinuousWetHours = currentWetStreak;
    } else {
      currentWetStreak = 0;
    }

    const inFavorableTemp = t >= 13 && t <= 25;
    const inOptimalTemp = t >= 18 && t <= 24;
    const isFavorable = inFavorableTemp && isWet;
    const isOptimal = inOptimalTemp && isWet;

    evaluated.push({
      ts: h.timestampUtc,
      localDate: h.localDate,
      isForecast,
      isFavorable,
      isOptimal,
      isRainSplash: isRainSplash && inFavorableTemp,
      isWet,
      isUnknown: false,
    });
  }

  const sumRolling = (endIdx: number, windowHours: number, field: 'isFavorable' | 'isOptimal' | 'isRainSplash') => {
    if (endIdx < 0 || evaluated.length === 0) return 0;
    const endTs = evaluated[endIdx].ts;
    const minTs = endTs - (windowHours - 1) * 3600;
    let count = 0;
    for (let j = endIdx; j >= 0 && evaluated[j].ts >= minTs; j--) {
      if (evaluated[j][field]) count++;
    }
    return count;
  };

  // Current anchor: last observed hour prior to forecastBoundary (or last overall hour in archive mode)
  let currentIdx = -1;
  for (let i = evaluated.length - 1; i >= 0; i--) {
    if (!evaluated[i].isForecast) {
      currentIdx = i;
      break;
    }
  }
  if (currentIdx === -1 && evaluated.length > 0) {
    currentIdx = Math.min(evaluated.length - 1, 23);
  }

  const currentFavorable24h = sumRolling(currentIdx, 24, 'isFavorable');
  const currentFavorable48h = sumRolling(currentIdx, 48, 'isFavorable');
  const currentFavorable72h = sumRolling(currentIdx, 72, 'isFavorable');

  let projectedPeakFavorable24h = currentFavorable24h;
  let projectedPeakFavorable48h = currentFavorable48h;
  let projectedPeakFavorable72h = currentFavorable72h;
  let optimalHours48h = sumRolling(currentIdx, 48, 'isOptimal');
  let rainSplashHours72h = sumRolling(currentIdx, 72, 'isRainSplash');

  for (let i = Math.max(0, currentIdx); i < evaluated.length; i++) {
    if (compareDateStrings(evaluated[i].localDate, params.requestedStartDate) < 0) continue;
    const f24 = sumRolling(i, 24, 'isFavorable');
    const f48 = sumRolling(i, 48, 'isFavorable');
    const f72 = sumRolling(i, 72, 'isFavorable');
    const opt48 = sumRolling(i, 48, 'isOptimal');
    const splash72 = sumRolling(i, 72, 'isRainSplash');
    if (f24 > projectedPeakFavorable24h) projectedPeakFavorable24h = f24;
    if (f48 > projectedPeakFavorable48h) projectedPeakFavorable48h = f48;
    if (f72 > projectedPeakFavorable72h) projectedPeakFavorable72h = f72;
    if (opt48 > optimalHours48h) optimalHours48h = opt48;
    if (splash72 > rainSplashHours72h) rainSplashHours72h = splash72;
  }

  const classifyLevel = (fav48: number, hasSplash: boolean): HeuristicRiskLevel => {
    const effectiveThreshold = overheadIrrigation ? Math.max(4, Math.round(warningThreshold48h * 0.75)) : warningThreshold48h;
    if (fav48 >= effectiveThreshold || (fav48 >= Math.round(effectiveThreshold * 0.75) && (hasSplash || overheadIrrigation))) {
      return 'elevated';
    }
    if (fav48 >= Math.round(effectiveThreshold * 0.45) || overheadIrrigation) {
      return 'moderate';
    }
    return 'low';
  };

  const currentLevel = classifyLevel(currentFavorable48h, sumRolling(currentIdx, 72, 'isRainSplash') > 0);
  const projectedLevel = classifyLevel(projectedPeakFavorable48h, rainSplashHours72h > 0);

  const trend: BacterialSpeckForecastResult['trend'] =
    projectedPeakFavorable48h > currentFavorable48h + 1
      ? 'increasing'
      : projectedPeakFavorable48h < currentFavorable48h - 1
        ? 'decreasing'
        : 'stable';

  const reasonCodes: string[] = [];
  if (projectedPeakFavorable48h >= warningThreshold48h) {
    reasonCodes.push('BSPECK_REASON_COOL_WET_WINDOW');
  }
  if (optimalHours48h > 0) {
    reasonCodes.push('BSPECK_REASON_OPTIMAL_18_24');
  }
  if (rainSplashHours72h > 0) {
    reasonCodes.push('BSPECK_REASON_RAIN_SPLASH');
  }
  if (overheadIrrigation) {
    reasonCodes.push('BSPECK_REASON_OVERHEAD_IRRIGATION');
  }
  if (maxContinuousWetHours >= 8) {
    reasonCodes.push('BSPECK_REASON_LONG_WET_PERIOD');
  }
  if (reasonCodes.length === 0) {
    reasonCodes.push('BSPECK_REASON_LOW_FAVORABILITY');
  }

  const warnings: string[] = [];
  if (missingOrUnknownHours > 0) {
    warnings.push('INCOMPLETE_HOURLY_WEATHER');
  }
  if (cultivationType === 'greenhouse' && !usesIndoorSensorData) {
    warnings.push('GREENHOUSE_OUTDOOR_WEATHER_LIMITATION');
  }

  const totalCount = validHours + missingOrUnknownHours;
  const dataCompletenessPercent =
    totalCount > 0 ? roundTo((validHours / totalCount) * 100, 1) : 0;

  return {
    modelId: 'bacterial_speck_heuristic',
    scientificTier: 'heuristic_model',
    cultivationType,
    usesIndoorSensorData,
    overheadIrrigation,
    warningThreshold48h,
    currentFavorable24h,
    currentFavorable48h,
    currentFavorable72h,
    projectedPeakFavorable24h,
    projectedPeakFavorable48h,
    projectedPeakFavorable72h,
    optimalHours48h,
    rainSplashHours72h,
    maxContinuousWetHours,
    latestContinuousWetHours,
    currentLevel,
    projectedLevel,
    trend,
    reasonCodes,
    scientificSources: [...BACTERIAL_SPECK_SOURCES],
    qualitySummary: {
      dataCompletenessPercent,
      missingOrUnknownHours,
      hasIncompleteData: missingOrUnknownHours > 0 || totalCount === 0,
      warnings,
    },
  };
}
