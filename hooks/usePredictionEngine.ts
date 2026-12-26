import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  PredictionInput,
  PredictionResult,
  DailyData,
  RainData,
  SprayTreatment,
  IntegratedTreatment,
  ExtendedDiseaseKey,
  LegacyComparativeSnapshot,
  PotentialMergeAdvisory,
} from '../types';
import {
  fetchCombinedWeather,
  computeMultiSpraySchedule,
  extractSuitableSprayHours,
  type CombinedWeatherResult,
} from '../services/weatherEngine';
import { WeatherApiError } from '../services/weatherQuality';
import {
  evaluateLateBlightDay,
  evaluateGrayMoldDay,
  evaluateBacterialDay,
} from '../services/diseaseModels';
import {
  TOMCAST_DISEASES,
  calculateTomcastForecast,
  isTomcastDisease,
  normalizeAndValidateTomcastConfig,
} from '../services/tomcastEngine';
import {
  calculateBlitecastForecast,
  normalizeAndValidateBlitecastConfig,
} from '../services/blitecastEngine';
import {
  calculateBacterialSpotForecast,
  normalizeAndValidateBacterialSpotConfig,
} from '../services/bacterialSpotEngine';
import { calculateBacterialSpeckForecast } from '../services/bacterialSpeckEngine';
import { calculateBotrytisForecast } from '../services/botrytisEngine';
import { calculateLeafMoldForecast } from '../services/leafMoldEngine';
import { calculatePowderyMildewForecast } from '../services/powderyMildewEngine';
import { evaluateFungicideProtection } from '../services/fungicideProtectionEngine';
import {
  buildUnifiedDiseaseRiskAssessments,
  evaluateSafeTreatmentMerge,
  extractExecutedSprayDatesForDiseases,
  filterFungicideJournalForField,
  hasSuitableSprayWindowOnDate,
  isSpraySuppressedByResidualProtection,
  selectMeteorologicallySafeSprayDate,
  type PlannedTreatmentCandidate,
} from '../services/integratedPlannerEngine';
import {
  addCalendarDays,
  compareDateStrings,
  diffCalendarDays,
  fieldLocalToLegacyDate,
  formatCalendarDateDDMMYYYY,
  isValidDateString,
  parseDDMMYYYYToDateStr,
} from '../services/timezoneUtils';
import React from 'react';
import {
  productInfo,
  productLinks,
  rotationLateBlight,
  rotationGrayMold,
  rotationBacteriosis,
} from '../constants';

const MAX_TOMCAST_HISTORY_DAYS = 180;

/**
 * Computes the earliest historical date needed to accumulate TOMCAST DSV
 * from either cropPlantingDate or lastTomcastApplicationDate (bounded to 180 days).
 */
export function resolveTomcastContextStartDate(
  inputs: PredictionInput
): string | undefined {
  const hasTomcastSelected = inputs.selectedDiseases.some(isTomcastDisease);
  if (!hasTomcastSelected) return undefined;

  const cfg = normalizeAndValidateTomcastConfig(inputs.tomcastConfig);
  const executedJournalTomcastDates = extractExecutedSprayDatesForDiseases(
    inputs.fungicideJournal,
    TOMCAST_DISEASES,
    { fieldId: inputs.fieldId }
  );
  const candidates: string[] = [];
  if (cfg.cropPlantingDate && isValidDateString(cfg.cropPlantingDate)) {
    candidates.push(cfg.cropPlantingDate);
  }
  if (cfg.lastTomcastApplicationDate && isValidDateString(cfg.lastTomcastApplicationDate)) {
    candidates.push(cfg.lastTomcastApplicationDate);
  }
  candidates.push(...executedJournalTomcastDates);

  if (candidates.length === 0) {
    // Even without planting/application date, Cornell 11:00 boundary needs 1 extra prior day
    return cfg.dayBoundary === 'cornell_11am' && isValidDateString(inputs.plantingDate)
      ? addCalendarDays(inputs.plantingDate, -1)
      : undefined;
  }

  let earliest = candidates.sort(compareDateStrings)[0];
  if (cfg.dayBoundary === 'cornell_11am') {
    earliest = addCalendarDays(earliest, -1);
  }

  if (isValidDateString(inputs.plantingDate)) {
    const minAllowed = addCalendarDays(inputs.plantingDate, -MAX_TOMCAST_HISTORY_DAYS);
    if (compareDateStrings(earliest, minAllowed) < 0) {
      earliest = minAllowed;
    }
  }
  return earliest;
}

/**
 * Computes the earliest historical date needed for BLITECAST (Wallin + Hyre):
 * requires 9 days prior to vegetationStartDate (or requested start) for Hyre's 10-day rainfall window.
 */
export function resolveBlitecastContextStartDate(
  inputs: PredictionInput
): string | undefined {
  if (!inputs.selectedDiseases.includes('Phytophthora infestans')) return undefined;

  const cfg = normalizeAndValidateBlitecastConfig(inputs.blitecastConfig);
  const anchor =
    cfg.vegetationStartDate && isValidDateString(cfg.vegetationStartDate)
      ? cfg.vegetationStartDate
      : isValidDateString(inputs.plantingDate)
        ? inputs.plantingDate
        : undefined;

  if (!anchor) return undefined;

  // 9 days before anchor ensures day 1 has a full 10-day rolling rainfall & 5-day temp window
  let earliest = addCalendarDays(anchor, -9);

  if (isValidDateString(inputs.plantingDate)) {
    const minAllowed = addCalendarDays(inputs.plantingDate, -MAX_TOMCAST_HISTORY_DAYS);
    if (compareDateStrings(earliest, minAllowed) < 0) {
      earliest = minAllowed;
    }
  }
  return earliest;
}

export function resolveBacterialSpotContextStartDate(
  inputs: PredictionInput
): string | undefined {
  if (!inputs.selectedDiseases.includes('Xanthomonas campestris')) return undefined;
  const cfg = normalizeAndValidateBacterialSpotConfig(inputs.bacterialSpotConfig);
  const executedBSpotDates = extractExecutedSprayDatesForDiseases(
    inputs.fungicideJournal,
    ['Xanthomonas campestris'],
    { fieldId: inputs.fieldId }
  );
  const candidates = [
    cfg.vegetationStartDate,
    cfg.lastConfirmedApplicationDate,
    ...executedBSpotDates,
  ].filter((d): d is string => Boolean(d && isValidDateString(d)));
  if (candidates.length === 0) return undefined;
  let earliest = candidates.sort(compareDateStrings)[0];
  if (isValidDateString(inputs.plantingDate)) {
    const minAllowed = addCalendarDays(inputs.plantingDate, -MAX_TOMCAST_HISTORY_DAYS);
    if (compareDateStrings(earliest, minAllowed) < 0) {
      earliest = minAllowed;
    }
  }
  return earliest;
}

const MAX_FUNGICIDE_CONTEXT_DAYS = 45;

export function resolveFungicideJournalContextStartDate(
  inputs: PredictionInput
): string | undefined {
  const candidates: string[] = [];
  const fieldScoped = filterFungicideJournalForField(inputs.fungicideJournal, inputs.fieldId);
  for (const entry of fieldScoped) {
    if (entry.status === 'executed' && isValidDateString(entry.applicationDate)) {
      candidates.push(entry.applicationDate);
    }
  }
  if (inputs.lastApplicationDate && isValidDateString(inputs.lastApplicationDate)) {
    candidates.push(inputs.lastApplicationDate);
  }
  if (candidates.length === 0) return undefined;
  let earliest = candidates.sort(compareDateStrings)[0];
  if (isValidDateString(inputs.plantingDate)) {
    const minAllowed = addCalendarDays(inputs.plantingDate, -MAX_FUNGICIDE_CONTEXT_DAYS);
    if (compareDateStrings(earliest, minAllowed) < 0) {
      earliest = minAllowed;
    }
  }
  return earliest;
}

export function resolveRequiredContextStartDate(
  inputs: PredictionInput
): string | undefined {
  const candidates = [
    resolveTomcastContextStartDate(inputs),
    resolveBlitecastContextStartDate(inputs),
    resolveBacterialSpotContextStartDate(inputs),
    resolveFungicideJournalContextStartDate(inputs),
  ].filter((d): d is string => Boolean(d));

  if (candidates.length === 0) return undefined;
  return candidates.sort(compareDateStrings)[0];
}

export interface PredictionErrorState {
  key: string;
  params?: Record<string, string | number>;
}

function toCanonicalDateStr(d: Date | string): string | null {
  if (typeof d === 'string') {
    if (isValidDateString(d)) return d;
    if (d.includes('.')) {
      try {
        return parseDDMMYYYYToDateStr(d);
      } catch {
        return null;
      }
    }
    return null;
  }
  if (d instanceof Date && !isNaN(d.getTime())) {
    return `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  return null;
}

// Helper from original Step4Results.js — updated to use canonical calendar date arithmetic (browser-TZ independent)
function getAdvancedTreatments(
  riskDates: (Date | string)[],
  minGap = 7,
  shortGap = 5
): { dateStr: string; date: Date; gap: number }[] {
  if (!riskDates || riskDates.length === 0) return [];

  const parsedDateStrings = Array.from(
    new Set(
      riskDates
        .map((d) => toCanonicalDateStr(d))
        .filter((s): s is string => s !== null)
    )
  ).sort(compareDateStrings);

  if (parsedDateStrings.length === 0) return [];

  const selected: { dateStr: string; date: Date; gap: number }[] = [];
  let i = 0;

  while (i < parsedDateStrings.length) {
    const current = parsedDateStrings[i];
    if (
      !selected.length ||
      diffCalendarDays(current, selected[selected.length - 1].dateStr) >=
        selected[selected.length - 1].gap
    ) {
      let streak = 1;
      let j = i + 1;
      while (
        j < parsedDateStrings.length &&
        diffCalendarDays(parsedDateStrings[j], parsedDateStrings[j - 1]) === 1
      ) {
        streak++;
        j++;
      }
      const gap = streak >= 4 ? shortGap : minGap;
      selected.push({ dateStr: current, date: fieldLocalToLegacyDate(current, 12, 0), gap });
    }
    i++;
  }

  return selected;
}

function getAccumulatedStats(
  diagnostics: DailyData[] = [],
  prevDateStr: string,
  currentDateStr: string,
  rainDaily: RainData[] = []
) {
  if (!prevDateStr || !currentDateStr || !isValidDateString(prevDateStr) || !isValidDateString(currentDateStr)) {
    return { rain: 0, condHours: 0, hasInsufficientData: false };
  }

  const rainEntries = rainDaily.filter(
    (entry) =>
      compareDateStrings(entry.localDate, prevDateStr) >= 0 &&
      compareDateStrings(entry.localDate, currentDateStr) <= 0
  );
  const condEntries = diagnostics.filter(
    (entry) =>
      compareDateStrings(entry.localDate, prevDateStr) >= 0 &&
      compareDateStrings(entry.localDate, currentDateStr) <= 0
  );

  const rainSum = rainEntries.reduce((sum, entry) => {
    const val = entry.precipitationSum ?? entry.rain;
    return sum + (typeof val === 'number' && Number.isFinite(val) ? val : 0);
  }, 0);
  const hoursSum = condEntries.reduce((sum, entry) => sum + (Number(entry.condHours) || 0), 0);
  const hasInsufficientData = condEntries.some((entry) =>
    Object.values(entry.modelDataStatus ?? {}).some((s) => s === 'insufficient_data')
  );

  return { rain: rainSum, condHours: hoursSum, hasInsufficientData };
}

function generateSprayTreatments(
  dateStrings: string[],
  rotation: string[],
  fullDiagnostics: DailyData[],
  fullRainDaily: RainData[],
  suitableHours: Record<string, string[]>,
  plantingDateStr: string,
  lastApplicationDateStr?: string
): SprayTreatment[] {
  return dateStrings.map((dateStr, i) => {
    const prevDateStr =
      i === 0 && lastApplicationDateStr
        ? lastApplicationDateStr
        : i > 0
          ? dateStrings[i - 1]
          : plantingDateStr;

    const formattedDate = formatCalendarDateDDMMYYYY(dateStr);
    const product = rotation[i % rotation.length];
    const recommendedHours = suitableHours[formattedDate] || [];
    const backData = getAccumulatedStats(fullDiagnostics, prevDateStr, dateStr, fullRainDaily);
    const intervalDays = diffCalendarDays(dateStr, prevDateStr);

    return {
      Дата: formattedDate,
      localDate: dateStr,
      Препарат: `${product} (${productInfo[product] || '—'})`,
      Рекомендація: productLinks[product]
        ? React.createElement(
            'a',
            {
              href: productLinks[product],
              target: '_blank',
              rel: 'noreferrer',
              className: 'text-blue-600 hover:underline',
            },
            'Деталі продукту'
          )
        : '—',
      Інтервал: intervalDays,
      'Рекомендовані години': recommendedHours.length ? recommendedHours.join(', ') : '—',
      backData,
    };
  });
}

/**
 * Pure prediction builder separated from React state for deterministic unit/integration testing.
 */
export function buildPredictionResult(
  inputs: PredictionInput,
  weather: CombinedWeatherResult
): PredictionResult {
  const { daily: fullDaily, hourly, rain: fullRain, meta } = weather;
  const requestedStart = meta.requestedPeriod.startDate;
  const requestedEnd = meta.requestedPeriod.endDate;

  // Separate context period from the user's selected analysis/forecast period
  const requestedDaily = fullDaily.filter(
    (d) =>
      compareDateStrings(d.localDate, requestedStart) >= 0 &&
      compareDateStrings(d.localDate, requestedEnd) <= 0
  );
  const contextDiagnostics = fullDaily.filter(
    (d) => compareDateStrings(d.localDate, requestedStart) < 0
  );
  const requestedRain = fullRain.filter(
    (r) =>
      compareDateStrings(r.localDate, requestedStart) >= 0 &&
      compareDateStrings(r.localDate, requestedEnd) <= 0
  );

  // Unmodified meteorological spray-window engine
  const suitableHours = extractSuitableSprayHours(hourly);
  const lastApplicationDateStr =
    inputs.lastApplicationDate && isValidDateString(inputs.lastApplicationDate)
      ? inputs.lastApplicationDate
      : undefined;

  // 1. Unified Field-Isolated Fungicide Journal Extraction (Single Source of Truth)
  // Planned sprays (`status === 'planned'`) NEVER feed cycle resets in TOMCAST or Marcuzzo.
  // Field A sprays NEVER leak into Field B.
  const fieldScopedJournal = filterFungicideJournalForField(
    inputs.fungicideJournal,
    inputs.fieldId
  );
  const executedTomcastDates = extractExecutedSprayDatesForDiseases(
    fieldScopedJournal,
    TOMCAST_DISEASES,
    { fieldId: inputs.fieldId, cutoffDate: requestedEnd }
  );
  const executedBacterialSpotDates = extractExecutedSprayDatesForDiseases(
    fieldScopedJournal,
    ['Xanthomonas campestris'],
    { fieldId: inputs.fieldId, cutoffDate: requestedEnd }
  );

  // 2. Scientific & Dedicated Mathematical Disease Models (Unmodified Formulas)
  // 2a. TOMCAST (Alternaria solani, Septoria lycopersici, Colletotrichum spp.)
  const selectedTomcastDiseases = inputs.selectedDiseases.filter(isTomcastDisease);
  const tomcastResult =
    selectedTomcastDiseases.length > 0
      ? calculateTomcastForecast({
          hourly,
          selectedDiseases: inputs.selectedDiseases,
          requestedStartDate: requestedStart,
          requestedEndDate: requestedEnd,
          fieldTimeZone: meta.timezone,
          fieldToday: meta.fieldToday,
          mode: inputs.mode,
          config: inputs.tomcastConfig,
          actualApplicationDates: executedTomcastDates,
        })
      : null;

  // 2b. Scientific BLITECAST (Wallin + Hyre) for Phytophthora infestans
  // Seasonal cumulative SV & Hyre favorable days NEVER reset after fungicide applications.
  const blitecastResult = inputs.selectedDiseases.includes('Phytophthora infestans')
    ? calculateBlitecastForecast({
        hourly,
        daily: fullDaily,
        requestedStartDate: requestedStart,
        requestedEndDate: requestedEnd,
        fieldTimeZone: meta.timezone,
        fieldToday: meta.fieldToday,
        mode: inputs.mode,
        config: inputs.blitecastConfig,
      })
    : null;

  // 2c. Validated Marcuzzo (2009) & Dedicated Stage-5 Heuristic Engines
  const bacterialSpotResult = inputs.selectedDiseases.includes('Xanthomonas campestris')
    ? calculateBacterialSpotForecast({
        daily: fullDaily,
        requestedStartDate: requestedStart,
        requestedEndDate: requestedEnd,
        mode: inputs.mode,
        config: inputs.bacterialSpotConfig,
        cultivationContext: inputs.cultivationContext,
        executedApplicationDates: executedBacterialSpotDates,
      })
    : null;

  const bacterialSpeckResult = inputs.selectedDiseases.includes('Pseudomonas syringae pv. tomato')
    ? calculateBacterialSpeckForecast({
        hourly,
        requestedStartDate: requestedStart,
        requestedEndDate: requestedEnd,
        mode: inputs.mode,
        cultivationContext: inputs.cultivationContext,
        warningThreshold48h: inputs.heuristicThresholds?.bacterialSpeck48hHours,
      })
    : null;

  const botrytisResult = inputs.selectedDiseases.includes('Botrytis cinerea')
    ? calculateBotrytisForecast({
        hourly,
        requestedStartDate: requestedStart,
        requestedEndDate: requestedEnd,
        mode: inputs.mode,
        cultivationContext: inputs.cultivationContext,
        warningThreshold48h: inputs.heuristicThresholds?.botrytis48hHours,
      })
    : null;

  const leafMoldResult = inputs.selectedDiseases.includes('Passalora fulva')
    ? calculateLeafMoldForecast({
        hourly,
        requestedStartDate: requestedStart,
        requestedEndDate: requestedEnd,
        mode: inputs.mode,
        cultivationContext: inputs.cultivationContext,
        warningThreshold48h: inputs.heuristicThresholds?.leafMold48hHours,
      })
    : null;

  const powderyMildewResult = inputs.selectedDiseases.includes('Leveillula taurica')
    ? calculatePowderyMildewForecast({
        hourly,
        requestedStartDate: requestedStart,
        requestedEndDate: requestedEnd,
        mode: inputs.mode,
        cultivationContext: inputs.cultivationContext,
        warningThreshold48h: inputs.heuristicThresholds?.powderyMildew48hHours,
      })
    : null;

  const hasAnyOtherDiseaseModel = Boolean(
    bacterialSpotResult ||
      bacterialSpeckResult ||
      botrytisResult ||
      leafMoldResult ||
      powderyMildewResult
  );

  const otherDiseaseModels = hasAnyOtherDiseaseModel
    ? {
        bacterialSpot: bacterialSpotResult,
        bacterialSpeck: bacterialSpeckResult,
        botrytis: botrytisResult,
        leafMold: leafMoldResult,
        powderyMildew: powderyMildewResult,
      }
    : null;

  // 3. Single Source of Truth Disease Risk Assessment (Zero Legacy Heuristic Coupling!)
  // Pipeline: Weather Data -> Mathematical Disease Model -> Risk Level
  const unified = buildUnifiedDiseaseRiskAssessments({
    inputs,
    requestedDaily,
    hourly,
    requestedStartDate: requestedStart,
    requestedEndDate: requestedEnd,
    fieldToday: meta.fieldToday,
    tomcast: tomcastResult,
    blitecast: blitecastResult,
    otherDiseaseModels,
  });

  const {
    diseaseRiskLevels,
    diseaseDailyRiskSignals,
    unifiedDiseaseRisks,
    allRiskDays,
    diseaseRiskDays,
    diseaseInsufficientDataDays,
  } = unified;

  // 4. Residual Fungicide Protection Assessment (Strictly Independent of Meteorological Risk!)
  // Pipeline: Risk Level -> Residual Fungicide Protection
  const mergedConfirmedSymptoms = {
    ...(inputs.fungicideProtectionConfig?.confirmedDiseaseSymptoms ?? {}),
  };
  if (inputs.blitecastConfig?.confirmedLateBlightNearby) {
    mergedConfirmedSymptoms['Phytophthora infestans'] = true;
  }

  const fungicideProtection = evaluateFungicideProtection({
    selectedDiseases: inputs.selectedDiseases as ExtendedDiseaseKey[],
    journal: fieldScopedJournal,
    fieldId: inputs.fieldId,
    legacyLastApplicationDate: inputs.lastApplicationDate,
    config: {
      ...inputs.fungicideProtectionConfig,
      confirmedDiseaseSymptoms: mergedConfirmedSymptoms,
    },
    cropStage: inputs.cultivationContext?.cropStage,
    hourly,
    daily: fullDaily,
    requestedStartDate: requestedStart,
    requestedEndDate: requestedEnd,
    fieldToday: meta.fieldToday,
    mode: inputs.mode,
    diseaseRiskLevels,
    diseaseDailyRiskSignals,
  });

  // 5. Protection-Aware & Meteorological-Window-Aware Spray Need Generation
  // Pipeline: Residual Fungicide Protection -> Spray Need -> Suitable Meteorological Spray Window
  const availableActionDates = requestedDaily
    .map((d) => d.localDate)
    .filter((ds) =>
      inputs.mode === 'forecast' ? compareDateStrings(ds, requestedStart) >= 0 : true
    );

  const candidates: (PlannedTreatmentCandidate & { sprayEntry: SprayTreatment })[] = [];
  const lateBlightTreatments: SprayTreatment[] = [];
  const otherDiseasesTreatments: { name: string; entries: SprayTreatment[] }[] = [];

  // 5a. Late Blight (BLITECAST-driven; NEVER uses 1975 5/7-day potato spray intervals or legacy computeMultiSpraySchedule)
  const lbSummary = unifiedDiseaseRisks['Phytophthora infestans'];
  if (lbSummary && lbSummary.infectionRiskLevel === 'high' && lbSummary.recommendedActionDates.length > 0) {
    const lbProt = fungicideProtection.byDisease['Phytophthora infestans'];
    const suppression = isSpraySuppressedByResidualProtection(lbProt);
    if (suppression.suppressed) {
      lbSummary.suppressedByActiveProtection = true;
      lbSummary.suppressionReasonCode = suppression.reasonCode;
    } else {
      const triggerDate = lbSummary.recommendedActionDates[0];
      const windowChoice = selectMeteorologicallySafeSprayDate({
        triggerLocalDate: triggerDate,
        urgency: lbSummary.urgency,
        availableDates: availableActionDates,
        suitableHours,
      });
      const built = generateSprayTreatments(
        [windowChoice.selectedLocalDate],
        rotationLateBlight,
        fullDaily,
        fullRain,
        suitableHours,
        inputs.plantingDate,
        lbProt?.lastExecutedApplication?.applicationDate ?? lastApplicationDateStr
      );
      if (built.length > 0) {
        lateBlightTreatments.push(built[0]);
        candidates.push({
          id: `cand-lb-${windowChoice.selectedLocalDate}`,
          localDate: windowChoice.selectedLocalDate,
          diseases: ['Phytophthora infestans'],
          productLabel: built[0].Препарат,
          sourceModel: 'blitecast',
          urgency: lbSummary.urgency,
          suitableWindowAvailable: windowChoice.suitableWindowAvailable,
          protectionEvaluation: lbProt ?? null,
          reasonCodes: ['BLITECAST_RISK_TRIGGER'],
          sprayEntry: built[0],
        });
      }
    }
  }

  // 5b. TOMCAST (Single shared advisory across Alternaria, Septoria, Colletotrichum — NEVER 3 duplicates!)
  if (tomcastResult && selectedTomcastDiseases.length > 0) {
    const unprotectedTomcastDiseases: ExtendedDiseaseKey[] = [];
    for (const td of selectedTomcastDiseases) {
      const tdSummary = unifiedDiseaseRisks[td];
      if (!tdSummary) continue;
      const tdProt = fungicideProtection.byDisease[td];
      const suppression = isSpraySuppressedByResidualProtection(tdProt);
      if (suppression.suppressed) {
        tdSummary.suppressedByActiveProtection = true;
        tdSummary.suppressionReasonCode = suppression.reasonCode;
      } else if (tdSummary.infectionRiskLevel === 'high' && tdSummary.recommendedActionDates.length > 0) {
        unprotectedTomcastDiseases.push(td);
      }
    }

    if (unprotectedTomcastDiseases.length > 0) {
      const firstSummary = unifiedDiseaseRisks[unprotectedTomcastDiseases[0]]!;
      const triggerDate = firstSummary.recommendedActionDates[0];
      const windowChoice = selectMeteorologicallySafeSprayDate({
        triggerLocalDate: triggerDate,
        urgency: firstSummary.urgency,
        availableDates: availableActionDates,
        suitableHours,
      });
      const alertDateStr = windowChoice.selectedLocalDate;
      const formattedDate = formatCalendarDateDDMMYYYY(alertDateStr);
      const recommendedHours = suitableHours[formattedDate] || [];
      const prevAnchor =
        tomcastResult.config.lastTomcastApplicationDate ??
        tomcastResult.config.cropPlantingDate ??
        inputs.plantingDate;
      const backData = getAccumulatedStats(fullDaily, prevAnchor, alertDateStr, fullRain);
      const intervalDays = Math.max(0, diffCalendarDays(alertDateStr, prevAnchor));

      const tomcastAdvisoryEntry: SprayTreatment = {
        Дата: formattedDate,
        localDate: alertDateStr,
        Препарат: '__TOMCAST_PRELIMINARY_ASSESSMENT__',
        Рекомендація: '—',
        Інтервал: intervalDays,
        'Рекомендовані години': recommendedHours.length ? recommendedHours.join(', ') : '—',
        backData: {
          ...backData,
          hasInsufficientData:
            backData.hasInsufficientData ||
            tomcastResult.qualitySummary.hasIncompleteAccumulation,
        },
      };

      otherDiseasesTreatments.push({
        name: unprotectedTomcastDiseases.join(', '),
        entries: [tomcastAdvisoryEntry],
      });

      candidates.push({
        id: `cand-tomcast-${alertDateStr}`,
        localDate: alertDateStr,
        diseases: unprotectedTomcastDiseases,
        productLabel: '__TOMCAST_PRELIMINARY_ASSESSMENT__',
        sourceModel: 'tomcast',
        urgency: firstSummary.urgency,
        suitableWindowAvailable: windowChoice.suitableWindowAvailable,
        protectionEvaluation: fungicideProtection.byDisease[unprotectedTomcastDiseases[0]] ?? null,
        reasonCodes: ['TOMCAST_DSV_THRESHOLD_REACHED'],
        sprayEntry: tomcastAdvisoryEntry,
      });
    }
  }

  // 5c. Marcuzzo (Xanthomonas) & Dedicated Stage-5 Heuristics (Botrytis, Pseudomonas, Passalora, Leveillula)
  const otherActionConfigs: {
    disease: ExtendedDiseaseKey;
    rotation: string[];
    defaultProduct: string;
  }[] = [
    {
      disease: 'Xanthomonas campestris',
      rotation: rotationBacteriosis,
      defaultProduct: rotationBacteriosis[0],
    },
    {
      disease: 'Botrytis cinerea',
      rotation: rotationGrayMold,
      defaultProduct: rotationGrayMold[0],
    },
    {
      disease: 'Pseudomonas syringae pv. tomato',
      rotation: rotationBacteriosis,
      defaultProduct: rotationBacteriosis[0],
    },
    {
      disease: 'Passalora fulva',
      rotation: ['__LEAF_MOLD_PRELIMINARY_ASSESSMENT__'],
      defaultProduct: '__LEAF_MOLD_PRELIMINARY_ASSESSMENT__',
    },
    {
      disease: 'Leveillula taurica',
      rotation: ['__POWDERY_MILDEW_PRELIMINARY_ASSESSMENT__'],
      defaultProduct: '__POWDERY_MILDEW_PRELIMINARY_ASSESSMENT__',
    },
  ];

  for (const cfg of otherActionConfigs) {
    if (!inputs.selectedDiseases.includes(cfg.disease)) continue;
    const summary = unifiedDiseaseRisks[cfg.disease];
    if (!summary) continue;

    const prot = fungicideProtection.byDisease[cfg.disease];
    const suppression = isSpraySuppressedByResidualProtection(prot);
    if (suppression.suppressed) {
      summary.suppressedByActiveProtection = true;
      summary.suppressionReasonCode = suppression.reasonCode;
      continue;
    }

    if (summary.infectionRiskLevel !== 'high' || summary.recommendedActionDates.length === 0) {
      continue;
    }

    const triggerDate = summary.recommendedActionDates[0];
    const windowChoice = selectMeteorologicallySafeSprayDate({
      triggerLocalDate: triggerDate,
      urgency: summary.urgency,
      availableDates: availableActionDates,
      suitableHours,
    });
    const chosenDate = windowChoice.selectedLocalDate;
    const entries = generateSprayTreatments(
      [chosenDate],
      cfg.rotation,
      fullDaily,
      fullRain,
      suitableHours,
      inputs.plantingDate,
      prot?.lastExecutedApplication?.applicationDate
    );

    if (entries.length > 0) {
      otherDiseasesTreatments.push({
        name: cfg.disease,
        entries,
      });
      candidates.push({
        id: `cand-${cfg.disease}-${chosenDate}`,
        localDate: chosenDate,
        diseases: [cfg.disease],
        productLabel: entries[0].Препарат,
        sourceModel: summary.sourceModel,
        urgency: summary.urgency,
        suitableWindowAvailable: windowChoice.suitableWindowAvailable,
        protectionEvaluation: prot ?? null,
        reasonCodes: [`${summary.sourceModel.toUpperCase()}_RISK_TRIGGER`],
        sprayEntry: entries[0],
      });
    }
  }

  // 6. Safe Integrated Protection System Assembly (NO unconditional <= 3-day auto-merge!)
  const sortedCandidates = [...candidates].sort((a, b) =>
    compareDateStrings(a.localDate, b.localDate)
  );

  interface IntegratedBucket {
    localDate: string;
    items: (PlannedTreatmentCandidate & { sprayEntry: SprayTreatment })[];
    mergeStatus: IntegratedTreatment['mergeStatus'];
    requiresAgronomistConfirmation: boolean;
    potentialMergeAdvisory: PotentialMergeAdvisory | null;
    reasonCodes: string[];
  }

  const buckets: IntegratedBucket[] = [];
  const potentialMergeAdvisories: PotentialMergeAdvisory[] = [];

  for (const cand of sortedCandidates) {
    let autoMerged = false;
    let flaggedMergeDecision: ReturnType<typeof evaluateSafeTreatmentMerge> | null = null;

    for (const bucket of buckets) {
      const representative = bucket.items[0];
      const decision = evaluateSafeTreatmentMerge({
        existing: representative,
        incoming: cand,
        suitableHours,
        verifiedTankMixRules: inputs.verifiedTankMixRules,
      });

      if (decision.shouldAutoMerge) {
        bucket.localDate = decision.targetLocalDate;
        bucket.items.push(cand);
        bucket.mergeStatus = 'merged_verified';
        bucket.reasonCodes = Array.from(new Set([...bucket.reasonCodes, ...decision.reasonCodes]));
        autoMerged = true;
        break;
      }

      if (decision.advisory) {
        flaggedMergeDecision = decision;
        if (decision.requiresAgronomistConfirmation) {
          bucket.mergeStatus = 'potential_merge_requires_confirmation';
          bucket.requiresAgronomistConfirmation = true;
          bucket.potentialMergeAdvisory = decision.advisory;
          bucket.reasonCodes = Array.from(new Set([...bucket.reasonCodes, ...decision.reasonCodes]));
        }
        potentialMergeAdvisories.push(decision.advisory);
        break;
      }

      if (
        decision.mergeStatus === 'kept_separate_urgent_or_window' ||
        decision.mergeStatus === 'kept_separate_incompatible'
      ) {
        flaggedMergeDecision = decision;
      }
    }

    if (!autoMerged) {
      buckets.push({
        localDate: cand.localDate,
        items: [cand],
        mergeStatus: flaggedMergeDecision?.mergeStatus ?? 'standalone',
        requiresAgronomistConfirmation: Boolean(
          flaggedMergeDecision?.requiresAgronomistConfirmation
        ),
        potentialMergeAdvisory: flaggedMergeDecision?.advisory ?? null,
        reasonCodes: flaggedMergeDecision
          ? Array.from(new Set([...cand.reasonCodes, ...flaggedMergeDecision.reasonCodes]))
          : [...cand.reasonCodes],
      });
    }
  }

  const integratedSystem: IntegratedTreatment[] = buckets
    .sort((a, b) => compareDateStrings(a.localDate, b.localDate))
    .map((bucket, index) => {
      const uniqueProducts = [...new Set(bucket.items.map((it) => it.sprayEntry.Препарат))];
      const uniqueRecs = [...new Set(bucket.items.map((it) => it.sprayEntry.Рекомендація))];
      const uniqueDiseases = [
        ...new Set(bucket.items.flatMap((it) => it.diseases)),
      ];
      const uniqueSourceModels = [...new Set(bucket.items.map((it) => it.sourceModel))];
      const highestUrgency = bucket.items.some((it) => it.urgency === 'urgent')
        ? 'urgent'
        : bucket.items.some((it) => it.urgency === 'standard')
          ? 'standard'
          : 'advisory';

      return {
        Номер: index + 1,
        Дата: formatCalendarDateDDMMYYYY(bucket.localDate),
        localDate: bucket.localDate,
        Препарат: uniqueProducts.join(', '),
        Рекомендація: uniqueRecs,
        backData: bucket.items[0].sprayEntry.backData,
        Хвороби: uniqueDiseases.join(', '),
        urgency: highestUrgency,
        sourceModels: uniqueSourceModels,
        suitableWindowAvailable: hasSuitableSprayWindowOnDate(bucket.localDate, suitableHours),
        mergeStatus: bucket.mergeStatus,
        requiresAgronomistConfirmation: bucket.requiresAgronomistConfirmation,
        potentialMergeAdvisory: bucket.potentialMergeAdvisory,
        advisoryReasonCodes: bucket.reasonCodes,
      };
    });

  // 7. Optional Legacy Comparative Snapshot (STRICTLY experimental/comparative; NEVER drives main plan)
  let legacyComparative: LegacyComparativeSnapshot | null = null;
  if (inputs.useLegacyComparativeMode) {
    const legacyLateBlightDates = inputs.selectedDiseases.includes('Phytophthora infestans')
      ? computeMultiSpraySchedule(
          fullDaily,
          fullRain,
          inputs.plantingDate,
          inputs.mode,
          lastApplicationDateStr,
          inputs.mode === 'forecast' ? requestedStart : undefined
        )
          .map((d) => toCanonicalDateStr(d))
          .filter((s): s is string => {
            if (!s) return false;
            if (inputs.mode === 'forecast' && compareDateStrings(s, requestedStart) < 0) {
              return false;
            }
            return true;
          })
      : [];

    const legacyCounts: Record<string, number> = {};
    let lbCount = 0;
    let gmCount = 0;
    let bacCount = 0;
    for (const d of requestedDaily) {
      if (evaluateLateBlightDay(d) === 'risk') lbCount++;
      if (evaluateGrayMoldDay(d) === 'risk') gmCount++;
      if (evaluateBacterialDay(d, d.precipitationSum ?? d.rain ?? null) === 'risk') bacCount++;
    }
    legacyCounts['Phytophthora infestans'] = lbCount;
    legacyCounts['Botrytis cinerea'] = gmCount;
    legacyCounts['Xanthomonas campestris'] = bacCount;

    legacyComparative = {
      lateBlight: generateSprayTreatments(
        legacyLateBlightDates,
        rotationLateBlight,
        fullDaily,
        fullRain,
        suitableHours,
        inputs.plantingDate,
        lastApplicationDateStr
      ),
      diseaseRiskDays: legacyCounts,
      isExperimentalComparativeOnly: true,
    };
  }

  return {
    inputs,
    lateBlight: lateBlightTreatments,
    otherDiseases: otherDiseasesTreatments,
    integratedSystem,
    unifiedDiseaseRisks,
    potentialMergeAdvisories,
    legacyComparative,
    diagnostics: requestedDaily,
    contextDiagnostics,
    rainDaily: requestedRain,
    hourlyData: hourly,
    wetPeriods: weather.wetPeriods,
    suitableHours,
    diseaseRiskDays,
    diseaseInsufficientDataDays,
    allRiskDays,
    weatherMeta: meta,
    tomcast: tomcastResult,
    blitecast: blitecastResult,
    otherDiseaseModels,
    fungicideProtection,
  };
}

export const usePredictionEngine = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorParams, setErrorParams] = useState<Record<string, string | number> | undefined>(
    undefined
  );
  const { t } = useTranslation();

  const generatePredictions = useCallback(
    async (inputs: PredictionInput): Promise<PredictionResult | null> => {
      setIsLoading(true);
      setError(null);
      setErrorParams(undefined);

      try {
        const requiredContextStartDate = resolveRequiredContextStartDate(inputs);
        const weather = await fetchCombinedWeather(
          inputs.lat,
          inputs.lon,
          inputs.plantingDate,
          inputs.harvestDate,
          {
            mode: inputs.mode,
            lastApplicationDate: inputs.lastApplicationDate,
            leafWetnessConfig: inputs.leafWetnessConfig,
            tomcastContextStartDate: requiredContextStartDate,
          }
        );

        if (weather.daily.length === 0) {
          throw new WeatherApiError('errorFetchWeather');
        }

        return buildPredictionResult(inputs, weather);
      } catch (e: any) {
        if (e instanceof WeatherApiError) {
          setError(e.errorKey);
          setErrorParams(e.errorParams);
        } else {
          setError(e?.message || 'errorUnknown');
          setErrorParams(undefined);
        }
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    [t]
  );

  return { isLoading, error, errorParams, generatePredictions };
};