import { describe, it, expect } from 'vitest';
import {
  analyzePostApplicationWeather,
  calculateAgeingFactorKt,
  calculateBasicProtectionStatus,
  calculateExperimentalProtectionIndex,
  calculateGrowthDilutionFactorKg,
  calculateRainfallFactorKr,
  createApplicationFromCatalogEntry,
  evaluateFungicideProtection,
  migrateLegacyLastApplicationDate,
} from '../services/fungicideProtectionEngine';
import { computeLeafWetness, calculateDewPointDepression } from '../services/leafWetnessEngine';
import { buildDailyAggregates } from '../services/weatherQuality';
import { utcSecondsToFieldLocal, fieldLocalToLegacyDate } from '../services/timezoneUtils';
import { buildPredictionResult } from '../hooks/usePredictionEngine';
import { weatherExtraTranslations, type SupportedLang } from '../i18nWeatherExtras';
import type { CombinedWeatherResult } from '../services/weatherEngine';
import type {
  FungicideApplicationEntry,
  FungicideProductCatalogEntry,
  FungicideProtectionConfig,
  HourlyData,
  PredictionInput,
} from '../types';

function makeHourlyRange(
  startDate: string,
  numDays: number,
  options?: {
    rainByDayHour?: Record<string, number>; // key: 'YYYY-MM-DDTHH'
    solarWPerM2?: number;
    tempC?: number;
    humidity?: number;
    forecastFromDate?: string;
  }
): HourlyData[] {
  const [y, m, d] = startDate.split('-').map(Number);
  const startEpoch = Date.UTC(y, m - 1, d) / 1000;
  const out: HourlyData[] = [];
  const temp = options?.tempC ?? 21;
  const rh = options?.humidity ?? 75;
  const dp = Number((temp - (100 - rh) / 5).toFixed(1));

  for (let dayIdx = 0; dayIdx < numDays; dayIdx++) {
    for (let h = 0; h < 24; h++) {
      const ts = startEpoch + dayIdx * 86400 + h * 3600;
      const parts = utcSecondsToFieldLocal(ts, 'UTC');
      const key = `${parts.localDate}T${String(h).padStart(2, '0')}`;
      const rain = options?.rainByDayHour?.[key] ?? 0;
      const source =
        options?.forecastFromDate && parts.localDate >= options.forecastFromDate
          ? 'forecast'
          : 'archive';

      out.push({
        timestampUtc: ts,
        timestampUtcIso: new Date(ts * 1000).toISOString(),
        localDate: parts.localDate,
        localHour: parts.localHour,
        localMinute: parts.localMinute,
        localTimeLabel: parts.localTimeLabel,
        date: fieldLocalToLegacyDate(parts.localDate, parts.localHour, parts.localMinute),
        hour: parts.localHour,
        temperature: temp,
        humidity: rh,
        dewPoint: dp,
        precipitation: rain,
        rain,
        windspeed: 4,
        windSpeed: 4,
        windGusts: 8,
        shortwaveRadiation: options?.solarWPerM2 ?? 200,
        vapourPressureDeficit: 0.6,
        source,
        quality: 'ok',
        dataQuality: 'ok',
        qualityIssues: [],
        leafWetnessState: rain > 0 || rh >= 90 ? 'wet' : 'dry',
        leafWetnessReason: rain > 0 ? 'rain' : rh >= 90 ? 'high_humidity' : 'dry',
        wetnessMethod: 'rh90',
        dewPointDepression: calculateDewPointDepression(temp, dp),
        consecutiveWetHours: 0,
        wetPeriodId: null,
        measurementSource: 'estimated_weather_model',
      });
    }
  }
  return out;
}

function makeEntry(overrides: Partial<FungicideApplicationEntry>): FungicideApplicationEntry {
  return {
    id: 'app-1',
    applicationDate: '2025-07-01',
    applicationTime: '08:00',
    productName: 'Test Protectant',
    activeIngredients: ['copper hydroxide'],
    targetDiseases: ['Phytophthora infestans'],
    mobility: 'contact',
    expectedProtectionDays: 10,
    rainfastnessHours: 4,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 4,
    fracGroups: ['M01'],
    status: 'executed',
    parameterSource: 'manual_label',
    experimentalHalfLifeDays: null,
    experimentalR50Mm: null,
    laiAtApplication: null,
    ...overrides,
  };
}

describe('1. No prior applications & per-disease isolation', () => {
  it('handles absence of any previous applications cleanly', () => {
    const hourly = makeHourlyRange('2025-07-01', 5, { forecastFromDate: '2025-07-03' });
    const { daily } = buildDailyAggregates(hourly, { fieldTimeZone: 'UTC' });

    const summary = evaluateFungicideProtection({
      selectedDiseases: ['Phytophthora infestans', 'Alternaria solani'],
      journal: [],
      hourly,
      daily,
      requestedStartDate: '2025-07-03',
      requestedEndDate: '2025-07-05',
      fieldToday: '2025-07-03',
      mode: 'forecast',
      diseaseRiskLevels: {
        'Phytophthora infestans': 'high',
        'Alternaria solani': 'low',
      },
    });

    const lb = summary.byDisease['Phytophthora infestans']!;
    expect(lb.lastExecutedApplication).toBeNull();
    expect(lb.basicStatus).toBe('no_application');
    expect(lb.daysSinceApplication).toBeNull();
    expect(lb.warningCodes).toContain('PROTECTION_WARN_NO_EXECUTED_APPLICATION');
    expect(lb.recommendation.actionCode).toBe('HIGH_RISK_UNPROTECTED_EVALUATE');

    const alt = summary.byDisease['Alternaria solani']!;
    expect(alt.basicStatus).toBe('no_application');
    expect(alt.recommendation.actionCode).toBe('LOW_RISK_NO_ACTION_NEEDED');
  });

  it('tracks protection strictly per disease (Late Blight spray does NOT protect Alternaria or Bacterial Spot)', () => {
    const hourly = makeHourlyRange('2025-07-01', 6, { forecastFromDate: '2025-07-04' });
    const { daily } = buildDailyAggregates(hourly, { fieldTimeZone: 'UTC' });

    const lateBlightOnly = makeEntry({
      applicationDate: '2025-07-02',
      targetDiseases: ['Phytophthora infestans'],
      expectedProtectionDays: 10,
    });

    const summary = evaluateFungicideProtection({
      selectedDiseases: ['Phytophthora infestans', 'Alternaria solani', 'Xanthomonas campestris'],
      journal: [lateBlightOnly],
      hourly,
      daily,
      requestedStartDate: '2025-07-04',
      requestedEndDate: '2025-07-06',
      fieldToday: '2025-07-04',
      mode: 'forecast',
      diseaseRiskLevels: {
        'Phytophthora infestans': 'high',
        'Alternaria solani': 'high',
        'Xanthomonas campestris': 'moderate',
      },
    });

    // Late Blight is actively protected, YET its meteorological infection risk stays 'high'!
    expect(summary.byDisease['Phytophthora infestans']!.basicStatus).toBe('active');
    expect(summary.byDisease['Phytophthora infestans']!.infectionRiskLevel).toBe('high');
    expect(summary.byDisease['Phytophthora infestans']!.daysSinceApplication).toBe(2);
    expect(summary.byDisease['Phytophthora infestans']!.expectedProtectionEndDate).toBe('2025-07-12');

    // Other diseases have NO protection from a Late Blight spray
    expect(summary.byDisease['Alternaria solani']!.basicStatus).toBe('no_application');
    expect(summary.byDisease['Alternaria solani']!.lastExecutedApplication).toBeNull();
    expect(summary.byDisease['Xanthomonas campestris']!.basicStatus).toBe('no_application');
  });
});

describe('2. Rainfall before/after rainfastness, no-rain, and solar radiation accumulation', () => {
  it('flags rain starting before rainfastness period finishes and splits before/after totals', () => {
    // Applied 2025-07-01 at 08:00 with rainfastnessHours = 4 (08:00..11:59)
    // Rain at 10:00 (3.5 mm -> BEFORE rainfastness) and 15:00 + 16:00 (4.0 + 2.5 mm -> AFTER rainfastness)
    const hourly = makeHourlyRange('2025-07-01', 3, {
      rainByDayHour: {
        '2025-07-01T10': 3.5,
        '2025-07-01T15': 4.0,
        '2025-07-01T16': 2.5,
      },
      solarWPerM2: 250,
    });
    const entry = makeEntry({
      applicationDate: '2025-07-01',
      applicationTime: '08:00',
      rainfastnessHours: 4,
    });

    const { rainAnalysis, solarAnalysis } = analyzePostApplicationWeather(
      entry,
      hourly,
      '2025-07-02',
      null
    );

    expect(rainAnalysis.rainStartedBeforeRainfastness).toBe(true);
    expect(rainAnalysis.rainBeforeRainfastnessMm).toBeCloseTo(3.5, 2);
    expect(rainAnalysis.rainAfterRainfastnessMm).toBeCloseTo(6.5, 2);
    expect(rainAnalysis.totalAccumulatedRainMm).toBeCloseTo(10.0, 2);
    expect(rainAnalysis.maxHourlyIntensityMmPerHr).toBeCloseTo(4.0, 2);
    expect(rainAnalysis.rainEventCount).toBe(2);

    // Accumulated solar radiation preserved in Wh/m² and MJ/m² without universal photodegradation factor
    // 16 hours on July 1 (08..23) + 24 hours on July 2 = 40 hours * 250 W/m² = 10000 Wh/m² = 36 MJ/m²
    expect(solarAnalysis.validRadiationHours).toBe(40);
    expect(solarAnalysis.accumulatedSolarWhPerM2).toBeCloseTo(10000, 1);
    expect(solarAnalysis.accumulatedSolarMjPerM2).toBeCloseTo(36.0, 2);
  });

  it('handles zero rainfall cleanly and computes Kr = 1 when R50 is provided, or qualitative warning when R50 is absent', () => {
    const dryHourly = makeHourlyRange('2025-07-01', 3);
    const { daily } = buildDailyAggregates(dryHourly, { fieldTimeZone: 'UTC' });

    const entryWithR50 = makeEntry({
      applicationDate: '2025-07-01',
      experimentalHalfLifeDays: 6,
      experimentalR50Mm: 25,
      laiAtApplication: 2.0,
      mobility: 'contact',
    });

    const drySummary = evaluateFungicideProtection({
      selectedDiseases: ['Phytophthora infestans'],
      journal: [entryWithR50],
      config: { evaluationMode: 'experimental', currentLai: 2.0 },
      hourly: dryHourly,
      daily,
      requestedStartDate: '2025-07-01',
      requestedEndDate: '2025-07-03',
      fieldToday: '2025-07-03',
      mode: 'archive',
      diseaseRiskLevels: { 'Phytophthora infestans': 'moderate' },
    });

    const evalDry = drySummary.byDisease['Phytophthora infestans']!;
    expect(evalDry.rainAnalysis!.totalAccumulatedRainMm).toBe(0);
    expect(evalDry.rainAnalysis!.rainEventCount).toBe(0);
    expect(evalDry.experimentalIndex!.kr).toBe(1);

    // With rain and NO R50: qualitative warning only, NO fabricated numeric Kr!
    const rainyHourly = makeHourlyRange('2025-07-01', 3, {
      rainByDayHour: { '2025-07-02T14': 15.0 },
    });
    const entryNoR50 = makeEntry({
      applicationDate: '2025-07-01',
      experimentalHalfLifeDays: 6,
      experimentalR50Mm: null,
      laiAtApplication: 2.0,
    });
    const rainyNoR50 = evaluateFungicideProtection({
      selectedDiseases: ['Phytophthora infestans'],
      journal: [entryNoR50],
      config: { evaluationMode: 'experimental', currentLai: 2.0 },
      hourly: rainyHourly,
      daily,
      requestedStartDate: '2025-07-01',
      requestedEndDate: '2025-07-03',
      fieldToday: '2025-07-03',
      mode: 'archive',
      diseaseRiskLevels: { 'Phytophthora infestans': 'high' },
    });

    const evalNoR50 = rainyNoR50.byDisease['Phytophthora infestans']!;
    expect(evalNoR50.warningCodes).toContain('PROTECTION_WARN_RAIN_QUALITATIVE_NO_R50');
    expect(evalNoR50.experimentalIndex!.kr).toBeNull();
    expect(evalNoR50.experimentalIndex!.canComputeFullPI).toBe(false);
    expect(evalNoR50.experimentalIndex!.pi).toBeNull();
  });
});

describe('3. Experimental PI = 100 * Kt * Kr * Kg, LAI growth dilution & missing parameters', () => {
  it('computes exact Kt, Kr, Kg, and PI for a contact fungicide with increasing LAI', () => {
    // days = 4, halfLife = 4 -> Kt = 2^(-1) = 0.5
    // rain = 20, R50 = 20 -> Kr = 2^(-1) = 0.5
    // contact: LAI_at_app = 1.5, LAI_current = 3.0 -> Kg = 0.5
    // PI = 100 * 0.5 * 0.5 * 0.5 = 12.5
    expect(calculateAgeingFactorKt(4, 4)).toBeCloseTo(0.5, 4);
    expect(calculateRainfallFactorKr(20, 20)).toBeCloseTo(0.5, 4);
    expect(calculateGrowthDilutionFactorKg('contact', 1.5, 3.0).kg).toBeCloseTo(0.5, 4);

    const res = calculateExperimentalProtectionIndex({
      daysSinceApplication: 4,
      accumulatedRainMm: 20,
      mobility: 'contact',
      experimentalHalfLifeDays: 4,
      experimentalR50Mm: 20,
      laiAtApplication: 1.5,
      currentLai: 3.0,
    });

    expect(res.isExperimental).toBe(true);
    expect(res.canComputeFullPI).toBe(true);
    expect(res.pi).toBeCloseTo(12.5, 1);
    expect(res.missingParameters).toHaveLength(0);
  });

  it('NEVER assumes systemic products fully protect new growth and NEVER computes full PI when parameters are missing', () => {
    const systemic = calculateExperimentalProtectionIndex({
      daysSinceApplication: 3,
      accumulatedRainMm: 5,
      mobility: 'systemic_acropetal',
      experimentalHalfLifeDays: 6,
      experimentalR50Mm: 30,
      laiAtApplication: 1.5,
      currentLai: 2.5,
    });
    expect(systemic.kg).toBeNull();
    expect(systemic.canComputeFullPI).toBe(false);
    expect(systemic.pi).toBeNull();
    expect(systemic.missingParameters).toContain('kgSystemicNewGrowthUnvalidated');

    // Missing LAI during vegetative stage triggers qualitative active-growth warning without arbitrary Kg
    const hourly = makeHourlyRange('2025-07-01', 4);
    const { daily } = buildDailyAggregates(hourly, { fieldTimeZone: 'UTC' });
    const entryMissingParams = makeEntry({
      applicationDate: '2025-07-01',
      expectedProtectionDays: null,
      rainfastnessHours: null,
      minRetreatmentIntervalDays: null,
      preHarvestIntervalDays: null,
      fracGroups: [],
      laiAtApplication: null,
    });

    const summary = evaluateFungicideProtection({
      selectedDiseases: ['Phytophthora infestans'],
      journal: [entryMissingParams],
      config: { evaluationMode: 'experimental', currentLai: null },
      cropStage: 'vegetative',
      hourly,
      daily,
      requestedStartDate: '2025-07-01',
      requestedEndDate: '2025-07-04',
      fieldToday: '2025-07-04',
      mode: 'archive',
      diseaseRiskLevels: { 'Phytophthora infestans': 'moderate' },
    });

    const evalRes = summary.byDisease['Phytophthora infestans']!;
    expect(evalRes.basicStatus).toBe('unknown_duration');
    expect(evalRes.warningCodes).toContain('PROTECTION_WARN_UNKNOWN_DURATION');
    expect(evalRes.warningCodes).toContain('PROTECTION_WARN_ACTIVE_GROWTH_NO_LAI');
    expect(evalRes.warningCodes).toContain('PROTECTION_WARN_EXPERIMENTAL_PI_INCOMPLETE');
    expect(evalRes.recommendation.constraintWarningCodes).toContain(
      'PROTECTION_CONSTRAINT_MISSING_LABEL_DATA'
    );
    expect(evalRes.experimentalIndex!.pi).toBeNull();
  });
});

describe('4. Protection expiry, planned vs executed, sequential sprays, symptoms & label constraints', () => {
  it('marks expired period and does NOT auto-recommend spraying when infection risk is low', () => {
    expect(calculateBasicProtectionStatus(12, 10)).toEqual({
      status: 'expired',
      remainingDays: 0,
    });
    expect(calculateBasicProtectionStatus(9, 10)).toEqual({
      status: 'approaching_end',
      remainingDays: 1,
    });

    const hourly = makeHourlyRange('2025-07-01', 14);
    const { daily } = buildDailyAggregates(hourly, { fieldTimeZone: 'UTC' });
    const expiredSpray = makeEntry({
      applicationDate: '2025-07-01',
      expectedProtectionDays: 7,
    });

    const summary = evaluateFungicideProtection({
      selectedDiseases: ['Phytophthora infestans'],
      journal: [expiredSpray],
      hourly,
      daily,
      requestedStartDate: '2025-07-10',
      requestedEndDate: '2025-07-14',
      fieldToday: '2025-07-14',
      mode: 'archive',
      diseaseRiskLevels: { 'Phytophthora infestans': 'low' },
    });

    const evalRes = summary.byDisease['Phytophthora infestans']!;
    expect(evalRes.basicStatus).toBe('expired');
    expect(evalRes.recommendation.actionCode).toBe('LOW_RISK_NO_ACTION_NEEDED');
    expect(evalRes.recommendation.reasonCodes).toContain(
      'PROTECTION_REC_REASON_NO_AUTO_SPRAY_ON_EXPIRY'
    );
  });

  it('keeps planned (unexecuted) applications strictly out of actual protection state and in forecast scenario only', () => {
    const hourly = makeHourlyRange('2025-07-01', 6, { forecastFromDate: '2025-07-03' });
    const { daily } = buildDailyAggregates(hourly, { fieldTimeZone: 'UTC' });

    const plannedOnly = makeEntry({
      id: 'planned-1',
      applicationDate: '2025-07-04',
      status: 'planned',
      expectedProtectionDays: 10,
    });

    const summary = evaluateFungicideProtection({
      selectedDiseases: ['Phytophthora infestans'],
      journal: [plannedOnly],
      hourly,
      daily,
      requestedStartDate: '2025-07-03',
      requestedEndDate: '2025-07-06',
      fieldToday: '2025-07-03',
      mode: 'forecast',
      diseaseRiskLevels: { 'Phytophthora infestans': 'high' },
    });

    const evalRes = summary.byDisease['Phytophthora infestans']!;
    // Actual state MUST ignore planned application!
    expect(evalRes.lastExecutedApplication).toBeNull();
    expect(evalRes.basicStatus).toBe('no_application');
    expect(evalRes.nextPlannedApplication?.id).toBe('planned-1');
    expect(evalRes.warningCodes).toContain('PROTECTION_INFO_PLANNED_FORECAST_ONLY');

    // Forecast timeline scenario reflects planned spray ONLY on/after July 4, while actual stays no_application
    const dayJul4 = evalRes.dailyTimeline.find((d) => d.localDate === '2025-07-04')!;
    expect(dayJul4.actualProtectionStatus).toBe('no_application');
    expect(dayJul4.plannedScenarioProtectionStatus).toBe('active');
    expect(dayJul4.plannedApplicationOnDay).toBe(true);
    expect(dayJul4.executedApplicationOnDay).toBe(false);
  });

  it('tracks multiple sequential applications, FRAC rotation warnings, PHI/min-interval constraints, and confirmed symptoms', () => {
    const hourly = makeHourlyRange('2025-07-01', 12, { forecastFromDate: '2025-07-10' });
    const { daily } = buildDailyAggregates(hourly, { fieldTimeZone: 'UTC' });

    const spray1 = makeEntry({
      id: 'seq-1',
      applicationDate: '2025-07-01',
      productName: 'Product A',
      fracGroups: ['11'],
      expectedProtectionDays: 7,
      minRetreatmentIntervalDays: 7,
      preHarvestIntervalDays: 14,
      maxApplicationsPerSeason: 2,
    });
    const spray2 = makeEntry({
      id: 'seq-2',
      applicationDate: '2025-07-08',
      productName: 'Product A',
      fracGroups: ['11'], // consecutive same FRAC!
      expectedProtectionDays: 7,
      minRetreatmentIntervalDays: 7,
      preHarvestIntervalDays: 14,
      maxApplicationsPerSeason: 2, // limit reached!
    });

    const summary = evaluateFungicideProtection({
      selectedDiseases: ['Phytophthora infestans'],
      journal: [spray1, spray2],
      config: {
        evaluationMode: 'basic',
        plannedHarvestDate: '2025-07-15', // only 5 days from July 10 < PHI 14!
        confirmedDiseaseSymptoms: { 'Phytophthora infestans': true },
      },
      hourly,
      daily,
      requestedStartDate: '2025-07-10',
      requestedEndDate: '2025-07-12',
      fieldToday: '2025-07-10',
      mode: 'forecast',
      diseaseRiskLevels: { 'Phytophthora infestans': 'high' },
    });

    const evalRes = summary.byDisease['Phytophthora infestans']!;
    expect(evalRes.lastExecutedApplication?.id).toBe('seq-2');
    expect(evalRes.totalExecutedApplicationsForDisease).toBe(2);
    expect(evalRes.basicStatus).toBe('active');
    expect(evalRes.compliance.consecutiveSameFracWarning).toBe(true);
    expect(evalRes.compliance.minIntervalViolatedIfSprayedNow).toBe(true);
    expect(evalRes.compliance.phiSafeIfSprayedNow).toBe(false);
    expect(evalRes.compliance.maxApplicationsReached).toBe(true);

    // Confirmed symptoms ALWAYS override to critical advisory regardless of active protection!
    expect(evalRes.recommendation.actionCode).toBe('CONFIRMED_SYMPTOMS_URGENT_REVIEW');
    expect(evalRes.recommendation.severity).toBe('critical');
    expect(evalRes.recommendation.confirmedSymptomsPresent).toBe(true);
  });
});

describe('5. Settings persistence, legacy date migration, Harvest Consulting hook & model invariance', () => {
  it('migrates legacy lastApplicationDate cleanly without fabricating label parameters and persists JSON settings', () => {
    const firstPass = migrateLegacyLastApplicationDate(
      '2025-06-28',
      ['Phytophthora infestans', 'Alternaria solani'],
      []
    );
    expect(firstPass.migrated).toBe(true);
    expect(firstPass.journal).toHaveLength(1);
    expect(firstPass.journal[0].applicationDate).toBe('2025-06-28');
    expect(firstPass.journal[0].parameterSource).toBe('migrated_legacy_date');
    expect(firstPass.journal[0].expectedProtectionDays).toBeNull();
    expect(firstPass.journal[0].rainfastnessHours).toBeNull();
    expect(firstPass.journal[0].experimentalHalfLifeDays).toBeNull();
    expect(firstPass.journal[0].experimentalR50Mm).toBeNull();

    // Idempotent second call does not duplicate
    const secondPass = migrateLegacyLastApplicationDate(
      '2025-06-28',
      ['Phytophthora infestans'],
      firstPass.journal
    );
    expect(secondPass.migrated).toBe(false);
    expect(secondPass.journal).toHaveLength(1);

    // Round-trip persistence check (simulating localStorage JSON save/load)
    const config: FungicideProtectionConfig = {
      evaluationMode: 'experimental',
      currentLai: 2.4,
      plannedHarvestDate: '2025-08-01',
      confirmedDiseaseSymptoms: { 'Botrytis cinerea': true },
    };
    const restoredJournal: FungicideApplicationEntry[] = JSON.parse(
      JSON.stringify(firstPass.journal)
    );
    const restoredConfig: FungicideProtectionConfig = JSON.parse(JSON.stringify(config));
    expect(restoredJournal).toEqual(firstPass.journal);
    expect(restoredConfig).toEqual(config);

    // Harvest Consulting catalog entry mapping hook
    const catalogEntry: FungicideProductCatalogEntry = {
      catalogId: 'hc-101',
      source: 'harvest_consulting_catalog',
      productName: 'Catalog Verified Product',
      activeIngredients: ['mandipropamid'],
      targetDiseases: ['Phytophthora infestans'],
      mobility: 'translaminar',
      expectedProtectionDays: 10,
      rainfastnessHours: 1,
      minRetreatmentIntervalDays: 7,
      preHarvestIntervalDays: 7,
      maxApplicationsPerSeason: 3,
      fracGroups: ['40'],
    };
    const mapped = createApplicationFromCatalogEntry(catalogEntry, {
      id: 'hc-app-1',
      applicationDate: '2025-07-02',
      status: 'executed',
    });
    expect(mapped.parameterSource).toBe('harvest_consulting_catalog');
    expect(mapped.fracGroups).toEqual(['40']);
  });

  it('preserves TOMCAST, BLITECAST, and Marcuzzo outputs bit-for-bit regardless of fungicide applications', () => {
    const rawHourly = makeHourlyRange('2025-07-01', 4, {
      tempC: 22,
      humidity: 94,
      rainByDayHour: { '2025-07-02T06': 5.0 },
      forecastFromDate: '2025-07-03',
    });
    const lwd = computeLeafWetness(rawHourly, { method: 'rh90', rhThreshold: 90 }, 'UTC');
    const { daily, rain } = buildDailyAggregates(lwd.hourly, { fieldTimeZone: 'UTC' });

    const weather: CombinedWeatherResult = {
      daily,
      hourly: lwd.hourly,
      rain,
      wetPeriods: lwd.wetPeriods,
      meta: {
        latitude: 46.75,
        longitude: 33.36,
        timezone: 'UTC',
        timezoneAbbreviation: 'UTC',
        utcOffsetSeconds: 0,
        fetchedAtUtc: '2025-07-03T00:00:00Z',
        fieldToday: '2025-07-03',
        requestedPeriod: { startDate: '2025-07-03', endDate: '2025-07-04' },
        contextPeriod: { startDate: '2025-07-01', endDate: '2025-07-02' },
        sourcesUsed: ['archive', 'forecast'],
        leafWetnessConfig: lwd.config,
        units: {
          temperature: '°C',
          humidity: '%',
          dewPoint: '°C',
          precipitation: 'mm',
          rain: 'mm',
          windSpeed: 'km/h',
          windGusts: 'km/h',
          shortwaveRadiation: 'W/m²',
          vapourPressureDeficit: 'kPa',
        },
        qualitySummary: {
          totalExpectedHours: lwd.hourly.length,
          totalObservedHours: lwd.hourly.length,
          totalValidCoreHours: lwd.hourly.length,
          completenessPercent: 100,
          duplicateRecordsRemoved: 0,
          missingHoursCount: 0,
          missingRanges: [],
          invalidValuesCount: 0,
          insufficientDataDaysCount: 0,
          precipitationMismatchDays: [],
        },
        warnings: [],
      },
    };

    const baseInput: PredictionInput = {
      mode: 'forecast',
      lat: 46.75,
      lon: 33.36,
      plantingDate: '2025-07-03',
      harvestDate: '2025-07-04',
      selectedDiseases: [
        'Phytophthora infestans',
        'Alternaria solani',
        'Xanthomonas campestris',
      ],
      tomcastConfig: { cropPlantingDate: '2025-07-01' },
      blitecastConfig: { vegetationStartDate: '2025-07-01', confirmedLateBlightNearby: false },
      bacterialSpotConfig: { threshold: 0.15, vegetationStartDate: '2025-07-01' },
    };

    const withJournalInput: PredictionInput = {
      ...baseInput,
      fungicideJournal: [
        makeEntry({
          applicationDate: '2025-07-02',
          targetDiseases: ['Phytophthora infestans'],
          expectedProtectionDays: 10,
        }),
      ],
      fungicideProtectionConfig: { evaluationMode: 'basic' },
    };

    const withoutSpray = buildPredictionResult(baseInput, weather);
    const withSpray = buildPredictionResult(withJournalInput, weather);

    // Disease models MUST remain 100% invariant (fungicide NEVER lowers meteorological infection risk!)
    expect(withSpray.tomcast).toEqual(withoutSpray.tomcast);
    expect(withSpray.blitecast).toEqual(withoutSpray.blitecast);
    expect(withSpray.otherDiseaseModels).toEqual(withoutSpray.otherDiseaseModels);

    // Protection status reflects Late Blight spray while leaving Alternaria & Bacterial Spot unprotected
    expect(withSpray.fungicideProtection?.byDisease['Phytophthora infestans']?.basicStatus).toBe(
      'active'
    );
    expect(withSpray.fungicideProtection?.byDisease['Alternaria solani']?.basicStatus).toBe(
      'no_application'
    );
    expect(withSpray.fungicideProtection?.byDisease['Xanthomonas campestris']?.basicStatus).toBe(
      'no_application'
    );
  });

  it('maintains 100% i18n key parity across all 8 languages including fungicide protection keys', () => {
    const langs: SupportedLang[] = ['uk', 'en', 'az', 'es', 'pt', 'fr', 'kk', 'sw'];
    const baseKeys = Object.keys(weatherExtraTranslations.uk).sort();
    for (const lang of langs) {
      expect(Object.keys(weatherExtraTranslations[lang]).sort()).toEqual(baseKeys);
    }
  });
});
