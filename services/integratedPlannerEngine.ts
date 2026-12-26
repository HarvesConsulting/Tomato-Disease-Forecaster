import type {
  BacterialSpeckForecastResult,
  BacterialSpotForecastResult,
  BlitecastForecastResult,
  BotrytisForecastResult,
  DailyData,
  DiseaseProtectionEvaluation,
  ExtendedDiseaseKey,
  FungicideApplicationEntry,
  FungicideProtectionSummary,
  HourlyData,
  LeafMoldForecastResult,
  OtherDiseasesForecastBundle,
  PotentialMergeAdvisory,
  PredictionInput,
  ProtectionInfectionRiskLevel,
  RiskDay,
  TankMixCompatibilityRule,
  TomcastForecastResult,
  TreatmentMergeStatus,
  TreatmentUrgencyLevel,
  UnifiedDiseaseRiskSummary,
} from '../types';
import { isTomcastDisease, TOMCAST_DISEASES } from './tomcastEngine';
import type { DiseaseRiskDaySignal } from './fungicideProtectionEngine';
import {
  compareDateStrings,
  diffCalendarDays,
  fieldLocalToLegacyDate,
  formatCalendarDateDDMMYYYY,
  isValidDateString,
} from './timezoneUtils';
import { calculateBacterialSpeckForecast } from './bacterialSpeckEngine';
import { calculateBotrytisForecast } from './botrytisEngine';
import { calculateLeafMoldForecast } from './leafMoldEngine';
import { calculatePowderyMildewForecast } from './powderyMildewEngine';

export const AGRONOMIST_MERGE_CONFIRMATION_TEXT_UK =
  "Потенційне об'єднання обробок. Потребує підтвердження агрономом";

export const DEFAULT_LEGACY_FIELD_ID = 'default-field';

/**
 * Non-destructive migration helper: stamps legacy journal entries that lack a `fieldId`
 * with a default field identifier without mutating existing field-scoped entries.
 */
export function migrateLegacyJournalFieldIds(
  journal: FungicideApplicationEntry[],
  defaultFieldId: string = DEFAULT_LEGACY_FIELD_ID
): FungicideApplicationEntry[] {
  return journal.map((entry) =>
    entry.fieldId && entry.fieldId.trim().length > 0
      ? entry
      : { ...entry, fieldId: defaultFieldId }
  );
}

/**
 * Strict multi-field isolation filter for the fungicide treatment journal.
 *
 * Rules:
 * - If `fieldId` is specified:
 *   - Entries with `entry.fieldId === fieldId` are INCLUDED.
 *   - Entries with a DIFFERENT `entry.fieldId` are STRICTLY EXCLUDED (Field A NEVER affects Field B).
 *   - Legacy entries without `fieldId` are INCLUDED only when `includeLegacyUnscoped` is true (default true
 *     for safe backward-compatible migration of pre-existing localStorage entries).
 * - If `fieldId` is omitted:
 *   - Entries without `fieldId` or matching `DEFAULT_LEGACY_FIELD_ID` are INCLUDED;
 *     entries explicitly scoped to another field are excluded.
 */
export function filterFungicideJournalForField(
  journal: FungicideApplicationEntry[] | undefined | null,
  fieldId?: string | null,
  options?: { includeLegacyUnscoped?: boolean }
): FungicideApplicationEntry[] {
  if (!Array.isArray(journal) || journal.length === 0) return [];
  const normalizedFieldId = fieldId?.trim() || null;
  const includeLegacyUnscoped = options?.includeLegacyUnscoped ?? true;

  return journal.filter((entry) => {
    if (!entry || !isValidDateString(entry.applicationDate)) return false;
    const entryField = entry.fieldId?.trim() || null;
    if (normalizedFieldId) {
      if (entryField === normalizedFieldId) return true;
      if (entryField === null) return includeLegacyUnscoped;
      return false;
    }
    return entryField === null || entryField === DEFAULT_LEGACY_FIELD_ID;
  });
}

/**
 * Extracts sorted unique dates of EXECUTED fungicide applications targeting at least one
 * disease in `targetDiseases`, strictly isolated by `fieldId` and bounded by optional `cutoffDate`.
 *
 * CRITICAL:
 * - Planned treatments (`status === 'planned'`) are NEVER returned.
 * - Sprays targeting unrelated diseases are NEVER returned.
 * - Sprays from other fields (`fieldId` mismatch) are NEVER returned.
 */
export function extractExecutedSprayDatesForDiseases(
  journal: FungicideApplicationEntry[] | undefined | null,
  targetDiseases: readonly ExtendedDiseaseKey[],
  options?: {
    fieldId?: string | null;
    cutoffDate?: string | null;
    includeLegacyUnscoped?: boolean;
  }
): string[] {
  const fieldScoped = filterFungicideJournalForField(journal, options?.fieldId, {
    includeLegacyUnscoped: options?.includeLegacyUnscoped,
  });
  const targetSet = new Set<string>(targetDiseases);
  const cutoff = options?.cutoffDate && isValidDateString(options.cutoffDate)
    ? options.cutoffDate
    : null;

  const dates = new Set<string>();
  for (const entry of fieldScoped) {
    if (entry.status !== 'executed') continue;
    if (cutoff && compareDateStrings(entry.applicationDate, cutoff) > 0) continue;
    const matchesTarget = entry.targetDiseases.some((d) => targetSet.has(d));
    if (matchesTarget) {
      dates.add(entry.applicationDate);
    }
  }

  return Array.from(dates).sort(compareDateStrings);
}

export interface UnifiedRiskExtractionInput {
  inputs: PredictionInput;
  requestedDaily: DailyData[];
  hourly: HourlyData[];
  requestedStartDate: string;
  requestedEndDate: string;
  fieldToday: string;
  tomcast: TomcastForecastResult | null;
  blitecast: BlitecastForecastResult | null;
  otherDiseaseModels: OtherDiseasesForecastBundle | null;
}

export interface UnifiedRiskExtractionOutput {
  diseaseRiskLevels: Partial<Record<ExtendedDiseaseKey, ProtectionInfectionRiskLevel>>;
  diseaseDailyRiskSignals: Partial<Record<ExtendedDiseaseKey, DiseaseRiskDaySignal[]>>;
  unifiedDiseaseRisks: Partial<Record<ExtendedDiseaseKey, UnifiedDiseaseRiskSummary>>;
  allRiskDays: { diseaseName: string; riskDays: RiskDay[] }[];
  diseaseRiskDays: Record<string, number>;
  diseaseInsufficientDataDays: Record<string, number>;
}

function toLegacyDate(localDate: string): Date {
  return fieldLocalToLegacyDate(localDate, 12, 0);
}

/**
 * Evaluates daily heuristic risk days for the 4 Stage-5 heuristic models using their exact
 * dedicated engines over each requested day's rolling 48h window (never legacy heuristics!).
 */
function buildDailyHeuristicSeries(
  disease:
    | 'Pseudomonas syringae pv. tomato'
    | 'Botrytis cinerea'
    | 'Passalora fulva'
    | 'Leveillula taurica',
  requestedDaily: DailyData[],
  hourly: HourlyData[],
  inputs: PredictionInput
): {
  riskDays: RiskDay[];
  signals: DiseaseRiskDaySignal[];
  insufficientDaysCount: number;
} {
  const hourlyByDate = new Map<string, HourlyData[]>();
  for (const h of hourly) {
    const bucket = hourlyByDate.get(h.localDate);
    if (bucket) bucket.push(h);
    else hourlyByDate.set(h.localDate, [h]);
  }

  const allDatesSorted = Array.from(hourlyByDate.keys()).sort(compareDateStrings);
  const getRollingWindowHours = (localDate: string): HourlyData[] => {
    const idx = allDatesSorted.indexOf(localDate);
    const out: HourlyData[] = [];
    const candidateDates =
      idx >= 0
        ? allDatesSorted.slice(Math.max(0, idx - 2), idx + 1)
        : [localDate];
    for (const dStr of candidateDates) {
      const chunk = hourlyByDate.get(dStr);
      if (chunk) out.push(...chunk);
    }
    return out;
  };

  const riskDays: RiskDay[] = [];
  const signals: DiseaseRiskDaySignal[] = [];
  let insufficientDaysCount = 0;

  for (const day of requestedDaily) {
    const winHourly = getRollingWindowHours(day.localDate);
    const isDayIncomplete = day.completenessPercent < 75 || winHourly.length === 0;
    if (isDayIncomplete) {
      insufficientDaysCount++;
      signals.push({
        localDate: day.localDate,
        infectionRiskLevel: 'unknown',
        infectionRiskIndex: null,
      });
      continue;
    }

    let level: 'low' | 'moderate' | 'elevated' = 'low';
    let peakHours = 0;

    if (disease === 'Pseudomonas syringae pv. tomato') {
      const res: BacterialSpeckForecastResult = calculateBacterialSpeckForecast({
        hourly: winHourly,
        requestedStartDate: day.localDate,
        requestedEndDate: day.localDate,
        mode: 'archive',
        cultivationContext: inputs.cultivationContext,
        warningThreshold48h: inputs.heuristicThresholds?.bacterialSpeck48hHours,
      });
      level = res.projectedLevel;
      peakHours = res.projectedPeakFavorable48h;
    } else if (disease === 'Botrytis cinerea') {
      const res: BotrytisForecastResult = calculateBotrytisForecast({
        hourly: winHourly,
        requestedStartDate: day.localDate,
        requestedEndDate: day.localDate,
        mode: 'archive',
        cultivationContext: inputs.cultivationContext,
        warningThreshold48h: inputs.heuristicThresholds?.botrytis48hHours,
      });
      level = res.projectedLevel;
      peakHours = res.projectedPeakWet18to24_48h;
    } else if (disease === 'Passalora fulva') {
      const res: LeafMoldForecastResult = calculateLeafMoldForecast({
        hourly: winHourly,
        requestedStartDate: day.localDate,
        requestedEndDate: day.localDate,
        mode: 'archive',
        cultivationContext: inputs.cultivationContext,
        warningThreshold48h: inputs.heuristicThresholds?.leafMold48hHours,
      });
      level = res.projectedLevel;
      peakHours = res.projectedPeakFavorable48h;
    } else {
      const res = calculatePowderyMildewForecast({
        hourly: winHourly,
        requestedStartDate: day.localDate,
        requestedEndDate: day.localDate,
        mode: 'archive',
        cultivationContext: inputs.cultivationContext,
        warningThreshold48h: inputs.heuristicThresholds?.powderyMildew48hHours,
      });
      level = res.projectedLevel;
      peakHours = res.projectedPeakFavorable48h;
    }

    const mappedLevel: ProtectionInfectionRiskLevel =
      level === 'elevated' ? 'high' : level === 'moderate' ? 'moderate' : 'low';
    signals.push({
      localDate: day.localDate,
      infectionRiskLevel: mappedLevel,
      infectionRiskIndex:
        mappedLevel === 'high' ? 85 : mappedLevel === 'moderate' ? 50 : 15,
    });

    if (level === 'elevated') {
      riskDays.push({
        date: toLegacyDate(day.localDate),
        localDate: day.localDate,
        favorableHours: peakHours,
      });
    }
  }

  return { riskDays, signals, insufficientDaysCount };
}

/**
 * Single Source of Truth for meteorological disease risk across all modules.
 *
 * Maps every selected disease strictly to its scientific/dedicated model:
 * - Phytophthora infestans -> BLITECAST (Wallin + Hyre)
 * - Alternaria solani / Septoria lycopersici / Colletotrichum spp. -> TOMCAST (DSV)
 * - Xanthomonas campestris -> Marcuzzo (2009) SE
 * - Pseudomonas syringae pv. tomato / Botrytis cinerea / Passalora fulva / Leveillula taurica
 *   -> dedicated Stage-5 heuristic engines
 *
 * Missing weather data is NEVER silently mapped to low/no risk.
 */
export function buildUnifiedDiseaseRiskAssessments(
  params: UnifiedRiskExtractionInput
): UnifiedRiskExtractionOutput {
  const { inputs, requestedDaily, hourly, requestedStartDate, tomcast, blitecast, otherDiseaseModels } =
    params;

  const diseaseRiskLevels: Partial<Record<ExtendedDiseaseKey, ProtectionInfectionRiskLevel>> = {};
  const diseaseDailyRiskSignals: Partial<Record<ExtendedDiseaseKey, DiseaseRiskDaySignal[]>> = {};
  const unifiedDiseaseRisks: Partial<Record<ExtendedDiseaseKey, UnifiedDiseaseRiskSummary>> = {};
  const allRiskDays: { diseaseName: string; riskDays: RiskDay[] }[] = [];
  const diseaseRiskDays: Record<string, number> = {};
  const diseaseInsufficientDataDays: Record<string, number> = {};

  const dailyByDate = new Map(requestedDaily.map((d) => [d.localDate, d]));

  const minActionDate =
    inputs.mode === 'forecast'
      ? compareDateStrings(params.fieldToday, requestedStartDate) > 0
        ? params.fieldToday
        : requestedStartDate
      : requestedStartDate;

  // 1. BLITECAST -> Phytophthora infestans
  if (inputs.selectedDiseases.includes('Phytophthora infestans') && blitecast) {
    const key: ExtendedDiseaseKey = 'Phytophthora infestans';
    const insufficientDays = blitecast.displaySeries.filter(
      (d) => d.hasIncompleteData || (dailyByDate.get(d.localDate)?.completenessPercent ?? 0) < 75
    ).length;
    const allDaysIncomplete =
      blitecast.displaySeries.length > 0 && insufficientDays === blitecast.displaySeries.length;

    let riskLevel: ProtectionInfectionRiskLevel;
    if (allDaysIncomplete) {
      riskLevel = 'unknown';
    } else if (
      blitecast.confirmedLateBlightNearby ||
      blitecast.projectedRiskStatus === 'confirmed_disease_alert' ||
      blitecast.projectedRiskStatus === 'high_pressure' ||
      blitecast.projectedRiskStatus === 'elevated_pressure' ||
      blitecast.projectedRiskStatus === 'first_signal_reached' ||
      blitecast.firstSignalReached
    ) {
      riskLevel = 'high';
    } else if (
      blitecast.projectedRiskStatus === 'warning' ||
      blitecast.projectedCumulativeSV >= 12 ||
      blitecast.projectedHyreFavorableDays >= 7
    ) {
      riskLevel = 'moderate';
    } else {
      riskLevel = 'low';
    }

    const riskDays: RiskDay[] = [];
    const signals: DiseaseRiskDaySignal[] = [];
    const actionDates: string[] = [];

    for (const d of blitecast.displaySeries) {
      const dayIncomplete =
        d.hasIncompleteData && (dailyByDate.get(d.localDate)?.completenessPercent ?? 100) < 75;
      const lvl = d.matrixResult?.level ?? null;
      const isAlertDay =
        blitecast.confirmedLateBlightNearby ||
        d.firstSignalActive ||
        (lvl !== null && lvl >= 1);

      const dayRiskLevel: ProtectionInfectionRiskLevel = dayIncomplete
        ? 'unknown'
        : isAlertDay
          ? 'high'
          : lvl === 0 || d.cumulativeSV >= 12 || d.hyre.cumulativeFavorableDays >= 7
            ? 'moderate'
            : 'low';

      const riskIdx =
        dayRiskLevel === 'unknown'
          ? null
          : blitecast.confirmedLateBlightNearby
            ? 100
            : lvl === 2
              ? 95
              : lvl === 1 || d.firstSignalActive
                ? 80
                : lvl === 0
                  ? 55
                  : Math.min(45, Math.round((d.cumulativeSV / 18) * 45));

      signals.push({
        localDate: d.localDate,
        infectionRiskLevel: dayRiskLevel,
        infectionRiskIndex: riskIdx,
      });

      if (isAlertDay && !dayIncomplete) {
        riskDays.push({
          date: toLegacyDate(d.localDate),
          localDate: d.localDate,
          favorableHours: d.dailySV > 0 ? d.dailySV : Math.max(1, d.last7DaysSV),
        });
      }
    }

    // Determine actionable dates strictly from BLITECAST signals — NEVER using historical 1975 5/7-day potato spray intervals!
    if (riskLevel === 'high') {
      if (blitecast.confirmedLateBlightNearby || blitecast.firstSignalAlreadyReachedBeforeForecast) {
        if (blitecast.displaySeries.length > 0) {
          const firstActionable = blitecast.displaySeries.find(
            (d) => compareDateStrings(d.localDate, minActionDate) >= 0
          );
          if (firstActionable) actionDates.push(firstActionable.localDate);
        }
      } else if (
        blitecast.firstSignalDate &&
        compareDateStrings(blitecast.firstSignalDate, minActionDate) >= 0
      ) {
        actionDates.push(blitecast.firstSignalDate);
      } else if (riskDays.length > 0) {
        const firstRisk = riskDays.find(
          (r) => r.localDate && compareDateStrings(r.localDate, minActionDate) >= 0
        );
        if (firstRisk?.localDate) actionDates.push(firstRisk.localDate);
      }
    }

    const urgency: TreatmentUrgencyLevel =
      blitecast.confirmedLateBlightNearby ||
      blitecast.projectedRiskStatus === 'high_pressure' ||
      blitecast.firstSignalAlreadyReachedBeforeForecast
        ? 'urgent'
        : riskLevel === 'high'
          ? 'standard'
          : 'advisory';

    diseaseRiskLevels[key] = riskLevel;
    diseaseDailyRiskSignals[key] = signals;
    diseaseRiskDays[key] = riskDays.length;
    diseaseInsufficientDataDays[key] = insufficientDays;
    allRiskDays.push({ diseaseName: key, riskDays });
    unifiedDiseaseRisks[key] = {
      disease: key,
      sourceModel: 'blitecast',
      scientificTier: 'adapted_model',
      infectionRiskLevel: riskLevel,
      hasInsufficientData: insufficientDays > 0 || blitecast.qualitySummary.hasIncompleteHistory,
      insufficientDataDaysCount: insufficientDays,
      riskDays,
      recommendedActionDates: actionDates,
      urgency,
      suppressedByActiveProtection: false,
    };
  }

  // 2. TOMCAST -> Alternaria solani, Septoria lycopersici, Colletotrichum spp.
  if (tomcast) {
    const selectedTomcast = inputs.selectedDiseases.filter(isTomcastDisease);
    const incompleteDays = tomcast.displaySeries.filter(
      (d) => d.status === 'incomplete' || d.status === 'unknown'
    ).length;
    const allDaysIncomplete =
      tomcast.displaySeries.length > 0 && incompleteDays === tomcast.displaySeries.length;

    let riskLevel: ProtectionInfectionRiskLevel;
    if (allDaysIncomplete || tomcast.projectedStatus === 'unknown_baseline') {
      riskLevel = 'unknown';
    } else if (
      tomcast.projectedStatus === 'reached' ||
      tomcast.thresholdCrossing.alreadyReachedBeforeForecast ||
      tomcast.thresholdCrossing.reachedInWindow
    ) {
      riskLevel = 'high';
    } else if (
      tomcast.projectedStatus === 'approaching' ||
      tomcast.projectedStatus === 'accumulating'
    ) {
      riskLevel = 'moderate';
    } else if (tomcast.projectedStatus === 'incomplete') {
      riskLevel = 'unknown';
    } else {
      riskLevel = 'low';
    }

    const riskDays: RiskDay[] = [];
    const signals: DiseaseRiskDaySignal[] = [];

    for (const d of tomcast.displaySeries) {
      const isIncompleteDay = d.status === 'incomplete' || d.status === 'unknown';
      const dayLevel: ProtectionInfectionRiskLevel = isIncompleteDay
        ? 'unknown'
        : d.thresholdStatus === 'reached'
          ? 'high'
          : d.thresholdStatus === 'approaching' || d.thresholdStatus === 'accumulating'
            ? 'moderate'
            : d.thresholdStatus === 'unknown_baseline' || d.thresholdStatus === 'incomplete'
              ? 'unknown'
              : 'low';

      signals.push({
        localDate: d.periodDate,
        infectionRiskLevel: dayLevel,
        infectionRiskIndex: dayLevel === 'unknown' ? null : Math.min(100, Math.round(d.thresholdProgress)),
      });

      if (d.thresholdStatus === 'reached' && !isIncompleteDay) {
        riskDays.push({
          date: toLegacyDate(d.periodDate),
          localDate: d.periodDate,
          favorableHours: d.wetHours,
        });
      }
    }

    const actionDates: string[] = [];
    if (riskLevel === 'high') {
      const rawCrossing = tomcast.thresholdCrossing.alreadyReachedBeforeForecast
        ? minActionDate
        : tomcast.thresholdCrossing.crossingDate;
      if (rawCrossing && compareDateStrings(rawCrossing, minActionDate) >= 0) {
        actionDates.push(rawCrossing);
      } else if (
        tomcast.thresholdCrossing.alreadyReachedBeforeForecast &&
        tomcast.displaySeries.length > 0
      ) {
        actionDates.push(minActionDate);
      }
    }

    const urgency: TreatmentUrgencyLevel = tomcast.thresholdCrossing.alreadyReachedBeforeForecast
      ? 'urgent'
      : riskLevel === 'high'
        ? 'standard'
        : 'advisory';

    for (const td of selectedTomcast) {
      diseaseRiskLevels[td] = riskLevel;
      diseaseDailyRiskSignals[td] = signals;
      diseaseRiskDays[td] = riskDays.length;
      diseaseInsufficientDataDays[td] = incompleteDays;
      allRiskDays.push({ diseaseName: td, riskDays });
      unifiedDiseaseRisks[td] = {
        disease: td,
        sourceModel: 'tomcast',
        scientificTier: 'validated_model',
        infectionRiskLevel: riskLevel,
        hasInsufficientData:
          incompleteDays > 0 || tomcast.qualitySummary.hasIncompleteAccumulation || tomcast.baselineUnknown,
        insufficientDataDaysCount: incompleteDays,
        riskDays,
        recommendedActionDates: actionDates,
        urgency,
        suppressedByActiveProtection: false,
      };
    }
  }

  // 3. Marcuzzo (2009) -> Xanthomonas campestris
  const bSpot: BacterialSpotForecastResult | null | undefined = otherDiseaseModels?.bacterialSpot;
  if (inputs.selectedDiseases.includes('Xanthomonas campestris') && bSpot) {
    const key: ExtendedDiseaseKey = 'Xanthomonas campestris';
    const incompleteDays = bSpot.displaySeries.filter((d) => d.status === 'incomplete').length;
    const allDaysIncomplete =
      bSpot.displaySeries.length > 0 && incompleteDays === bSpot.displaySeries.length;

    const riskLevel: ProtectionInfectionRiskLevel = allDaysIncomplete
      ? 'unknown'
      : bSpot.thresholdReached
        ? 'high'
        : bSpot.projectedCycleSE >= bSpot.activeThreshold * 0.65
          ? 'moderate'
          : 'low';

    const riskDays: RiskDay[] = [];
    const signals: DiseaseRiskDaySignal[] = [];

    for (const d of bSpot.displaySeries) {
      const isIncompleteDay = d.status === 'incomplete';
      const pct = Math.min(100, Math.round((d.cycleAccumulatedSE / bSpot.activeThreshold) * 100));
      const dayLevel: ProtectionInfectionRiskLevel = isIncompleteDay
        ? 'unknown'
        : d.cycleAccumulatedSE >= bSpot.activeThreshold
          ? 'high'
          : pct >= 65
            ? 'moderate'
            : 'low';

      signals.push({
        localDate: d.localDate,
        infectionRiskLevel: dayLevel,
        infectionRiskIndex: dayLevel === 'unknown' ? null : pct,
      });

      if (dayLevel === 'high') {
        riskDays.push({
          date: toLegacyDate(d.localDate),
          localDate: d.localDate,
          favorableHours: d.leafWetnessHours ?? 0,
        });
      }
    }

    const actionDates: string[] = [];
    if (riskLevel === 'high') {
      const targetDate = bSpot.thresholdAlreadyReachedBeforeForecast
        ? minActionDate
        : bSpot.thresholdCrossingDate;
      if (targetDate && compareDateStrings(targetDate, minActionDate) >= 0) {
        actionDates.push(targetDate);
      }
    }

    const urgency: TreatmentUrgencyLevel = bSpot.thresholdAlreadyReachedBeforeForecast
      ? 'urgent'
      : riskLevel === 'high'
        ? 'standard'
        : 'advisory';

    diseaseRiskLevels[key] = riskLevel;
    diseaseDailyRiskSignals[key] = signals;
    diseaseRiskDays[key] = riskDays.length;
    diseaseInsufficientDataDays[key] = incompleteDays;
    allRiskDays.push({ diseaseName: key, riskDays });
    unifiedDiseaseRisks[key] = {
      disease: key,
      sourceModel: 'marcuzzo_2009',
      scientificTier: 'validated_model',
      infectionRiskLevel: riskLevel,
      hasInsufficientData: incompleteDays > 0 || bSpot.qualitySummary.hasIncompleteHistory,
      insufficientDataDaysCount: incompleteDays,
      riskDays,
      recommendedActionDates: actionDates,
      urgency,
      suppressedByActiveProtection: false,
    };
  }

  // 4. Dedicated Stage-5 Heuristic Models (Pseudomonas, Botrytis, Passalora, Leveillula)
  const heuristicSpecs: {
    disease:
      | 'Pseudomonas syringae pv. tomato'
      | 'Botrytis cinerea'
      | 'Passalora fulva'
      | 'Leveillula taurica';
    sourceModel: UnifiedDiseaseRiskSummary['sourceModel'];
    result:
      | {
          currentLevel: 'low' | 'moderate' | 'elevated';
          projectedLevel: 'low' | 'moderate' | 'elevated';
          qualitySummary: { hasIncompleteData: boolean; dataCompletenessPercent: number };
        }
      | null
      | undefined;
  }[] = [
    {
      disease: 'Pseudomonas syringae pv. tomato',
      sourceModel: 'bacterial_speck_48h',
      result: otherDiseaseModels?.bacterialSpeck,
    },
    {
      disease: 'Botrytis cinerea',
      sourceModel: 'botrytis_48h',
      result: otherDiseaseModels?.botrytis,
    },
    {
      disease: 'Passalora fulva',
      sourceModel: 'leaf_mold_48h',
      result: otherDiseaseModels?.leafMold,
    },
    {
      disease: 'Leveillula taurica',
      sourceModel: 'powdery_mildew_48h',
      result: otherDiseaseModels?.powderyMildew,
    },
  ];

  for (const spec of heuristicSpecs) {
    if (!inputs.selectedDiseases.includes(spec.disease) || !spec.result) continue;
    const { riskDays, signals, insufficientDaysCount } = buildDailyHeuristicSeries(
      spec.disease,
      requestedDaily,
      hourly,
      inputs
    );
    const allIncomplete =
      requestedDaily.length > 0 && insufficientDaysCount === requestedDaily.length;
    const level: ProtectionInfectionRiskLevel = allIncomplete
      ? 'unknown'
      : spec.result.projectedLevel === 'elevated' || spec.result.currentLevel === 'elevated'
        ? 'high'
        : spec.result.projectedLevel === 'moderate' || spec.result.currentLevel === 'moderate'
          ? 'moderate'
          : 'low';

    const actionDates: string[] = [];
    if (level === 'high') {
      const firstActionableRisk = riskDays.find(
        (rd) => rd.localDate && compareDateStrings(rd.localDate, minActionDate) >= 0
      );
      if (firstActionableRisk?.localDate) {
        actionDates.push(firstActionableRisk.localDate);
      } else if (requestedDaily.length > 0) {
        const fallback = requestedDaily.find(
          (d) => compareDateStrings(d.localDate, minActionDate) >= 0
        );
        if (fallback) actionDates.push(fallback.localDate);
      }
    }

    diseaseRiskLevels[spec.disease] = level;
    diseaseDailyRiskSignals[spec.disease] = signals;
    diseaseRiskDays[spec.disease] = riskDays.length;
    diseaseInsufficientDataDays[spec.disease] = insufficientDaysCount;
    allRiskDays.push({ diseaseName: spec.disease, riskDays });
    unifiedDiseaseRisks[spec.disease] = {
      disease: spec.disease,
      sourceModel: spec.sourceModel,
      scientificTier: 'heuristic_model',
      infectionRiskLevel: level,
      hasInsufficientData: insufficientDaysCount > 0 || spec.result.qualitySummary.hasIncompleteData,
      insufficientDataDaysCount: insufficientDaysCount,
      riskDays,
      recommendedActionDates: actionDates,
      urgency: spec.result.currentLevel === 'elevated' ? 'urgent' : level === 'high' ? 'standard' : 'advisory',
      suppressedByActiveProtection: false,
    };
  }

  return {
    diseaseRiskLevels,
    diseaseDailyRiskSignals,
    unifiedDiseaseRisks,
    allRiskDays,
    diseaseRiskDays,
    diseaseInsufficientDataDays,
  };
}

/**
 * Evaluates whether residual fungicide protection currently suppresses an automatic
 * spray recommendation for a given disease.
 *
 * CRITICAL:
 * - Fungicide protection NEVER alters or reduces the disease's meteorological infectionRiskLevel.
 * - Active protection (`basicStatus === 'active'`) suppresses automatic spray recommendation
 *   UNLESS confirmed field symptoms are present OR rain started before rainfastness.
 */
export function isSpraySuppressedByResidualProtection(
  protection: DiseaseProtectionEvaluation | undefined | null
): { suppressed: boolean; reasonCode?: string } {
  if (!protection) return { suppressed: false };
  if (protection.recommendation.confirmedSymptomsPresent) {
    return { suppressed: false, reasonCode: 'CONFIRMED_SYMPTOMS_OVERRIDE' };
  }
  if (protection.rainAnalysis?.rainStartedBeforeRainfastness) {
    return { suppressed: false, reasonCode: 'RAINFASTNESS_COMPROMISED' };
  }
  if (protection.basicStatus === 'active') {
    return { suppressed: true, reasonCode: 'ACTIVE_RESIDUAL_PROTECTION' };
  }
  return { suppressed: false };
}

export interface PlannedTreatmentCandidate {
  id: string;
  localDate: string;
  diseases: ExtendedDiseaseKey[];
  productLabel: string;
  sourceModel: string;
  urgency: TreatmentUrgencyLevel;
  suitableWindowAvailable: boolean;
  protectionEvaluation?: DiseaseProtectionEvaluation | null;
  reasonCodes: string[];
}

export interface EvaluatedMergeDecision {
  shouldAutoMerge: boolean;
  targetLocalDate: string;
  compatibilityStatus: 'verified_compatible' | 'unverified_requires_confirmation' | 'incompatible';
  requiresAgronomistConfirmation: boolean;
  mergeStatus: TreatmentMergeStatus;
  advisory: PotentialMergeAdvisory | null;
  reasonCodes: string[];
}

function findVerifiedTankMixRule(
  productA: string,
  productB: string,
  rules: TankMixCompatibilityRule[] | undefined
): TankMixCompatibilityRule | null {
  if (!rules || rules.length === 0) return null;
  const a = productA.trim().toLowerCase();
  const b = productB.trim().toLowerCase();
  return (
    rules.find((r) => {
      const ra = r.productA.trim().toLowerCase();
      const rb = r.productB.trim().toLowerCase();
      return (ra === a && rb === b) || (ra === b && rb === a);
    }) ?? null
  );
}

export function hasSuitableSprayWindowOnDate(
  localDate: string,
  suitableHours: Record<string, string[]>
): boolean {
  const formatted = formatCalendarDateDDMMYYYY(localDate);
  const hours = suitableHours[formatted] ?? suitableHours[localDate] ?? [];
  return hours.length > 0;
}

/**
 * Evaluates whether two planned treatment candidates within a proximity window (<= 3 days)
 * may be safely merged, must be kept separate, or flagged as a potential merge requiring
 * agronomist confirmation.
 *
 * Enforces:
 * 1. NEVER unconditionally merges solely because |dateA - dateB| <= 3.
 * 2. NEVER delays an urgent treatment just to merge with a later date.
 * 3. NEVER shifts a treatment onto a date with NO suitable meteorological spray window.
 * 4. Checks compliance constraints (min interval, PHI, max seasonal applications, FRAC rotation).
 * 5. NEVER fabricates tank-mix compatibility or registration metadata:
 *    - Explicitly incompatible -> keep separate (`kept_separate_incompatible`).
 *    - Unverified / missing metadata -> DO NOT auto-merge; keep separate AND emit explicit
 *      `PotentialMergeAdvisory` with agronomist confirmation required.
 *    - Explicitly verified compatible + safe window + non-delayed urgency + compliant -> auto-merge allowed.
 */
export function evaluateSafeTreatmentMerge(params: {
  existing: PlannedTreatmentCandidate;
  incoming: PlannedTreatmentCandidate;
  suitableHours: Record<string, string[]>;
  verifiedTankMixRules?: TankMixCompatibilityRule[];
  maxProximityDays?: number;
}): EvaluatedMergeDecision {
  const { existing, incoming, suitableHours, verifiedTankMixRules, maxProximityDays = 3 } = params;
  const dayDiff = diffCalendarDays(incoming.localDate, existing.localDate);
  const absDayDiff = Math.abs(dayDiff);
  const reasonCodes: string[] = [];

  if (absDayDiff > maxProximityDays) {
    return {
      shouldAutoMerge: false,
      targetLocalDate: incoming.localDate,
      compatibilityStatus: 'unverified_requires_confirmation',
      requiresAgronomistConfirmation: false,
      mergeStatus: 'standalone',
      advisory: null,
      reasonCodes: ['OUTSIDE_PROXIMITY_WINDOW'],
    };
  }

  // Choose candidate target date: NEVER delay an urgent treatment to a later date!
  const earlier =
    compareDateStrings(existing.localDate, incoming.localDate) <= 0 ? existing : incoming;
  const later = earlier === existing ? incoming : existing;

  // If earlier is urgent and dates differ, target date MUST NOT be delayed past earlier.localDate
  let targetLocalDate = earlier.localDate;
  if (absDayDiff > 0) {
    if (earlier.urgency === 'urgent') {
      reasonCodes.push('URGENT_TREATMENT_CANNOT_BE_DELAYED');
      targetLocalDate = earlier.localDate;
    } else if (later.urgency === 'urgent') {
      // Later is urgent, earlier is non-urgent: never delay later, and check if earlier can stay earlier
      targetLocalDate = earlier.localDate;
    }
  }

  // Verify meteorological spray window on targetLocalDate
  const targetHasWindow = hasSuitableSprayWindowOnDate(targetLocalDate, suitableHours);
  if (!targetHasWindow) {
    // Try the other candidate's date ONLY if it does NOT delay an urgent treatment
    const altDate = targetLocalDate === earlier.localDate ? later.localDate : earlier.localDate;
    const altDelaysUrgent =
      compareDateStrings(altDate, earlier.localDate) > 0 && earlier.urgency === 'urgent';
    if (!altDelaysUrgent && hasSuitableSprayWindowOnDate(altDate, suitableHours)) {
      targetLocalDate = altDate;
    } else {
      reasonCodes.push('NO_SUITABLE_METEOROLOGICAL_SPRAY_WINDOW_ON_TARGET_DATE');
      return {
        shouldAutoMerge: false,
        targetLocalDate: incoming.localDate,
        compatibilityStatus: 'unverified_requires_confirmation',
        requiresAgronomistConfirmation: false,
        mergeStatus: 'kept_separate_urgent_or_window',
        advisory: null,
        reasonCodes,
      };
    }
  }

  // If shifting an urgent treatment backwards/forwards would conflict with urgency or window, keep separate
  if (absDayDiff > 0 && existing.urgency === 'urgent' && incoming.urgency === 'urgent') {
    reasonCodes.push('BOTH_URGENT_DIFFERENT_DATES');
    return {
      shouldAutoMerge: false,
      targetLocalDate: incoming.localDate,
      compatibilityStatus: 'unverified_requires_confirmation',
      requiresAgronomistConfirmation: false,
      mergeStatus: 'kept_separate_urgent_or_window',
      advisory: null,
      reasonCodes,
    };
  }

  // Check regulatory / label compliance constraints on either candidate
  const complianceIssues: string[] = [];
  for (const cand of [existing, incoming]) {
    const comp = cand.protectionEvaluation?.compliance;
    if (!comp) continue;
    if (comp.minIntervalViolatedIfSprayedNow) complianceIssues.push('MIN_INTERVAL_CONSTRAINT');
    if (comp.phiSafeIfSprayedNow === false) complianceIssues.push('PHI_CONSTRAINT');
    if (comp.maxApplicationsReached) complianceIssues.push('MAX_SEASONAL_APPLICATIONS_REACHED');
    if (comp.consecutiveSameFracWarning) complianceIssues.push('FRAC_ROTATION_WARNING');
  }
  if (complianceIssues.length > 0) {
    reasonCodes.push(...complianceIssues);
  }

  // Check tank-mix compatibility — NEVER fabricate compatibility!
  const sameProduct =
    existing.productLabel.trim().toLowerCase() === incoming.productLabel.trim().toLowerCase() &&
    !existing.productLabel.startsWith('__');

  let compatibilityStatus: 'verified_compatible' | 'unverified_requires_confirmation' | 'incompatible' =
    'unverified_requires_confirmation';

  if (sameProduct) {
    compatibilityStatus = 'verified_compatible';
    reasonCodes.push('SAME_PRODUCT_SPECTRUM');
  } else {
    const rule = findVerifiedTankMixRule(
      existing.productLabel,
      incoming.productLabel,
      verifiedTankMixRules
    );
    if (!rule) {
      compatibilityStatus = 'unverified_requires_confirmation';
      reasonCodes.push('UNVERIFIED_TANK_MIX_COMPATIBILITY');
      reasonCodes.push('REGISTRATION_AND_LABEL_NOT_VERIFIED');
    } else if (!rule.compatible) {
      compatibilityStatus = 'incompatible';
      reasonCodes.push('INCOMPATIBLE_TANK_MIX');
    } else if (rule.cropRegistered === false) {
      compatibilityStatus = 'incompatible';
      reasonCodes.push('NOT_REGISTERED_FOR_CROP');
    } else {
      compatibilityStatus = 'verified_compatible';
      reasonCodes.push('VERIFIED_TANK_MIX_COMPATIBLE');
    }
  }

  const combinedDiseases = Array.from(
    new Set<ExtendedDiseaseKey>([...existing.diseases, ...incoming.diseases])
  );
  const candidateProducts = Array.from(
    new Set<string>([existing.productLabel, incoming.productLabel])
  );

  if (compatibilityStatus === 'incompatible') {
    return {
      shouldAutoMerge: false,
      targetLocalDate: incoming.localDate,
      compatibilityStatus,
      requiresAgronomistConfirmation: false,
      mergeStatus: 'kept_separate_incompatible',
      advisory: {
        candidateDate: targetLocalDate,
        targetDiseases: combinedDiseases,
        candidateProducts,
        dayDifference: absDayDiff,
        compatibilityStatus,
        requiresAgronomistConfirmation: false,
        canAutoMerge: false,
        reasonCodes,
      },
      reasonCodes,
    };
  }

  if (compatibilityStatus === 'verified_compatible' && complianceIssues.length === 0) {
    return {
      shouldAutoMerge: true,
      targetLocalDate,
      compatibilityStatus,
      requiresAgronomistConfirmation: false,
      mergeStatus: 'merged_verified',
      advisory: null,
      reasonCodes,
    };
  }

  // Unverified compatibility or compliance warning -> NEVER silently auto-merge!
  // Keep separate and emit explicit potential merge advisory requiring agronomist confirmation.
  const advisory: PotentialMergeAdvisory = {
    candidateDate: targetLocalDate,
    targetDiseases: combinedDiseases,
    candidateProducts,
    dayDifference: absDayDiff,
    compatibilityStatus,
    requiresAgronomistConfirmation: true,
    canAutoMerge: false,
    reasonCodes,
    confirmationNotice: AGRONOMIST_MERGE_CONFIRMATION_TEXT_UK,
  };

  return {
    shouldAutoMerge: false,
    targetLocalDate: incoming.localDate,
    compatibilityStatus,
    requiresAgronomistConfirmation: true,
    mergeStatus: 'potential_merge_requires_confirmation',
    advisory,
    reasonCodes,
  };
}

/**
 * Helper to pick the best available meteorological spray date without delaying an urgent
 * treatment or shifting onto a date that has NO suitable spray window.
 */
export function selectMeteorologicallySafeSprayDate(params: {
  triggerLocalDate: string;
  urgency: TreatmentUrgencyLevel;
  availableDates: string[];
  suitableHours: Record<string, string[]>;
}): { selectedLocalDate: string; suitableWindowAvailable: boolean } {
  const { triggerLocalDate, urgency, availableDates, suitableHours } = params;
  if (hasSuitableSprayWindowOnDate(triggerLocalDate, suitableHours)) {
    return { selectedLocalDate: triggerLocalDate, suitableWindowAvailable: true };
  }

  // If urgent, NEVER delay beyond triggerLocalDate; report explicitly that no suitable window exists on triggerLocalDate
  if (urgency === 'urgent') {
    return { selectedLocalDate: triggerLocalDate, suitableWindowAvailable: false };
  }

  // For standard urgency, look ahead at most 1 day for a suitable meteorological spray window
  const sortedDates = [...availableDates].sort(compareDateStrings);
  const nextSuitable = sortedDates.find(
    (d) =>
      compareDateStrings(d, triggerLocalDate) > 0 &&
      diffCalendarDays(d, triggerLocalDate) <= 1 &&
      hasSuitableSprayWindowOnDate(d, suitableHours)
  );
  if (nextSuitable) {
    return { selectedLocalDate: nextSuitable, suitableWindowAvailable: true };
  }

  return { selectedLocalDate: triggerLocalDate, suitableWindowAvailable: false };
}

export { TOMCAST_DISEASES };
