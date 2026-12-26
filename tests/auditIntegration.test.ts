import { describe, it, expect } from 'vitest';
import type {
  FieldObservation,
  FungicideApplicationEntry,
  HistoricalSeasonConfig,
  HourlyData,
  PredictionInput,
  TankMixCompatibilityRule,
  WeatherMetadata,
} from '../types';
import type { CombinedWeatherResult } from '../services/weatherEngine';
import { buildPredictionResult } from '../hooks/usePredictionEngine';
import { computeLeafWetness } from '../services/leafWetnessEngine';
import { buildDailyAggregates } from '../services/weatherQuality';
import {
  runHistoricalSeasonAnalysis,
  sliceWeatherForPointInTimeForecast,
} from '../services/historicalValidationEngine';
import {
  AGRONOMIST_MERGE_CONFIRMATION_TEXT_UK,
  evaluateSafeTreatmentMerge,
  migrateLegacyJournalFieldIds,
  type PlannedTreatmentCandidate,
} from '../services/integratedPlannerEngine';
import { addCalendarDays, diffCalendarDays } from '../services/timezoneUtils';
import { weatherExtraTranslations } from '../i18nWeatherExtras';

/**
 * Helper to synthesize deterministic UTC weather with full LWD & daily aggregates.
 */
function buildDeterministicWeather(params: {
  startDate: string;
  endDate: string;
  requestedStartDate: string;
  requestedEndDate: string;
  fieldToday: string;
  mode?: 'forecast' | 'archive';
  hourlySpec: (localDate: string, hour: number) => {
    temp?: number | null;
    rh?: number | null;
    precip?: number | null;
    wind?: number | null;
    skip?: boolean;
  };
}): CombinedWeatherResult {
  const {
    startDate,
    endDate,
    requestedStartDate,
    requestedEndDate,
    fieldToday,
    mode = 'forecast',
    hourlySpec,
  } = params;

  const totalDays = diffCalendarDays(endDate, startDate) + 1;
  const rawHourly: HourlyData[] = [];

  for (let d = 0; d < totalDays; d++) {
    const localDate = addCalendarDays(startDate, d);
    const [y, m, dayNum] = localDate.split('-').map(Number);
    for (let h = 0; h < 24; h++) {
      const spec = hourlySpec(localDate, h);
      if (spec.skip) continue;
      const tsUtc = Math.floor(Date.UTC(y, m - 1, dayNum, h, 0, 0) / 1000);
      const temp = spec.temp === undefined ? 20 : spec.temp;
      const rh = spec.rh === undefined ? 65 : spec.rh;
      const precip = spec.precip === undefined ? 0 : spec.precip;
      const wind = spec.wind === undefined ? 6 : spec.wind;
      const source =
        mode === 'archive' || localDate < fieldToday ? 'archive' : 'forecast';
      const hasCore = temp !== null && rh !== null;
      const dewPoint =
        temp !== null && rh !== null
          ? Number((temp - (100 - rh) / 5).toFixed(2))
          : null;

      rawHourly.push({
        timestampUtc: tsUtc,
        timestampUtcIso: new Date(tsUtc * 1000).toISOString(),
        localDate,
        localHour: h,
        localMinute: 0,
        localTimeLabel: `${String(h).padStart(2, '0')}:00`,
        date: new Date(tsUtc * 1000),
        hour: h,
        temperature: temp,
        humidity: rh,
        dewPoint,
        precipitation: precip,
        rain: precip,
        windspeed: wind,
        windSpeed: wind,
        windGusts: wind !== null ? wind + 2 : null,
        shortwaveRadiation: h >= 8 && h <= 17 ? 350 : 0,
        vapourPressureDeficit: rh !== null && rh >= 90 ? 0.1 : 1.0,
        source,
        quality: hasCore ? 'ok' : 'invalid',
        dataQuality: hasCore ? 'ok' : 'invalid',
        qualityIssues: hasCore ? [] : ['missing_core'],
        leafWetnessState: 'unknown',
        leafWetnessReason: 'unknown',
        wetnessMethod: 'rh90',
        dewPointDepression: null,
        consecutiveWetHours: 0,
        wetPeriodId: null,
        measurementSource: 'estimated_weather_model',
      });
    }
  }

  const lwd = computeLeafWetness(rawHourly, { method: 'rh90', rhThreshold: 90 }, 'UTC');
  const { daily, rain } = buildDailyAggregates(lwd.hourly, {
    fieldTimeZone: 'UTC',
    dailyLwdSummaries: lwd.dailySummaries,
  });

  const meta: WeatherMetadata = {
    timezone: 'UTC',
    timezoneAbbreviation: 'UTC',
    utcOffsetSeconds: 0,
    latitude: 48.45,
    longitude: 34.98,
    sourcesUsed: mode === 'archive' ? ['archive'] : ['archive', 'forecast'],
    fetchedAtUtc: `${fieldToday}T00:00:00.000Z`,
    fieldToday,
    contextPeriod:
      startDate < requestedStartDate
        ? { startDate, endDate: addCalendarDays(requestedStartDate, -1) }
        : null,
    requestedPeriod: {
      startDate: requestedStartDate,
      endDate: requestedEndDate,
    },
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
      totalExpectedHours: totalDays * 24,
      totalObservedHours: lwd.hourly.length,
      totalValidCoreHours: daily.reduce((s, d) => s + d.validCoreHours, 0),
      completenessPercent: Math.round((lwd.hourly.length / (totalDays * 24)) * 100),
      duplicateRecordsRemoved: 0,
      missingHoursCount: Math.max(0, totalDays * 24 - lwd.hourly.length),
      missingRanges: [],
      invalidValuesCount: 0,
      insufficientDataDaysCount: daily.filter((d) => d.completenessPercent < 75).length,
      precipitationMismatchDays: [],
    },
    warnings: [],
  };

  return {
    hourly: lwd.hourly,
    daily,
    rain,
    wetPeriods: lwd.wetPeriods,
    meta,
  };
}

function makeJournalEntry(
  overrides: Partial<FungicideApplicationEntry> = {}
): FungicideApplicationEntry {
  return {
    id: `app-${Math.random().toString(36).slice(2, 8)}`,
    applicationDate: '2025-07-05',
    applicationTime: '07:00',
    productName: 'Revus Top',
    activeIngredients: ['mandipropamid', 'difenoconazole'],
    targetDiseases: ['Phytophthora infestans'],
    mobility: 'translaminar',
    expectedProtectionDays: 10,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 7,
    maxApplicationsPerSeason: 3,
    fracGroups: ['40', '3'],
    status: 'executed',
    parameterSource: 'manual_label',
    ...overrides,
  };
}

describe('Tomato Disease Forecaster 2.0 — Final Audit Integration Suite (15 Mandatory Tests)', () => {
  it('1. BLITECAST shows no risk while legacy heuristic would trigger -> calendar MUST NOT recommend a Late Blight spray', () => {
    // 5 days with 8h/day at T=18°C, RH=92%, 0 rain:
    // - Legacy evaluateLateBlightDay sees condHours=8 >= 5 -> WOULD trigger legacy spray!
    // - BLITECAST Wallin: 8h @ 18°C -> 0 SV (Wallin requires >= 10h at 15.1..26.6°C for 1 SV); Hyre: 0 mm rain (< 30 mm).
    // -> BLITECAST risk is LOW => calendar MUST NOT schedule a Late Blight treatment!
    const weather = buildDeterministicWeather({
      startDate: '2025-06-21',
      endDate: '2025-07-05',
      requestedStartDate: '2025-07-01',
      requestedEndDate: '2025-07-05',
      fieldToday: '2025-07-01',
      hourlySpec: (_d, h) => ({
        temp: 18,
        rh: h < 8 ? 92 : 60,
        precip: 0,
        wind: 5,
      }),
    });

    const inputs: PredictionInput = {
      mode: 'forecast',
      lat: 48.45,
      lon: 34.98,
      plantingDate: '2025-07-01',
      harvestDate: '2025-07-05',
      selectedDiseases: ['Phytophthora infestans'],
      blitecastConfig: {
        vegetationStartDate: '2025-07-01',
        confirmedLateBlightNearby: false,
      },
      useLegacyComparativeMode: true,
    };

    const result = buildPredictionResult(inputs, weather);

    expect(result.blitecast?.projectedCumulativeSV).toBe(0);
    expect(result.blitecast?.projectedRiskStatus).toBe('pre_threshold');
    expect(result.unifiedDiseaseRisks?.['Phytophthora infestans']?.infectionRiskLevel).toBe('low');
    // Main calendar MUST NOT contain a legacy-driven Late Blight spray!
    expect(result.lateBlight).toHaveLength(0);
    expect(result.integratedSystem).toHaveLength(0);
    // Optional comparative snapshot confirms legacy heuristic WOULD have fired, proving decoupling!
    expect(result.legacyComparative?.isExperimentalComparativeOnly).toBe(true);
    expect(result.legacyComparative?.diseaseRiskDays['Phytophthora infestans']).toBe(5);
  });

  it('2. TOMCAST reaches threshold -> single unified recommendation across Alternaria/Septoria/Colletotrichum (no 3 duplicates)', () => {
    // 10 days of 21h wet @ 23°C = 4 DSV/day -> Day 9 reaches 36 DSV (>= 35 intensive threshold)
    const weather = buildDeterministicWeather({
      startDate: '2025-07-01',
      endDate: '2025-07-10',
      requestedStartDate: '2025-07-07',
      requestedEndDate: '2025-07-10',
      fieldToday: '2025-07-07',
      hourlySpec: (_d, h) => ({
        temp: 23,
        rh: h < 21 ? 95 : 60,
        precip: 0,
        wind: 5,
      }),
    });

    const inputs: PredictionInput = {
      mode: 'forecast',
      lat: 48.45,
      lon: 34.98,
      plantingDate: '2025-07-07',
      harvestDate: '2025-07-10',
      selectedDiseases: [
        'Alternaria solani',
        'Septoria lycopersici',
        'Colletotrichum spp.',
      ],
      tomcastConfig: {
        strategy: 'intensive',
        cropPlantingDate: '2025-07-01',
      },
    };

    const result = buildPredictionResult(inputs, weather);

    expect(result.tomcast?.thresholdCrossing.crossingDate).toBe('2025-07-09');
    expect(result.integratedSystem).toHaveLength(1);
    expect(result.integratedSystem[0].localDate).toBe('2025-07-09');
    expect(result.integratedSystem[0].Хвороби).toContain('Alternaria solani');
    expect(result.integratedSystem[0].Хвороби).toContain('Septoria lycopersici');
    expect(result.integratedSystem[0].Хвороби).toContain('Colletotrichum spp.');
  });

  it('3. High infection risk + active residual fungicide protection -> risk stays HIGH, automatic spray recommendation suppressed', () => {
    // High BLITECAST risk (10+ Hyre favorable days + confirmed high SV)
    const weather = buildDeterministicWeather({
      startDate: '2025-06-20',
      endDate: '2025-07-12',
      requestedStartDate: '2025-07-08',
      requestedEndDate: '2025-07-12',
      fieldToday: '2025-07-08',
      hourlySpec: (_d, h) => ({
        temp: 19,
        rh: h < 18 ? 95 : 65,
        precip: h === 3 ? 4 : 0,
        wind: 5,
      }),
    });

    const activeSpray = makeJournalEntry({
      applicationDate: '2025-07-06',
      targetDiseases: ['Phytophthora infestans'],
      expectedProtectionDays: 10, // Active through 2025-07-16 (8 days remaining on 2025-07-08)
      status: 'executed',
    });

    const result = buildPredictionResult(
      {
        mode: 'forecast',
        lat: 48.45,
        lon: 34.98,
        plantingDate: '2025-07-08',
        harvestDate: '2025-07-12',
        selectedDiseases: ['Phytophthora infestans'],
        blitecastConfig: {
          vegetationStartDate: '2025-07-01',
          confirmedLateBlightNearby: false,
        },
        fungicideJournal: [activeSpray],
      },
      weather
    );

    // Meteorological infection risk MUST remain HIGH (fungicide NEVER lowers meteorological risk!)
    expect(result.unifiedDiseaseRisks?.['Phytophthora infestans']?.infectionRiskLevel).toBe('high');
    expect(result.fungicideProtection?.byDisease['Phytophthora infestans']?.infectionRiskLevel).toBe('high');
    expect(result.fungicideProtection?.byDisease['Phytophthora infestans']?.basicStatus).toBe('active');
    // Automatic spray recommendation MUST be suppressed because active residual protection covers the plant!
    expect(result.unifiedDiseaseRisks?.['Phytophthora infestans']?.suppressedByActiveProtection).toBe(true);
    expect(result.lateBlight).toHaveLength(0);
    expect(result.integratedSystem).toHaveLength(0);
  });

  it('4. High infection risk + expired or missing residual protection -> spray recommendation IS generated', () => {
    const weather = buildDeterministicWeather({
      startDate: '2025-06-20',
      endDate: '2025-07-12',
      requestedStartDate: '2025-07-08',
      requestedEndDate: '2025-07-12',
      fieldToday: '2025-07-08',
      hourlySpec: (_d, h) => ({
        temp: 19,
        rh: h < 18 ? 95 : 65,
        precip: h === 3 ? 4 : 0,
        wind: 5,
      }),
    });

    const expiredSpray = makeJournalEntry({
      applicationDate: '2025-06-25',
      targetDiseases: ['Phytophthora infestans'],
      expectedProtectionDays: 7, // Expired on 2025-07-02
      status: 'executed',
    });

    const result = buildPredictionResult(
      {
        mode: 'forecast',
        lat: 48.45,
        lon: 34.98,
        plantingDate: '2025-07-08',
        harvestDate: '2025-07-12',
        selectedDiseases: ['Phytophthora infestans'],
        blitecastConfig: {
          vegetationStartDate: '2025-07-01',
          confirmedLateBlightNearby: false,
        },
        fungicideJournal: [expiredSpray],
      },
      weather
    );

    expect(result.fungicideProtection?.byDisease['Phytophthora infestans']?.basicStatus).toBe('expired');
    expect(result.unifiedDiseaseRisks?.['Phytophthora infestans']?.suppressedByActiveProtection).toBe(false);
    expect(result.lateBlight.length).toBeGreaterThan(0);
    expect(result.integratedSystem.length).toBeGreaterThan(0);
  });

  it('5. Control Test (30 DSV -> executed TOMCAST spray): Seasonal DSV = 30, Cycle DSV = 0 on spray day, new cycle starts next day — identical in forecast & archive modes', () => {
    // Days 1..10 (July 1..10): 14h wet @ 23°C => 3 DSV/day => 10 * 3 = 30 DSV total!
    // Executed TOMCAST spray on 2025-07-10 -> End of 2025-07-10: Seasonal DSV = 30, Cycle DSV = 0.
    // Day 11 (2025-07-11): 14h wet @ 23°C => +3 DSV => Seasonal DSV = 33, Cycle DSV = 3!
    const buildForMode = (mode: 'forecast' | 'archive') => {
      const weather = buildDeterministicWeather({
        startDate: '2025-07-01',
        endDate: '2025-07-11',
        requestedStartDate: mode === 'forecast' ? '2025-07-10' : '2025-07-01',
        requestedEndDate: '2025-07-11',
        fieldToday: mode === 'forecast' ? '2025-07-10' : '2025-07-11',
        mode,
        hourlySpec: (_d, h) => ({
          temp: 23,
          rh: h < 14 ? 95 : 55,
          precip: 0,
          wind: 5,
        }),
      });

      return buildPredictionResult(
        {
          mode,
          lat: 48.45,
          lon: 34.98,
          plantingDate: mode === 'forecast' ? '2025-07-10' : '2025-07-01',
          harvestDate: '2025-07-11',
          selectedDiseases: ['Alternaria solani'],
          tomcastConfig: {
            strategy: 'standard',
            cropPlantingDate: '2025-07-01',
          },
          fungicideJournal: [
            makeJournalEntry({
              id: 'tomcast-exec-1',
              applicationDate: '2025-07-10',
              targetDiseases: ['Alternaria solani'],
              status: 'executed',
            }),
          ],
        },
        weather
      );
    };

    const forecastRes = buildForMode('forecast');
    const archiveRes = buildForMode('archive');

    for (const res of [forecastRes, archiveRes]) {
      const sprayDay = res.tomcast!.dailySeries.find((d) => d.periodDate === '2025-07-10')!;
      const nextDay = res.tomcast!.dailySeries.find((d) => d.periodDate === '2025-07-11')!;

      expect(sprayDay.seasonAccumulatedDSV).toBe(30);
      expect(sprayDay.cycleAccumulatedDSV).toBe(0);
      expect(nextDay.seasonAccumulatedDSV).toBe(33);
      expect(nextDay.cycleAccumulatedDSV).toBe(3);
      expect(res.tomcast!.seasonAccumulatedDSV).toBe(33);
      expect(res.tomcast!.projectedTotalCycleDSV).toBe(3);
    }

    expect(forecastRes.tomcast!.seasonAccumulatedDSV).toBe(archiveRes.tomcast!.seasonAccumulatedDSV);
    expect(forecastRes.tomcast!.projectedTotalCycleDSV).toBe(archiveRes.tomcast!.projectedTotalCycleDSV);
  });

  it('6. Planned TOMCAST spray (status === "planned") NEVER resets Cycle DSV', () => {
    const weather = buildDeterministicWeather({
      startDate: '2025-07-01',
      endDate: '2025-07-11',
      requestedStartDate: '2025-07-08',
      requestedEndDate: '2025-07-11',
      fieldToday: '2025-07-08',
      hourlySpec: (_d, h) => ({
        temp: 23,
        rh: h < 14 ? 95 : 55,
        precip: 0,
        wind: 5,
      }),
    });

    const result = buildPredictionResult(
      {
        mode: 'forecast',
        lat: 48.45,
        lon: 34.98,
        plantingDate: '2025-07-08',
        harvestDate: '2025-07-11',
        selectedDiseases: ['Alternaria solani'],
        tomcastConfig: {
          strategy: 'standard',
          cropPlantingDate: '2025-07-01',
        },
        fungicideJournal: [
          makeJournalEntry({
            id: 'tomcast-planned-1',
            applicationDate: '2025-07-10',
            targetDiseases: ['Alternaria solani'],
            status: 'planned',
          }),
        ],
      },
      weather
    );

    // 11 days * 3 DSV = 33 DSV — planned spray must NOT reset cycle!
    expect(result.tomcast!.projectedTotalCycleDSV).toBe(33);
    expect(result.tomcast!.seasonAccumulatedDSV).toBe(33);
  });

  it('7. Executed Late Blight-only spray does NOT reset TOMCAST Cycle DSV and NEVER resets BLITECAST SV or Hyre days', () => {
    const weather = buildDeterministicWeather({
      startDate: '2025-06-21',
      endDate: '2025-07-10',
      requestedStartDate: '2025-07-06',
      requestedEndDate: '2025-07-10',
      fieldToday: '2025-07-06',
      hourlySpec: (_d, h) => ({
        temp: 20,
        rh: h < 16 ? 95 : 60,
        precip: h === 4 ? 4 : 0,
        wind: 5,
      }),
    });

    const baseInput: PredictionInput = {
      mode: 'forecast',
      lat: 48.45,
      lon: 34.98,
      plantingDate: '2025-07-06',
      harvestDate: '2025-07-10',
      selectedDiseases: ['Phytophthora infestans', 'Alternaria solani'],
      tomcastConfig: { strategy: 'standard', cropPlantingDate: '2025-07-01' },
      blitecastConfig: { vegetationStartDate: '2025-07-01', confirmedLateBlightNearby: false },
    };

    const withoutSpray = buildPredictionResult(baseInput, weather);
    const withLbSpray = buildPredictionResult(
      {
        ...baseInput,
        fungicideJournal: [
          makeJournalEntry({
            applicationDate: '2025-07-05',
            targetDiseases: ['Phytophthora infestans'],
            status: 'executed',
          }),
        ],
      },
      weather
    );

    // TOMCAST Cycle DSV and Season DSV untouched by Late Blight-only spray
    expect(withLbSpray.tomcast!.projectedTotalCycleDSV).toBe(
      withoutSpray.tomcast!.projectedTotalCycleDSV
    );
    expect(withLbSpray.tomcast!.seasonAccumulatedDSV).toBe(
      withoutSpray.tomcast!.seasonAccumulatedDSV
    );
    // BLITECAST cumulative SV and Hyre favorable days NEVER reset after fungicide spray
    expect(withLbSpray.blitecast!.projectedCumulativeSV).toBe(
      withoutSpray.blitecast!.projectedCumulativeSV
    );
    expect(withLbSpray.blitecast!.projectedHyreFavorableDays).toBe(
      withoutSpray.blitecast!.projectedHyreFavorableDays
    );
  });

  it('8. Executed Xanthomonas spray triggers clearly labeled experimental Marcuzzo Cycle SE reset while preserving Seasonal SE', () => {
    const weather = buildDeterministicWeather({
      startDate: '2025-07-01',
      endDate: '2025-07-08',
      requestedStartDate: '2025-07-01',
      requestedEndDate: '2025-07-08',
      fieldToday: '2025-07-08',
      mode: 'archive',
      hourlySpec: (_d, h) => ({
        temp: 24,
        rh: h < 16 ? 95 : 55,
        precip: 0,
        wind: 5,
      }),
    });

    const baseInput: PredictionInput = {
      mode: 'archive',
      lat: 48.45,
      lon: 34.98,
      plantingDate: '2025-07-01',
      harvestDate: '2025-07-08',
      selectedDiseases: ['Xanthomonas campestris'],
      bacterialSpotConfig: { threshold: 0.15, vegetationStartDate: '2025-07-01' },
    };

    const noSpray = buildPredictionResult(baseInput, weather);
    const withPlanned = buildPredictionResult(
      {
        ...baseInput,
        fungicideJournal: [
          makeJournalEntry({
            applicationDate: '2025-07-05',
            targetDiseases: ['Xanthomonas campestris'],
            status: 'planned',
          }),
        ],
      },
      weather
    );
    const withExecuted = buildPredictionResult(
      {
        ...baseInput,
        fungicideJournal: [
          makeJournalEntry({
            applicationDate: '2025-07-05',
            targetDiseases: ['Xanthomonas campestris'],
            status: 'executed',
          }),
        ],
      },
      weather
    );

    const bsNo = noSpray.otherDiseaseModels!.bacterialSpot!;
    const bsPlan = withPlanned.otherDiseaseModels!.bacterialSpot!;
    const bsExec = withExecuted.otherDiseaseModels!.bacterialSpot!;

    // Planned spray NEVER resets cycle SE
    expect(bsPlan.projectedCycleSE).toBe(bsNo.projectedCycleSE);
    expect(bsPlan.isExperimentalCycleReset).toBe(false);

    // Executed spray resets ONLY experimental cycle SE while Seasonal SE stays IDENTICAL!
    expect(bsExec.isExperimentalCycleReset).toBe(true);
    expect(bsExec.seasonAccumulatedSE).toBe(bsNo.seasonAccumulatedSE);
    expect(bsExec.projectedCycleSE).toBeLessThan(bsNo.projectedCycleSE);
    const appDayPoint = bsExec.dailySeries.find((d) => d.localDate === '2025-07-05')!;
    expect(appDayPoint.cycleAccumulatedSE).toBe(0);
    expect(appDayPoint.seasonAccumulatedSE).toBeGreaterThan(0);
  });

  it('9. Multi-field isolation (fieldId): Field A spray NEVER affects Field B, while legacy entries migrate safely', () => {
    const weather = buildDeterministicWeather({
      startDate: '2025-07-01',
      endDate: '2025-07-10',
      requestedStartDate: '2025-07-06',
      requestedEndDate: '2025-07-10',
      fieldToday: '2025-07-06',
      hourlySpec: (_d, h) => ({
        temp: 23,
        rh: h < 14 ? 95 : 55,
        precip: 0,
        wind: 5,
      }),
    });

    const journal: FungicideApplicationEntry[] = [
      makeJournalEntry({
        id: 'spray-field-A',
        fieldId: 'field-A',
        applicationDate: '2025-07-05',
        targetDiseases: ['Alternaria solani', 'Phytophthora infestans'],
        expectedProtectionDays: 10,
        status: 'executed',
      }),
    ];

    const fieldARes = buildPredictionResult(
      {
        fieldId: 'field-A',
        mode: 'forecast',
        lat: 48.45,
        lon: 34.98,
        plantingDate: '2025-07-06',
        harvestDate: '2025-07-10',
        selectedDiseases: ['Alternaria solani', 'Phytophthora infestans'],
        tomcastConfig: { strategy: 'standard', cropPlantingDate: '2025-07-01' },
        blitecastConfig: { vegetationStartDate: '2025-07-01' },
        fungicideJournal: journal,
      },
      weather
    );

    const fieldBRes = buildPredictionResult(
      {
        fieldId: 'field-B',
        mode: 'forecast',
        lat: 48.45,
        lon: 34.98,
        plantingDate: '2025-07-06',
        harvestDate: '2025-07-10',
        selectedDiseases: ['Alternaria solani', 'Phytophthora infestans'],
        tomcastConfig: { strategy: 'standard', cropPlantingDate: '2025-07-01' },
        blitecastConfig: { vegetationStartDate: '2025-07-01' },
        fungicideJournal: journal,
      },
      weather
    );

    // Field A sees executed spray: TOMCAST Cycle DSV = 5 days * 3 = 15, protection = active
    expect(fieldARes.tomcast!.projectedTotalCycleDSV).toBe(15);
    expect(fieldARes.fungicideProtection?.byDisease['Alternaria solani']?.basicStatus).toBe('active');

    // Field B MUST NOT see Field A's spray: TOMCAST Cycle DSV = 10 days * 3 = 30, protection = no_application
    expect(fieldBRes.tomcast!.projectedTotalCycleDSV).toBe(30);
    expect(fieldBRes.fungicideProtection?.byDisease['Alternaria solani']?.basicStatus).toBe('no_application');

    // Non-destructive legacy migration helper preserves existing fieldId and stamps only unscoped entries
    const legacyEntry = makeJournalEntry({ id: 'legacy-1', fieldId: undefined });
    const migrated = migrateLegacyJournalFieldIds([journal[0], legacyEntry], 'default-field');
    expect(migrated[0].fieldId).toBe('field-A');
    expect(migrated[1].fieldId).toBe('default-field');
  });

  it('10. Zero future leakage for a wet period crossing cutoff: truncated, recalculated from pre-cutoff hours only, and flagged isTruncatedEnd', () => {
    // Continuous 20-hour wet period starting 2025-07-05 16:00 (temp=18°C) and continuing
    // through 2025-07-06 11:00 (temp=28°C, heavy rain=10mm/h after cutoff!).
    // Cutoff = 2025-07-05 23:00 (end of 2025-07-05) -> ONLY 8 hours (16:00..23:00) @ 18°C, 0mm rain!
    const fullWeather = buildDeterministicWeather({
      startDate: '2025-07-04',
      endDate: '2025-07-07',
      requestedStartDate: '2025-07-04',
      requestedEndDate: '2025-07-07',
      fieldToday: '2025-07-07',
      mode: 'archive',
      hourlySpec: (localDate, h) => {
        if (localDate === '2025-07-05' && h >= 16) {
          return { temp: 18, rh: 96, precip: 0 };
        }
        if (localDate === '2025-07-06' && h < 12) {
          return { temp: 28, rh: 98, precip: 10 };
        }
        return { temp: 20, rh: 55, precip: 0 };
      },
    });

    // Confirm full weather has a 20h cross-midnight wet period with mean temp > 20°C and 120mm rain
    const fullWp = fullWeather.wetPeriods.find((wp) => wp.startLocalDate === '2025-07-05')!;
    expect(fullWp.durationHours).toBe(20);
    expect(fullWp.meanTemperature!).toBeGreaterThan(22);
    expect(fullWp.precipitationSum).toBe(120);

    // Slice strictly at 2025-07-05
    const sliced = sliceWeatherForPointInTimeForecast(fullWeather, '2025-07-05');

    expect(sliced.hourly.every((h) => h.localDate <= '2025-07-05')).toBe(true);
    expect(sliced.wetPeriods).toHaveLength(1);
    const slicedWp = sliced.wetPeriods[0];
    expect(slicedWp.durationHours).toBe(8);
    expect(slicedWp.endLocalDate).toBe('2025-07-05');
    expect(slicedWp.meanTemperature).toBe(18);
    expect(slicedWp.precipitationSum).toBe(0);
    expect(slicedWp.isTruncatedEnd).toBe(true);
  });

  it('11. Zero future leakage into daily aggregates and disease models when sub-day cutoff time or future extreme weather occurs', () => {
    const buildScenario = (futureTemp: number, futureRh: number, futureRain: number) =>
      buildDeterministicWeather({
        startDate: '2025-06-20',
        endDate: '2025-07-10',
        requestedStartDate: '2025-07-01',
        requestedEndDate: '2025-07-10',
        fieldToday: '2025-07-10',
        mode: 'archive',
        hourlySpec: (localDate, h) => {
          if (localDate > '2025-07-05' || (localDate === '2025-07-05' && h > 11)) {
            return { temp: futureTemp, rh: futureRh, precip: futureRain };
          }
          return { temp: 20, rh: h < 6 ? 94 : 60, precip: 0 };
        },
      });

    const weatherDryFuture = buildScenario(30, 35, 0);
    const weatherExtremeFuture = buildScenario(22, 99, 15);

    const cfg: HistoricalSeasonConfig = {
      fieldId: 'field-cut',
      fieldName: 'Cutoff Field',
      lat: 48.45,
      lon: 34.98,
      year: 2025,
      plantingDate: '2025-07-01',
      endDate: '2025-07-10',
      hybrid: 'Bobcat F1',
      cultivationType: 'open_field',
      selectedDiseases: ['Phytophthora infestans', 'Alternaria solani', 'Xanthomonas campestris'],
      analysisMode: 'as_of_simulation',
      forecastAsOfDate: '2025-07-05',
      forecastAsOfTime: '11:00',
      datasetSplitRole: 'validation',
    };

    const resA = runHistoricalSeasonAnalysis({
      weather: weatherDryFuture,
      seasonConfig: cfg,
      fungicideJournal: [],
      observations: [],
    });
    const resB = runHistoricalSeasonAnalysis({
      weather: weatherExtremeFuture,
      seasonConfig: cfg,
      fungicideJournal: [],
      observations: [],
    });

    // Results MUST be byte-for-byte identical regardless of weather after 2025-07-05 11:00!
    expect(resA.seasonTotals).toEqual(resB.seasonTotals);
    expect(resA.tomcast?.seasonAccumulatedDSV).toBe(resB.tomcast?.seasonAccumulatedDSV);
    expect(resA.blitecast?.projectedCumulativeSV).toBe(resB.blitecast?.projectedCumulativeSV);
    expect(resA.otherDiseaseModels?.bacterialSpot?.seasonAccumulatedSE).toBe(
      resB.otherDiseaseModels?.bacterialSpot?.seasonAccumulatedSE
    );
    // Cutoff day (2025-07-05) only has 12 hours (00:00..11:00) -> completeness = 50% (recomputed strictly from pre-cutoff hours)
    const cutoffDay = resA.fullSeasonTimeline.find((d) => d.localDate === '2025-07-05')!;
    expect(cutoffDay.weatherCompletenessPercent).toBe(50);
    expect(cutoffDay.precipitationMm).toBe(0);
  });

  it('12. Three distinct historical validation modes: excludes future journal/observations and NEVER presents actual weather as historical forecast', () => {
    const weather = buildDeterministicWeather({
      startDate: '2025-06-20',
      endDate: '2025-07-15',
      requestedStartDate: '2025-07-01',
      requestedEndDate: '2025-07-15',
      fieldToday: '2025-07-15',
      mode: 'archive',
      hourlySpec: (_d, h) => ({
        temp: 22,
        rh: h < 14 ? 95 : 55,
        precip: h === 2 ? 4 : 0,
      }),
    });

    const futureSpray = makeJournalEntry({
      id: 'future-spray',
      fieldId: 'field-val',
      applicationDate: '2025-07-12',
      targetDiseases: ['Alternaria solani'],
      status: 'executed',
    });

    const futureObs: FieldObservation = {
      id: 'future-obs',
      fieldId: 'field-val',
      date: '2025-07-13',
      crop: 'Tomato',
      hybrid: 'Bobcat F1',
      growthStage: 'fruiting',
      disease: 'Alternaria solani',
      diagnosisStatus: 'confirmed',
      inspectedPlants: 50,
      affectedPlants: 10,
      diseaseIncidencePercent: 20,
      severityScore: 10,
      severityScale: 'percent_0_100',
      photos: [],
      agronomistComment: '',
      createdAtIso: '2025-07-13T10:00:00Z',
      updatedAtIso: '2025-07-13T10:00:00Z',
    };

    const asOfRes = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: {
        fieldId: 'field-val',
        fieldName: 'Val Field',
        lat: 48.45,
        lon: 34.98,
        year: 2025,
        plantingDate: '2025-07-01',
        endDate: '2025-07-15',
        hybrid: 'Bobcat F1',
        cultivationType: 'open_field',
        selectedDiseases: ['Alternaria solani'],
        analysisMode: 'as_of_simulation',
        forecastAsOfDate: '2025-07-08',
        datasetSplitRole: 'validation',
      },
      fungicideJournal: [futureSpray],
      observations: [futureObs],
    });

    expect(asOfRes.canonicalValidationMode).toBe('as_of_simulation');
    expect(asOfRes.executedSprays).toHaveLength(0);
    expect(asOfRes.seasonObservations).toHaveLength(0);

    // Historical forecast verification without forecast archive MUST flag unavailability explicitly!
    const histForecastRes = runHistoricalSeasonAnalysis({
      weather,
      seasonConfig: {
        fieldId: 'field-val',
        fieldName: 'Val Field',
        lat: 48.45,
        lon: 34.98,
        year: 2025,
        plantingDate: '2025-07-01',
        endDate: '2025-07-15',
        hybrid: 'Bobcat F1',
        cultivationType: 'open_field',
        selectedDiseases: ['Alternaria solani'],
        analysisMode: 'historical_forecast_verification',
        forecastAsOfDate: '2025-07-08',
        hasHistoricalForecastArchive: false,
        datasetSplitRole: 'validation',
      },
      fungicideJournal: [],
      observations: [],
    });

    expect(histForecastRes.canonicalValidationMode).toBe('historical_forecast_verification');
    expect(histForecastRes.historicalForecastArchiveUnavailable).toBe(true);
    expect(histForecastRes.historicalForecastNoticeCode).toBe(
      'HISTORICAL_FORECAST_ARCHIVE_UNAVAILABLE'
    );
  });

  it('13. Unverified tank-mix compatibility (<= 3 days apart): NEVER blindly auto-merged; emits explicit agronomist confirmation notice', () => {
    const suitableHours: Record<string, string[]> = {
      '08.07.2025': ['06:00', '07:00', '19:00'],
      '10.07.2025': ['06:00', '07:00', '19:00'],
    };

    const candA: PlannedTreatmentCandidate = {
      id: 'cand-a',
      localDate: '2025-07-08',
      diseases: ['Phytophthora infestans'],
      productLabel: 'Revus Top',
      sourceModel: 'blitecast',
      urgency: 'standard',
      suitableWindowAvailable: true,
      reasonCodes: ['BLITECAST_RISK_TRIGGER'],
    };
    const candB: PlannedTreatmentCandidate = {
      id: 'cand-b',
      localDate: '2025-07-10',
      diseases: ['Botrytis cinerea'],
      productLabel: 'Switch',
      sourceModel: 'botrytis_48h',
      urgency: 'standard',
      suitableWindowAvailable: true,
      reasonCodes: ['BOTRYTIS_RISK_TRIGGER'],
    };

    const decision = evaluateSafeTreatmentMerge({
      existing: candA,
      incoming: candB,
      suitableHours,
      verifiedTankMixRules: undefined, // Missing compatibility metadata!
    });

    expect(decision.shouldAutoMerge).toBe(false);
    expect(decision.compatibilityStatus).toBe('unverified_requires_confirmation');
    expect(decision.requiresAgronomistConfirmation).toBe(true);
    expect(decision.mergeStatus).toBe('potential_merge_requires_confirmation');
    expect(decision.advisory?.confirmationNotice).toBe(AGRONOMIST_MERGE_CONFIRMATION_TEXT_UK);
  });

  it('14. Urgent treatment is NEVER delayed to merge, and treatments are NEVER shifted onto a date without a suitable meteorological spray window', () => {
    // 2025-07-08 has NO suitable spray window (high wind/rain all day); 2025-07-10 HAS a window.
    // CandA is URGENT on 2025-07-08 -> MUST NOT be delayed to 2025-07-10 just to merge!
    const suitableHours: Record<string, string[]> = {
      '08.07.2025': [],
      '10.07.2025': ['06:00', '07:00'],
    };

    const verifiedRules: TankMixCompatibilityRule[] = [
      {
        productA: 'Revus Top',
        productB: 'Switch',
        compatible: true,
        verifiedSource: 'Official Label Registry',
        cropRegistered: true,
      },
    ];

    const urgentCand: PlannedTreatmentCandidate = {
      id: 'cand-urgent',
      localDate: '2025-07-08',
      diseases: ['Phytophthora infestans'],
      productLabel: 'Revus Top',
      sourceModel: 'blitecast',
      urgency: 'urgent',
      suitableWindowAvailable: false,
      reasonCodes: ['CONFIRMED_SYMPTOMS'],
    };

    const laterCand: PlannedTreatmentCandidate = {
      id: 'cand-later',
      localDate: '2025-07-10',
      diseases: ['Botrytis cinerea'],
      productLabel: 'Switch',
      sourceModel: 'botrytis_48h',
      urgency: 'standard',
      suitableWindowAvailable: true,
      reasonCodes: ['BOTRYTIS_RISK_TRIGGER'],
    };

    const decision = evaluateSafeTreatmentMerge({
      existing: urgentCand,
      incoming: laterCand,
      suitableHours,
      verifiedTankMixRules: verifiedRules,
    });

    expect(decision.shouldAutoMerge).toBe(false);
    expect(decision.mergeStatus).toBe('kept_separate_urgent_or_window');
    expect(decision.reasonCodes).toContain('URGENT_TREATMENT_CANNOT_BE_DELAYED');
    expect(decision.reasonCodes).toContain('NO_SUITABLE_METEOROLOGICAL_SPRAY_WINDOW_ON_TARGET_DATE');
  });

  it('15. Verified compatible tank-mix merges safely when window & compliance allow, incompatible stays separate, and missing weather data is NEVER treated as low risk', () => {
    const suitableHours: Record<string, string[]> = {
      '08.07.2025': ['06:00', '07:00'],
      '10.07.2025': ['06:00', '07:00'],
    };

    const candA: PlannedTreatmentCandidate = {
      id: 'c1',
      localDate: '2025-07-08',
      diseases: ['Phytophthora infestans'],
      productLabel: 'Revus Top',
      sourceModel: 'blitecast',
      urgency: 'standard',
      suitableWindowAvailable: true,
      reasonCodes: [],
    };
    const candB: PlannedTreatmentCandidate = {
      id: 'c2',
      localDate: '2025-07-10',
      diseases: ['Botrytis cinerea'],
      productLabel: 'Switch',
      sourceModel: 'botrytis_48h',
      urgency: 'standard',
      suitableWindowAvailable: true,
      reasonCodes: [],
    };

    const compatibleDecision = evaluateSafeTreatmentMerge({
      existing: candA,
      incoming: candB,
      suitableHours,
      verifiedTankMixRules: [
        {
          productA: 'Revus Top',
          productB: 'Switch',
          compatible: true,
          verifiedSource: 'Verified Agronomic Registry',
          cropRegistered: true,
        },
      ],
    });
    expect(compatibleDecision.shouldAutoMerge).toBe(true);
    expect(compatibleDecision.mergeStatus).toBe('merged_verified');
    expect(compatibleDecision.targetLocalDate).toBe('2025-07-08');

    const incompatibleDecision = evaluateSafeTreatmentMerge({
      existing: candA,
      incoming: candB,
      suitableHours,
      verifiedTankMixRules: [
        {
          productA: 'Revus Top',
          productB: 'Switch',
          compatible: false,
          verifiedSource: 'Verified Agronomic Registry',
        },
      ],
    });
    expect(incompatibleDecision.shouldAutoMerge).toBe(false);
    expect(incompatibleDecision.mergeStatus).toBe('kept_separate_incompatible');

    // Missing weather data MUST NEVER be interpreted as low/no risk!
    const incompleteWeather = buildDeterministicWeather({
      startDate: '2025-07-01',
      endDate: '2025-07-03',
      requestedStartDate: '2025-07-01',
      requestedEndDate: '2025-07-03',
      fieldToday: '2025-07-01',
      hourlySpec: (_d, h) => ({
        // Only 6 valid hours per day (< 75% completeness) -> insufficient data!
        skip: h >= 6,
        temp: 20,
        rh: 60,
        precip: 0,
      }),
    });

    const missingResult = buildPredictionResult(
      {
        mode: 'forecast',
        lat: 48.45,
        lon: 34.98,
        plantingDate: '2025-07-01',
        harvestDate: '2025-07-03',
        selectedDiseases: ['Phytophthora infestans', 'Alternaria solani', 'Xanthomonas campestris'],
        tomcastConfig: { strategy: 'standard', cropPlantingDate: '2025-07-01' },
        blitecastConfig: { vegetationStartDate: '2025-07-01' },
        bacterialSpotConfig: { threshold: 0.15, vegetationStartDate: '2025-07-01' },
      },
      incompleteWeather
    );

    expect(missingResult.unifiedDiseaseRisks?.['Phytophthora infestans']?.infectionRiskLevel).toBe('unknown');
    expect(missingResult.unifiedDiseaseRisks?.['Alternaria solani']?.infectionRiskLevel).toBe('unknown');
    expect(missingResult.unifiedDiseaseRisks?.['Xanthomonas campestris']?.infectionRiskLevel).toBe('unknown');
    expect(missingResult.diseaseInsufficientDataDays?.['Phytophthora infestans']).toBe(3);

    // Verify 100% i18n parity across all 8 languages after adding new keys
    const langs = ['uk', 'en', 'az', 'es', 'pt', 'fr', 'kk', 'sw'] as const;
    const baseKeys = Object.keys(weatherExtraTranslations.uk).sort();
    for (const lang of langs) {
      expect(Object.keys(weatherExtraTranslations[lang]).sort()).toEqual(baseKeys);
    }
  });
});
