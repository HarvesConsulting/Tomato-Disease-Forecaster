import type {
  CropGrowthStage,
  DailyData,
  DiseaseProtectionEvaluation,
  DiseaseProtectionTimelinePoint,
  ExperimentalProtectionIndexResult,
  ExtendedDiseaseKey,
  FungicideApplicationEntry,
  FungicideComplianceStatus,
  FungicideEvaluationMode,
  FungicideMobility,
  FungicideParameterSource,
  FungicideProductCatalogEntry,
  FungicideProtectionConfig,
  FungicideProtectionSummary,
  FungicideRainAnalysis,
  FungicideSolarAnalysis,
  HourlyData,
  ProtectionActionRecommendation,
  ProtectionBasicStatus,
  ProtectionInfectionRiskLevel,
} from '../types';
import {
  addCalendarDays,
  compareDateStrings,
  diffCalendarDays,
  isValidDateString,
} from './timezoneUtils';
import { filterFungicideJournalForField } from './integratedPlannerEngine';

/**
 * Residual Fungicide Protection Assessment Engine (Stage 6).
 *
 * Strictly independent from disease forecasting models (TOMCAST, BLITECAST, Marcuzzo, heuristics):
 * - NEVER reduces or zeroes out actual meteorological infection risk.
 * - NEVER fabricates label/chemical parameters (half-life, R50, rainfastness, protective days, PHI, FRAC).
 * - NEVER converts remaining calendar days into % biological efficacy.
 * - NEVER applies universal wash-off or photodegradation constants.
 * - NEVER sums protection percentages across different products.
 * - Evaluates each disease separately based strictly on applications targeting that disease.
 * - Planned applications affect ONLY the forecast scenario, NEVER actual protection state.
 */

export const DEFAULT_FUNGICIDE_PROTECTION_CONFIG: Readonly<FungicideProtectionConfig> = {
  evaluationMode: 'basic',
  currentLai: null,
  plannedHarvestDate: null,
  confirmedDiseaseSymptoms: {},
};

const ACTIVE_GROWTH_STAGES: ReadonlySet<CropGrowthStage> = new Set([
  'vegetative',
  'flowering',
]);

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function roundTo(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function parseApplicationHour(timeStr?: string | null): { hour: number; isKnown: boolean } {
  if (!timeStr || typeof timeStr !== 'string') {
    return { hour: 0, isKnown: false };
  }
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) {
    return { hour: 0, isKnown: false };
  }
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return { hour: 0, isKnown: false };
  }
  return { hour: hh + mm / 60, isKnown: true };
}

/**
 * Migrates a legacy single `lastApplicationDate` (e.g. from earlier app versions or localStorage)
 * into a structured journal entry without data loss and WITHOUT fabricating product parameters.
 */
export function migrateLegacyLastApplicationDate(
  legacyDate: string | undefined | null,
  selectedDiseases: string[],
  existingJournal: FungicideApplicationEntry[] = []
): { journal: FungicideApplicationEntry[]; migrated: boolean } {
  const cleanedJournal = existingJournal.filter(
    (entry) => entry && isValidDateString(entry.applicationDate)
  );

  if (!legacyDate || !isValidDateString(legacyDate.trim())) {
    return { journal: cleanedJournal, migrated: false };
  }

  const normalizedDate = legacyDate.trim();
  const alreadyPresent = cleanedJournal.some(
    (entry) =>
      entry.applicationDate === normalizedDate &&
      (entry.parameterSource === 'migrated_legacy_date' || entry.status === 'executed')
  );

  if (alreadyPresent) {
    return { journal: cleanedJournal, migrated: false };
  }

  const targetDiseases = (
    selectedDiseases.length > 0 ? selectedDiseases : ['Phytophthora infestans']
  ) as ExtendedDiseaseKey[];

  const migratedEntry: FungicideApplicationEntry = {
    id: `legacy-migrated-${normalizedDate}`,
    applicationDate: normalizedDate,
    applicationTime: null,
    productName: '',
    activeIngredients: [],
    targetDiseases,
    mobility: 'unknown',
    expectedProtectionDays: null,
    rainfastnessHours: null,
    minRetreatmentIntervalDays: null,
    preHarvestIntervalDays: null,
    maxApplicationsPerSeason: null,
    fracGroups: [],
    status: 'executed',
    parameterSource: 'migrated_legacy_date',
    notes: 'Migrated from legacy lastApplicationDate; label parameters not specified.',
    experimentalHalfLifeDays: null,
    experimentalR50Mm: null,
    laiAtApplication: null,
  };

  return {
    journal: [...cleanedJournal, migratedEntry],
    migrated: true,
  };
}

/**
 * Architectural helper for future Harvest Consulting crop protection catalog integration.
 * Maps a verified catalog entry into a journal application entry without fabricating missing values.
 */
export function createApplicationFromCatalogEntry(
  catalogEntry: FungicideProductCatalogEntry,
  overrides: {
    id: string;
    applicationDate: string;
    applicationTime?: string | null;
    status: 'planned' | 'executed';
    laiAtApplication?: number | null;
    notes?: string;
  }
): FungicideApplicationEntry {
  return {
    id: overrides.id,
    applicationDate: overrides.applicationDate,
    applicationTime: overrides.applicationTime ?? null,
    productName: catalogEntry.productName,
    activeIngredients: [...catalogEntry.activeIngredients],
    targetDiseases: [...catalogEntry.targetDiseases],
    mobility: catalogEntry.mobility,
    expectedProtectionDays: catalogEntry.expectedProtectionDays,
    rainfastnessHours: catalogEntry.rainfastnessHours,
    minRetreatmentIntervalDays: catalogEntry.minRetreatmentIntervalDays,
    preHarvestIntervalDays: catalogEntry.preHarvestIntervalDays,
    maxApplicationsPerSeason: catalogEntry.maxApplicationsPerSeason,
    fracGroups: [...catalogEntry.fracGroups],
    status: overrides.status,
    parameterSource: 'harvest_consulting_catalog',
    notes: overrides.notes,
    experimentalHalfLifeDays: catalogEntry.experimentalHalfLifeDays ?? null,
    experimentalR50Mm: catalogEntry.experimentalR50Mm ?? null,
    laiAtApplication: overrides.laiAtApplication ?? null,
  };
}

/**
 * Basic calendar protection status calculation.
 * NEVER converts remaining calendar days into % biological efficacy.
 */
export function calculateBasicProtectionStatus(
  daysSinceApplication: number | null,
  expectedProtectionDays: number | null
): {
  status: ProtectionBasicStatus;
  remainingDays: number | null;
} {
  if (daysSinceApplication === null || daysSinceApplication < 0) {
    return { status: 'no_application', remainingDays: null };
  }
  if (
    expectedProtectionDays === null ||
    !Number.isFinite(expectedProtectionDays) ||
    expectedProtectionDays <= 0
  ) {
    return { status: 'unknown_duration', remainingDays: null };
  }

  const remaining = roundTo(expectedProtectionDays - daysSinceApplication, 1);
  if (remaining <= 0) {
    return { status: 'expired', remainingDays: 0 };
  }

  const approachingWindow = Math.min(2, Math.max(1, Math.ceil(expectedProtectionDays * 0.25)));
  if (remaining <= approachingWindow) {
    return { status: 'approaching_end', remainingDays: remaining };
  }

  return { status: 'active', remainingDays: remaining };
}

/**
 * Experimental ageing coefficient:
 *   Kt = 2 ^ (-daysSinceApplication / halfLife)
 * Clamped strictly to [0, 1].
 * NOTE: halfLife is a protective-index decay parameter, NOT chemical half-life of active ingredient.
 * Returns null if parameter is absent/invalid (falling back to basic calendar mode).
 */
export function calculateAgeingFactorKt(
  daysSinceApplication: number | null,
  experimentalHalfLifeDays?: number | null
): number | null {
  if (
    daysSinceApplication === null ||
    !Number.isFinite(daysSinceApplication) ||
    daysSinceApplication < 0 ||
    experimentalHalfLifeDays === null ||
    experimentalHalfLifeDays === undefined ||
    !Number.isFinite(experimentalHalfLifeDays) ||
    experimentalHalfLifeDays <= 0
  ) {
    return null;
  }
  return roundTo(clamp01(Math.pow(2, -daysSinceApplication / experimentalHalfLifeDays)), 4);
}

/**
 * Experimental rainfall retention coefficient:
 *   Kr = 2 ^ (-accumulatedRain / R50)
 * Clamped strictly to [0, 1].
 * Returns null if R50 is absent/invalid — NEVER fabricates a universal wash-off threshold.
 */
export function calculateRainfallFactorKr(
  accumulatedRainMm: number | null,
  experimentalR50Mm?: number | null
): number | null {
  if (
    accumulatedRainMm === null ||
    !Number.isFinite(accumulatedRainMm) ||
    accumulatedRainMm < 0 ||
    experimentalR50Mm === null ||
    experimentalR50Mm === undefined ||
    !Number.isFinite(experimentalR50Mm) ||
    experimentalR50Mm <= 0
  ) {
    return null;
  }
  return roundTo(clamp01(Math.pow(2, -accumulatedRainMm / experimentalR50Mm)), 4);
}

/**
 * Experimental canopy growth dilution coefficient:
 * For contact fungicides with valid LAI_at_application and LAI_current:
 *   Kg = Math.min(1, LAI_at_application / LAI_current)
 *
 * Strictly:
 * - Returns null if LAI data is missing (use qualitative warning only, never fabricate a constant).
 * - Does NOT assume systemic fungicides fully protect new growth (returns null for non-contact
 *   without a validated systemic translocation-dilution model).
 */
export function calculateGrowthDilutionFactorKg(
  mobility: FungicideMobility,
  laiAtApplication?: number | null,
  currentLai?: number | null
): { kg: number | null; reasonCode?: string } {
  const hasValidLai =
    laiAtApplication !== null &&
    laiAtApplication !== undefined &&
    Number.isFinite(laiAtApplication) &&
    laiAtApplication > 0 &&
    currentLai !== null &&
    currentLai !== undefined &&
    Number.isFinite(currentLai) &&
    currentLai > 0;

  if (!hasValidLai) {
    return { kg: null, reasonCode: 'missing_lai' };
  }

  if (mobility === 'contact') {
    return { kg: roundTo(clamp01(Math.min(1, laiAtApplication! / currentLai!)), 4) };
  }

  // Do NOT assume systemic or translaminar products fully protect new leaf growth (never force Kg = 1)
  return { kg: null, reasonCode: 'non_contact_new_growth_unvalidated' };
}

/**
 * Experimental Protection Index:
 *   PI = 100 * Kt * Kr * Kg
 * Strictly returns pi = null & canComputeFullPI = false whenever ANY required parameter is missing.
 */
export function calculateExperimentalProtectionIndex(params: {
  daysSinceApplication: number | null;
  accumulatedRainMm: number | null;
  mobility: FungicideMobility;
  experimentalHalfLifeDays?: number | null;
  experimentalR50Mm?: number | null;
  laiAtApplication?: number | null;
  currentLai?: number | null;
}): ExperimentalProtectionIndexResult {
  const missingParameters: string[] = [];

  const kt = calculateAgeingFactorKt(params.daysSinceApplication, params.experimentalHalfLifeDays);
  if (kt === null) {
    missingParameters.push('experimentalHalfLifeDays');
  }

  const kr = calculateRainfallFactorKr(params.accumulatedRainMm, params.experimentalR50Mm);
  if (kr === null) {
    missingParameters.push('experimentalR50Mm');
  }

  const kgResult = calculateGrowthDilutionFactorKg(
    params.mobility,
    params.laiAtApplication,
    params.currentLai
  );
  if (kgResult.kg === null) {
    if (kgResult.reasonCode === 'non_contact_new_growth_unvalidated') {
      missingParameters.push('kgSystemicNewGrowthUnvalidated');
    } else {
      if (
        params.laiAtApplication === null ||
        params.laiAtApplication === undefined ||
        !Number.isFinite(params.laiAtApplication) ||
        params.laiAtApplication <= 0
      ) {
        missingParameters.push('laiAtApplication');
      }
      if (
        params.currentLai === null ||
        params.currentLai === undefined ||
        !Number.isFinite(params.currentLai) ||
        params.currentLai <= 0
      ) {
        missingParameters.push('currentLai');
      }
    }
  }

  const canComputeFullPI = kt !== null && kr !== null && kgResult.kg !== null;
  const pi = canComputeFullPI ? roundTo(100 * kt * kr * kgResult.kg, 1) : null;

  return {
    isExperimental: true,
    canComputeFullPI,
    pi,
    kt,
    kr,
    kg: kgResult.kg,
    missingParameters,
  };
}

/**
 * Accumulates rainfall and solar radiation strictly from the moment of actual fungicide application.
 * Separates:
 * - rainfall before vs after rainfastness period
 * - observed vs forecast weather data
 * - hourly intensity & discrete rain events
 * - accumulated solar radiation (MJ/m² & Wh/m²) without applying a universal photodegradation factor
 */
export function analyzePostApplicationWeather(
  application: FungicideApplicationEntry,
  hourly: HourlyData[],
  evaluationEndDate: string,
  forecastStartDate: string | null
): {
  rainAnalysis: FungicideRainAnalysis;
  solarAnalysis: FungicideSolarAnalysis;
  timeAssumedStartOfDay: boolean;
} {
  const { hour: appHourFloat, isKnown: isTimeKnown } = parseApplicationHour(
    application.applicationTime
  );
  const appStartHourFloor = Math.floor(appHourFloat);

  const sorted = [...hourly].sort((a, b) => a.timestampUtc - b.timestampUtc);

  // Filter hourly records from the moment of application through evaluationEndDate
  const postAppHours = sorted.filter((h) => {
    const cmpStart = compareDateStrings(h.localDate, application.applicationDate);
    if (cmpStart < 0) return false;
    if (cmpStart === 0 && h.localHour < appStartHourFloor) return false;
    if (compareDateStrings(h.localDate, evaluationEndDate) > 0) return false;
    return true;
  });

  const rainfastnessHours =
    application.rainfastnessHours !== null &&
    Number.isFinite(application.rainfastnessHours) &&
    application.rainfastnessHours > 0
      ? application.rainfastnessHours
      : null;

  const anchorTimestampUtc = postAppHours.length > 0 ? postAppHours[0].timestampUtc : null;

  let rainBefore = 0;
  let rainAfter = 0;
  let totalRain = 0;
  let observedRain = 0;
  let forecastRain = 0;
  let maxIntensity = 0;
  let rainEventCount = 0;
  let inRainEvent = false;
  let dryGapHours = 0;
  let hasMissingRainHours = false;

  let totalSolarWh = 0;
  let observedSolarWh = 0;
  let forecastSolarWh = 0;
  let validRadiationHours = 0;
  let missingRadiationHours = 0;

  for (const h of postAppHours) {
    const isForecastHour =
      h.source === 'forecast' ||
      (forecastStartDate !== null && compareDateStrings(h.localDate, forecastStartDate) >= 0);

    const hoursElapsed =
      anchorTimestampUtc !== null ? (h.timestampUtc - anchorTimestampUtc) / 3600 : 0;

    // Rainfall analysis (prefer precipitation, fallback to rain if precipitation is null)
    const rainVal =
      h.precipitation !== null && Number.isFinite(h.precipitation)
        ? h.precipitation
        : h.rain !== null && Number.isFinite(h.rain)
          ? h.rain
          : null;

    if (rainVal === null) {
      hasMissingRainHours = true;
    } else {
      const clampedRain = Math.max(0, rainVal);
      totalRain += clampedRain;
      if (isForecastHour) {
        forecastRain += clampedRain;
      } else {
        observedRain += clampedRain;
      }
      if (clampedRain > maxIntensity) {
        maxIntensity = clampedRain;
      }

      if (rainfastnessHours !== null) {
        if (hoursElapsed < rainfastnessHours) {
          rainBefore += clampedRain;
        } else {
          rainAfter += clampedRain;
        }
      }

      // Count distinct rain events (precip > 0.1 mm; >= 2 dry hours splits events)
      if (clampedRain >= 0.1) {
        if (!inRainEvent) {
          rainEventCount++;
          inRainEvent = true;
        }
        dryGapHours = 0;
      } else if (inRainEvent) {
        dryGapHours++;
        if (dryGapHours >= 2) {
          inRainEvent = false;
        }
      }
    }

    // Solar radiation accumulation (W/m² for 1 hour = Wh/m²; * 0.0036 = MJ/m²)
    if (h.shortwaveRadiation !== null && Number.isFinite(h.shortwaveRadiation)) {
      const rad = Math.max(0, h.shortwaveRadiation);
      totalSolarWh += rad;
      if (isForecastHour) {
        forecastSolarWh += rad;
      } else {
        observedSolarWh += rad;
      }
      validRadiationHours++;
    } else {
      missingRadiationHours++;
    }
  }

  return {
    rainAnalysis: {
      rainBeforeRainfastnessMm: rainfastnessHours !== null ? roundTo(rainBefore, 2) : null,
      rainAfterRainfastnessMm: rainfastnessHours !== null ? roundTo(rainAfter, 2) : null,
      totalAccumulatedRainMm: roundTo(totalRain, 2),
      observedRainMm: roundTo(observedRain, 2),
      forecastRainMm: roundTo(forecastRain, 2),
      maxHourlyIntensityMmPerHr: roundTo(maxIntensity, 2),
      rainEventCount,
      rainStartedBeforeRainfastness: rainfastnessHours !== null && rainBefore > 0,
      hasMissingRainHours,
    },
    solarAnalysis: {
      accumulatedSolarWhPerM2: roundTo(totalSolarWh, 1),
      accumulatedSolarMjPerM2: roundTo(totalSolarWh * 0.0036, 2),
      observedSolarMjPerM2: roundTo(observedSolarWh * 0.0036, 2),
      forecastSolarMjPerM2: roundTo(forecastSolarWh * 0.0036, 2),
      validRadiationHours,
      missingRadiationHours,
    },
    timeAssumedStartOfDay: !isTimeKnown,
  };
}

function evaluateCompliance(
  lastExecuted: FungicideApplicationEntry | null,
  executedForDisease: FungicideApplicationEntry[],
  allExecuted: FungicideApplicationEntry[],
  referenceDate: string,
  plannedHarvestDate?: string | null
): FungicideComplianceStatus {
  const missingLabelFields: string[] = [];

  if (!lastExecuted) {
    return {
      minIntervalDays: null,
      daysUntilMinIntervalMet: null,
      minIntervalViolatedIfSprayedNow: false,
      preHarvestIntervalDays: null,
      phiSafeIfSprayedNow: null,
      seasonProductApplicationsCount: 0,
      maxApplicationsPerSeason: null,
      maxApplicationsReached: false,
      recentFracGroups: [],
      consecutiveSameFracWarning: false,
      missingLabelFields: [],
    };
  }

  const daysSince = Math.max(0, diffCalendarDays(referenceDate, lastExecuted.applicationDate));

  if (lastExecuted.expectedProtectionDays === null) {
    missingLabelFields.push('expectedProtectionDays');
  }
  if (lastExecuted.rainfastnessHours === null) {
    missingLabelFields.push('rainfastnessHours');
  }
  if (lastExecuted.minRetreatmentIntervalDays === null) {
    missingLabelFields.push('minRetreatmentIntervalDays');
  }
  if (lastExecuted.preHarvestIntervalDays === null) {
    missingLabelFields.push('preHarvestIntervalDays');
  }
  if (lastExecuted.fracGroups.length === 0) {
    missingLabelFields.push('fracGroups');
  }

  const minIntervalDays = lastExecuted.minRetreatmentIntervalDays;
  const daysUntilMinIntervalMet =
    minIntervalDays !== null ? Math.max(0, minIntervalDays - daysSince) : null;
  const minIntervalViolatedIfSprayedNow =
    minIntervalDays !== null && daysSince < minIntervalDays;

  const phiDays = lastExecuted.preHarvestIntervalDays;
  let phiSafeIfSprayedNow: boolean | null = null;
  if (phiDays !== null && plannedHarvestDate && isValidDateString(plannedHarvestDate)) {
    const daysUntilHarvest = diffCalendarDays(plannedHarvestDate, referenceDate);
    phiSafeIfSprayedNow = daysUntilHarvest >= phiDays;
  }

  const normalizedProduct = lastExecuted.productName.trim().toLowerCase();
  const seasonProductApplicationsCount = normalizedProduct
    ? allExecuted.filter((e) => e.productName.trim().toLowerCase() === normalizedProduct).length
    : 1;
  const maxApplicationsPerSeason = lastExecuted.maxApplicationsPerSeason ?? null;
  const maxApplicationsReached =
    maxApplicationsPerSeason !== null && seasonProductApplicationsCount >= maxApplicationsPerSeason;

  // FRAC resistance check across the 2 most recent executed applications for this disease
  const recentFracGroups = lastExecuted.fracGroups.map((g) => g.trim().toUpperCase()).filter(Boolean);
  let consecutiveSameFracWarning = false;
  if (executedForDisease.length >= 2 && recentFracGroups.length > 0) {
    const prev = executedForDisease[executedForDisease.length - 2];
    const prevFracs = new Set(prev.fracGroups.map((g) => g.trim().toUpperCase()).filter(Boolean));
    consecutiveSameFracWarning = recentFracGroups.some((g) => prevFracs.has(g));
  }

  return {
    minIntervalDays,
    daysUntilMinIntervalMet,
    minIntervalViolatedIfSprayedNow,
    preHarvestIntervalDays: phiDays,
    phiSafeIfSprayedNow,
    seasonProductApplicationsCount,
    maxApplicationsPerSeason,
    maxApplicationsReached,
    recentFracGroups,
    consecutiveSameFracWarning,
    missingLabelFields,
  };
}

function buildRecommendation(params: {
  infectionRiskLevel: ProtectionInfectionRiskLevel;
  basicStatus: ProtectionBasicStatus;
  rainAnalysis: FungicideRainAnalysis | null;
  compliance: FungicideComplianceStatus;
  confirmedSymptomsPresent: boolean;
  hasMissingLabelInfo: boolean;
}): ProtectionActionRecommendation {
  const reasonCodes: string[] = [];
  const constraintWarningCodes: string[] = [];

  if (params.compliance.minIntervalViolatedIfSprayedNow) {
    constraintWarningCodes.push('PROTECTION_CONSTRAINT_MIN_INTERVAL');
  }
  if (params.compliance.phiSafeIfSprayedNow === false) {
    constraintWarningCodes.push('PROTECTION_CONSTRAINT_PHI_EXCEEDED');
  }
  if (params.compliance.maxApplicationsReached) {
    constraintWarningCodes.push('PROTECTION_CONSTRAINT_MAX_APPLICATIONS');
  }
  if (params.compliance.consecutiveSameFracWarning) {
    constraintWarningCodes.push('PROTECTION_CONSTRAINT_FRAC_ROTATION');
  }
  if (params.hasMissingLabelInfo) {
    constraintWarningCodes.push('PROTECTION_CONSTRAINT_MISSING_LABEL_DATA');
  }

  // Confirmed symptoms ALWAYS produce an independent critical warning regardless of calculated protection
  if (params.confirmedSymptomsPresent) {
    reasonCodes.push('PROTECTION_REC_REASON_CONFIRMED_SYMPTOMS');
    if (params.basicStatus === 'active') {
      reasonCodes.push('PROTECTION_REC_REASON_SYMPTOMS_DESPITE_PROTECTION');
    }
    return {
      actionCode: 'CONFIRMED_SYMPTOMS_URGENT_REVIEW',
      severity: 'critical',
      infectionRiskLevel: params.infectionRiskLevel,
      reasonCodes,
      constraintWarningCodes,
      confirmedSymptomsPresent: true,
    };
  }

  if (params.infectionRiskLevel === 'unknown') {
    reasonCodes.push('PROTECTION_REC_REASON_INCOMPLETE_RISK_DATA');
    return {
      actionCode: 'INCOMPLETE_DATA_VERIFY',
      severity: 'caution',
      infectionRiskLevel: 'unknown',
      reasonCodes,
      constraintWarningCodes,
      confirmedSymptomsPresent: false,
    };
  }

  const hasHardConstraintBlock =
    params.compliance.minIntervalViolatedIfSprayedNow ||
    params.compliance.phiSafeIfSprayedNow === false ||
    params.compliance.maxApplicationsReached;

  const rainCompromised = Boolean(params.rainAnalysis?.rainStartedBeforeRainfastness);

  // Low meteorological infection risk -> NEVER auto-recommend spraying merely because calendar period ended
  if (params.infectionRiskLevel === 'low') {
    reasonCodes.push('PROTECTION_REC_REASON_LOW_INFECTION_RISK');
    if (params.basicStatus === 'expired' || params.basicStatus === 'no_application') {
      reasonCodes.push('PROTECTION_REC_REASON_NO_AUTO_SPRAY_ON_EXPIRY');
    }
    return {
      actionCode: 'LOW_RISK_NO_ACTION_NEEDED',
      severity: 'info',
      infectionRiskLevel: 'low',
      reasonCodes,
      constraintWarningCodes,
      confirmedSymptomsPresent: false,
    };
  }

  // High meteorological infection risk combined with protection status & label constraints
  if (params.infectionRiskLevel === 'high') {
    if (params.basicStatus === 'active' && !rainCompromised) {
      reasonCodes.push('PROTECTION_REC_REASON_HIGH_RISK_UNDER_ACTIVE_PROTECTION');
      return {
        actionCode: 'PROTECTED_MONITOR',
        severity: 'caution',
        infectionRiskLevel: 'high',
        reasonCodes,
        constraintWarningCodes,
        confirmedSymptomsPresent: false,
      };
    }

    if (rainCompromised) {
      reasonCodes.push('PROTECTION_REC_REASON_RAIN_BEFORE_RAINFASTNESS');
    }

    if (hasHardConstraintBlock) {
      reasonCodes.push('PROTECTION_REC_REASON_HIGH_RISK_CONSTRAINTS_ACTIVE');
      return {
        actionCode: 'HIGH_RISK_CHECK_CONSTRAINTS',
        severity: 'warning',
        infectionRiskLevel: 'high',
        reasonCodes,
        constraintWarningCodes,
        confirmedSymptomsPresent: false,
      };
    }

    if (params.basicStatus === 'approaching_end') {
      reasonCodes.push('PROTECTION_REC_REASON_HIGH_RISK_PROTECTION_ENDING');
      return {
        actionCode: 'HIGH_RISK_PROTECTION_ENDING_EVALUATE',
        severity: 'warning',
        infectionRiskLevel: 'high',
        reasonCodes,
        constraintWarningCodes,
        confirmedSymptomsPresent: false,
      };
    }

    reasonCodes.push('PROTECTION_REC_REASON_HIGH_RISK_UNPROTECTED');
    return {
      actionCode: 'HIGH_RISK_UNPROTECTED_EVALUATE',
      severity: 'warning',
      infectionRiskLevel: 'high',
      reasonCodes,
      constraintWarningCodes,
      confirmedSymptomsPresent: false,
    };
  }

  // Moderate infection risk
  if (params.basicStatus === 'active' && !rainCompromised) {
    reasonCodes.push('PROTECTION_REC_REASON_MODERATE_RISK_PROTECTED');
    return {
      actionCode: 'PROTECTED_MONITOR',
      severity: 'info',
      infectionRiskLevel: 'moderate',
      reasonCodes,
      constraintWarningCodes,
      confirmedSymptomsPresent: false,
    };
  }

  reasonCodes.push('PROTECTION_REC_REASON_MODERATE_RISK_MONITOR');
  if (rainCompromised) {
    reasonCodes.push('PROTECTION_REC_REASON_RAIN_BEFORE_RAINFASTNESS');
  }
  return {
    actionCode: 'MODERATE_RISK_MONITOR',
    severity: 'caution',
    infectionRiskLevel: 'moderate',
    reasonCodes,
    constraintWarningCodes,
    confirmedSymptomsPresent: false,
  };
}

export interface DiseaseRiskDaySignal {
  localDate: string;
  infectionRiskIndex: number | null; // 0..100 visual risk index (never modified by fungicide)
  infectionRiskLevel: ProtectionInfectionRiskLevel;
}

export interface EvaluateFungicideProtectionInput {
  selectedDiseases: ExtendedDiseaseKey[];
  journal: FungicideApplicationEntry[];
  fieldId?: string;
  legacyLastApplicationDate?: string;
  config?: Partial<FungicideProtectionConfig>;
  cropStage?: CropGrowthStage;
  hourly: HourlyData[];
  daily: DailyData[];
  requestedStartDate: string;
  requestedEndDate: string;
  fieldToday: string;
  mode: 'forecast' | 'archive';
  /**
   * Independent meteorological infection risk per disease (computed by disease engines, NEVER reduced by sprays).
   */
  diseaseRiskLevels: Partial<Record<ExtendedDiseaseKey, ProtectionInfectionRiskLevel>>;
  diseaseDailyRiskSignals?: Partial<Record<ExtendedDiseaseKey, DiseaseRiskDaySignal[]>>;
}

/**
 * Evaluates residual fungicide protection for every selected disease independently.
 */
export function evaluateFungicideProtection(
  params: EvaluateFungicideProtectionInput
): FungicideProtectionSummary {
  const evaluationMode: FungicideEvaluationMode =
    params.config?.evaluationMode === 'experimental' ? 'experimental' : 'basic';

  const fieldScopedJournal = filterFungicideJournalForField(params.journal, params.fieldId);

  const { journal: effectiveJournal, migrated } = migrateLegacyLastApplicationDate(
    params.legacyLastApplicationDate,
    params.selectedDiseases,
    fieldScopedJournal
  );

  // Reference date for actual protection state:
  // In forecast mode: fieldToday (clamped to requestedStartDate if requestedStartDate > fieldToday)
  // In archive mode: requestedEndDate
  const referenceDate =
    params.mode === 'archive'
      ? params.requestedEndDate
      : compareDateStrings(params.fieldToday, params.requestedStartDate) >= 0 &&
          compareDateStrings(params.fieldToday, params.requestedEndDate) <= 0
        ? params.fieldToday
        : params.requestedStartDate;

  const forecastStartDate =
    params.mode === 'forecast' ? params.requestedStartDate : null;

  const sortedAll = [...effectiveJournal].sort((a, b) => {
    const dCmp = compareDateStrings(a.applicationDate, b.applicationDate);
    if (dCmp !== 0) return dCmp;
    return (a.applicationTime ?? '00:00').localeCompare(b.applicationTime ?? '00:00');
  });

  const allExecuted = sortedAll.filter(
    (e) => e.status === 'executed' && compareDateStrings(e.applicationDate, referenceDate) <= 0
  );
  const allPlanned = sortedAll.filter((e) => e.status === 'planned');

  const plannedHarvestDate =
    params.config?.plannedHarvestDate && isValidDateString(params.config.plannedHarvestDate)
      ? params.config.plannedHarvestDate
      : params.requestedEndDate;

  const dailyRainMap = new Map<string, number>();
  for (const d of params.daily) {
    dailyRainMap.set(d.localDate, d.precipitationSum ?? d.rain ?? 0);
  }

  // Build sorted list of dates for the timeline chart (requested window)
  const timelineDates: string[] = [];
  let cursor = params.requestedStartDate;
  let safety = 0;
  while (compareDateStrings(cursor, params.requestedEndDate) <= 0 && safety < 180) {
    timelineDates.push(cursor);
    cursor = addCalendarDays(cursor, 1);
    safety++;
  }

  const byDisease: Partial<Record<ExtendedDiseaseKey, DiseaseProtectionEvaluation>> = {};

  for (const disease of params.selectedDiseases) {
    // STRICT per-disease filtering: only applications targeting THIS disease!
    const executedForDisease = allExecuted.filter((e) => e.targetDiseases.includes(disease));
    const plannedForDisease = allPlanned.filter((e) => e.targetDiseases.includes(disease));

    const lastExecuted =
      executedForDisease.length > 0 ? executedForDisease[executedForDisease.length - 1] : null;
    const nextPlanned =
      plannedForDisease.find((e) => compareDateStrings(e.applicationDate, referenceDate) >= 0) ??
      null;

    const daysSinceApplication = lastExecuted
      ? Math.max(0, diffCalendarDays(referenceDate, lastExecuted.applicationDate))
      : null;

    const expectedProtectionEndDate =
      lastExecuted &&
      lastExecuted.expectedProtectionDays !== null &&
      lastExecuted.expectedProtectionDays > 0
        ? addCalendarDays(lastExecuted.applicationDate, Math.round(lastExecuted.expectedProtectionDays))
        : null;

    const basicCalc = calculateBasicProtectionStatus(
      daysSinceApplication,
      lastExecuted?.expectedProtectionDays ?? null
    );

    const warningCodes: string[] = [];
    let rainAnalysis: FungicideRainAnalysis | null = null;
    let solarAnalysis: FungicideSolarAnalysis | null = null;
    let experimentalIndex: ExperimentalProtectionIndexResult | null = null;

    if (!lastExecuted) {
      warningCodes.push('PROTECTION_WARN_NO_EXECUTED_APPLICATION');
    } else {
      const weatherStats = analyzePostApplicationWeather(
        lastExecuted,
        params.hourly,
        referenceDate,
        forecastStartDate
      );
      rainAnalysis = weatherStats.rainAnalysis;
      solarAnalysis = weatherStats.solarAnalysis;

      if (weatherStats.timeAssumedStartOfDay) {
        warningCodes.push('PROTECTION_WARN_APPLICATION_TIME_UNKNOWN');
      }
      if (lastExecuted.parameterSource === 'migrated_legacy_date') {
        warningCodes.push('PROTECTION_WARN_MIGRATED_LEGACY_ENTRY');
      }
      if (basicCalc.status === 'unknown_duration') {
        warningCodes.push('PROTECTION_WARN_UNKNOWN_DURATION');
      }
      if (rainAnalysis.rainStartedBeforeRainfastness) {
        warningCodes.push('PROTECTION_WARN_RAIN_BEFORE_RAINFASTNESS');
      }
      if (rainAnalysis.totalAccumulatedRainMm > 0 && !lastExecuted.experimentalR50Mm) {
        warningCodes.push('PROTECTION_WARN_RAIN_QUALITATIVE_NO_R50');
      }
      if (rainAnalysis.hasMissingRainHours) {
        warningCodes.push('PROTECTION_WARN_INCOMPLETE_RAIN_DATA');
      }

      // Canopy growth & LAI qualitative warnings
      const hasLaiData =
        lastExecuted.laiAtApplication !== null &&
        lastExecuted.laiAtApplication !== undefined &&
        lastExecuted.laiAtApplication > 0 &&
        params.config?.currentLai !== null &&
        params.config?.currentLai !== undefined &&
        params.config.currentLai > 0;

      if (!hasLaiData && params.cropStage && ACTIVE_GROWTH_STAGES.has(params.cropStage)) {
        warningCodes.push('PROTECTION_WARN_ACTIVE_GROWTH_NO_LAI');
      }
      if (
        lastExecuted.mobility === 'systemic_acropetal' ||
        lastExecuted.mobility === 'systemic_ambimobile' ||
        lastExecuted.mobility === 'translaminar'
      ) {
        warningCodes.push('PROTECTION_WARN_SYSTEMIC_NEW_GROWTH_LIMITATION');
      }

      // Experimental PI calculation (ONLY computed when mode === 'experimental' AND all params exist)
      if (evaluationMode === 'experimental') {
        experimentalIndex = calculateExperimentalProtectionIndex({
          daysSinceApplication,
          accumulatedRainMm: rainAnalysis.observedRainMm,
          mobility: lastExecuted.mobility,
          experimentalHalfLifeDays: lastExecuted.experimentalHalfLifeDays,
          experimentalR50Mm: lastExecuted.experimentalR50Mm,
          laiAtApplication: lastExecuted.laiAtApplication,
          currentLai: params.config?.currentLai ?? null,
        });
        if (!experimentalIndex.canComputeFullPI) {
          warningCodes.push('PROTECTION_WARN_EXPERIMENTAL_PI_INCOMPLETE');
        }
      }
    }

    if (nextPlanned) {
      warningCodes.push('PROTECTION_INFO_PLANNED_FORECAST_ONLY');
    }

    const compliance = evaluateCompliance(
      lastExecuted,
      executedForDisease,
      allExecuted,
      referenceDate,
      plannedHarvestDate
    );

    const infectionRiskLevel = params.diseaseRiskLevels[disease] ?? 'unknown';
    const confirmedSymptomsPresent = Boolean(params.config?.confirmedDiseaseSymptoms?.[disease]);
    if (confirmedSymptomsPresent) {
      warningCodes.push('PROTECTION_WARN_CONFIRMED_SYMPTOMS');
    }

    const recommendation = buildRecommendation({
      infectionRiskLevel,
      basicStatus: basicCalc.status,
      rainAnalysis,
      compliance,
      confirmedSymptomsPresent,
      hasMissingLabelInfo: compliance.missingLabelFields.length > 0,
    });

    // Parameter reliability assessment
    const parameterSource: FungicideParameterSource =
      lastExecuted?.parameterSource ?? 'unknown';
    const completenessLabel: 'complete' | 'partial' | 'unknown' = !lastExecuted
      ? 'unknown'
      : compliance.missingLabelFields.length === 0
        ? 'complete'
        : compliance.missingLabelFields.length >= 4
          ? 'unknown'
          : 'partial';

    // Build daily timeline separating observed vs forecast AND actual executed vs planned forecast scenario
    const signalMap = new Map<string, DiseaseRiskDaySignal>();
    for (const sig of params.diseaseDailyRiskSignals?.[disease] ?? []) {
      signalMap.set(sig.localDate, sig);
    }

    const dailyTimeline: DiseaseProtectionTimelinePoint[] = timelineDates.map((dStr) => {
      const isForecastDay =
        params.mode === 'forecast' && compareDateStrings(dStr, params.fieldToday) >= 0;

      // Actual protection on day dStr (STRICTLY executed sprays <= dStr!)
      const activeExec = [...executedForDisease]
        .reverse()
        .find((e) => compareDateStrings(e.applicationDate, dStr) <= 0);
      const actualDaysSince = activeExec ? diffCalendarDays(dStr, activeExec.applicationDate) : null;
      const actualStatus = calculateBasicProtectionStatus(
        actualDaysSince,
        activeExec?.expectedProtectionDays ?? null
      ).status;

      // Forecast scenario protection (executed + planned sprays, ONLY on forecast days >= referenceDate)
      const scenarioCandidates = isForecastDay
        ? [...executedForDisease, ...plannedForDisease].sort((a, b) =>
            compareDateStrings(a.applicationDate, b.applicationDate)
          )
        : executedForDisease;
      const activeScenario = [...scenarioCandidates]
        .reverse()
        .find((e) => compareDateStrings(e.applicationDate, dStr) <= 0);
      const scenarioDaysSince = activeScenario
        ? diffCalendarDays(dStr, activeScenario.applicationDate)
        : null;
      const scenarioStatus = calculateBasicProtectionStatus(
        scenarioDaysSince,
        activeScenario?.expectedProtectionDays ?? null
      ).status;

      const sig = signalMap.get(dStr);
      const fallbackLevel = sig?.infectionRiskLevel ?? infectionRiskLevel;
      const fallbackIndex =
        sig?.infectionRiskIndex !== undefined
          ? sig.infectionRiskIndex
          : fallbackLevel === 'high'
            ? 85
            : fallbackLevel === 'moderate'
              ? 50
              : fallbackLevel === 'low'
                ? 15
                : null;

      return {
        localDate: dStr,
        dataSource: isForecastDay ? 'forecast' : 'observed',
        infectionRiskIndex: fallbackIndex,
        infectionRiskLevel: fallbackLevel,
        actualProtectionStatus: actualStatus,
        plannedScenarioProtectionStatus: scenarioStatus,
        actualActiveProtection: actualStatus === 'active' || actualStatus === 'approaching_end',
        plannedScenarioActiveProtection:
          scenarioStatus === 'active' || scenarioStatus === 'approaching_end',
        executedApplicationOnDay: executedForDisease.some((e) => e.applicationDate === dStr),
        plannedApplicationOnDay: plannedForDisease.some((e) => e.applicationDate === dStr),
        dailyRainMm: roundTo(dailyRainMap.get(dStr) ?? 0, 1),
      };
    });

    const forecastScenarioStatus =
      dailyTimeline.length > 0
        ? dailyTimeline[dailyTimeline.length - 1].plannedScenarioProtectionStatus
        : basicCalc.status;

    byDisease[disease] = {
      disease,
      infectionRiskLevel,
      lastExecutedApplication: lastExecuted,
      nextPlannedApplication: nextPlanned,
      totalExecutedApplicationsForDisease: executedForDisease.length,
      daysSinceApplication,
      expectedProtectionEndDate,
      remainingProtectionDays: basicCalc.remainingDays,
      basicStatus: basicCalc.status,
      forecastScenarioStatus,
      rainAnalysis,
      solarAnalysis,
      experimentalIndex,
      compliance,
      recommendation,
      warningCodes,
      parameterReliability: {
        source: parameterSource,
        completenessLabel,
        missingFields: compliance.missingLabelFields,
      },
      dailyTimeline,
    };
  }

  return {
    evaluationMode,
    referenceDate,
    journalEntriesCount: effectiveJournal.length,
    executedCount: sortedAll.filter((e) => e.status === 'executed').length,
    plannedCount: allPlanned.length,
    migratedFromLegacyDate: migrated,
    byDisease,
  };
}
