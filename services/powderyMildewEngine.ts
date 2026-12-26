import type {
  CultivationContext,
  HeuristicRiskLevel,
  HourlyData,
  PowderyMildewForecastResult,
} from '../types';
import { compareDateStrings } from './timezoneUtils';

/**
 * Powdery Mildew of Tomato (Leveillula taurica) — Agrometeorological Indicator Engine.
 *
 * Scientific tier: `heuristic_model` (agrometeorological indicators only until a field-validated model is adopted).
 * CRITICAL biological rule:
 * - Does NOT require leaf wetness! Free water is unnecessary (and heavy rain can suppress conidia);
 *   warm temperatures (15–30 °C, optimal 20–28 °C) with moderate relative humidity (40–85%, optimal 50–75%)
 *   and mature canopy stages (flowering / fruiting) favor Leveillula taurica.
 */
export const POWDERY_MILDEW_SOURCES: readonly string[] = [
  'UC IPM Tomato Pest Management Guidelines (Powdery Mildew / Leveillula taurica)',
  'Ontario Crop IPM — Tomatoes (Powdery Mildew)',
  'University of Minnesota Extension — Tomato Diseases',
];

export const DEFAULT_POWDERY_MILDEW_THRESHOLD_48H = 16;

function roundTo(value: number, decimals = 1): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export interface CalculatePowderyMildewInput {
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

export function calculatePowderyMildewForecast(
  params: CalculatePowderyMildewInput
): PowderyMildewForecastResult {
  const cultivationType = params.cultivationContext?.cultivationType ?? 'open_field';
  const cropStage = params.cultivationContext?.cropStage ?? 'vegetative';
  const warningThreshold48h = Math.max(
    1,
    Math.round(params.warningThreshold48h ?? DEFAULT_POWDERY_MILDEW_THRESHOLD_48H)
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
  let currentStreak = 0;
  let maxContinuousFavorableHours = 0;

  let tempSumWindow = 0;
  let rhSumWindow = 0;
  let windowCount = 0;

  interface EvalHour {
    ts: number;
    localDate: string;
    isForecast: boolean;
    isFavorable: boolean; // 15–30°C & RH 40–85% (NO leaf wetness required!)
    isOptimal: boolean;   // 20–28°C & RH 50–75%
  }

  const evaluated: EvalHour[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const h = sorted[i];
    if (i > 0 && h.timestampUtc - sorted[i - 1].timestampUtc > 3660) {
      currentStreak = 0;
    }

    const isForecast = forecastBoundary
      ? compareDateStrings(h.localDate, forecastBoundary) >= 0
      : false;

    const tempValid = h.temperature !== null && Number.isFinite(h.temperature);
    const rhValid = h.humidity !== null && Number.isFinite(h.humidity);

    if (!tempValid || !rhValid) {
      missingOrUnknownHours++;
      currentStreak = 0;
      evaluated.push({
        ts: h.timestampUtc,
        localDate: h.localDate,
        isForecast,
        isFavorable: false,
        isOptimal: false,
      });
      continue;
    }

    validHours++;
    const t = h.temperature!;
    const rh = h.humidity!;

    if (compareDateStrings(h.localDate, params.requestedStartDate) >= 0) {
      tempSumWindow += t;
      rhSumWindow += rh;
      windowCount++;
    }

    // Explicitly independent of leaf wetness: warm air + moderate RH favors Leveillula taurica
    const isFavorable = t >= 15 && t <= 30 && rh >= 40 && rh <= 85;
    const isOptimal = t >= 20 && t <= 28 && rh >= 50 && rh <= 75;

    if (isFavorable) {
      currentStreak++;
      if (currentStreak > maxContinuousFavorableHours) {
        maxContinuousFavorableHours = currentStreak;
      }
    } else {
      currentStreak = 0;
    }

    evaluated.push({
      ts: h.timestampUtc,
      localDate: h.localDate,
      isForecast,
      isFavorable,
      isOptimal,
    });
  }

  const sumRolling = (
    endIdx: number,
    windowHours: number,
    field: 'isFavorable' | 'isOptimal'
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

  const currentFavorable24h = sumRolling(currentIdx, 24, 'isFavorable');
  const currentFavorable48h = sumRolling(currentIdx, 48, 'isFavorable');
  const currentFavorable72h = sumRolling(currentIdx, 72, 'isFavorable');

  let projectedPeakFavorable24h = currentFavorable24h;
  let projectedPeakFavorable48h = currentFavorable48h;
  let projectedPeakFavorable72h = currentFavorable72h;
  let optimalWarmModerateRhHours48h = sumRolling(currentIdx, 48, 'isOptimal');

  for (let i = Math.max(0, currentIdx); i < evaluated.length; i++) {
    if (compareDateStrings(evaluated[i].localDate, params.requestedStartDate) < 0) continue;
    const f24 = sumRolling(i, 24, 'isFavorable');
    const f48 = sumRolling(i, 48, 'isFavorable');
    const f72 = sumRolling(i, 72, 'isFavorable');
    const opt48 = sumRolling(i, 48, 'isOptimal');
    if (f24 > projectedPeakFavorable24h) projectedPeakFavorable24h = f24;
    if (f48 > projectedPeakFavorable48h) projectedPeakFavorable48h = f48;
    if (f72 > projectedPeakFavorable72h) projectedPeakFavorable72h = f72;
    if (opt48 > optimalWarmModerateRhHours48h) optimalWarmModerateRhHours48h = opt48;
  }

  const matureCanopy = cropStage === 'flowering' || cropStage === 'fruiting';

  const classifyLevel = (fav48: number): HeuristicRiskLevel => {
    const adjusted = matureCanopy
      ? Math.max(6, Math.round(warningThreshold48h * 0.85))
      : warningThreshold48h;
    if (fav48 >= adjusted) return 'elevated';
    if (fav48 >= Math.round(adjusted * 0.5)) return 'moderate';
    return 'low';
  };

  const currentLevel = classifyLevel(currentFavorable48h);
  const projectedLevel = classifyLevel(projectedPeakFavorable48h);

  const trend: PowderyMildewForecastResult['trend'] =
    projectedPeakFavorable48h > currentFavorable48h + 2
      ? 'increasing'
      : projectedPeakFavorable48h < currentFavorable48h - 2
        ? 'decreasing'
        : 'stable';

  const reasonCodes: string[] = [];
  if (projectedPeakFavorable48h >= warningThreshold48h) {
    reasonCodes.push('PMILDEW_REASON_WARM_MODERATE_RH');
  }
  if (optimalWarmModerateRhHours48h >= 8) {
    reasonCodes.push('PMILDEW_REASON_OPTIMAL_20_28');
  }
  if (matureCanopy) {
    reasonCodes.push('PMILDEW_REASON_MATURE_STAGE');
  }
  if (reasonCodes.length === 0) {
    reasonCodes.push('PMILDEW_REASON_LOW_FAVORABILITY');
  }

  const warnings: string[] = ['PMILDEW_INDICATORS_ONLY_NO_WETNESS_REQUIRED'];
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
    modelId: 'powdery_mildew_indicators',
    scientificTier: 'heuristic_model',
    cultivationType,
    usesIndoorSensorData,
    cropStage,
    warningThreshold48h,
    currentFavorable24h,
    currentFavorable48h,
    currentFavorable72h,
    projectedPeakFavorable24h,
    projectedPeakFavorable48h,
    projectedPeakFavorable72h,
    optimalWarmModerateRhHours48h,
    maxContinuousFavorableHours,
    meanWindowTempC: windowCount > 0 ? roundTo(tempSumWindow / windowCount, 1) : null,
    meanWindowRh: windowCount > 0 ? roundTo(rhSumWindow / windowCount, 1) : null,
    currentLevel,
    projectedLevel,
    trend,
    reasonCodes,
    scientificSources: [...POWDERY_MILDEW_SOURCES],
    qualitySummary: {
      dataCompletenessPercent,
      missingOrUnknownHours,
      hasIncompleteData: missingOrUnknownHours > 0 || totalCount === 0,
      warnings,
    },
  };
}
