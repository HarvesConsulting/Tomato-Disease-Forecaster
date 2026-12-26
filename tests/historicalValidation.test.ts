import { describe, it, expect } from 'vitest';
import type {
  DailyData,
  EconomicSeasonRecord,
  ExtendedDiseaseKey,
  FieldObservation,
  FungicideApplicationEntry,
  HistoricalSeasonConfig,
  HourlyData,
  WeatherMetadata,
} from '../types';
import type { CombinedWeatherResult } from '../services/weatherEngine';
import {
  calculateDiseaseIncidence,
  createFieldObservation,
  deleteFieldObservation,
  loadFieldObservations,
  loadSavedSeasonConfig,
  saveFieldObservations,
  saveSeasonConfig,
  upsertFieldObservation,
} from '../services/fieldObservationStore';
import {
  compareScientificVsExperimentalCalibration,
  evaluateEconomicComparison,
  resolveHistoricalSeasonContextStartDate,
  runHistoricalSeasonAnalysis,
  SCIENTIFIC_MODEL_DEFAULTS,
  sliceWeatherForPointInTimeForecast,
} from '../services/historicalValidationEngine';
import {
  exportAlertHistoryCsv,
  exportDailyModelResultsCsv,
  exportFieldObservationsCsv,
  exportFungicideJournalCsv,
  exportHourlyWeatherCsv,
  importFieldObservationsFromCsv,
} from '../services/validationExportService';
import { addCalendarDays, diffCalendarDays } from '../services/timezoneUtils';
import { weatherExtraTranslations } from '../i18nWeatherExtras';

/**
 * Deterministic synthetic weather builder for full-season historical validation tests.
 * Produces timezone-independent HourlyData & DailyData with customizable daily weather profiles.
 */
function buildSyntheticSeasonWeather(params: {
  startDate: string;
  endDate: string;
  wetDaysPredicate?: (localDate: string, dayIdx: number) => boolean;
  incompleteDaysPredicate?: (localDate: string, dayIdx: number) => boolean;
  tempForDay?: (localDate: string, dayIdx: number) => number;
  rainForWetDay?: number;
}): CombinedWeatherResult {
  const {
    startDate,
    endDate,
    wetDaysPredicate = () => false,
    incompleteDaysPredicate = () => false,
    tempForDay = () => 20,
    rainForWetDay = 6,
  } = params;

  const totalDays = diffCalendarDays(endDate, startDate) + 1;
  const hourly: HourlyData[] = [];
  const daily: DailyData[] = [];
  const rain: { date: Date; localDate: string; rain: number; precipitationSum: number }[] = [];

  for (let d = 0; d < totalDays; d++) {
    const localDate = addCalendarDays(startDate, d);
    const isWet = wetDaysPredicate(localDate, d);
    const isIncomplete = incompleteDaysPredicate(localDate, d);
    const dayTemp = tempForDay(localDate, d);
    const [y, m, dayNum] = localDate.split('-').map(Number);

    let wetHours = 0;
    let rh90Hours = 0;
    let dayRain = 0;
    const hoursToEmit = isIncomplete ? 10 : 24;

    for (let h = 0; h < hoursToEmit; h++) {
      const tsUtc = Math.floor(Date.UTC(y, m - 1, dayNum, h, 0, 0) / 1000);
      // Make 20 hours wet (RH=95%, temp=dayTemp) on wet days so TOMCAST DSV=3..4, Wallin SV=3..4, Marcuzzo SE > 0, Botrytis 48h high
      const hourIsWet = isWet && h < 20;
      const rh = hourIsWet ? 95 : 58;
      const precip = isWet && h === 6 ? rainForWetDay : 0;
      if (hourIsWet) {
        wetHours++;
        rh90Hours++;
      }
      dayRain += precip;

      hourly.push({
        timestampUtc: tsUtc,
        timestampUtcIso: new Date(tsUtc * 1000).toISOString(),
        localDate,
        localHour: h,
        localMinute: 0,
        localTimeLabel: `${String(h).padStart(2, '0')}:00`,
        date: new Date(tsUtc * 1000),
        hour: h,
        temperature: dayTemp,
        humidity: rh,
        dewPoint: hourIsWet ? dayTemp - 0.8 : dayTemp - 8,
        precipitation: precip,
        rain: precip,
        windspeed: 6,
        windSpeed: 6,
        windGusts: 10,
        shortwaveRadiation: h >= 8 && h <= 17 ? 450 : 0,
        vapourPressureDeficit: hourIsWet ? 0.1 : 1.1,
        source: 'archive',
        quality: 'ok',
        dataQuality: 'ok',
        qualityIssues: [],
        leafWetnessState: hourIsWet ? 'wet' : 'dry',
        leafWetnessReason: hourIsWet ? 'high_humidity' : 'dry',
        wetnessMethod: 'rh90',
        dewPointDepression: hourIsWet ? 0.8 : 8,
        consecutiveWetHours: hourIsWet ? h + 1 : 0,
        wetPeriodId: hourIsWet ? `wp-${localDate}` : null,
        measurementSource: 'estimated_weather_model',
      });
    }

    const completeness = Math.round((hoursToEmit / 24) * 100);
    daily.push({
      date: new Date(Date.UTC(y, m - 1, dayNum, 12, 0, 0)),
      localDate,
      wetHours,
      condHours: isWet ? 14 : 0,
      grayMoldFavorableHours: isWet ? 14 : 0,
      alternariaFavorableHours: isWet ? 14 : 0,
      bacteriosisFavorableHours: isWet ? 10 : 0,
      rain: dayRain,
      minTemp: dayTemp - 2,
      maxTemp: dayTemp + 3,
      avgTemp: dayTemp,
      minHumidity: isWet ? 60 : 45,
      maxHumidity: isWet ? 96 : 70,
      avgHumidity: isWet ? 90 : 58,
      precipitationSum: dayRain,
      apiDailyPrecipitationSum: dayRain,
      precipitationConsistency: 'consistent',
      precipitationDiscrepancyMm: 0,
      rh90Hours,
      rainHours: dayRain > 0 ? 1 : 0,
      expectedHours: 24,
      observedHours: hoursToEmit,
      validCoreHours: hoursToEmit,
      completenessPercent: completeness,
      modelDataStatus: {
        'Phytophthora infestans': isIncomplete ? 'insufficient_data' : 'ok',
        'Botrytis cinerea': isIncomplete ? 'insufficient_data' : 'ok',
        'Alternaria solani': isIncomplete ? 'insufficient_data' : 'ok',
        'Septoria lycopersici': isIncomplete ? 'insufficient_data' : 'ok',
        'Colletotrichum spp.': isIncomplete ? 'insufficient_data' : 'ok',
        'Xanthomonas campestris': isIncomplete ? 'insufficient_data' : 'ok',
      },
      totalWetHours: wetHours,
      maxConsecutiveWetHours: wetHours,
      meanWetTemperature: wetHours > 0 ? dayTemp : null,
      minWetTemperature: wetHours > 0 ? dayTemp : null,
      maxWetTemperature: wetHours > 0 ? dayTemp : null,
      wetPeriodsCount: wetHours > 0 ? 1 : 0,
      rainWetHours: dayRain > 0 ? 1 : 0,
      estimatedDewHours: 0,
      highHumidityWetHours: wetHours,
      unknownWetnessHours: 24 - hoursToEmit,
      dataCompleteness: completeness,
      isLwdIncomplete: isIncomplete,
    });

    rain.push({
      date: new Date(Date.UTC(y, m - 1, dayNum, 12, 0, 0)),
      localDate,
      rain: dayRain,
      precipitationSum: dayRain,
    });
  }

  const meta: WeatherMetadata = {
    timezone: 'UTC',
    timezoneAbbreviation: 'UTC',
    utcOffsetSeconds: 0,
    latitude: 48.45,
    longitude: 34.98,
    fieldToday: endDate,
    sourcesUsed: ['archive'],
    fetchedAtUtc: '2025-10-01T00:00:00.000Z',
    contextPeriod: null,
    requestedPeriod: {
      startDate,
      endDate,
    },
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
      totalExpectedHours: totalDays * 24,
      totalObservedHours: hourly.length,
      totalValidCoreHours: hourly.length,
      completenessPercent: Math.round((hourly.length / (totalDays * 24)) * 100),
      duplicateRecordsRemoved: 0,
      missingHoursCount: totalDays * 24 - hourly.length,
      missingRanges: [],
      invalidValuesCount: 0,
      insufficientDataDaysCount: daily.filter((d) => d.completenessPercent < 75).length,
      precipitationMismatchDays: [],
    },
    warnings: [],
  };

  return { hourly, daily, rain, wetPeriods: [], meta };
}

function makeSeasonConfig(overrides: Partial<HistoricalSeasonConfig> = {}): HistoricalSeasonConfig {
  return {
    fieldId: 'field-1',
    fieldName: 'North Plot',
    lat: 48.45,
    lon: 34.98,
    year: 2024,
    plantingDate: '2024-05-15',
    endDate: '2024-07-15',
    hybrid: 'Bobcat F1',
    cultivationType: 'open_field',
    selectedDiseases: [
      'Phytophthora infestans',
      'Alternaria solani',
      'Xanthomonas campestris',
      'Botrytis cinerea',
    ],
    analysisMode: 'retrospective_historical',
    datasetSplitRole: 'validation',
    ...overrides,
  };
}

function makeSpray(overrides: Partial<FungicideApplicationEntry> = {}): FungicideApplicationEntry {
  return {
    id: `spray-${Math.random().toString(36).slice(2, 6)}`,
    applicationDate: '2024-05-24',
    applicationTime: '07:00',
    productName: 'Revus Top',
    activeIngredients: ['Mandipropamid', 'Difenoconazole'],
    targetDiseases: ['Phytophthora infestans'],
    mobility: 'translaminar',
    expectedProtectionDays: 10,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 3,
    fracGroups: ['40', '3'],
    status: 'executed',
    parameterSource: 'manual_label',
    ...overrides,
  };
}

function makeObservation(
  overrides: Partial<{
    id: string;
    fieldId: string;
    date: string;
    disease: ExtendedDiseaseKey;
    diagnosisStatus: 'no_symptoms' | 'suspected' | 'confirmed';
    inspectedPlants: number | null;
    affectedPlants: number | null;
    severityScore: number | null;
  }> = {}
): FieldObservation {
  const created = createFieldObservation({
    id: overrides.id,
    fieldId: overrides.fieldId ?? 'field-1',
    date: overrides.date ?? '2024-06-05',
    disease: overrides.disease ?? 'Phytophthora infestans',
    diagnosisStatus: overrides.diagnosisStatus ?? 'confirmed',
    inspectedPlants: overrides.inspectedPlants ?? 100,
    affectedPlants: overrides.affectedPlants ?? 15,
    severityScore: overrides.severityScore ?? 8,
    severityScale: 'percent_0_100',
    hybrid: 'Bobcat F1',
    growthStage: 'fruiting',
    agronomistComment: 'Field scouting check',
  });
  if (!created.observation) {
    throw new Error(`Invalid test observation: ${created.errors.map((e) => e.message).join(', ')}`);
  }
  return created.observation;
}

describe('Stage 7: Historical Testing & Field Validation System', () => {
  it('1. Absence of field observations: never treats unrecorded days as disease-free and blocks reliability metrics', () => {
    const config = makeSeasonConfig();
    const weather = buildSyntheticSeasonWeather({
      startDate: '2024-05-01',
      endDate: '2024-07-15',
      wetDaysPredicate: (d) => d >= '2024-05-20' && d <= '2024-06-05',
    });

    const result = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: config,
      fungicideJournal: [],
      observations: [],
    });

    const bliteEval = result.modelEvaluations.find((e) => e.disease === 'Phytophthora infestans')!;
    expect(bliteEval.dateFirstAlert).not.toBeNull();
    expect(bliteEval.dateFirstConfirmedDetection).toBeNull();
    expect(bliteEval.leadTimeDays).toBeNull();
    expect(bliteEval.observationCompletenessPercent).toBe(0);
    // Unrecorded days MUST NOT turn alerts into "unconfirmed_alert" false alarms
    expect(bliteEval.unconfirmedAlertsCount).toBe(0);
    expect(bliteEval.insufficientScoutingAlertsCount).toBeGreaterThan(0);
    expect(bliteEval.reliabilityCalculable).toBe(false);
    expect(bliteEval.detectionRatePercent).toBeNull();
  });

  it('2. Incomplete weather history: flags incomplete days and preserves weather completeness metadata', () => {
    const config = makeSeasonConfig();
    const weather = buildSyntheticSeasonWeather({
      startDate: '2024-05-01',
      endDate: '2024-07-15',
      wetDaysPredicate: (d) => d >= '2024-05-22' && d <= '2024-05-30',
      incompleteDaysPredicate: (d) => d >= '2024-06-01' && d <= '2024-06-10',
    });

    const result = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: config,
      fungicideJournal: [],
      observations: [],
    });

    expect(result.seasonTotals.incompleteWeatherDays).toBe(10);
    expect(result.seasonTotals.weatherCompletenessPercent).toBeLessThan(95);
    expect(result.modelEvaluations.every((e) => e.hasIncompleteWeather)).toBe(true);
  });

  it('3. Absence of disease (explicit no_symptoms scouting vs unrecorded days)', () => {
    const config = makeSeasonConfig();
    const weather = buildSyntheticSeasonWeather({
      startDate: '2024-05-01',
      endDate: '2024-07-15',
      wetDaysPredicate: (d) => d >= '2024-05-20' && d <= '2024-05-28',
    });

    // Explicitly scouted "no_symptoms" during the symptom window after alert
    const obs = [
      makeObservation({
        date: '2024-06-02',
        disease: 'Phytophthora infestans',
        diagnosisStatus: 'no_symptoms',
        inspectedPlants: 100,
        affectedPlants: 0,
        severityScore: 0,
      }),
    ];

    const result = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: config,
      fungicideJournal: [],
      observations: obs,
    });

    const bliteEval = result.modelEvaluations.find((e) => e.disease === 'Phytophthora infestans')!;
    expect(bliteEval.confirmedObservationsCount).toBe(0);
    expect(bliteEval.noSymptomsObservationsCount).toBe(1);
    expect(bliteEval.unconfirmedAlertsCount).toBeGreaterThanOrEqual(1);
    expect(bliteEval.reliabilityCalculable).toBe(false);
  });

  it('4. Symptoms appearing BEFORE first signal: produces negative LeadTime and counts missed confirmed case', () => {
    const config = makeSeasonConfig();
    const weather = buildSyntheticSeasonWeather({
      startDate: '2024-05-01',
      endDate: '2024-07-15',
      // Wet period happens late in June
      wetDaysPredicate: (d) => d >= '2024-06-15' && d <= '2024-06-25',
    });

    // Confirmed detection happened on June 1, well BEFORE the first alert in mid-June
    const obs = [
      makeObservation({
        date: '2024-06-01',
        disease: 'Phytophthora infestans',
        diagnosisStatus: 'confirmed',
        inspectedPlants: 50,
        affectedPlants: 10,
        severityScore: 5,
      }),
    ];

    const result = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: config,
      fungicideJournal: [],
      observations: obs,
    });

    const bliteEval = result.modelEvaluations.find((e) => e.disease === 'Phytophthora infestans')!;
    expect(bliteEval.dateFirstAlert).not.toBeNull();
    expect(bliteEval.dateFirstConfirmedDetection).toBe('2024-06-01');
    expect(bliteEval.leadTimeDays).toBeLessThan(0);
    expect(bliteEval.symptomsBeforeFirstAlert).toBe(true);
    expect(bliteEval.missedConfirmedCasesCount).toBe(1);
  });

  it('5. Symptoms appearing AFTER signal: calculates exact positive LeadTime and matches alert episode', () => {
    const config = makeSeasonConfig();
    const weather = buildSyntheticSeasonWeather({
      startDate: '2024-05-01',
      endDate: '2024-07-15',
      wetDaysPredicate: (d) => d >= '2024-05-20' && d <= '2024-05-30',
    });

    // First run without observations to know exact first alert date
    const pre = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: config,
      fungicideJournal: [],
      observations: [],
    });
    const firstAlert = pre.modelEvaluations.find(
      (e) => e.disease === 'Phytophthora infestans'
    )!.dateFirstAlert!;
    const detectionDate = addCalendarDays(firstAlert, 7);

    const obs = [
      makeObservation({
        date: detectionDate,
        disease: 'Phytophthora infestans',
        diagnosisStatus: 'confirmed',
        inspectedPlants: 100,
        affectedPlants: 12,
        severityScore: 4,
      }),
    ];

    const result = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: config,
      fungicideJournal: [],
      observations: obs,
    });

    const bliteEval = result.modelEvaluations.find((e) => e.disease === 'Phytophthora infestans')!;
    expect(bliteEval.leadTimeDays).toBe(7);
    expect(bliteEval.symptomsBeforeFirstAlert).toBe(false);
    expect(bliteEval.missedConfirmedCasesCount).toBe(0);
    expect(bliteEval.alertEpisodes.some((ep) => ep.classification === 'confirmed_lead')).toBe(true);
  });

  it('6. Absence of symptoms AFTER executed protective spray is NOT a false alarm (while planned spray is NOT executed)', () => {
    const config = makeSeasonConfig();
    const weather = buildSyntheticSeasonWeather({
      startDate: '2024-05-01',
      endDate: '2024-07-15',
      wetDaysPredicate: (d) => d >= '2024-05-20' && d <= '2024-05-28',
    });

    const pre = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: config,
      fungicideJournal: [],
      observations: [],
    });
    const firstAlert = pre.modelEvaluations.find(
      (e) => e.disease === 'Phytophthora infestans'
    )!.dateFirstAlert!;

    const noSymptomsObs = [
      makeObservation({
        date: addCalendarDays(firstAlert, 6),
        disease: 'Phytophthora infestans',
        diagnosisStatus: 'no_symptoms',
        inspectedPlants: 100,
        affectedPlants: 0,
        severityScore: 0,
      }),
    ];

    // Case A: Executed protective spray covering the alert episode
    const executedSpray = makeSpray({
      id: 'exec-1',
      applicationDate: addCalendarDays(firstAlert, -1),
      targetDiseases: ['Phytophthora infestans'],
      expectedProtectionDays: 10,
      status: 'executed',
    });
    const resExecuted = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: config,
      fungicideJournal: [executedSpray],
      observations: noSymptomsObs,
    });
    const evExec = resExecuted.modelEvaluations.find((e) => e.disease === 'Phytophthora infestans')!;
    expect(evExec.protectedAlertEpisodesCount).toBeGreaterThanOrEqual(1);
    expect(evExec.unconfirmedAlertsCount).toBe(0);

    // Case B: Planned spray ONLY (must NOT be treated as executed protection!)
    const plannedSpray = makeSpray({
      id: 'plan-1',
      applicationDate: addCalendarDays(firstAlert, -1),
      targetDiseases: ['Phytophthora infestans'],
      expectedProtectionDays: 10,
      status: 'planned',
    });
    const resPlanned = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: config,
      fungicideJournal: [plannedSpray],
      observations: noSymptomsObs,
    });
    const evPlan = resPlanned.modelEvaluations.find((e) => e.disease === 'Phytophthora infestans')!;
    expect(evPlan.protectedAlertEpisodesCount).toBe(0);
    expect(evPlan.unconfirmedAlertsCount).toBeGreaterThanOrEqual(1);
  });

  it('7. Multiple protective sprays across distinct alert episodes in one season', () => {
    const config = makeSeasonConfig({
      selectedDiseases: ['Botrytis cinerea'],
    });
    const weather = buildSyntheticSeasonWeather({
      startDate: '2024-05-01',
      endDate: '2024-07-15',
      // Two distinct wet episodes separated by >15 dry days
      wetDaysPredicate: (d) =>
        (d >= '2024-05-22' && d <= '2024-05-24') || (d >= '2024-06-18' && d <= '2024-06-20'),
    });

    const sprays = [
      makeSpray({
        id: 'bot-s1',
        applicationDate: '2024-05-21',
        targetDiseases: ['Botrytis cinerea'],
        expectedProtectionDays: 8,
        status: 'executed',
      }),
      makeSpray({
        id: 'bot-s2',
        applicationDate: '2024-06-17',
        targetDiseases: ['Botrytis cinerea'],
        expectedProtectionDays: 8,
        status: 'executed',
      }),
    ];

    const result = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: config,
      fungicideJournal: sprays,
      observations: [],
    });

    const botEval = result.modelEvaluations.find((e) => e.disease === 'Botrytis cinerea')!;
    expect(botEval.independentAlertEpisodesCount).toBe(2);
    expect(botEval.protectedAlertEpisodesCount).toBe(2);
    expect(botEval.unconfirmedAlertsCount).toBe(0);
  });

  it('8. Simultaneous development of multiple diseases evaluated independently without cross-contamination', () => {
    const config = makeSeasonConfig({
      selectedDiseases: [
        'Phytophthora infestans',
        'Alternaria solani',
        'Xanthomonas campestris',
        'Botrytis cinerea',
      ],
    });
    const weather = buildSyntheticSeasonWeather({
      startDate: '2024-05-01',
      endDate: '2024-07-15',
      wetDaysPredicate: (d) => d >= '2024-05-18' && d <= '2024-06-10',
      tempForDay: () => 22,
    });

    // Spray ONLY targets Phytophthora infestans — must NOT mark Alternaria/Xanthomonas/Botrytis protected!
    const lbOnlySpray = makeSpray({
      id: 'lb-only',
      applicationDate: '2024-05-22',
      targetDiseases: ['Phytophthora infestans'],
      expectedProtectionDays: 14,
      status: 'executed',
    });

    const obs = [
      makeObservation({ date: '2024-06-05', disease: 'Alternaria solani', diagnosisStatus: 'confirmed' }),
      makeObservation({ date: '2024-06-07', disease: 'Xanthomonas campestris', diagnosisStatus: 'confirmed' }),
    ];

    const result = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: config,
      fungicideJournal: [lbOnlySpray],
      observations: obs,
    });

    expect(result.modelEvaluations).toHaveLength(4);
    const lbEval = result.modelEvaluations.find((e) => e.disease === 'Phytophthora infestans')!;
    const altEval = result.modelEvaluations.find((e) => e.disease === 'Alternaria solani')!;
    const xanEval = result.modelEvaluations.find((e) => e.disease === 'Xanthomonas campestris')!;

    expect(lbEval.protectedAlertEpisodesCount).toBeGreaterThanOrEqual(1);
    expect(altEval.protectedAlertEpisodesCount).toBe(0);
    expect(xanEval.protectedAlertEpisodesCount).toBe(0);
    expect(altEval.dateFirstConfirmedDetection).toBe('2024-06-05');
    expect(xanEval.dateFirstConfirmedDetection).toBe('2024-06-07');
  });

  it('9. Model threshold calibration: compares scientific vs experimental without mutating defaults and triggers single-case guard', () => {
    const config = makeSeasonConfig({
      datasetSplitRole: 'calibration',
      selectedDiseases: ['Alternaria solani', 'Xanthomonas campestris'],
    });
    const weather = buildSyntheticSeasonWeather({
      startDate: '2024-05-01',
      endDate: '2024-07-15',
      wetDaysPredicate: (d) => d >= '2024-05-20' && d <= '2024-06-02',
      tempForDay: () => 22,
    });

    const singleObs = [
      makeObservation({ date: '2024-06-05', disease: 'Alternaria solani', diagnosisStatus: 'confirmed' }),
    ];

    const comparison = compareScientificVsExperimentalCalibration({
      weather,
      seasonConfig: config,
      fungicideJournal: [],
      observations: singleObs,
      experimentalParameters: {
        tomcastFirstThreshold: 15,
        bacterialSpotThresholdSE: 0.05,
      },
    });

    // Scientific defaults MUST remain strictly untouched
    expect(SCIENTIFIC_MODEL_DEFAULTS.tomcastFirstThreshold).toBe(35);
    expect(SCIENTIFIC_MODEL_DEFAULTS.bacterialSpotThresholdSE).toBe(0.15);
    expect(comparison.scientificParameters.tomcastFirstThreshold).toBe(35);
    expect(comparison.experimentalParameters.tomcastFirstThreshold).toBe(15);
    // Single-case calibration guard MUST trigger
    expect(comparison.singleCaseGuardTriggered).toBe(true);
    expect(comparison.datasetSplitRole).toBe('calibration');
    expect(comparison.modelVersions.tomcast).toBeTruthy();

    const sciAlt = comparison.scientificEvaluations.find((e) => e.disease === 'Alternaria solani')!;
    const expAlt = comparison.experimentalEvaluations.find((e) => e.disease === 'Alternaria solani')!;
    // Lower DSV threshold (15 vs 35) must fire earlier
    expect(expAlt.dateFirstAlert).not.toBeNull();
    if (sciAlt.dateFirstAlert) {
      expect(expAlt.dateFirstAlert! <= sciAlt.dateFirstAlert).toBe(true);
    }
  });

  it('10. Changing growing season year evaluates independent year weather and resolves pre-season context cleanly', () => {
    const cfg2023 = makeSeasonConfig({
      year: 2023,
      plantingDate: '2023-05-15',
      endDate: '2023-07-15',
    });
    const cfg2024 = makeSeasonConfig({
      year: 2024,
      plantingDate: '2024-05-15',
      endDate: '2024-07-15',
    });

    expect(resolveHistoricalSeasonContextStartDate(cfg2023)).toBe('2023-05-01');
    expect(resolveHistoricalSeasonContextStartDate(cfg2024)).toBe('2024-05-01');

    const weather2023Dry = buildSyntheticSeasonWeather({
      startDate: '2023-05-01',
      endDate: '2023-07-15',
      wetDaysPredicate: () => false,
    });
    const weather2024Wet = buildSyntheticSeasonWeather({
      startDate: '2024-05-01',
      endDate: '2024-07-15',
      wetDaysPredicate: (d) => d >= '2024-05-20' && d <= '2024-06-05',
    });

    const res2023 = runHistoricalSeasonAnalysis({
      weather: weather2023Dry,
      seasonConfig: cfg2023,
      fungicideJournal: [],
      observations: [],
    });
    const res2024 = runHistoricalSeasonAnalysis({
      weather: weather2024Wet,
      seasonConfig: cfg2024,
      fungicideJournal: [],
      observations: [],
    });

    expect(res2023.seasonTotals.finalSeasonWallinSV).toBe(0);
    expect(res2024.seasonTotals.finalSeasonWallinSV!).toBeGreaterThan(18);
  });

  it('Display window slicing NEVER resets seasonal DSV / SV / SE accumulations', () => {
    const weather = buildSyntheticSeasonWeather({
      startDate: '2024-05-01',
      endDate: '2024-07-15',
      wetDaysPredicate: (d) => d >= '2024-05-18' && d <= '2024-06-05',
      tempForDay: () => 22,
    });

    const fullRun = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: makeSeasonConfig(),
      fungicideJournal: [],
      observations: [],
    });

    const slicedRun = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: makeSeasonConfig({
        displayStartDate: '2024-06-10',
        displayEndDate: '2024-07-10',
      }),
      fungicideJournal: [],
      observations: [],
    });

    const fullDayJune15 = fullRun.fullSeasonTimeline.find((d) => d.localDate === '2024-06-15')!;
    const slicedDayJune15 = slicedRun.displayTimeline.find((d) => d.localDate === '2024-06-15')!;

    expect(slicedRun.displayTimeline.length).toBe(31);
    expect(slicedDayJune15.tomcastSeasonDSV).toBe(fullDayJune15.tomcastSeasonDSV);
    expect(slicedDayJune15.blitecastCumulativeSV).toBe(fullDayJune15.blitecastCumulativeSV);
    expect(slicedDayJune15.bacterialSpotCumulativeSE).toBe(fullDayJune15.bacterialSpotCumulativeSE);
  });

  it('Point-in-time forecast mode strictly excludes future weather after forecastAsOfDate', () => {
    const weather = buildSyntheticSeasonWeather({
      startDate: '2024-05-01',
      endDate: '2024-07-15',
      // Heavy wet outbreak ONLY happens AFTER June 15
      wetDaysPredicate: (d) => d >= '2024-06-16' && d <= '2024-06-30',
    });

    const sliced = sliceWeatherForPointInTimeForecast(weather, '2024-06-15');
    expect(sliced.hourly.every((h) => h.localDate <= '2024-06-15')).toBe(true);
    expect(sliced.daily.every((d) => d.localDate <= '2024-06-15')).toBe(true);

    const pitResult = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: makeSeasonConfig({
        analysisMode: 'point_in_time_forecast',
        forecastAsOfDate: '2024-06-15',
      }),
      fungicideJournal: [],
      observations: [],
    });

    expect(pitResult.effectiveEndDate).toBe('2024-06-15');
    expect(pitResult.futureDataExcludedAfterDate).toBe('2024-06-15');
    // Since wet weather only happened AFTER June 15, SV on June 15 MUST be 0 (zero future leakage!)
    expect(pitResult.seasonTotals.finalSeasonWallinSV).toBe(0);
  });

  it('DiseaseIncidence calculation validates affectedPlants <= inspectedPlants and keeps severity separate', () => {
    const valid = calculateDiseaseIncidence(80, 20);
    expect(valid.error).toBeNull();
    expect(valid.value).toBe(25);

    const invalidExceed = calculateDiseaseIncidence(50, 55);
    expect(invalidExceed.value).toBeNull();
    expect(invalidExceed.error?.code).toBe('AFFECTED_EXCEEDS_INSPECTED');

    const created = createFieldObservation({
      fieldId: 'field-1',
      date: '2024-06-05',
      disease: 'Alternaria solani',
      diagnosisStatus: 'confirmed',
      inspectedPlants: 100,
      affectedPlants: 40,
      severityScore: 12,
      severityScale: 'percent_0_100',
    });
    expect(created.observation?.diseaseIncidencePercent).toBe(40);
    expect(created.observation?.severityScore).toBe(12);
    expect(created.observation?.diseaseIncidencePercent).not.toBe(
      created.observation?.severityScore
    );
  });

  it('CSV export (all 5 types) and validated observation CSV import reject malformed rows', () => {
    const config = makeSeasonConfig();
    const weather = buildSyntheticSeasonWeather({
      startDate: '2024-05-01',
      endDate: '2024-06-10',
      wetDaysPredicate: (d) => d >= '2024-05-20' && d <= '2024-05-26',
    });
    const obs = [
      makeObservation({
        id: 'obs-csv-1',
        date: '2024-06-01',
        inspectedPlants: 100,
        affectedPlants: 25,
        severityScore: 10,
      }),
    ];
    const spray = makeSpray();
    const result = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: config,
      fungicideJournal: [spray],
      observations: obs,
    });

    expect(exportHourlyWeatherCsv(result.hourlyData).split('\n').length).toBeGreaterThan(24);
    expect(exportDailyModelResultsCsv(result).split('\n')[0]).toContain('tomcast_daily_dsv');
    expect(exportFungicideJournalCsv([spray])).toContain('Revus Top');
    expect(exportAlertHistoryCsv(result).split('\n')[0]).toContain('episode_id');

    const exportedObsCsv = exportFieldObservationsCsv(obs);
    const reimported = importFieldObservationsFromCsv(exportedObsCsv);
    expect(reimported.errors).toHaveLength(0);
    expect(reimported.imported).toHaveLength(1);
    expect(reimported.imported[0].diseaseIncidencePercent).toBe(25);
    expect(reimported.imported[0].severityScore).toBe(10);

    // Reject invalid row where affected_plants > inspected_plants
    const badCsv = [
      'field_id,date,disease,diagnosis_status,inspected_plants,affected_plants',
      'field-1,2024-06-05,Phytophthora infestans,confirmed,20,35',
    ].join('\n');
    const badRes = importFieldObservationsFromCsv(badCsv);
    expect(badRes.imported).toHaveLength(0);
    expect(badRes.errors).toHaveLength(1);
  });

  it('Economic comparison computes only factual arithmetic and never fabricates savings', () => {
    const singleRec: EconomicSeasonRecord[] = [
      {
        id: 'e1',
        fieldId: 'field-1',
        year: 2024,
        strategyLabel: 'Model-based',
        sprayCount: 5,
        productCostTotal: 250,
        applicationCostTotal: 100,
        actualYieldTonsPerHa: 80,
        marketableSharePercent: 90,
        currency: 'USD',
        notes: '',
        updatedAtIso: '2024-10-01T00:00:00.000Z',
      },
    ];
    const evalRes = evaluateEconomicComparison(singleRec);
    expect(evalRes.hasSufficientComparativeData).toBe(false);
    expect(evalRes.rows[0].totalProtectionCost).toBe(350);
    expect(evalRes.rows[0].costPerSpray).toBe(70);
    expect(evalRes.rows[0].marketableYieldTonsPerHa).toBe(72);
  });

  it('Persistence preserves previous app localStorage keys without data loss & supports edit/delete', () => {
    const store = new Map<string, string>([
      ['fungicideJournal', JSON.stringify([makeSpray({ id: 'keep-me' })])],
      ['lwdConfig', JSON.stringify({ method: 'rh90', rhThreshold: 90 })],
    ]);
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    } as unknown as Storage;

    const obs1 = makeObservation({ id: 'o1', date: '2024-06-01' });
    const obs2 = makeObservation({ id: 'o2', date: '2024-06-08' });
    let list = upsertFieldObservation([], obs1);
    list = upsertFieldObservation(list, obs2);
    saveFieldObservations(list, mockStorage);
    expect(loadFieldObservations(mockStorage)).toHaveLength(2);

    // Edit & delete
    list = deleteFieldObservation(list, 'o1');
    saveFieldObservations(list, mockStorage);
    expect(loadFieldObservations(mockStorage)).toHaveLength(1);

    // Prior keys MUST remain intact
    expect(mockStorage.getItem('fungicideJournal')).toContain('keep-me');
    expect(mockStorage.getItem('lwdConfig')).toContain('rh90');

    // Season settings persistence must also keep prior keys intact
    saveSeasonConfig(
      {
        selectedFieldId: 'field-1',
        seasonYear: 2023,
        plantingDate: '2023-05-12',
        endDate: '2023-09-10',
        hybrid: 'Bobcat F1',
        cultivationType: 'open_field',
        selectedDiseases: ['Phytophthora infestans', 'Alternaria solani'],
        analysisMode: 'retrospective_historical',
        forecastAsOfDate: '2023-07-10',
        datasetSplitRole: 'validation',
      },
      mockStorage
    );
    const loadedSeason = loadSavedSeasonConfig(mockStorage);
    expect(loadedSeason?.seasonYear).toBe(2023);
    expect(loadedSeason?.hybrid).toBe('Bobcat F1');
    expect(mockStorage.getItem('fungicideJournal')).toContain('keep-me');
  });

  it('LeadTime uses DateFirstRelevantAlert when an earlier alert episode was protected by a spray', () => {
    const config = makeSeasonConfig({
      selectedDiseases: ['Botrytis cinerea'],
    });
    const weather = buildSyntheticSeasonWeather({
      startDate: '2024-05-01',
      endDate: '2024-07-15',
      // Episode 1: May 22-24 (protected); Episode 2: June 18-20 (unprotected, leads to detection June 23)
      wetDaysPredicate: (d) =>
        (d >= '2024-05-22' && d <= '2024-05-24') || (d >= '2024-06-18' && d <= '2024-06-20'),
    });

    const firstEpisodeSpray = makeSpray({
      id: 'bot-early-prot',
      applicationDate: '2024-05-21',
      targetDiseases: ['Botrytis cinerea'],
      expectedProtectionDays: 10,
      status: 'executed',
    });

    const detectionOnSecondEpisode = makeObservation({
      date: '2024-06-23',
      disease: 'Botrytis cinerea',
      diagnosisStatus: 'confirmed',
    });

    const result = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: config,
      fungicideJournal: [firstEpisodeSpray],
      observations: [detectionOnSecondEpisode],
    });

    const botEval = result.modelEvaluations.find((e) => e.disease === 'Botrytis cinerea')!;
    expect(botEval.independentAlertEpisodesCount).toBe(2);
    expect(botEval.protectedAlertEpisodesCount).toBe(1);
    // LeadTime must measure from the RELEVANT June episode (<= 10 days), NOT from the May protected episode (>30 days)!
    expect(botEval.leadTimeDays).not.toBeNull();
    expect(botEval.leadTimeDays!).toBeGreaterThanOrEqual(0);
    expect(botEval.leadTimeDays!).toBeLessThanOrEqual(7);
  });

  it('Ukrainian, English, and all 8 languages maintain 100% validation i18n key parity', () => {
    const ukKeys = Object.keys(weatherExtraTranslations.uk).filter((k) => k.startsWith('val')).sort();
    expect(ukKeys.length).toBeGreaterThan(70);
    for (const lang of ['en', 'az', 'es', 'pt', 'fr', 'kk', 'sw'] as const) {
      const langKeys = Object.keys(weatherExtraTranslations[lang])
        .filter((k) => k.startsWith('val'))
        .sort();
      expect(langKeys).toEqual(ukKeys);
    }
  });
});
