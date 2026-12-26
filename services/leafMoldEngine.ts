import type {
  CultivationContext,
  HeuristicRiskLevel,
  HourlyData,
  LeafMoldForecastResult,
} from '../types';
import { compareDateStrings } from './timezoneUtils';

/**
 * Tomato Leaf Mold (Passalora fulva, syn. Fulvia fulva / Cladosporium fulvum)
 * Heuristic Agrometeorological Indicator Engine.
 *
 * Scientific tier: `heuristic_model` (condition favorability indicators, NOT a validated mathematical infection model).
 * Evaluates:
 * - Hours with RH >= 85% (NOTE: 85% RH is an operational indicator, NOT an absolute biological infection boundary!)
 * - Hours with RH >= 85% AND air temperature in 20–25 °C
 * - Continuous duration of high-humidity (RH >= 85%) periods
 * - Rolling 24h, 48h, and 72h favorable-hour accumulations
 * - For greenhouse tomatoes, prioritizes actual indoor temperature & humidity sensor readings when available.
 */
export const LEAF_MOLD_SOURCES: readonly string[] = [
  'UC IPM Tomato Pest Management Guidelines (Leaf Mold / Passalora fulva)',
  'Ontario Crop IPM — Greenhouse & Field Tomatoes (Leaf Mold)',
  'University of Minnesota Extension — Tomato Leaf Mold',
];

export const DEFAULT_LEAF_MOLD_THRESHOLD_48H = 12;

function roundTo(value: number, decimals = 1): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export interface CalculateLeafMoldInput {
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
    };
  });
  return { records: mapped, usesIndoorSensorData: matched > 0 };
}

export function calculateLeafMoldForecast(
  params: CalculateLeafMoldInput
): LeafMoldForecastResult {
  const cultivationType = params.cultivationContext?.cultivationType ?? 'open_field';
  const warningThreshold48h = Math.max(
    1,
    Math.round(params.warningThreshold48h ?? DEFAULT_LEAF_MOLD_THRESHOLD_48H)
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
  let currentHighRhStreak = 0;
  let maxContinuousHighRhHours = 0;
  let latestContinuousHighRhHours = 0;

  interface EvalHour {
    ts: number;
    localDate: string;
    isForecast: boolean;
    isRh85: boolean;
    isFavorable: boolean; // RH >= 85% && 20 <= T <= 25 °C
  }

  const evaluated: EvalHour[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const h = sorted[i];
    if (i > 0 && h.timestampUtc - sorted[i - 1].timestampUtc > 3660) {
      currentHighRhStreak = 0;
    }

    const isForecast = forecastBoundary
      ? compareDateStrings(h.localDate, forecastBoundary) >= 0
      : false;

    const tempValid = h.temperature !== null && Number.isFinite(h.temperature);
    const rhValid = h.humidity !== null && Number.isFinite(h.humidity);

    if (!tempValid || !rhValid) {
      missingOrUnknownHours++;
      currentHighRhStreak = 0;
      evaluated.push({
        ts: h.timestampUtc,
        localDate: h.localDate,
        isForecast,
        isRh85: false,
        isFavorable: false,
      });
      continue;
    }

    validHours++;
    const t = h.temperature!;
    const rh = h.humidity!;
    const isRh85 = rh >= 85;
    const isFavorable = isRh85 && t >= 20 && t <= 25;

    if (isRh85) {
      currentHighRhStreak++;
      if (currentHighRhStreak > maxContinuousHighRhHours) {
        maxContinuousHighRhHours = currentHighRhStreak;
      }
      latestContinuousHighRhHours = currentHighRhStreak;
    } else {
      currentHighRhStreak = 0;
    }

    evaluated.push({
      ts: h.timestampUtc,
      localDate: h.localDate,
      isForecast,
      isRh85,
      isFavorable,
    });
  }

  const sumRolling = (
    endIdx: number,
    windowHours: number,
    field: 'isRh85' | 'isFavorable'
  ) => {
    if (endIdx < 0 || evaluated.length === 0) return 0;
    const endTs = evaluated[endIdx].ts;
    const minTs = endTs - (windowHours - 1) * 3600;
    let count = 0;
    for (let j = endIdx; j >= 0 && evaluated[j].ts >= minTs; j--) {
      if (evaluated[j][field]) count++;
    }
    return count;
  };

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

  const currentRh85Hours24h = sumRolling(currentIdx, 24, 'isRh85');
  const currentRh85Hours48h = sumRolling(currentIdx, 48, 'isRh85');
  const currentRh85Hours72h = sumRolling(currentIdx, 72, 'isRh85');

  const currentFavorable24h = sumRolling(currentIdx, 24, 'isFavorable');
  const currentFavorable48h = sumRolling(currentIdx, 48, 'isFavorable');
  const currentFavorable72h = sumRolling(currentIdx, 72, 'isFavorable');

  let projectedPeakFavorable24h = currentFavorable24h;
  let projectedPeakFavorable48h = currentFavorable48h;
  let projectedPeakFavorable72h = currentFavorable72h;

  for (let i = Math.max(0, currentIdx); i < evaluated.length; i++) {
    if (compareDateStrings(evaluated[i].localDate, params.requestedStartDate) < 0) continue;
    const f24 = sumRolling(i, 24, 'isFavorable');
    const f48 = sumRolling(i, 48, 'isFavorable');
    const f72 = sumRolling(i, 72, 'isFavorable');
    if (f24 > projectedPeakFavorable24h) projectedPeakFavorable24h = f24;
    if (f48 > projectedPeakFavorable48h) projectedPeakFavorable48h = f48;
    if (f72 > projectedPeakFavorable72h) projectedPeakFavorable72h = f72;
  }

  const classifyLevel = (fav48: number): HeuristicRiskLevel => {
    if (fav48 >= warningThreshold48h) return 'elevated';
    if (fav48 >= Math.round(warningThreshold48h * 0.5)) return 'moderate';
    return 'low';
  };

  const currentLevel = classifyLevel(currentFavorable48h);
  const projectedLevel = classifyLevel(projectedPeakFavorable48h);

  const trend: LeafMoldForecastResult['trend'] =
    projectedPeakFavorable48h > currentFavorable48h + 1
      ? 'increasing'
      : projectedPeakFavorable48h < currentFavorable48h - 1
        ? 'decreasing'
        : 'stable';

  const reasonCodes: string[] = [];
  if (projectedPeakFavorable48h >= warningThreshold48h) {
    reasonCodes.push('LEAFMOLD_REASON_HIGH_RH_20_25');
  }
  if (maxContinuousHighRhHours >= 10) {
    reasonCodes.push('LEAFMOLD_REASON_PROLONGED_RH85');
  }
  if (cultivationType === 'greenhouse') {
    reasonCodes.push(
      usesIndoorSensorData
        ? 'LEAFMOLD_REASON_INDOOR_SENSORS_USED'
        : 'LEAFMOLD_REASON_GREENHOUSE_RISK'
    );
  }
  if (reasonCodes.length === 0) {
    reasonCodes.push('LEAFMOLD_REASON_LOW_FAVORABILITY');
  }

  const warnings: string[] = ['LEAFMOLD_RH85_NOT_ABSOLUTE_BOUNDARY'];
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
    modelId: 'leaf_mold_heuristic',
    scientificTier: 'heuristic_model',
    cultivationType,
    usesIndoorSensorData,
    warningThreshold48h,
    currentRh85Hours24h,
    currentRh85Hours48h,
    currentRh85Hours72h,
    currentFavorable24h,
    currentFavorable48h,
    currentFavorable72h,
    projectedPeakFavorable24h,
    projectedPeakFavorable48h,
    projectedPeakFavorable72h,
    maxContinuousHighRhHours,
    latestContinuousHighRhHours,
    currentLevel,
    projectedLevel,
    trend,
    reasonCodes,
    scientificSources: [...LEAF_MOLD_SOURCES],
    qualitySummary: {
      dataCompletenessPercent,
      missingOrUnknownHours,
      hasIncompleteData: missingOrUnknownHours > 0 || totalCount === 0,
      warnings,
    },
  };
}
