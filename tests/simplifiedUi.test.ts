import { describe, expect, it } from 'vitest';
import {
  buildStandardPredictionInput,
  createDefaultWizardData,
  createQuickTreatmentJournalEntry,
  deleteSavedField,
  getRecommendedDiseasesForCultivation,
  loadSavedFields,
  loadUiMode,
  profileFromWizardData,
  saveSavedFields,
  saveUiMode,
  summarizePredictionForField,
  upsertSavedField,
  wizardDataFromProfile,
} from '../services/savedFieldsStore';
import { DEFAULT_LEAF_WETNESS_CONFIG } from '../services/leafWetnessEngine';
import { DEFAULT_TOMCAST_CONFIG } from '../services/tomcastEngine';
import { DEFAULT_BACTERIAL_SPOT_CONFIG } from '../services/bacterialSpotEngine';
import { evaluateFungicideProtection } from '../services/fungicideProtectionEngine';
import { isSpraySuppressedByResidualProtection } from '../services/integratedPlannerEngine';
import { formatSprayHourIntervals } from '../components/StandardResultsView';
import { simplifiedUiTranslations } from '../i18nSimplifiedUi';
import type { HourlyData, PredictionResult } from '../types';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('Simplified Standard / Expert UI & Saved Field Profiles', () => {
  it('defaults UI mode to standard and persists mode switches cleanly', () => {
    const storage = createMemoryStorage();
    expect(loadUiMode(storage)).toBe('standard');
    saveUiMode('expert', storage);
    expect(loadUiMode(storage)).toBe('expert');
    saveUiMode('standard', storage);
    expect(loadUiMode(storage)).toBe('standard');
  });

  it('auto-selects appropriate diseases for open_field vs greenhouse and defaults to 7 days', () => {
    const wizard = createDefaultWizardData();
    expect(wizard.forecastDays).toBe(7);
    expect(wizard.cultivationType).toBe('open_field');
    expect(wizard.selectedDiseases).toEqual(getRecommendedDiseasesForCultivation('open_field'));

    const ghDiseases = getRecommendedDiseasesForCultivation('greenhouse');
    expect(ghDiseases).toContain('Botrytis cinerea');
    expect(ghDiseases).toContain('Passalora fulva');
    expect(ghDiseases).toContain('Leveillula taurica');
  });

  it('builds Standard Mode prediction inputs with documented defaults and never enables experimental protection', () => {
    const data = createDefaultWizardData('48.5', '35.0');
    data.cropPlantingDate = ''; // Optional — must never block forecast creation

    const { predictionInput, createdQuickEntry } = buildStandardPredictionInput({
      data,
      journal: [],
      todayDate: new Date(2026, 5, 10, 12, 0, 0),
    });

    expect(createdQuickEntry).toBeNull();
    expect(predictionInput.mode).toBe('forecast');
    expect(predictionInput.plantingDate).toBe('2026-06-10');
    expect(predictionInput.harvestDate).toBe('2026-06-17'); // 7 days default
    expect(predictionInput.leafWetnessConfig).toEqual(DEFAULT_LEAF_WETNESS_CONFIG);
    expect(predictionInput.tomcastConfig?.firstApplicationThreshold).toBe(
      DEFAULT_TOMCAST_CONFIG.firstApplicationThreshold
    );
    expect(predictionInput.tomcastConfig?.subsequentApplicationThreshold).toBe(
      DEFAULT_TOMCAST_CONFIG.subsequentApplicationThreshold
    );
    expect(predictionInput.bacterialSpotConfig?.threshold).toBe(
      DEFAULT_BACTERIAL_SPOT_CONFIG.threshold
    );
    expect(predictionInput.fungicideProtectionConfig?.evaluationMode).toBe('basic');
    expect(predictionInput.useLegacyComparativeMode).toBe(false);
  });

  it('NEVER fabricates protection duration or efficacy spectrum for quick treatments and NEVER suppresses meteorological risk', () => {
    const data = createDefaultWizardData('48.5', '35.0');
    data.fieldId = 'field-1';
    data.treatmentAnswer = 'treated';
    data.quickTreatment = {
      date: '2026-06-08',
      productName: '', // Unknown product
      targetDiseases: [], // Unknown spectrum
    };

    const { predictionInput, createdQuickEntry } = buildStandardPredictionInput({
      data,
      journal: [],
      todayDate: new Date(2026, 5, 10, 12, 0, 0),
    });

    expect(createdQuickEntry).not.toBeNull();
    expect(createdQuickEntry?.expectedProtectionDays).toBeNull();
    expect(createdQuickEntry?.rainfastnessHours).toBeNull();
    expect(createdQuickEntry?.mobility).toBe('unknown');
    expect(createdQuickEntry?.targetDiseases).toEqual([]);
    expect(createdQuickEntry?.parameterSource).toBe('unknown');

    // Even when target disease IS explicitly specified without known product duration:
    const explicitTargetEntry = createQuickTreatmentJournalEntry({
      fieldId: 'field-1',
      applicationDate: '2026-06-08',
      productName: 'Невідомий препарат',
      targetDiseases: ['Phytophthora infestans'],
    });

    const dummyHourly: HourlyData[] = [
      {
        timestampUtc: 1780876800,
        timestampUtcIso: '2026-06-08T00:00:00.000Z',
        localDate: '2026-06-08',
        localHour: 0,
        localMinute: 0,
        localTimeLabel: '00:00',
        date: new Date('2026-06-08T00:00:00.000Z'),
        hour: 0,
        temperature: 20,
        humidity: 92,
        dewPoint: 18.5,
        precipitation: 0,
        rain: 0,
        windspeed: 5,
        windSpeed: 5,
        windGusts: 8,
        shortwaveRadiation: 0,
        vapourPressureDeficit: 0.2,
        source: 'forecast',
        quality: 'ok',
        dataQuality: 'ok',
        qualityIssues: [],
        leafWetnessState: 'wet',
        leafWetnessReason: 'high_humidity',
        wetnessMethod: 'rh90',
        dewPointDepression: 1.5,
        consecutiveWetHours: 1,
        wetPeriodId: 'wp-1',
        measurementSource: 'estimated_weather_model',
      },
    ];

    const protSummary = evaluateFungicideProtection({
      journal: [explicitTargetEntry],
      config: { evaluationMode: 'basic' },
      hourly: dummyHourly,
      daily: [],
      selectedDiseases: ['Phytophthora infestans'],
      diseaseRiskLevels: { 'Phytophthora infestans': 'high' },
      requestedStartDate: '2026-06-10',
      requestedEndDate: '2026-06-17',
      fieldToday: '2026-06-10',
      mode: 'forecast',
      fieldId: 'field-1',
    });

    const lbProt = protSummary.byDisease['Phytophthora infestans'];
    expect(lbProt?.basicStatus).toBe('unknown_duration');
    expect(lbProt?.infectionRiskLevel).toBe('high');
    // Must NEVER suppress high meteorological risk when duration is unknown!
    expect(isSpraySuppressedByResidualProtection(lbProt)).toEqual({ suppressed: false });
    expect(predictionInput.fungicideJournal?.length).toBe(1);
  });

  it('persists, updates, deletes saved field profiles and computes honest forecast summaries', () => {
    const storage = createMemoryStorage();
    const wizard = createDefaultWizardData('49.1234', '31.5678');
    wizard.fieldName = 'Північна ділянка';
    wizard.cropPlantingDate = '2026-05-01';
    wizard.cultivationType = 'greenhouse';
    wizard.forecastDays = 10;

    const profile = profileFromWizardData(wizard, null, 'Field #1', '2026-06-10T08:00:00.000Z');
    const savedList = upsertSavedField([], profile);
    saveSavedFields(savedList, storage);

    const loaded = loadSavedFields(storage);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].name).toBe('Північна ділянка');
    expect(loaded[0].plantingDate).toBe('2026-05-01');
    expect(loaded[0].cultivationType).toBe('greenhouse');
    expect(loaded[0].forecastDays).toBe(10);

    // Roundtrip back to wizard preserves all fields
    const roundtrip = wizardDataFromProfile(loaded[0]);
    expect(roundtrip.fieldName).toBe('Північна ділянка');
    expect(roundtrip.cropPlantingDate).toBe('2026-05-01');
    expect(roundtrip.forecastDays).toBe(10);

    // Forecast summary computation
    const mockResult = {
      inputs: {
        plantingDate: '2026-06-10',
        harvestDate: '2026-06-20',
      },
      integratedSystem: [{ Дата: '12.06.2026' }],
      unifiedDiseaseRisks: {
        'Phytophthora infestans': { infectionRiskLevel: 'high' },
        'Alternaria solani': { infectionRiskLevel: 'moderate' },
        'Botrytis cinerea': { infectionRiskLevel: 'low' },
      },
      weatherMeta: { timezone: 'Europe/Kyiv' },
    } as unknown as PredictionResult;

    const summary = summarizePredictionForField(mockResult, '2026-06-10T09:30:00.000Z');
    expect(summary.overallRiskLevel).toBe('high');
    expect(summary.highRiskCount).toBe(1);
    expect(summary.moderateRiskCount).toBe(1);
    expect(summary.treatmentsRecommendedCount).toBe(1);
    expect(summary.nextSprayDate).toBe('12.06.2026');

    const afterDelete = deleteSavedField(loaded, profile.id);
    expect(afterDelete).toHaveLength(0);
  });

  it('formats consecutive spray hours into readable intervals', () => {
    expect(formatSprayHourIntervals(['05:00', '06:00', '07:00', '19:00', '20:00'])).toBe(
      '05:00–08:00, 19:00–21:00'
    );
    expect(formatSprayHourIntervals(['23:00'])).toBe('23:00–24:00');
    expect(formatSprayHourIntervals([])).toBe('');
  });

  it('maintains 100% translation key parity across all 8 languages in simplifiedUiTranslations', () => {
    const baseKeys = Object.keys(simplifiedUiTranslations.uk).sort();
    for (const lang of ['en', 'es', 'pt', 'fr', 'kk', 'az', 'sw'] as const) {
      const langKeys = Object.keys(simplifiedUiTranslations[lang]).sort();
      expect(langKeys).toEqual(baseKeys);
    }
  });
});
