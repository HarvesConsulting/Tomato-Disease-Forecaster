import type {
  BotrytisForecastResult,
  CultivationContext,
  HeuristicRiskLevel,
  HourlyData,
} from '../types';
import { compareDateStrings } from './timezoneUtils';

/**
 * Gray Mold of Tomato (Botrytis cinerea) — Heuristic Agrometeorological Indicator Engine.
 *
 * Scientific tier: `heuristic_model` (condition favorability indicators, NOT a validated mathematical infection model).
 * Evaluates:
 * - Wetness hours at 18–24 °C accumulated over rolling 24h and 48h windows
 * - Continuous wetness duration, condensation (DPD <= 1.8 °C / dew), high RH
 * - Flowering stage (senescing blossoms), damaged plant tissues, and cultivation type (open field vs greenhouse)
 */
export const BOTRYTIS_SOURCES: readonly string[] = [
  'UC IPM Tomato Pest Management Guidelines (Gray Mold / Botrytis cinerea)',
  'Ontario Crop IPM — Tomatoes (Botrytis Gray Mold)',
  'University of Minnesota Extension — Tomato Diseases',
];

export const DEFAULT_BOTRYTIS_THRESHOLD_48H = 10;

function roundTo(value: number, decimals = 1): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export interface CalculateBotrytisInput {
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

export function calculateBotrytisForecast(
  params: CalculateBotrytisInput
): BotrytisForecastResult {
  const cultivationType = params.cultivationContext?.cultivationType ?? 'open_field';
  const cropStage = params.cultivationContext?.cropStage ?? 'vegetative';
  const damagedTissuesPresent = Boolean(params.cultivationContext?.damagedTissuesPresent);
  const warningThreshold48h = Math.max(
    1,
    Math.round(params.warningThreshold48h ?? DEFAULT_BOTRYTIS_THRESHOLD_48H)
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
  let currentWetStreak = 0;
  let maxContinuousWetHours = 0;
  let latestContinuousWetHours = 0;

  interface EvalHour {
    ts: number;
    localDate: string;
    isForecast: boolean;
    isWet18to24: boolean;
    isCondensation: boolean;
    isHighRh: boolean;
  }

  const evaluated: EvalHour[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const h = sorted[i];
    if (i > 0 && h.timestampUtc - sorted[i - 1].timestampUtc > 3660) {
      currentWetStreak = 0;
    }

    const isForecast = forecastBoundary
      ? compareDateStrings(h.localDate, forecastBoundary) >= 0
      : false;

    const tempValid = h.temperature !== null && Number.isFinite(h.temperature);
    const rhValid = h.humidity !== null && Number.isFinite(h.humidity);
    const wetKnown = h.leafWetnessState === 'wet' || h.leafWetnessState === 'dry';

    if (!tempValid || (!wetKnown && !rhValid)) {
      missingOrUnknownHours++;
      currentWetStreak = 0;
      evaluated.push({
        ts: h.timestampUtc,
        localDate: h.localDate,
        isForecast,
        isWet18to24: false,
        isCondensation: false,
        isHighRh: false,
      });
      continue;
    }

    validHours++;
    const t = h.temperature!;
    const isHighRh = rhValid && h.humidity! >= 85;
    const isCondensation =
      h.leafWetnessReason === 'probable_dew' ||
      (h.dewPointDepression !== null &&
        Number.isFinite(h.dewPointDepression) &&
        h.dewPointDepression <= 1.8);
    const isWet = h.leafWetnessState === 'wet' || isCondensation;

    if (isWet) {
      currentWetStreak++;
      if (currentWetStreak > maxContinuousWetHours) {
        maxContinuousWetHours = currentWetStreak;
      }
      latestContinuousWetHours = currentWetStreak;
    } else {
      currentWetStreak = 0;
    }

    const isWet18to24 = t >= 18 && t <= 24 && isWet;

    evaluated.push({
      ts: h.timestampUtc,
      localDate: h.localDate,
      isForecast,
      isWet18to24,
      isCondensation,
      isHighRh,
    });
  }

  const sumRolling = (
    endIdx: number,
    windowHours: number,
    field: 'isWet18to24' | 'isCondensation' | 'isHighRh'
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

  const currentWet18to24_24h = sumRolling(currentIdx, 24, 'isWet18to24');
  const currentWet18to24_48h = sumRolling(currentIdx, 48, 'isWet18to24');

  let projectedPeakWet18to24_24h = currentWet18to24_24h;
  let projectedPeakWet18to24_48h = currentWet18to24_48h;
  let condensationHours48h = sumRolling(currentIdx, 48, 'isCondensation');
  let highRhHours48h = sumRolling(currentIdx, 48, 'isHighRh');

  for (let i = Math.max(0, currentIdx); i < evaluated.length; i++) {
    if (compareDateStrings(evaluated[i].localDate, params.requestedStartDate) < 0) continue;
    const w24 = sumRolling(i, 24, 'isWet18to24');
    const w48 = sumRolling(i, 48, 'isWet18to24');
    const c48 = sumRolling(i, 48, 'isCondensation');
    const rh48 = sumRolling(i, 48, 'isHighRh');
    if (w24 > projectedPeakWet18to24_24h) projectedPeakWet18to24_24h = w24;
    if (w48 > projectedPeakWet18to24_48h) projectedPeakWet18to24_48h = w48;
    if (c48 > condensationHours48h) condensationHours48h = c48;
    if (rh48 > highRhHours48h) highRhHours48h = rh48;
  }

  const hostVulnerability = cropStage === 'flowering' || damagedTissuesPresent;

  const classifyLevel = (wet48: number): HeuristicRiskLevel => {
    const adjustedThreshold = hostVulnerability
      ? Math.max(4, Math.round(warningThreshold48h * 0.75))
      : warningThreshold48h;
    if (wet48 >= adjustedThreshold) return 'elevated';
    if (wet48 >= Math.round(adjustedThreshold * 0.5) || (hostVulnerability && wet48 >= 3)) {
      return 'moderate';
    }
    return 'low';
  };

  const currentLevel = classifyLevel(currentWet18to24_48h);
  const projectedLevel = classifyLevel(projectedPeakWet18to24_48h);

  const trend: BotrytisForecastResult['trend'] =
    projectedPeakWet18to24_48h > currentWet18to24_48h + 1
      ? 'increasing'
      : projectedPeakWet18to24_48h < currentWet18to24_48h - 1
        ? 'decreasing'
        : 'stable';

  const reasonCodes: string[] = [];
  if (projectedPeakWet18to24_48h >= warningThreshold48h) {
    reasonCodes.push('BOTRYTIS_REASON_WET_18_24');
  }
  if (condensationHours48h >= 4) {
    reasonCodes.push('BOTRYTIS_REASON_CONDENSATION');
  }
  if (cropStage === 'flowering') {
    reasonCodes.push('BOTRYTIS_REASON_FLOWERING');
  }
  if (damagedTissuesPresent) {
    reasonCodes.push('BOTRYTIS_REASON_DAMAGED_TISSUES');
  }
  if (cultivationType === 'greenhouse') {
    reasonCodes.push('BOTRYTIS_REASON_GREENHOUSE_HUMIDITY');
  }
  if (reasonCodes.length === 0) {
    reasonCodes.push('BOTRYTIS_REASON_LOW_FAVORABILITY');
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
    modelId: 'botrytis_heuristic',
    scientificTier: 'heuristic_model',
    cultivationType,
    usesIndoorSensorData,
    cropStage,
    damagedTissuesPresent,
    warningThreshold48h,
    currentWet18to24_24h,
    currentWet18to24_48h,
    projectedPeakWet18to24_24h,
    projectedPeakWet18to24_48h,
    condensationHours48h,
    highRhHours48h,
    maxContinuousWetHours,
    latestContinuousWetHours,
    currentLevel,
    projectedLevel,
    trend,
    reasonCodes,
    scientificSources: [...BOTRYTIS_SOURCES],
    qualitySummary: {
      dataCompletenessPercent,
      missingOrUnknownHours,
      hasIncompleteData: missingOrUnknownHours > 0 || totalCount === 0,
      warnings,
    },
  };
}
