import type {
  AlertEpisode,
  AlertEpisodeClassification,
  CalibrationComparisonResult,
  CultivationContext,
  DailyData,
  EconomicComparisonComputedRow,
  EconomicSeasonRecord,
  ExperimentalCalibrationParams,
  ExtendedDiseaseKey,
  FieldObservation,
  FungicideApplicationEntry,
  HistoricalSeasonAnalysisResult,
  HistoricalSeasonConfig,
  HistoricalSeasonDayPoint,
  HourlyData,
  LeafWetnessConfig,
  ModelValidationMetrics,
  ProtectionInfectionRiskLevel,
} from '../types';
import type { CombinedWeatherResult } from './weatherEngine';
import {
  calculateTomcastForecast,
  DEFAULT_TOMCAST_CONFIG,
  isTomcastDisease,
  TOMCAST_DISEASES,
} from './tomcastEngine';
import { calculateBlitecastForecast } from './blitecastEngine';
import {
  calculateBacterialSpotForecast,
  DEFAULT_BACTERIAL_SPOT_CONFIG,
} from './bacterialSpotEngine';
import {
  calculateBacterialSpeckForecast,
  DEFAULT_BACTERIAL_SPECK_THRESHOLD_48H,
} from './bacterialSpeckEngine';
import {
  calculateBotrytisForecast,
  DEFAULT_BOTRYTIS_THRESHOLD_48H,
} from './botrytisEngine';
import {
  calculateLeafMoldForecast,
  DEFAULT_LEAF_MOLD_THRESHOLD_48H,
} from './leafMoldEngine';
import {
  calculatePowderyMildewForecast,
  DEFAULT_POWDERY_MILDEW_THRESHOLD_48H,
} from './powderyMildewEngine';
import {
  evaluateFungicideProtection,
  type DiseaseRiskDaySignal,
} from './fungicideProtectionEngine';
import { computeLeafWetness } from './leafWetnessEngine';
import { buildDailyAggregates } from './weatherQuality';
import {
  extractExecutedSprayDatesForDiseases,
  filterFungicideJournalForField,
} from './integratedPlannerEngine';
import {
  addCalendarDays,
  compareDateStrings,
  diffCalendarDays,
  isValidDateString,
} from './timezoneUtils';

export const MODEL_VERSIONS: Record<string, string> = {
  blitecast: 'BLITECAST Wallin/Hyre v1.0 (Krause et al. 1975)',
  tomcast: 'TOMCAST DSV v1.0 (Pitblado 1992 / Gleason et al. 1995)',
  marcuzzo: 'Bacterial Spot SE v1.0 (Marcuzzo, Fernandes & Becker 2009)',
  bacterial_speck: 'Bacterial Speck 48h Heuristic v1.0',
  botrytis: 'Botrytis Gray Mold 48h Heuristic v1.0',
  leaf_mold: 'Leaf Mold 48h Heuristic v1.0',
  powdery_mildew: 'Powdery Mildew 48h Heuristic v1.0',
};

/** Immutable scientific defaults — NEVER modified by experimental calibration */
export const SCIENTIFIC_MODEL_DEFAULTS: Readonly<Required<ExperimentalCalibrationParams>> = Object.freeze({
  tomcastFirstThreshold: DEFAULT_TOMCAST_CONFIG.firstApplicationThreshold, // 35
  tomcastSubsequentThreshold: DEFAULT_TOMCAST_CONFIG.subsequentApplicationThreshold, // 15
  blitecastWallinThresholdSV: 18,
  blitecastHyreThresholdDays: 10,
  bacterialSpotThresholdSE: DEFAULT_BACTERIAL_SPOT_CONFIG.threshold, // 0.15
  bacterialSpeck48hHours: DEFAULT_BACTERIAL_SPECK_THRESHOLD_48H, // 12
  botrytis48hHours: DEFAULT_BOTRYTIS_THRESHOLD_48H, // 10
  leafMold48hHours: DEFAULT_LEAF_MOLD_THRESHOLD_48H, // 12
  powderyMildew48hHours: DEFAULT_POWDERY_MILDEW_THRESHOLD_48H, // 16
});

interface ModelDescriptor {
  modelId: string;
  modelName: string;
  modelVersion: string;
  isScientificValidatedModel: boolean;
  symptomWindowDays: [number, number];
  episodeMergeGapDays: number;
}

const DISEASE_MODEL_DESCRIPTORS: Record<ExtendedDiseaseKey, ModelDescriptor> = {
  'Phytophthora infestans': {
    modelId: 'blitecast',
    modelName: 'BLITECAST (Wallin + Hyre)',
    modelVersion: MODEL_VERSIONS.blitecast,
    isScientificValidatedModel: true,
    symptomWindowDays: [3, 14],
    episodeMergeGapDays: 5,
  },
  'Alternaria solani': {
    modelId: 'tomcast',
    modelName: 'TOMCAST (DSV)',
    modelVersion: MODEL_VERSIONS.tomcast,
    isScientificValidatedModel: true,
    symptomWindowDays: [4, 14],
    episodeMergeGapDays: 5,
  },
  'Septoria lycopersici': {
    modelId: 'tomcast',
    modelName: 'TOMCAST (DSV)',
    modelVersion: MODEL_VERSIONS.tomcast,
    isScientificValidatedModel: true,
    symptomWindowDays: [4, 14],
    episodeMergeGapDays: 5,
  },
  'Colletotrichum spp.': {
    modelId: 'tomcast',
    modelName: 'TOMCAST (DSV)',
    modelVersion: MODEL_VERSIONS.tomcast,
    isScientificValidatedModel: true,
    symptomWindowDays: [4, 14],
    episodeMergeGapDays: 5,
  },
  'Xanthomonas campestris': {
    modelId: 'marcuzzo',
    modelName: 'Marcuzzo (2009) SE',
    modelVersion: MODEL_VERSIONS.marcuzzo,
    isScientificValidatedModel: true,
    symptomWindowDays: [5, 14],
    episodeMergeGapDays: 5,
  },
  'Pseudomonas syringae pv. tomato': {
    modelId: 'bacterial_speck',
    modelName: 'Bacterial Speck 48h',
    modelVersion: MODEL_VERSIONS.bacterial_speck,
    isScientificValidatedModel: false,
    symptomWindowDays: [4, 10],
    episodeMergeGapDays: 4,
  },
  'Botrytis cinerea': {
    modelId: 'botrytis',
    modelName: 'Botrytis 48h',
    modelVersion: MODEL_VERSIONS.botrytis,
    isScientificValidatedModel: false,
    symptomWindowDays: [2, 10],
    episodeMergeGapDays: 4,
  },
  'Passalora fulva': {
    modelId: 'leaf_mold',
    modelName: 'Leaf Mold 48h',
    modelVersion: MODEL_VERSIONS.leaf_mold,
    isScientificValidatedModel: false,
    symptomWindowDays: [7, 14],
    episodeMergeGapDays: 4,
  },
  'Leveillula taurica': {
    modelId: 'powdery_mildew',
    modelName: 'Powdery Mildew 48h',
    modelVersion: MODEL_VERSIONS.powdery_mildew,
    isScientificValidatedModel: false,
    symptomWindowDays: [7, 14],
    episodeMergeGapDays: 4,
  },
};

const MIN_CONFIRMED_OBSERVATIONS_FOR_RELIABILITY = 3;
const PRE_SEASON_CONTEXT_DAYS = 14; // Covers Hyre 10-day rainfall + 48h rolling + Cornell 11am boundary

/**
 * Resolves the pre-season historical weather start date required before plantingDate
 * so that Day 1 of the season already has complete 10-day rainfall, 5-day temp,
 * Cornell 11:00 day boundary, and 48h rolling windows.
 */
export function resolveHistoricalSeasonContextStartDate(
  seasonConfig: HistoricalSeasonConfig,
  fungicideJournal: FungicideApplicationEntry[] = []
): string {
  let earliest = addCalendarDays(seasonConfig.plantingDate, -PRE_SEASON_CONTEXT_DAYS);
  const fieldScoped = filterFungicideJournalForField(fungicideJournal, seasonConfig.fieldId);
  for (const entry of fieldScoped) {
    if (
      entry.status === 'executed' &&
      isValidDateString(entry.applicationDate) &&
      compareDateStrings(entry.applicationDate, seasonConfig.plantingDate) <= 0
    ) {
      const candidate = addCalendarDays(entry.applicationDate, -1);
      // Bounded to at most 45 days before planting
      const minBound = addCalendarDays(seasonConfig.plantingDate, -45);
      const bounded = compareDateStrings(candidate, minBound) < 0 ? minBound : candidate;
      if (compareDateStrings(bounded, earliest) < 0) {
        earliest = bounded;
      }
    }
  }
  return earliest;
}

export interface SliceWeatherCutoffOptions {
  /** Optional 'HH:mm' local time cutoff on `asOfDate` (inclusive). */
  asOfTime?: string;
  /** Optional strict UTC unix seconds cutoff (inclusive). */
  cutoffTimestampUtc?: number;
  /** Optional Leaf Wetness configuration override for post-cutoff recomputation. */
  leafWetnessConfig?: Partial<LeafWetnessConfig>;
}

function normalizeCutoffTime(timeStr?: string): string | null {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Strictly slices combined weather data to simulate an as-of cutoff at `asOfDate` (and optional `asOfTime` / UTC timestamp).
 *
 * ZERO FUTURE DATA LEAKAGE GUARANTEE:
 * 1. Truncates raw `hourly` records strictly BEFORE recomputation (no record after cutoff survives).
 * 2. Recomputes Leaf Wetness Duration & `wetPeriods` strictly on the truncated hourly array so any wet
 *    period crossing the cutoff is truncated, recalculated exclusively from pre-cutoff hours, and flagged
 *    `isTruncatedEnd: true` (incomplete).
 * 3. Recomputes `daily` aggregates & `rain` strictly on the truncated + recomputed hourly series.
 */
export function sliceWeatherForPointInTimeForecast(
  weather: CombinedWeatherResult,
  asOfDate: string,
  options?: SliceWeatherCutoffOptions
): CombinedWeatherResult {
  const normalizedTime = normalizeCutoffTime(options?.asOfTime);
  const cutoffTs =
    options?.cutoffTimestampUtc !== undefined && Number.isFinite(options.cutoffTimestampUtc)
      ? options.cutoffTimestampUtc
      : null;

  // Step 1: Strictly truncate raw hourly records at cutoff
  const truncatedRawHourly = weather.hourly
    .filter((h) => {
      const dateCmp = compareDateStrings(h.localDate, asOfDate);
      if (dateCmp > 0) return false;
      if (dateCmp === 0 && normalizedTime && h.localTimeLabel > normalizedTime) {
        return false;
      }
      if (cutoffTs !== null && h.timestampUtc > cutoffTs) {
        return false;
      }
      return true;
    })
    .map((h) => ({
      ...h,
      // Clear any pre-computed multi-hour wet-period links so recomputation has zero future state
      consecutiveWetHours: 0,
      wetPeriodId: null,
    }));

  // Step 2: Recompute Leaf Wetness & Wet Periods strictly on truncated hourly data
  const lwdConfig = options?.leafWetnessConfig ?? weather.meta.leafWetnessConfig;
  const lwdResult = computeLeafWetness(
    truncatedRawHourly,
    lwdConfig,
    weather.meta.timezone
  );

  // Step 3: Recompute daily aggregates & rain strictly from truncated + recomputed hourly data
  const { daily, rain } = buildDailyAggregates(lwdResult.hourly, {
    fieldTimeZone: weather.meta.timezone,
    dailyLwdSummaries: lwdResult.dailySummaries,
  });

  const filteredDaily = daily.filter((d) => compareDateStrings(d.localDate, asOfDate) <= 0);
  const filteredRain = rain.filter((r) => compareDateStrings(r.localDate, asOfDate) <= 0);

  const totalExpectedHours = filteredDaily.reduce((sum, d) => sum + d.expectedHours, 0);
  const totalObservedHours = lwdResult.hourly.length;
  const totalValidCoreHours = filteredDaily.reduce((sum, d) => sum + d.validCoreHours, 0);
  const completenessPercent =
    totalExpectedHours > 0
      ? Math.min(100, Math.round((totalObservedHours / totalExpectedHours) * 100))
      : 0;
  const insufficientDataDaysCount = filteredDaily.filter(
    (d) => d.completenessPercent < 75
  ).length;

  return {
    hourly: lwdResult.hourly,
    daily: filteredDaily,
    rain: filteredRain,
    wetPeriods: lwdResult.wetPeriods,
    meta: {
      ...weather.meta,
      leafWetnessConfig: lwdResult.config,
      requestedPeriod: {
        ...weather.meta.requestedPeriod,
        endDate:
          compareDateStrings(weather.meta.requestedPeriod.endDate, asOfDate) > 0
            ? asOfDate
            : weather.meta.requestedPeriod.endDate,
      },
      fieldToday: asOfDate,
      qualitySummary: {
        ...weather.meta.qualitySummary,
        totalExpectedHours,
        totalObservedHours,
        totalValidCoreHours,
        completenessPercent,
        missingHoursCount: Math.max(0, totalExpectedHours - totalObservedHours),
        insufficientDataDaysCount,
      },
    },
  };
}

function buildCultivationContext(config: HistoricalSeasonConfig): CultivationContext {
  return {
    cultivationType:
      config.cultivationType === 'protected_greenhouse' ? 'greenhouse' : 'open_field',
    cropStage: 'fruiting',
    overheadIrrigation: false,
    damagedTissuesPresent: false,
  };
}

interface RawAlertDay {
  localDate: string;
  triggerType: string;
  value: number | null;
}

/**
 * Groups consecutive or cooldown-adjacent alert days into independent Alert Episodes
 * instead of counting every single hour or consecutive day as a separate forecast.
 */
function groupAlertDaysIntoEpisodes(
  rawAlerts: RawAlertDay[],
  disease: ExtendedDiseaseKey,
  descriptor: ModelDescriptor
): Omit<AlertEpisode, 'classification' | 'matchedObservationId' | 'matchedObservationDate' | 'relevantExecutedSprayIds'>[] {
  if (rawAlerts.length === 0) return [];
  const sorted = [...rawAlerts].sort((a, b) => compareDateStrings(a.localDate, b.localDate));
  const episodes: {
    startDate: string;
    endDate: string;
    peakDate: string;
    peakValue: number | null;
    triggerType: string;
  }[] = [];

  for (const alert of sorted) {
    const prev = episodes[episodes.length - 1];
    if (
      prev &&
      diffCalendarDays(alert.localDate, prev.endDate) <= descriptor.episodeMergeGapDays
    ) {
      prev.endDate = alert.localDate;
      if (
        alert.value !== null &&
        (prev.peakValue === null || alert.value > prev.peakValue)
      ) {
        prev.peakValue = alert.value;
        prev.peakDate = alert.localDate;
      }
    } else {
      episodes.push({
        startDate: alert.localDate,
        endDate: alert.localDate,
        peakDate: alert.localDate,
        peakValue: alert.value,
        triggerType: alert.triggerType,
      });
    }
  }

  return episodes.map((ep, idx) => ({
    id: `${descriptor.modelId}-${disease.replace(/\s+/g, '_')}-ep-${idx + 1}`,
    modelId: descriptor.modelId,
    disease,
    startDate: ep.startDate,
    endDate: ep.endDate,
    peakDate: ep.peakDate,
    peakValue: ep.peakValue,
    triggerType: ep.triggerType,
    expectedSymptomWindowDays: descriptor.symptomWindowDays,
    symptomWindowStart: addCalendarDays(ep.startDate, descriptor.symptomWindowDays[0]),
    symptomWindowEnd: addCalendarDays(ep.endDate, descriptor.symptomWindowDays[1]),
  }));
}

/**
 * Determines whether an executed fungicide spray targeting `disease` was actively covering
 * or applied in response to an alert episode.
 * CRITICAL: Planned sprays (`status === 'planned'`) are NEVER treated as executed!
 */
function findRelevantExecutedSpraysForEpisode(
  episodeStart: string,
  episodeEnd: string,
  disease: ExtendedDiseaseKey,
  executedSprays: FungicideApplicationEntry[]
): string[] {
  const relevantIds: string[] = [];
  for (const spray of executedSprays) {
    if (spray.status !== 'executed') continue;
    if (!spray.targetDiseases.includes(disease)) continue;
    if (!isValidDateString(spray.applicationDate)) continue;

    // Determine spray coverage window:
    // If expectedProtectionDays is specified, coverage runs [applicationDate .. applicationDate + expectedProtectionDays]
    // Otherwise conservatively assume response window [applicationDate .. applicationDate + 7] ONLY for spray-after-alert attribution
    const durationDays =
      spray.expectedProtectionDays !== null &&
      spray.expectedProtectionDays !== undefined &&
      spray.expectedProtectionDays > 0
        ? spray.expectedProtectionDays
        : 7;
    const coverageEnd = addCalendarDays(spray.applicationDate, durationDays);

    // Spray covers the episode if:
    // (a) applied before/during episode and still active on episodeStart..episodeEnd, OR
    // (b) applied within 3 days after episodeStart as protective response before symptom onset
    const appliedBeforeOrDuring =
      compareDateStrings(spray.applicationDate, episodeEnd) <= 0 &&
      compareDateStrings(coverageEnd, episodeStart) >= 0;
    const appliedPromptlyAfterAlert =
      compareDateStrings(spray.applicationDate, episodeStart) >= 0 &&
      diffCalendarDays(spray.applicationDate, episodeStart) <= 3;

    if (appliedBeforeOrDuring || appliedPromptlyAfterAlert) {
      relevantIds.push(spray.id);
    }
  }
  return relevantIds;
}

/**
 * Evaluates a single disease model against field observations and executed fungicide applications.
 */
function evaluateSingleModel(params: {
  disease: ExtendedDiseaseKey;
  rawAlerts: RawAlertDay[];
  seasonObservations: FieldObservation[];
  executedSprays: FungicideApplicationEntry[];
  seasonStartDate: string;
  seasonEndDate: string;
  weatherCompletenessPercent: number;
  hasIncompleteWeather: boolean;
}): ModelValidationMetrics {
  const {
    disease,
    rawAlerts,
    seasonObservations,
    executedSprays,
    seasonStartDate,
    seasonEndDate,
    weatherCompletenessPercent,
    hasIncompleteWeather,
  } = params;

  const descriptor = DISEASE_MODEL_DESCRIPTORS[disease];
  const diseaseObs = seasonObservations
    .filter((o) => o.disease === disease)
    .sort((a, b) => compareDateStrings(a.date, b.date));

  const confirmedObs = diseaseObs.filter((o) => o.diagnosisStatus === 'confirmed');
  const suspectedObs = diseaseObs.filter((o) => o.diagnosisStatus === 'suspected');
  const noSymptomsObs = diseaseObs.filter((o) => o.diagnosisStatus === 'no_symptoms');

  // Unique days on which ANY scouting occurred for this disease (or any disease on that field/day if no_symptoms recorded)
  const scoutedDaysSet = new Set(diseaseObs.map((o) => o.date));
  const seasonDaysCount = Math.max(1, diffCalendarDays(seasonEndDate, seasonStartDate) + 1);
  // Observation completeness: percentage of weekly scouting windows (7-day blocks) that contain at least 1 observation
  // (plus exact day count). Unrecorded days are NEVER assumed to be disease-free!
  const expectedWeeklyScouts = Math.max(1, Math.ceil(seasonDaysCount / 7));
  const scoutedWeeks = new Set(
    Array.from(scoutedDaysSet).map((d) => Math.floor(Math.max(0, diffCalendarDays(d, seasonStartDate)) / 7))
  );
  const observationCompletenessPercent = Math.min(
    100,
    Math.round((scoutedWeeks.size / expectedWeeklyScouts) * 100)
  );

  const baseEpisodes = groupAlertDaysIntoEpisodes(rawAlerts, disease, descriptor);

  const dateFirstAlert = baseEpisodes.length > 0 ? baseEpisodes[0].startDate : null;
  const dateFirstConfirmedDetection = confirmedObs.length > 0 ? confirmedObs[0].date : null;

  const matchedConfirmedIds = new Set<string>();
  const classifiedEpisodes: AlertEpisode[] = baseEpisodes.map((ep) => {
    const relevantSprayIds = findRelevantExecutedSpraysForEpisode(
      ep.startDate,
      ep.endDate,
      disease,
      executedSprays
    );

    // Look for confirmed observation within [ep.startDate .. ep.symptomWindowEnd]
    // (accepting confirmation from ep.startDate up to end of expected symptom window)
    const matchedConfirmed = confirmedObs.find(
      (obs) =>
        compareDateStrings(obs.date, ep.startDate) >= 0 &&
        compareDateStrings(obs.date, ep.symptomWindowEnd) <= 0
    );

    if (matchedConfirmed) {
      matchedConfirmedIds.add(matchedConfirmed.id);
      return {
        ...ep,
        classification: 'confirmed_lead' as AlertEpisodeClassification,
        matchedObservationId: matchedConfirmed.id,
        matchedObservationDate: matchedConfirmed.date,
        relevantExecutedSprayIds: relevantSprayIds,
      };
    }

    // If an executed protective spray covered this episode, absence of symptoms is NEVER a false alarm!
    if (relevantSprayIds.length > 0) {
      return {
        ...ep,
        classification: 'protected_no_symptoms' as AlertEpisodeClassification,
        relevantExecutedSprayIds: relevantSprayIds,
      };
    }

    // If the symptom window extends beyond the analyzed end date, censor rather than penalize
    if (compareDateStrings(ep.symptomWindowStart, seasonEndDate) > 0) {
      return {
        ...ep,
        classification: 'censored_end_of_season' as AlertEpisodeClassification,
        relevantExecutedSprayIds: relevantSprayIds,
      };
    }

    // Check if an actual scouting observation explicitly recorded 'no_symptoms' inside the expected symptom window.
    // CRITICAL: A day WITHOUT an observation record is NEVER treated as disease-free!
    const hasExplicitNegativeScoutingInWindow = noSymptomsObs.some(
      (obs) =>
        compareDateStrings(obs.date, ep.symptomWindowStart) >= 0 &&
        compareDateStrings(obs.date, ep.symptomWindowEnd) <= 0
    );

    if (hasExplicitNegativeScoutingInWindow) {
      return {
        ...ep,
        classification: 'unconfirmed_alert' as AlertEpisodeClassification,
        relevantExecutedSprayIds: relevantSprayIds,
      };
    }

    return {
      ...ep,
      classification: 'insufficient_scouting' as AlertEpisodeClassification,
      relevantExecutedSprayIds: relevantSprayIds,
    };
  });

  // LeadTime = DateFirstConfirmedDetection - DateFirstRelevantAlert
  // Prefer the alert episode that specifically led to the first confirmed detection;
  // if none matched (e.g., symptoms appeared before any alert or outside the symptom window),
  // fall back to dateFirstAlert so early symptoms yield a negative LeadTime.
  const relevantEpisodeForFirstDetection =
    dateFirstConfirmedDetection !== null
      ? classifiedEpisodes.find(
          (ep) =>
            ep.classification === 'confirmed_lead' &&
            ep.matchedObservationDate === dateFirstConfirmedDetection
        ) ?? null
      : null;

  const dateFirstRelevantAlert = relevantEpisodeForFirstDetection?.startDate ?? dateFirstAlert;

  let leadTimeDays: number | null = null;
  let symptomsBeforeFirstAlert = false;
  if (dateFirstConfirmedDetection !== null && dateFirstRelevantAlert !== null) {
    leadTimeDays = diffCalendarDays(dateFirstConfirmedDetection, dateFirstRelevantAlert);
    symptomsBeforeFirstAlert =
      dateFirstAlert !== null && compareDateStrings(dateFirstConfirmedDetection, dateFirstAlert) < 0;
  } else if (dateFirstConfirmedDetection !== null && dateFirstRelevantAlert === null) {
    symptomsBeforeFirstAlert = true;
  }

  // Count missed confirmed cases (confirmed observations NOT preceded by any alert episode covering them)
  // Group confirmed observations occurring within 7 days of each other as a single outbreak event if needed,
  // or evaluate each independent confirmed detection.
  const confirmedCasesList = confirmedObs;
  const missedConfirmedCasesCount = confirmedCasesList.filter((obs) => {
    if (matchedConfirmedIds.has(obs.id)) return false;
    // Also check if ANY alert episode preceded this observation within symptomWindowDays[1]
    const coveredByAnyPriorEpisode = classifiedEpisodes.some(
      (ep) =>
        compareDateStrings(ep.startDate, obs.date) <= 0 &&
        compareDateStrings(obs.date, ep.symptomWindowEnd) <= 0
    );
    return !coveredByAnyPriorEpisode;
  }).length;

  const protectedAlertEpisodesCount = classifiedEpisodes.filter(
    (e) => e.classification === 'protected_no_symptoms'
  ).length;
  const unconfirmedAlertsCount = classifiedEpisodes.filter(
    (e) => e.classification === 'unconfirmed_alert'
  ).length;
  const insufficientScoutingAlertsCount = classifiedEpisodes.filter(
    (e) => e.classification === 'insufficient_scouting'
  ).length;
  const censoredAlertsCount = classifiedEpisodes.filter(
    (e) => e.classification === 'censored_end_of_season'
  ).length;
  const confirmedLeadEpisodesCount = classifiedEpisodes.filter(
    (e) => e.classification === 'confirmed_lead'
  ).length;

  // Strict reliability guard: NEVER compute reliability percentages when confirmed observations are insufficient
  let reliabilityCalculable = true;
  let reliabilityInsufficientReason: string | null = null;

  if (confirmedObs.length < MIN_CONFIRMED_OBSERVATIONS_FOR_RELIABILITY) {
    reliabilityCalculable = false;
    reliabilityInsufficientReason = 'insufficient_confirmed_observations';
  } else if (scoutedDaysSet.size < MIN_CONFIRMED_OBSERVATIONS_FOR_RELIABILITY) {
    reliabilityCalculable = false;
    reliabilityInsufficientReason = 'insufficient_scouting_coverage';
  }

  let detectionRatePercent: number | null = null;
  let confirmedAlertSharePercent: number | null = null;
  if (reliabilityCalculable) {
    const detectedCases = confirmedObs.length - missedConfirmedCasesCount;
    detectionRatePercent = Math.round((detectedCases / confirmedObs.length) * 100);
    const evaluableUnprotectedAlerts = confirmedLeadEpisodesCount + unconfirmedAlertsCount;
    confirmedAlertSharePercent =
      evaluableUnprotectedAlerts > 0
        ? Math.round((confirmedLeadEpisodesCount / evaluableUnprotectedAlerts) * 100)
        : null;
  }

  return {
    modelId: descriptor.modelId,
    modelName: descriptor.modelName,
    modelVersion: descriptor.modelVersion,
    disease,
    isScientificValidatedModel: descriptor.isScientificValidatedModel,
    dateFirstAlert,
    dateFirstConfirmedDetection,
    leadTimeDays,
    symptomsBeforeFirstAlert,
    independentAlertEpisodesCount: classifiedEpisodes.length,
    alertEpisodes: classifiedEpisodes,
    confirmedObservationsCount: confirmedObs.length,
    suspectedObservationsCount: suspectedObs.length,
    noSymptomsObservationsCount: noSymptomsObs.length,
    missedConfirmedCasesCount,
    protectedAlertEpisodesCount,
    unconfirmedAlertsCount,
    insufficientScoutingAlertsCount,
    censoredAlertsCount,
    scoutedDaysCount: scoutedDaysSet.size,
    seasonDaysCount,
    observationCompletenessPercent,
    reliabilityCalculable,
    reliabilityInsufficientReason,
    detectionRatePercent,
    confirmedAlertSharePercent,
    hasIncompleteWeather,
    weatherCompletenessPercent,
  };
}

export interface RunHistoricalSeasonParams {
  weather: CombinedWeatherResult;
  seasonConfig: HistoricalSeasonConfig;
  fungicideJournal: FungicideApplicationEntry[];
  observations: FieldObservation[];
  experimentalOverrides?: ExperimentalCalibrationParams;
}

/**
 * Main historical season testing & field validation runner.
 * Calls the UNMODIFIED existing disease models & fungicide protection engine over the full season,
 * respects point-in-time forecast cutoffs (zero future weather leakage),
 * preserves full-season accumulations when displayStartDate/displayEndDate change,
 * and computes per-model evaluation metrics against field observations.
 */
export function runHistoricalSeasonAnalysis(
  params: RunHistoricalSeasonParams
): HistoricalSeasonAnalysisResult {
  const { seasonConfig, fungicideJournal, observations, experimentalOverrides } = params;

  // 1. Distinguish the 3 validation paradigms cleanly:
  //    (a) retrospective_historical: actual historical weather to validate disease models
  //    (b) as_of_simulation (alias: point_in_time_forecast): strict cutoff by date (+ optional time) with zero future leakage
  //    (c) historical_forecast_verification: requires archived historical weather forecasts; NEVER presents actual historical weather as a historical forecast!
  const canonicalValidationMode:
    | 'retrospective_historical'
    | 'as_of_simulation'
    | 'historical_forecast_verification' =
    seasonConfig.analysisMode === 'historical_forecast_verification'
      ? 'historical_forecast_verification'
      : seasonConfig.analysisMode === 'as_of_simulation' ||
          seasonConfig.analysisMode === 'point_in_time_forecast'
        ? 'as_of_simulation'
        : 'retrospective_historical';

  const historicalForecastArchiveUnavailable =
    canonicalValidationMode === 'historical_forecast_verification' &&
    !seasonConfig.hasHistoricalForecastArchive;

  const isAsOfSimulation =
    (canonicalValidationMode === 'as_of_simulation' ||
      (canonicalValidationMode === 'historical_forecast_verification' &&
        Boolean(seasonConfig.forecastAsOfDate))) &&
    Boolean(seasonConfig.forecastAsOfDate && isValidDateString(seasonConfig.forecastAsOfDate));

  const normalizedAsOfTime = normalizeCutoffTime(seasonConfig.forecastAsOfTime);

  const effectiveStartDate = seasonConfig.plantingDate;
  const rawEndDate = seasonConfig.endDate;
  const effectiveEndDate =
    isAsOfSimulation &&
    seasonConfig.forecastAsOfDate &&
    compareDateStrings(seasonConfig.forecastAsOfDate, rawEndDate) < 0
      ? seasonConfig.forecastAsOfDate
      : rawEndDate;

  const workingWeather = isAsOfSimulation
    ? sliceWeatherForPointInTimeForecast(params.weather, effectiveEndDate, {
        asOfTime: normalizedAsOfTime ?? undefined,
        leafWetnessConfig: seasonConfig.leafWetnessConfig,
      })
    : params.weather;

  const { daily: fullDaily, hourly, meta } = workingWeather;
  const cultivationContext = buildCultivationContext(seasonConfig);

  // Filter fungicide sprays & observations strictly by fieldId AND <= effectiveEndDate (+ cutoff time if set)
  const fieldScopedJournal = filterFungicideJournalForField(
    fungicideJournal,
    seasonConfig.fieldId
  );
  const seasonSprays = fieldScopedJournal.filter((entry) => {
    if (!isValidDateString(entry.applicationDate)) return false;
    if (compareDateStrings(entry.applicationDate, addCalendarDays(effectiveStartDate, -30)) < 0) {
      return false;
    }
    const endCmp = compareDateStrings(entry.applicationDate, effectiveEndDate);
    if (endCmp > 0) return false;
    if (
      endCmp === 0 &&
      normalizedAsOfTime &&
      entry.applicationTime &&
      entry.applicationTime > normalizedAsOfTime
    ) {
      return false;
    }
    return true;
  });
  const executedSprays = seasonSprays.filter((s) => s.status === 'executed');
  const plannedSprays = seasonSprays.filter((s) => s.status === 'planned');

  const seasonObservations = observations
    .filter((o) => {
      if (o.fieldId !== seasonConfig.fieldId) return false;
      if (compareDateStrings(o.date, effectiveStartDate) < 0) return false;
      const endCmp = compareDateStrings(o.date, effectiveEndDate);
      if (endCmp > 0) return false;
      if (endCmp === 0 && normalizedAsOfTime && o.time && o.time > normalizedAsOfTime) {
        return false;
      }
      return true;
    })
    .sort((a, b) => compareDateStrings(a.date, b.date));

  // Extract executed spray dates for TOMCAST and Marcuzzo strictly from the unified journal
  const executedTomcastDates = extractExecutedSprayDatesForDiseases(
    seasonSprays,
    TOMCAST_DISEASES,
    { fieldId: seasonConfig.fieldId, cutoffDate: effectiveEndDate }
  );
  const executedBacterialSpotDates = extractExecutedSprayDatesForDiseases(
    seasonSprays,
    ['Xanthomonas campestris'],
    { fieldId: seasonConfig.fieldId, cutoffDate: effectiveEndDate }
  );

  // 2. Run UNMODIFIED disease engines over the FULL season (effectiveStartDate .. effectiveEndDate)
  const selectedDiseases = seasonConfig.selectedDiseases;
  const selectedTomcast = selectedDiseases.filter(isTomcastDisease);

  const tomcastConfig = {
    ...DEFAULT_TOMCAST_CONFIG,
    ...seasonConfig.tomcastConfig,
    cropPlantingDate: effectiveStartDate,
    ...(experimentalOverrides?.tomcastFirstThreshold !== undefined ||
    experimentalOverrides?.tomcastSubsequentThreshold !== undefined
      ? {
          strategy: 'custom' as const,
          firstApplicationThreshold:
            experimentalOverrides.tomcastFirstThreshold ??
            seasonConfig.tomcastConfig?.firstApplicationThreshold ??
            SCIENTIFIC_MODEL_DEFAULTS.tomcastFirstThreshold,
          subsequentApplicationThreshold:
            experimentalOverrides.tomcastSubsequentThreshold ??
            seasonConfig.tomcastConfig?.subsequentApplicationThreshold ??
            SCIENTIFIC_MODEL_DEFAULTS.tomcastSubsequentThreshold,
        }
      : {}),
  };

  const tomcastResult =
    selectedTomcast.length > 0
      ? calculateTomcastForecast({
          hourly,
          selectedDiseases,
          requestedStartDate: effectiveStartDate,
          requestedEndDate: effectiveEndDate,
          fieldTimeZone: meta.timezone,
          fieldToday: effectiveEndDate,
          mode: 'archive',
          config: tomcastConfig,
          actualApplicationDates: executedTomcastDates,
        })
      : null;

  const blitecastResult = selectedDiseases.includes('Phytophthora infestans')
    ? calculateBlitecastForecast({
        hourly,
        daily: fullDaily,
        requestedStartDate: effectiveStartDate,
        requestedEndDate: effectiveEndDate,
        fieldTimeZone: meta.timezone,
        fieldToday: effectiveEndDate,
        mode: 'archive',
        config: {
          ...seasonConfig.blitecastConfig,
          vegetationStartDate: effectiveStartDate,
        },
      })
    : null;

  const effectiveMarcuzzoThreshold =
    experimentalOverrides?.bacterialSpotThresholdSE ??
    seasonConfig.bacterialSpotConfig?.threshold ??
    SCIENTIFIC_MODEL_DEFAULTS.bacterialSpotThresholdSE;

  const bacterialSpotResult = selectedDiseases.includes('Xanthomonas campestris')
    ? calculateBacterialSpotForecast({
        daily: fullDaily,
        requestedStartDate: effectiveStartDate,
        requestedEndDate: effectiveEndDate,
        mode: 'archive',
        cultivationContext,
        config: {
          ...DEFAULT_BACTERIAL_SPOT_CONFIG,
          ...seasonConfig.bacterialSpotConfig,
          vegetationStartDate: effectiveStartDate,
        },
        executedApplicationDates: executedBacterialSpotDates,
      })
    : null;

  const bacterialSpeckResult = selectedDiseases.includes('Pseudomonas syringae pv. tomato')
    ? calculateBacterialSpeckForecast({
        hourly,
        requestedStartDate: effectiveStartDate,
        requestedEndDate: effectiveEndDate,
        mode: 'archive',
        cultivationContext,
        warningThreshold48h:
          experimentalOverrides?.bacterialSpeck48hHours ??
          seasonConfig.heuristicThresholds?.bacterialSpeck48hHours,
      })
    : null;

  const botrytisResult = selectedDiseases.includes('Botrytis cinerea')
    ? calculateBotrytisForecast({
        hourly,
        requestedStartDate: effectiveStartDate,
        requestedEndDate: effectiveEndDate,
        mode: 'archive',
        cultivationContext,
        warningThreshold48h:
          experimentalOverrides?.botrytis48hHours ??
          seasonConfig.heuristicThresholds?.botrytis48hHours,
      })
    : null;

  const leafMoldResult = selectedDiseases.includes('Passalora fulva')
    ? calculateLeafMoldForecast({
        hourly,
        requestedStartDate: effectiveStartDate,
        requestedEndDate: effectiveEndDate,
        mode: 'archive',
        cultivationContext,
        warningThreshold48h:
          experimentalOverrides?.leafMold48hHours ??
          seasonConfig.heuristicThresholds?.leafMold48hHours,
      })
    : null;

  const powderyMildewResult = selectedDiseases.includes('Leveillula taurica')
    ? calculatePowderyMildewForecast({
        hourly,
        requestedStartDate: effectiveStartDate,
        requestedEndDate: effectiveEndDate,
        mode: 'archive',
        cultivationContext,
        warningThreshold48h:
          experimentalOverrides?.powderyMildew48hHours ??
          seasonConfig.heuristicThresholds?.powderyMildew48hHours,
      })
    : null;

  const otherDiseaseModels =
    bacterialSpotResult ||
    bacterialSpeckResult ||
    botrytisResult ||
    leafMoldResult ||
    powderyMildewResult
      ? {
          bacterialSpot: bacterialSpotResult,
          bacterialSpeck: bacterialSpeckResult,
          botrytis: botrytisResult,
          leafMold: leafMoldResult,
          powderyMildew: powderyMildewResult,
        }
      : null;

  // 3. Build maps by localDate for fast O(1) timeline assembly
  const seasonDaily = fullDaily.filter(
    (d) =>
      compareDateStrings(d.localDate, effectiveStartDate) >= 0 &&
      compareDateStrings(d.localDate, effectiveEndDate) <= 0
  );
  const dailyMap = new Map<string, DailyData>(seasonDaily.map((d) => [d.localDate, d]));

  const tomcastMap = new Map(
    (tomcastResult?.displaySeries ?? []).map((d) => [d.periodDate, d])
  );
  const blitecastMap = new Map(
    (blitecastResult?.displaySeries ?? []).map((d) => [d.localDate, d])
  );
  const bSpotMap = new Map(
    (bacterialSpotResult?.displaySeries ?? []).map((d) => [d.localDate, d])
  );

  // Build daily rolling 48h maps for heuristic engines by delegating each day's 3-day window
  // to the UNMODIFIED heuristic engines (never duplicating or altering their formulas!)
  const hourlyByDate = new Map<string, HourlyData[]>();
  for (const h of hourly) {
    const arr = hourlyByDate.get(h.localDate);
    if (arr) arr.push(h);
    else hourlyByDate.set(h.localDate, [h]);
  }
  const getWindowHourly = (dateStr: string): HourlyData[] => {
    const out: HourlyData[] = [];
    for (let offset = -2; offset <= 0; offset++) {
      const chunk = hourlyByDate.get(addCalendarDays(dateStr, offset));
      if (chunk) out.push(...chunk);
    }
    return out;
  };

  interface DailyHeuristicPoint {
    max48h: number;
    isAlert: boolean;
  }
  const bSpeckMap = new Map<string, DailyHeuristicPoint>();
  const botrytisMap = new Map<string, DailyHeuristicPoint>();
  const leafMoldMap = new Map<string, DailyHeuristicPoint>();
  const powderyMap = new Map<string, DailyHeuristicPoint>();

  const totalSeasonDaysForMap = Math.max(1, diffCalendarDays(effectiveEndDate, effectiveStartDate) + 1);
  const needSpeck = selectedDiseases.includes('Pseudomonas syringae pv. tomato');
  const needBot = selectedDiseases.includes('Botrytis cinerea');
  const needLeafMold = selectedDiseases.includes('Passalora fulva');
  const needPowdery = selectedDiseases.includes('Leveillula taurica');

  if (needSpeck || needBot || needLeafMold || needPowdery) {
    const speckThresh =
      experimentalOverrides?.bacterialSpeck48hHours ??
      seasonConfig.heuristicThresholds?.bacterialSpeck48hHours;
    const botThresh =
      experimentalOverrides?.botrytis48hHours ??
      seasonConfig.heuristicThresholds?.botrytis48hHours;
    const lmThresh =
      experimentalOverrides?.leafMold48hHours ??
      seasonConfig.heuristicThresholds?.leafMold48hHours;
    const pmThresh =
      experimentalOverrides?.powderyMildew48hHours ??
      seasonConfig.heuristicThresholds?.powderyMildew48hHours;

    for (let i = 0; i < totalSeasonDaysForMap; i++) {
      const localDate = addCalendarDays(effectiveStartDate, i);
      const winHourly = getWindowHourly(localDate);
      if (needSpeck) {
        const res = calculateBacterialSpeckForecast({
          hourly: winHourly,
          requestedStartDate: localDate,
          requestedEndDate: localDate,
          mode: 'archive',
          cultivationContext,
          warningThreshold48h: speckThresh,
        });
        bSpeckMap.set(localDate, {
          max48h: res.projectedPeakFavorable48h,
          isAlert: res.projectedLevel === 'elevated',
        });
      }
      if (needBot) {
        const res = calculateBotrytisForecast({
          hourly: winHourly,
          requestedStartDate: localDate,
          requestedEndDate: localDate,
          mode: 'archive',
          cultivationContext,
          warningThreshold48h: botThresh,
        });
        botrytisMap.set(localDate, {
          max48h: res.projectedPeakWet18to24_48h,
          isAlert: res.projectedLevel === 'elevated',
        });
      }
      if (needLeafMold) {
        const res = calculateLeafMoldForecast({
          hourly: winHourly,
          requestedStartDate: localDate,
          requestedEndDate: localDate,
          mode: 'archive',
          cultivationContext,
          warningThreshold48h: lmThresh,
        });
        leafMoldMap.set(localDate, {
          max48h: res.projectedPeakFavorable48h,
          isAlert: res.projectedLevel === 'elevated',
        });
      }
      if (needPowdery) {
        const res = calculatePowderyMildewForecast({
          hourly: winHourly,
          requestedStartDate: localDate,
          requestedEndDate: localDate,
          mode: 'archive',
          cultivationContext,
          warningThreshold48h: pmThresh,
        });
        powderyMap.set(localDate, {
          max48h: res.projectedPeakFavorable48h,
          isAlert: res.projectedLevel === 'elevated',
        });
      }
    }
  }

  // Experimental BLITECAST custom threshold overlay (never alters blitecastEngine.ts defaults!)
  const effectiveWallinThreshold =
    experimentalOverrides?.blitecastWallinThresholdSV ??
    SCIENTIFIC_MODEL_DEFAULTS.blitecastWallinThresholdSV;
  const effectiveHyreThreshold =
    experimentalOverrides?.blitecastHyreThresholdDays ??
    SCIENTIFIC_MODEL_DEFAULTS.blitecastHyreThresholdDays;

  // 4. Evaluate fungicide protection via unmodified fungicideProtectionEngine
  const diseaseRiskLevels: Partial<Record<ExtendedDiseaseKey, ProtectionInfectionRiskLevel>> = {};
  const diseaseDailyRiskSignals: Partial<Record<ExtendedDiseaseKey, DiseaseRiskDaySignal[]>> = {};

  for (const dKey of selectedDiseases) {
    diseaseRiskLevels[dKey] = 'low';
    diseaseDailyRiskSignals[dKey] = [];
  }

  const fungicideProtection = evaluateFungicideProtection({
    selectedDiseases,
    journal: seasonSprays,
    fieldId: seasonConfig.fieldId,
    hourly,
    daily: fullDaily,
    requestedStartDate: effectiveStartDate,
    requestedEndDate: effectiveEndDate,
    fieldToday: effectiveEndDate,
    mode: 'archive',
    cropStage: cultivationContext.cropStage,
    config: seasonConfig.fungicideProtectionConfig,
    diseaseRiskLevels,
    diseaseDailyRiskSignals,
  });

  // 5. Build Full-Season Daily Timeline (complete seasonal dates effectiveStartDate .. effectiveEndDate)
  const fullSeasonTimeline: HistoricalSeasonDayPoint[] = [];
  const rawAlertsByDisease: Record<ExtendedDiseaseKey, RawAlertDay[]> = {
    'Phytophthora infestans': [],
    'Alternaria solani': [],
    'Septoria lycopersici': [],
    'Colletotrichum spp.': [],
    'Xanthomonas campestris': [],
    'Pseudomonas syringae pv. tomato': [],
    'Botrytis cinerea': [],
    'Passalora fulva': [],
    'Leveillula taurica': [],
  };

  const totalSeasonDays = Math.max(1, diffCalendarDays(effectiveEndDate, effectiveStartDate) + 1);
  let incompleteWeatherDays = 0;
  let sumWeatherCompleteness = 0;
  let totalPrecipitationMm = 0;

  for (let i = 0; i < totalSeasonDays; i++) {
    const localDate = addCalendarDays(effectiveStartDate, i);
    const dRow = dailyMap.get(localDate);
    const tc = tomcastMap.get(localDate);
    const bc = blitecastMap.get(localDate);
    const bs = bSpotMap.get(localDate);
    const bsp = bSpeckMap.get(localDate);
    const bot = botrytisMap.get(localDate);
    const lm = leafMoldMap.get(localDate);
    const pm = powderyMap.get(localDate);

    const weatherComp = dRow ? dRow.completenessPercent : 0;
    const isWeatherIncomplete = !dRow || dRow.completenessPercent < 75;
    if (isWeatherIncomplete) incompleteWeatherDays++;
    sumWeatherCompleteness += weatherComp;
    const precip = dRow?.precipitationSum ?? dRow?.rain ?? null;
    if (precip !== null && Number.isFinite(precip)) {
      totalPrecipitationMm += precip;
    }

    // Check BLITECAST alert with support for experimental Wallin/Hyre threshold override
    const bcCustomSignal =
      bc !== undefined &&
      (bc.cumulativeSV >= effectiveWallinThreshold ||
        bc.hyre.cumulativeFavorableDays >= effectiveHyreThreshold);
    const blitecastSignalActive =
      experimentalOverrides?.blitecastWallinThresholdSV !== undefined ||
      experimentalOverrides?.blitecastHyreThresholdDays !== undefined
        ? bcCustomSignal
        : Boolean(bc?.firstSignalActive);
    const bcMatrixLevel = bc?.matrixResult?.level ?? null;

    if (
      bc &&
      selectedDiseases.includes('Phytophthora infestans') &&
      (blitecastSignalActive || (bcMatrixLevel !== null && bcMatrixLevel >= 1))
    ) {
      rawAlertsByDisease['Phytophthora infestans'].push({
        localDate,
        triggerType:
          bcMatrixLevel !== null && bcMatrixLevel >= 1
            ? `blitecast_matrix_L${bcMatrixLevel}`
            : 'blitecast_first_signal',
        value: bc.cumulativeSV,
      });
    }

    const tomcastReached = tc?.thresholdStatus === 'reached';
    if (tomcastReached && tc) {
      for (const td of selectedTomcast) {
        rawAlertsByDisease[td].push({
          localDate,
          triggerType: 'tomcast_dsv_threshold',
          value: tc.cycleAccumulatedDSV,
        });
      }
    }

    const bSpotReached =
      bs !== undefined && bs.cycleAccumulatedSE >= effectiveMarcuzzoThreshold;
    if (bSpotReached && bs && selectedDiseases.includes('Xanthomonas campestris')) {
      rawAlertsByDisease['Xanthomonas campestris'].push({
        localDate,
        triggerType: 'marcuzzo_se_threshold',
        value: bs.cycleAccumulatedSE,
      });
    }

    const bSpeckAlert = Boolean(bsp?.isAlert);
    if (bSpeckAlert && bsp && selectedDiseases.includes('Pseudomonas syringae pv. tomato')) {
      rawAlertsByDisease['Pseudomonas syringae pv. tomato'].push({
        localDate,
        triggerType: 'heuristic_48h_high',
        value: bsp.max48h,
      });
    }

    const botAlert = Boolean(bot?.isAlert);
    if (botAlert && bot && selectedDiseases.includes('Botrytis cinerea')) {
      rawAlertsByDisease['Botrytis cinerea'].push({
        localDate,
        triggerType: 'heuristic_48h_high',
        value: bot.max48h,
      });
    }

    const lmAlert = Boolean(lm?.isAlert);
    if (lmAlert && lm && selectedDiseases.includes('Passalora fulva')) {
      rawAlertsByDisease['Passalora fulva'].push({
        localDate,
        triggerType: 'heuristic_48h_high',
        value: lm.max48h,
      });
    }

    const pmAlert = Boolean(pm?.isAlert);
    if (pmAlert && pm && selectedDiseases.includes('Leveillula taurica')) {
      rawAlertsByDisease['Leveillula taurica'].push({
        localDate,
        triggerType: 'heuristic_48h_high',
        value: pm.max48h,
      });
    }

    // Sprays on this date (strictly separating executed vs planned)
    const executedSprayIds = executedSprays
      .filter((s) => s.applicationDate === localDate)
      .map((s) => s.id);
    const plannedSprayIds = plannedSprays
      .filter((s) => s.applicationDate === localDate)
      .map((s) => s.id);

    // Active protection window per disease from EXECUTED sprays ONLY
    const protectedDiseasesSet = new Set<ExtendedDiseaseKey>();
    for (const spray of executedSprays) {
      if (spray.expectedProtectionDays && spray.expectedProtectionDays > 0) {
        const endProt = addCalendarDays(spray.applicationDate, spray.expectedProtectionDays);
        if (
          compareDateStrings(localDate, spray.applicationDate) >= 0 &&
          compareDateStrings(localDate, endProt) <= 0
        ) {
          for (const dKey of spray.targetDiseases) {
            protectedDiseasesSet.add(dKey);
          }
        }
      }
    }

    // Field observations on this date
    const obsOnDate = seasonObservations.filter((o) => o.date === localDate);

    fullSeasonTimeline.push({
      localDate,
      precipitationMm: precip,
      avgTemp: dRow?.avgTemp ?? null,
      wetHours: dRow?.totalWetHours ?? 0,
      rh90Hours: dRow?.rh90Hours ?? 0,
      weatherCompletenessPercent: weatherComp,
      isWeatherIncomplete,
      tomcastDailyDSV: tc?.dsv ?? null,
      tomcastCumulativeDSV: tc?.cycleAccumulatedDSV ?? null,
      tomcastSeasonDSV: tc?.seasonAccumulatedDSV ?? null,
      tomcastThresholdReached: tomcastReached,
      blitecastDailySV: bc?.dailySV ?? null,
      blitecastCumulativeSV: bc?.cumulativeSV ?? null,
      blitecastHyreFavorable: Boolean(bc?.hyre.isFavorable),
      blitecastHyreCumulativeDays: bc?.hyre.cumulativeFavorableDays ?? null,
      blitecastFirstSignalActive: blitecastSignalActive,
      blitecastMatrixLevel: bcMatrixLevel,
      bacterialSpotDailySE: bs?.dailySE ?? null,
      bacterialSpotCumulativeSE: bs?.seasonAccumulatedSE ?? null,
      bacterialSpotThresholdReached: bSpotReached,
      bacterialSpeck48hHours: bsp?.max48h ?? null,
      bacterialSpeckAlert: bSpeckAlert,
      botrytis48hHours: bot?.max48h ?? null,
      botrytisAlert: botAlert,
      leafMold48hHours: lm?.max48h ?? null,
      leafMoldAlert: lmAlert,
      powderyMildew48hHours: pm?.max48h ?? null,
      powderyMildewAlert: pmAlert,
      executedSprayIds,
      plannedSprayIds,
      protectedDiseases: Array.from(protectedDiseasesSet),
      observationIds: obsOnDate.map((o) => o.id),
      confirmedDiseasesOnDate: obsOnDate
        .filter((o) => o.diagnosisStatus === 'confirmed')
        .map((o) => o.disease),
      suspectedDiseasesOnDate: obsOnDate
        .filter((o) => o.diagnosisStatus === 'suspected')
        .map((o) => o.disease),
      noSymptomsDiseasesOnDate: obsOnDate
        .filter((o) => o.diagnosisStatus === 'no_symptoms')
        .map((o) => o.disease),
    });
  }

  // 6. Apply Display Sub-Window WITHOUT resetting any seasonal indices!
  const displayStartDate =
    seasonConfig.displayStartDate &&
    isValidDateString(seasonConfig.displayStartDate) &&
    compareDateStrings(seasonConfig.displayStartDate, effectiveStartDate) >= 0 &&
    compareDateStrings(seasonConfig.displayStartDate, effectiveEndDate) <= 0
      ? seasonConfig.displayStartDate
      : effectiveStartDate;

  const displayEndDate =
    seasonConfig.displayEndDate &&
    isValidDateString(seasonConfig.displayEndDate) &&
    compareDateStrings(seasonConfig.displayEndDate, displayStartDate) >= 0 &&
    compareDateStrings(seasonConfig.displayEndDate, effectiveEndDate) <= 0
      ? seasonConfig.displayEndDate
      : effectiveEndDate;

  const displayTimeline = fullSeasonTimeline.filter(
    (p) =>
      compareDateStrings(p.localDate, displayStartDate) >= 0 &&
      compareDateStrings(p.localDate, displayEndDate) <= 0
  );

  const weatherCompletenessPercent = Math.round(sumWeatherCompleteness / totalSeasonDays);
  const hasIncompleteWeather = incompleteWeatherDays > 0 || weatherCompletenessPercent < 95;

  // 7. Evaluate each selected disease model separately
  const modelEvaluations: ModelValidationMetrics[] = selectedDiseases.map((disease) =>
    evaluateSingleModel({
      disease,
      rawAlerts: rawAlertsByDisease[disease] ?? [],
      seasonObservations,
      executedSprays,
      seasonStartDate: effectiveStartDate,
      seasonEndDate: effectiveEndDate,
      weatherCompletenessPercent,
      hasIncompleteWeather,
    })
  );

  const lastPoint = fullSeasonTimeline[fullSeasonTimeline.length - 1];
  const weatherSourceSummary =
    meta.sourcesUsed.length > 0 ? meta.sourcesUsed.join(' + ') : 'archive';

  return {
    config: seasonConfig,
    effectiveStartDate,
    effectiveEndDate,
    displayStartDate,
    displayEndDate,
    analysisMode: seasonConfig.analysisMode,
    canonicalValidationMode,
    forecastAsOfDate: isAsOfSimulation ? effectiveEndDate : null,
    forecastAsOfTime: isAsOfSimulation ? normalizedAsOfTime : null,
    futureDataExcludedAfterDate: isAsOfSimulation ? effectiveEndDate : null,
    historicalForecastArchiveUnavailable,
    historicalForecastNoticeCode: historicalForecastArchiveUnavailable
      ? 'HISTORICAL_FORECAST_ARCHIVE_UNAVAILABLE'
      : null,
    fieldTimeZone: meta.timezone,
    weatherSourceSummary,
    weatherMeta: meta,
    hourlyData: hourly,
    fullSeasonTimeline,
    displayTimeline,
    modelEvaluations,
    tomcast: tomcastResult,
    blitecast: blitecastResult,
    otherDiseaseModels,
    fungicideProtection,
    seasonObservations,
    executedSprays,
    plannedSprays,
    seasonTotals: {
      seasonDays: totalSeasonDays,
      weatherCompletenessPercent,
      incompleteWeatherDays,
      totalPrecipitationMm: Math.round(totalPrecipitationMm * 10) / 10,
      finalSeasonDSV: lastPoint?.tomcastSeasonDSV ?? null,
      finalSeasonWallinSV: lastPoint?.blitecastCumulativeSV ?? null,
      finalSeasonHyreDays: lastPoint?.blitecastHyreCumulativeDays ?? null,
      finalSeasonMarcuzzoSE: lastPoint?.bacterialSpotCumulativeSE ?? null,
    },
    generatedAtIso: new Date().toISOString(),
  };
}

/**
 * Experimental calibration comparator:
 * Runs scientific defaults side-by-side against user-specified experimental thresholds
 * on the exact same historical weather & field observations.
 * - NEVER modifies SCIENTIFIC_MODEL_DEFAULTS.
 * - NEVER performs automatic calibration from a single confirmed case.
 * - Tags calibration vs validation dataset split, model versions, parameters, and weather source.
 */
export function compareScientificVsExperimentalCalibration(params: {
  weather: CombinedWeatherResult;
  seasonConfig: HistoricalSeasonConfig;
  fungicideJournal: FungicideApplicationEntry[];
  observations: FieldObservation[];
  experimentalParameters: ExperimentalCalibrationParams;
  nowIso?: string;
}): CalibrationComparisonResult {
  const {
    weather,
    seasonConfig,
    fungicideJournal,
    observations,
    experimentalParameters,
    nowIso = new Date().toISOString(),
  } = params;

  // Run scientific defaults strictly (clearing any custom thresholds on seasonConfig)
  const scientificConfig: HistoricalSeasonConfig = {
    ...seasonConfig,
    tomcastConfig: {
      ...seasonConfig.tomcastConfig,
      strategy: 'standard',
      firstApplicationThreshold: SCIENTIFIC_MODEL_DEFAULTS.tomcastFirstThreshold,
      subsequentApplicationThreshold: SCIENTIFIC_MODEL_DEFAULTS.tomcastSubsequentThreshold,
    },
    bacterialSpotConfig: {
      ...seasonConfig.bacterialSpotConfig,
      threshold: DEFAULT_BACTERIAL_SPOT_CONFIG.threshold,
    },
    heuristicThresholds: {
      bacterialSpeck48hHours: SCIENTIFIC_MODEL_DEFAULTS.bacterialSpeck48hHours,
      botrytis48hHours: SCIENTIFIC_MODEL_DEFAULTS.botrytis48hHours,
      leafMold48hHours: SCIENTIFIC_MODEL_DEFAULTS.leafMold48hHours,
      powderyMildew48hHours: SCIENTIFIC_MODEL_DEFAULTS.powderyMildew48hHours,
    },
  };

  const scientificResult = runHistoricalSeasonAnalysis({
    weather,
    seasonConfig: scientificConfig,
    fungicideJournal,
    observations,
  });

  const experimentalResult = runHistoricalSeasonAnalysis({
    weather,
    seasonConfig: scientificConfig,
    fungicideJournal,
    observations,
    experimentalOverrides: experimentalParameters,
  });

  const totalConfirmedCases = scientificResult.seasonObservations.filter(
    (o) => o.diagnosisStatus === 'confirmed'
  ).length;
  const singleCaseGuardTriggered = totalConfirmedCases <= 1;

  const warnings: string[] = [];
  if (singleCaseGuardTriggered) {
    warnings.push('calibration_single_case_guard');
  }
  if (seasonConfig.datasetSplitRole === 'unassigned') {
    warnings.push('calibration_dataset_role_unassigned');
  }

  return {
    id: `cal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestampIso: nowIso,
    fieldId: seasonConfig.fieldId,
    fieldName: seasonConfig.fieldName,
    year: seasonConfig.year,
    datasetSplitRole: seasonConfig.datasetSplitRole,
    weatherSource: scientificResult.weatherSourceSummary,
    modelVersions: { ...MODEL_VERSIONS },
    scientificParameters: { ...SCIENTIFIC_MODEL_DEFAULTS },
    experimentalParameters: {
      ...SCIENTIFIC_MODEL_DEFAULTS,
      ...experimentalParameters,
    },
    scientificEvaluations: scientificResult.modelEvaluations,
    experimentalEvaluations: experimentalResult.modelEvaluations,
    singleCaseGuardTriggered,
    warnings,
  };
}

/**
 * Pure factual economic comparison calculator.
 * Computes ONLY direct arithmetic from user-entered numbers.
 * NEVER invents or extrapolates savings or yield gains when actual comparative data are absent!
 */
export function evaluateEconomicComparison(
  records: EconomicSeasonRecord[]
): {
  rows: EconomicComparisonComputedRow[];
  hasSufficientComparativeData: boolean;
} {
  const rows: EconomicComparisonComputedRow[] = records.map((record) => {
    const hasProd =
      record.productCostTotal !== null && Number.isFinite(record.productCostTotal);
    const hasApp =
      record.applicationCostTotal !== null && Number.isFinite(record.applicationCostTotal);
    const totalProtectionCost =
      hasProd && hasApp
        ? Math.round((record.productCostTotal! + record.applicationCostTotal!) * 100) / 100
        : hasProd
          ? Math.round(record.productCostTotal! * 100) / 100
          : hasApp
            ? Math.round(record.applicationCostTotal! * 100) / 100
            : null;

    const costPerSpray =
      totalProtectionCost !== null &&
      record.sprayCount !== null &&
      record.sprayCount > 0
        ? Math.round((totalProtectionCost / record.sprayCount) * 100) / 100
        : null;

    const marketableYieldTonsPerHa =
      record.actualYieldTonsPerHa !== null &&
      record.marketableSharePercent !== null &&
      Number.isFinite(record.actualYieldTonsPerHa) &&
      Number.isFinite(record.marketableSharePercent)
        ? Math.round(
            ((record.actualYieldTonsPerHa * record.marketableSharePercent) / 100) * 100
          ) / 100
        : null;

    const protectionCostPerTon =
      totalProtectionCost !== null &&
      record.actualYieldTonsPerHa !== null &&
      record.actualYieldTonsPerHa > 0
        ? Math.round((totalProtectionCost / record.actualYieldTonsPerHa) * 100) / 100
        : null;

    return {
      record,
      totalProtectionCost,
      costPerSpray,
      marketableYieldTonsPerHa,
      protectionCostPerTon,
    };
  });

  // Comparative summary is ONLY considered present when >= 2 actual records with entered cost or yield exist
  const validActuals = rows.filter(
    (r) => r.totalProtectionCost !== null || r.record.actualYieldTonsPerHa !== null
  );

  return {
    rows,
    hasSufficientComparativeData: validActuals.length >= 2,
  };
}
