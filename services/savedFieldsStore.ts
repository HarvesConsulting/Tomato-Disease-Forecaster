import { addDays, format } from 'date-fns';
import type {
  CropGrowthStage,
  ExtendedDiseaseKey,
  FungicideApplicationEntry,
  PredictionInput,
  PredictionResult,
  ProtectionInfectionRiskLevel,
  SavedFieldForecastSummary,
  SavedFieldProfile,
  StandardQuickTreatment,
  StandardTreatmentAnswer,
  UiMode,
} from '../types';
import { DEFAULT_LEAF_WETNESS_CONFIG } from './leafWetnessEngine';
import { DEFAULT_TOMCAST_CONFIG, isTomcastDisease } from './tomcastEngine';
import { DEFAULT_BACTERIAL_SPOT_CONFIG } from './bacterialSpotEngine';
import { DEFAULT_FUNGICIDE_PROTECTION_CONFIG } from './fungicideProtectionEngine';
import { filterFungicideJournalForField } from './integratedPlannerEngine';

export const UI_MODE_STORAGE_KEY = 'tdf_ui_mode_v1';
export const SAVED_FIELDS_STORAGE_KEY = 'tdf_saved_field_profiles_v1';

export const ALL_EXTENDED_DISEASES: ExtendedDiseaseKey[] = [
  'Phytophthora infestans',
  'Botrytis cinerea',
  'Alternaria solani',
  'Septoria lycopersici',
  'Colletotrichum spp.',
  'Xanthomonas campestris',
  'Pseudomonas syringae pv. tomato',
  'Passalora fulva',
  'Leveillula taurica',
];

/**
 * Automatic scientifically appropriate disease list for each cultivation type in Standard Mode.
 * Users can still manually override the list in Step 4 of the wizard.
 */
export const DEFAULT_DISEASES_BY_CULTIVATION: Record<'open_field' | 'greenhouse', ExtendedDiseaseKey[]> = {
  open_field: [
    'Phytophthora infestans',
    'Alternaria solani',
    'Septoria lycopersici',
    'Colletotrichum spp.',
    'Xanthomonas campestris',
    'Pseudomonas syringae pv. tomato',
    'Botrytis cinerea',
  ],
  greenhouse: [
    'Botrytis cinerea',
    'Passalora fulva',
    'Leveillula taurica',
    'Phytophthora infestans',
    'Alternaria solani',
    'Xanthomonas campestris',
  ],
};

export function getRecommendedDiseasesForCultivation(
  cultivationType: 'open_field' | 'greenhouse'
): ExtendedDiseaseKey[] {
  return [...DEFAULT_DISEASES_BY_CULTIVATION[cultivationType]];
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore restricted storage environments
  }
  return null;
}

export function loadUiMode(storage: Storage | null = getSafeStorage()): UiMode {
  if (!storage) return 'standard';
  try {
    const raw = storage.getItem(UI_MODE_STORAGE_KEY);
    if (raw === 'expert' || raw === 'standard') return raw;
  } catch {
    // Ignore storage read errors
  }
  return 'standard';
}

export function saveUiMode(mode: UiMode, storage: Storage | null = getSafeStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(UI_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedFields(storage: Storage | null = getSafeStorage()): SavedFieldProfile[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(SAVED_FIELDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item: any): item is SavedFieldProfile => {
        if (
          !item ||
          typeof item.id !== 'string' ||
          typeof item.name !== 'string' ||
          (item.cultivationType !== 'open_field' && item.cultivationType !== 'greenhouse')
        ) {
          return false;
        }
        const bothNull = item.lat === null && item.lon === null;
        const bothValid =
          typeof item.lat === 'number' &&
          typeof item.lon === 'number' &&
          Number.isFinite(item.lat) &&
          Number.isFinite(item.lon);
        return bothNull || bothValid;
      }
    );
  } catch {
    return [];
  }
}

export function saveSavedFields(
  fields: SavedFieldProfile[],
  storage: Storage | null = getSafeStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(SAVED_FIELDS_STORAGE_KEY, JSON.stringify(fields));
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertSavedField(
  fields: SavedFieldProfile[],
  profile: SavedFieldProfile
): SavedFieldProfile[] {
  const idx = fields.findIndex((f) => f.id === profile.id);
  if (idx >= 0) {
    return fields.map((f, i) => (i === idx ? profile : f));
  }
  return [profile, ...fields];
}

export function deleteSavedField(
  fields: SavedFieldProfile[],
  fieldId: string
): SavedFieldProfile[] {
  return fields.filter((f) => f.id !== fieldId);
}

/**
 * Creates a fungicide journal entry from the simplified Standard Mode input.
 *
 * CRITICAL SCIENTIFIC CONSTRAINT:
 * When product parameters or target spectrum are not explicitly known,
 * NEVER fabricates expectedProtectionDays, rainfastnessHours, mobility, or targetDiseases.
 * Residual protection stays explicitly 'unknown_duration' / undetermined and NEVER blocks meteorological risk.
 */
export function createQuickTreatmentJournalEntry(params: {
  fieldId?: string;
  applicationDate: string;
  productName?: string;
  targetDiseases?: ExtendedDiseaseKey[];
  notes?: string;
  nowTimestamp?: number;
}): FungicideApplicationEntry {
  const trimmedProduct = (params.productName ?? '').trim();
  const explicitTargets = Array.isArray(params.targetDiseases) ? params.targetDiseases : [];
  const ts = params.nowTimestamp ?? Date.now();

  return {
    id: `quick-fung-${ts}-${Math.random().toString(36).slice(2, 7)}`,
    fieldId: params.fieldId,
    applicationDate: params.applicationDate,
    applicationTime: null,
    productName: trimmedProduct,
    activeIngredients: [],
    targetDiseases: explicitTargets,
    mobility: 'unknown',
    expectedProtectionDays: null,
    rainfastnessHours: null,
    minRetreatmentIntervalDays: null,
    preHarvestIntervalDays: null,
    maxApplicationsPerSeason: null,
    fracGroups: [],
    status: 'executed',
    parameterSource: 'unknown',
    notes: params.notes?.trim() || undefined,
    experimentalHalfLifeDays: null,
    experimentalR50Mm: null,
    laiAtApplication: null,
  };
}

export interface StandardWizardData {
  fieldId?: string;
  seasonId?: string;
  fieldName: string;
  lat: number | null;
  lon: number | null;
  cultivationType: 'open_field' | 'greenhouse';
  cropPlantingDate: string; // Optional seedling transplanting date YYYY-MM-DD
  cropStage: CropGrowthStage;
  overheadIrrigation: boolean;
  damagedTissuesPresent: boolean;
  hybrid: string;
  treatmentAnswer: StandardTreatmentAnswer;
  quickTreatment: StandardQuickTreatment;
  forecastDays: 5 | 7 | 10 | 14;
  selectedDiseases: ExtendedDiseaseKey[];
  customDiseasesSelected: boolean;
}

export function createDefaultWizardData(
  savedLat?: string | null,
  savedLon?: string | null
): StandardWizardData {
  const hasSaved = Boolean(savedLat && savedLat.trim() !== '' && savedLon && savedLon.trim() !== '');
  const latNum = hasSaved ? Number(savedLat) : NaN;
  const lonNum = hasSaved ? Number(savedLon) : NaN;
  const coordsValid =
    Number.isFinite(latNum) &&
    Number.isFinite(lonNum) &&
    latNum >= -90 &&
    latNum <= 90 &&
    lonNum >= -180 &&
    lonNum <= 180;
  return {
    fieldId: undefined,
    seasonId: undefined,
    fieldName: '',
    lat: coordsValid ? latNum : null,
    lon: coordsValid ? lonNum : null,
    cultivationType: 'open_field',
    cropPlantingDate: '',
    cropStage: 'vegetative',
    overheadIrrigation: false,
    damagedTissuesPresent: false,
    hybrid: '',
    treatmentAnswer: 'none',
    quickTreatment: {
      date: '',
      productName: '',
      targetDiseases: [],
    },
    forecastDays: 7,
    selectedDiseases: getRecommendedDiseasesForCultivation('open_field'),
    customDiseasesSelected: false,
  };
}

export function wizardDataFromProfile(profile: SavedFieldProfile): StandardWizardData {
  return {
    fieldId: profile.id,
    seasonId: undefined,
    fieldName: profile.name,
    lat: profile.lat,
    lon: profile.lon,
    cultivationType: profile.cultivationType,
    cropPlantingDate: profile.plantingDate ?? '',
    cropStage: profile.cropStage ?? 'vegetative',
    overheadIrrigation: Boolean(profile.overheadIrrigation),
    damagedTissuesPresent: Boolean(profile.damagedTissuesPresent),
    hybrid: profile.hybrid ?? '',
    treatmentAnswer: profile.treatmentAnswer ?? 'none',
    quickTreatment: profile.lastQuickTreatment
      ? { ...profile.lastQuickTreatment }
      : { date: '', productName: '', targetDiseases: [] },
    forecastDays: profile.forecastDays ?? 7,
    selectedDiseases:
      profile.selectedDiseases && profile.selectedDiseases.length > 0
        ? [...profile.selectedDiseases]
        : getRecommendedDiseasesForCultivation(profile.cultivationType),
    customDiseasesSelected: Boolean(profile.customDiseasesSelected),
  };
}

export function profileFromWizardData(
  data: StandardWizardData,
  existing?: SavedFieldProfile | null,
  fallbackName: string = 'Field #1',
  nowIso: string = new Date().toISOString()
): SavedFieldProfile {
  const id = existing?.id || data.fieldId || `field-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    name: data.fieldName.trim() || existing?.name || fallbackName,
    lat: data.lat,
    lon: data.lon,
    plantingDate: data.cropPlantingDate.trim() || undefined,
    cultivationType: data.cultivationType,
    cropStage: data.cropStage,
    overheadIrrigation: data.overheadIrrigation,
    damagedTissuesPresent: data.damagedTissuesPresent,
    hybrid: data.hybrid.trim() || undefined,
    forecastDays: data.forecastDays,
    selectedDiseases: [...data.selectedDiseases],
    customDiseasesSelected: data.customDiseasesSelected,
    treatmentAnswer: data.treatmentAnswer,
    lastQuickTreatment:
      data.treatmentAnswer === 'treated' && data.quickTreatment.date
        ? {
            date: data.quickTreatment.date,
            productName: data.quickTreatment.productName.trim(),
            targetDiseases: [...(data.quickTreatment.targetDiseases ?? [])],
          }
        : undefined,
    lastForecastSummary: existing?.lastForecastSummary,
    createdAtIso: existing?.createdAtIso ?? nowIso,
    updatedAtIso: nowIso,
  };
}

/**
 * Builds a complete, scientifically documented PredictionInput from Standard Mode wizard data
 * or a SavedFieldProfile. Uses ONLY documented standard model defaults (never experimental modes).
 */
export function buildStandardPredictionInput(params: {
  data: StandardWizardData;
  journal: FungicideApplicationEntry[];
  todayDate?: Date;
}): {
  predictionInput: PredictionInput;
  createdQuickEntry: FungicideApplicationEntry | null;
} {
  const { data, journal, todayDate = new Date() } = params;
  const startStr = format(todayDate, 'yyyy-MM-dd');
  const endStr = format(addDays(todayDate, data.forecastDays), 'yyyy-MM-dd');
  const selectedDiseases =
    data.selectedDiseases.length > 0
      ? data.selectedDiseases
      : getRecommendedDiseasesForCultivation(data.cultivationType);

  const scopedJournal = filterFungicideJournalForField(journal, data.fieldId);
  let effectiveJournal = [...scopedJournal];
  let createdQuickEntry: FungicideApplicationEntry | null = null;

  if (data.treatmentAnswer === 'treated' && data.quickTreatment.date) {
    const alreadyExists = scopedJournal.some(
      (e) =>
        e.status === 'executed' &&
        e.applicationDate === data.quickTreatment.date &&
        (e.productName || '').trim().toLowerCase() ===
          (data.quickTreatment.productName || '').trim().toLowerCase()
    );
    if (!alreadyExists) {
      createdQuickEntry = createQuickTreatmentJournalEntry({
        fieldId: data.fieldId,
        applicationDate: data.quickTreatment.date,
        productName: data.quickTreatment.productName,
        targetDiseases: data.quickTreatment.targetDiseases,
      });
      effectiveJournal = [...effectiveJournal, createdQuickEntry];
    }
  }

  const cropStart = data.cropPlantingDate.trim() || undefined;
  const hasTomcast = selectedDiseases.some(isTomcastDisease);
  const hasLateBlight = selectedDiseases.includes('Phytophthora infestans');
  const hasBacterialSpot = selectedDiseases.includes('Xanthomonas campestris');

  if (
    typeof data.lat !== 'number' ||
    typeof data.lon !== 'number' ||
    !Number.isFinite(data.lat) ||
    !Number.isFinite(data.lon) ||
    data.lat < -90 ||
    data.lat > 90 ||
    data.lon < -180 ||
    data.lon > 180
  ) {
    throw new Error('Valid field coordinates are required before running a forecast.');
  }

  const predictionInput: PredictionInput = {
    fieldId: data.fieldId,
    lat: data.lat,
    lon: data.lon,
    plantingDate: startStr,
    harvestDate: endStr,
    selectedDiseases,
    mode: 'forecast',
    leafWetnessConfig: { ...DEFAULT_LEAF_WETNESS_CONFIG },
    tomcastConfig: hasTomcast
      ? {
          ...DEFAULT_TOMCAST_CONFIG,
          cropPlantingDate: cropStart,
        }
      : undefined,
    blitecastConfig: hasLateBlight
      ? {
          vegetationStartDate: cropStart,
          confirmedLateBlightNearby: false,
        }
      : undefined,
    cultivationContext: {
      cultivationType: data.cultivationType,
      cropStage: data.cropStage,
      overheadIrrigation: data.overheadIrrigation,
      damagedTissuesPresent: data.damagedTissuesPresent,
    },
    bacterialSpotConfig: hasBacterialSpot
      ? {
          ...DEFAULT_BACTERIAL_SPOT_CONFIG,
          vegetationStartDate: cropStart,
        }
      : undefined,
    fungicideJournal: effectiveJournal,
    fungicideProtectionConfig: {
      ...DEFAULT_FUNGICIDE_PROTECTION_CONFIG,
      evaluationMode: 'basic',
    },
    useLegacyComparativeMode: false,
  };

  return { predictionInput, createdQuickEntry };
}

/**
 * Computes a concise, honest summary of a PredictionResult to display on a Saved Field card.
 * Never fabricates probabilities or converts DSV/SV/SE into percentages.
 */
export function summarizePredictionForField(
  result: PredictionResult,
  nowIso: string = new Date().toISOString()
): SavedFieldForecastSummary {
  const summaries = Object.values(result.unifiedDiseaseRisks ?? {}).filter(Boolean);

  let highRiskCount = 0;
  let moderateRiskCount = 0;
  let unknownRiskCount = 0;

  for (const s of summaries) {
    if (!s) continue;
    if (s.infectionRiskLevel === 'high') highRiskCount++;
    else if (s.infectionRiskLevel === 'moderate') moderateRiskCount++;
    else if (s.infectionRiskLevel === 'unknown') unknownRiskCount++;
  }

  let overallRiskLevel: ProtectionInfectionRiskLevel = 'low';
  if (highRiskCount > 0) {
    overallRiskLevel = 'high';
  } else if (moderateRiskCount > 0) {
    overallRiskLevel = 'moderate';
  } else if (summaries.length === 0 || unknownRiskCount === summaries.length) {
    overallRiskLevel = 'unknown';
  }

  const nextSprayDate =
    result.integratedSystem.length > 0 ? result.integratedSystem[0].Дата : null;

  return {
    updatedAtIso: nowIso,
    overallRiskLevel,
    highRiskCount,
    moderateRiskCount,
    unknownRiskCount,
    treatmentsRecommendedCount: result.integratedSystem.length,
    nextSprayDate,
    periodStart: result.inputs.plantingDate,
    periodEnd: result.inputs.harvestDate,
    timezone: result.weatherMeta?.timezone,
  };
}
