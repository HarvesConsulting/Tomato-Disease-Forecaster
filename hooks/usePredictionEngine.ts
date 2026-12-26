import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  PredictionInput,
  PredictionResult,
  DailyData,
  RainData,
  SprayTreatment,
  IntegratedTreatment,
  RiskDay,
  DiseaseKey,
  ExtendedDiseaseKey,
  ProtectionInfectionRiskLevel,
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
import {
  evaluateFungicideProtection,
  type DiseaseRiskDaySignal,
} from '../services/fungicideProtectionEngine';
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
  const candidates: string[] = [];
  if (cfg.cropPlantingDate && isValidDateString(cfg.cropPlantingDate)) {
    candidates.push(cfg.cropPlantingDate);
  }
  if (cfg.lastTomcastApplicationDate && isValidDateString(cfg.lastTomcastApplicationDate)) {
    candidates.push(cfg.lastTomcastApplicationDate);
  }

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
  const candidates = [cfg.vegetationStartDate, cfg.lastConfirmedApplicationDate].filter(
    (d): d is string => Boolean(d && isValidDateString(d))
  );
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
  if (inputs.fungicideJournal && inputs.fungicideJournal.length > 0) {
    for (const entry of inputs.fungicideJournal) {
      if (entry.status === 'executed' && isValidDateString(entry.applicationDate)) {
        candidates.push(entry.applicationDate);
      }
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

  const suitableHours = extractSuitableSprayHours(hourly);
  const lastApplicationDateStr =
    inputs.lastApplicationDate && isValidDateString(inputs.lastApplicationDate)
      ? inputs.lastApplicationDate
      : undefined;

  // 1. Late Blight (Main Model)
  // In forecast mode, minRecommendedDateStr = requestedStart (>= fieldToday),
  // guaranteeing past dates are NEVER included in recommended future treatments.
  const lateBlightDateStrings = inputs.selectedDiseases.includes('Phytophthora infestans')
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

  const lateBlightTreatments = generateSprayTreatments(
    lateBlightDateStrings,
    rotationLateBlight,
    fullDaily,
    fullRain,
    suitableHours,
    inputs.plantingDate,
    lastApplicationDateStr
  );

  // 2. Risk evaluation on requested period (respecting insufficient_data)
  const lateBlightRisks: RiskDay[] = [];
  const grayMoldRisks: RiskDay[] = [];
  const bacteriosisRisks: RiskDay[] = [];

  const insufficientCounts: Record<DiseaseKey, number> = {
    'Phytophthora infestans': 0,
    'Botrytis cinerea': 0,
    'Alternaria solani': 0,
    'Septoria lycopersici': 0,
    'Colletotrichum spp.': 0,
    'Xanthomonas campestris': 0,
  };

  for (const d of requestedDaily) {
    const lbStatus = evaluateLateBlightDay(d);
    if (lbStatus === 'risk') {
      lateBlightRisks.push({ date: d.date, localDate: d.localDate, favorableHours: d.condHours });
    } else if (lbStatus === 'insufficient_data') {
      insufficientCounts['Phytophthora infestans']++;
    }

    const gmStatus = evaluateGrayMoldDay(d);
    if (gmStatus === 'risk') {
      grayMoldRisks.push({
        date: d.date,
        localDate: d.localDate,
        favorableHours: d.grayMoldFavorableHours,
      });
    } else if (gmStatus === 'insufficient_data') {
      insufficientCounts['Botrytis cinerea']++;
    }

    const bacStatus = evaluateBacterialDay(d, d.precipitationSum ?? d.rain ?? null);
    if (bacStatus === 'risk') {
      bacteriosisRisks.push({
        date: d.date,
        localDate: d.localDate,
        favorableHours: d.bacteriosisFavorableHours,
      });
    } else if (bacStatus === 'insufficient_data') {
      insufficientCounts['Xanthomonas campestris']++;
    }
  }

  // 2b. TOMCAST Engine for Alternaria solani, Septoria lycopersici, and Colletotrichum spp.
  // Shared weather favorability assessment — NEVER creates 3 duplicate treatments.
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
        })
      : null;

  // 2c. Scientific BLITECAST Engine (Wallin + Hyre) for Phytophthora infestans
  // Note: Historical matrix levels 1 & 2 are NOT auto-converted into modern fungicide schedules,
  // and seasonal SV accumulation is NEVER reset after fungicide applications.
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

  // 2d. Specialized engines for other tomato diseases (strictly separated by scientific validity tier)
  const bacterialSpotResult = inputs.selectedDiseases.includes('Xanthomonas campestris')
    ? calculateBacterialSpotForecast({
        daily: fullDaily,
        requestedStartDate: requestedStart,
        requestedEndDate: requestedEnd,
        mode: inputs.mode,
        config: inputs.bacterialSpotConfig,
        cultivationContext: inputs.cultivationContext,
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

  const tomcastRiskDays: RiskDay[] = [];
  if (tomcastResult) {
    for (const td of tomcastResult.displaySeries) {
      if (td.thresholdStatus === 'reached') {
        tomcastRiskDays.push({
          date: fieldLocalToLegacyDate(td.periodDate, 12, 0),
          localDate: td.periodDate,
          favorableHours: td.dsv ?? 0,
        });
      }
      if (td.status !== 'ok') {
        for (const dKey of TOMCAST_DISEASES) {
          insufficientCounts[dKey]++;
        }
      }
    }
  }

  const diseaseRiskDays: Record<string, number> = {};
  const diseaseInsufficientDataDays: Record<string, number> = {};
  const allRiskDays: { diseaseName: string; riskDays: RiskDay[] }[] = [];

  if (inputs.selectedDiseases.includes('Phytophthora infestans')) {
    diseaseRiskDays['Phytophthora infestans'] = lateBlightRisks.length;
    diseaseInsufficientDataDays['Phytophthora infestans'] =
      insufficientCounts['Phytophthora infestans'];
    allRiskDays.push({ diseaseName: 'Phytophthora infestans', riskDays: lateBlightRisks });
  }
  if (inputs.selectedDiseases.includes('Botrytis cinerea')) {
    diseaseRiskDays['Botrytis cinerea'] = grayMoldRisks.length;
    diseaseInsufficientDataDays['Botrytis cinerea'] = insufficientCounts['Botrytis cinerea'];
    allRiskDays.push({ diseaseName: 'Botrytis cinerea', riskDays: grayMoldRisks });
  }
  for (const tomDisease of selectedTomcastDiseases) {
    diseaseRiskDays[tomDisease] = tomcastRiskDays.length;
    diseaseInsufficientDataDays[tomDisease] = insufficientCounts[tomDisease];
    allRiskDays.push({ diseaseName: tomDisease, riskDays: tomcastRiskDays });
  }
  if (inputs.selectedDiseases.includes('Xanthomonas campestris')) {
    diseaseRiskDays['Xanthomonas campestris'] = bacteriosisRisks.length;
    diseaseInsufficientDataDays['Xanthomonas campestris'] =
      insufficientCounts['Xanthomonas campestris'];
    allRiskDays.push({ diseaseName: 'Xanthomonas campestris', riskDays: bacteriosisRisks });
  }

  const otherDiseasesConfig = [
    {
      name: 'Botrytis cinerea',
      riskDateStrings: grayMoldRisks.map((r) => r.localDate!).filter(Boolean),
      rotation: rotationGrayMold,
    },
    {
      name: 'Xanthomonas campestris',
      riskDateStrings: bacteriosisRisks.map((r) => r.localDate!).filter(Boolean),
      rotation: rotationBacteriosis,
    },
  ];

  const otherDiseasesTreatments = otherDiseasesConfig
    .filter((disease) => inputs.selectedDiseases.includes(disease.name))
    .map((disease) => {
      const scheduled = getAdvancedTreatments(disease.riskDateStrings)
        .map((item) => item.dateStr)
        .filter((ds) =>
          inputs.mode === 'forecast' ? compareDateStrings(ds, requestedStart) >= 0 : true
        );
      return {
        name: disease.name,
        entries: generateSprayTreatments(
          scheduled,
          disease.rotation,
          fullDaily,
          fullRain,
          suitableHours,
          inputs.plantingDate
        ),
      };
    });

  // Single shared TOMCAST preliminary advisory when threshold is reached:
  // - Never creates 3 duplicate treatments for Alternaria + Septoria + Colletotrichum
  // - Never auto-assigns a fungicide product solely from a DSV crossing
  // - Marked as preliminary assessment pending dedicated planner update
  if (tomcastResult && tomcastResult.thresholdCrossing.reachedInWindow) {
    let alertDateStr: string | null = null;
    if (tomcastResult.thresholdCrossing.alreadyReachedBeforeForecast) {
      // Already exceeded prior to forecast -> warn immediately on requestedStart (do NOT defer to next wet day!)
      alertDateStr = requestedStart;
    } else if (tomcastResult.thresholdCrossing.crossingDate) {
      const crossDate = tomcastResult.thresholdCrossing.crossingDate;
      alertDateStr =
        inputs.mode === 'forecast' && compareDateStrings(crossDate, requestedStart) < 0
          ? requestedStart
          : crossDate;
    }

    if (alertDateStr) {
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
        name: selectedTomcastDiseases.join(', '),
        entries: [tomcastAdvisoryEntry],
      });
    }
  }

  // --- Integrated System ---
  const allTreatments: (SprayTreatment & { disease: string })[] = [];
  lateBlightTreatments.forEach((tr) =>
    allTreatments.push({ ...tr, disease: 'Phytophthora infestans' })
  );
  otherDiseasesTreatments.forEach((group) => {
    group.entries.forEach((tr) => allTreatments.push({ ...tr, disease: group.name }));
  });

  const integratedMap: Record<
    string,
    { dateStr: string; treatments: (SprayTreatment & { disease: string })[] }
  > = {};

  allTreatments
    .sort((a, b) => {
      const aStr = a.localDate ?? parseDDMMYYYYToDateStr(a.Дата);
      const bStr = b.localDate ?? parseDDMMYYYYToDateStr(b.Дата);
      return compareDateStrings(aStr, bStr);
    })
    .forEach((tr) => {
      const dateStr = tr.localDate ?? parseDDMMYYYYToDateStr(tr.Дата);
      let merged = false;
      for (const key in integratedMap) {
        const existingDateStr = integratedMap[key].dateStr;
        if (Math.abs(diffCalendarDays(dateStr, existingDateStr)) <= 3) {
          integratedMap[key].treatments.push(tr);
          merged = true;
          break;
        }
      }
      if (!merged) {
        integratedMap[tr.Дата] = { dateStr, treatments: [tr] };
      }
    });

  const integratedSystem: IntegratedTreatment[] = Object.values(integratedMap)
    .sort((a, b) => compareDateStrings(a.dateStr, b.dateStr))
    .map((group, index) => {
      const uniqueProducts = [...new Set(group.treatments.map((tr) => tr.Препарат))];
      const uniqueRecs = [...new Set(group.treatments.map((tr) => tr.Рекомендація))];
      const uniqueDiseases = [...new Set(group.treatments.map((tr) => tr.disease))];

      return {
        Номер: index + 1,
        Дата: formatCalendarDateDDMMYYYY(group.dateStr),
        localDate: group.dateStr,
        Препарат: uniqueProducts.join(', '),
        Рекомендація: uniqueRecs,
        backData: group.treatments[0].backData,
        Хвороби: uniqueDiseases.join(', '),
      };
    });

  // 2e. Residual Fungicide Protection Module (strictly separated from meteorological infection risk!)
  // Application of a fungicide NEVER reduces or zeroes out infection risk levels or risk signals.
  const diseaseRiskLevels: Partial<Record<ExtendedDiseaseKey, ProtectionInfectionRiskLevel>> = {};
  const diseaseDailyRiskSignals: Partial<Record<ExtendedDiseaseKey, DiseaseRiskDaySignal[]>> = {};

  if (blitecastResult) {
    const st = blitecastResult.projectedRiskStatus;
    diseaseRiskLevels['Phytophthora infestans'] =
      st === 'confirmed_disease_alert' ||
      st === 'high_pressure' ||
      st === 'elevated_pressure' ||
      st === 'first_signal_reached'
        ? 'high'
        : st === 'warning'
          ? 'moderate'
          : 'low';
    diseaseDailyRiskSignals['Phytophthora infestans'] = blitecastResult.displaySeries.map((d) => {
      const mLevel = d.matrixResult?.level ?? -1;
      const idx =
        mLevel === 2
          ? 95
          : mLevel === 1
            ? 75
            : mLevel === 0
              ? 55
              : Math.min(90, Math.round((d.cumulativeSV / blitecastResult.wallinThresholdSV) * 70));
      const lvl: ProtectionInfectionRiskLevel =
        mLevel >= 1 || d.cumulativeSV >= blitecastResult.wallinThresholdSV
          ? 'high'
          : mLevel === 0 || d.dailySV >= 2
            ? 'moderate'
            : 'low';
      return { localDate: d.localDate, infectionRiskIndex: idx, infectionRiskLevel: lvl };
    });
  }

  if (tomcastResult) {
    const tomLevel: ProtectionInfectionRiskLevel =
      tomcastResult.projectedStatus === 'reached'
        ? 'high'
        : tomcastResult.projectedStatus === 'approaching' ||
            tomcastResult.projectedStatus === 'accumulating'
          ? 'moderate'
          : tomcastResult.projectedStatus === 'incomplete' ||
              tomcastResult.projectedStatus === 'unknown_baseline'
            ? 'unknown'
            : 'low';

    const tomSignals: DiseaseRiskDaySignal[] = tomcastResult.displaySeries.map((d) => ({
      localDate: d.periodDate,
      infectionRiskIndex:
        d.status === 'ok' ? Math.min(100, Math.round(d.thresholdProgress)) : null,
      infectionRiskLevel:
        d.status !== 'ok'
          ? 'unknown'
          : d.thresholdStatus === 'reached'
            ? 'high'
            : d.thresholdStatus === 'approaching' || d.thresholdStatus === 'accumulating'
              ? 'moderate'
              : 'low',
    }));

    for (const tdKey of selectedTomcastDiseases) {
      diseaseRiskLevels[tdKey] = tomLevel;
      diseaseDailyRiskSignals[tdKey] = tomSignals;
    }
  }

  if (bacterialSpotResult) {
    const bspotLevel: ProtectionInfectionRiskLevel = bacterialSpotResult.thresholdReached
      ? 'high'
      : bacterialSpotResult.projectedCycleSE >= bacterialSpotResult.activeThreshold * 0.7
        ? 'moderate'
        : 'low';
    diseaseRiskLevels['Xanthomonas campestris'] = bspotLevel;
    diseaseDailyRiskSignals['Xanthomonas campestris'] = bacterialSpotResult.displaySeries.map(
      (d) => ({
        localDate: d.localDate,
        infectionRiskIndex:
          d.status === 'incomplete'
            ? null
            : Math.min(
                100,
                Math.round((d.cycleAccumulatedSE / bacterialSpotResult.activeThreshold) * 100)
              ),
        infectionRiskLevel:
          d.status === 'incomplete'
            ? 'unknown'
            : d.cycleAccumulatedSE >= bacterialSpotResult.activeThreshold
              ? 'high'
              : d.cycleAccumulatedSE >= bacterialSpotResult.activeThreshold * 0.7
                ? 'moderate'
                : 'low',
      })
    );
  }

  const mapHeuristicLevel = (
    lvl: 'low' | 'moderate' | 'elevated'
  ): ProtectionInfectionRiskLevel =>
    lvl === 'elevated' ? 'high' : lvl === 'moderate' ? 'moderate' : 'low';

  if (bacterialSpeckResult) {
    diseaseRiskLevels['Pseudomonas syringae pv. tomato'] = mapHeuristicLevel(
      bacterialSpeckResult.projectedLevel
    );
  }
  if (botrytisResult) {
    diseaseRiskLevels['Botrytis cinerea'] = mapHeuristicLevel(botrytisResult.projectedLevel);
  }
  if (leafMoldResult) {
    diseaseRiskLevels['Passalora fulva'] = mapHeuristicLevel(leafMoldResult.projectedLevel);
  }
  if (powderyMildewResult) {
    diseaseRiskLevels['Leveillula taurica'] = mapHeuristicLevel(
      powderyMildewResult.projectedLevel
    );
  }

  const mergedConfirmedSymptoms = {
    ...(inputs.fungicideProtectionConfig?.confirmedDiseaseSymptoms ?? {}),
  };
  if (inputs.blitecastConfig?.confirmedLateBlightNearby) {
    mergedConfirmedSymptoms['Phytophthora infestans'] = true;
  }

  const fungicideProtection = evaluateFungicideProtection({
    selectedDiseases: inputs.selectedDiseases as ExtendedDiseaseKey[],
    journal: inputs.fungicideJournal ?? [],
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

  return {
    inputs,
    lateBlight: lateBlightTreatments,
    otherDiseases: otherDiseasesTreatments,
    integratedSystem,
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