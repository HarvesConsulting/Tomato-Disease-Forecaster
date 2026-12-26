import type {
  CropGrowthStage,
  CultivationTypeOption,
  DiseaseSeverityScale,
  ExtendedDiseaseKey,
  FieldObservation,
  FieldObservationPhoto,
  FieldObservationStatus,
  FieldObservationValidationError,
  FieldProfile,
  EconomicSeasonRecord,
  CalibrationComparisonResult,
} from '../types';
import { isValidDateString } from './timezoneUtils';

export const STORAGE_KEYS = {
  FIELDS: 'tomato_validation_fields_v1',
  OBSERVATIONS: 'tomato_field_observations_v1',
  CALIBRATION_RUNS: 'tomato_calibration_runs_v1',
  ECONOMICS: 'tomato_economic_records_v1',
  SEASON_CONFIG: 'tomato_historical_season_config_v1',
} as const;

export const VALID_EXTENDED_DISEASES: ExtendedDiseaseKey[] = [
  'Phytophthora infestans',
  'Alternaria solani',
  'Septoria lycopersici',
  'Colletotrichum spp.',
  'Xanthomonas campestris',
  'Pseudomonas syringae pv. tomato',
  'Botrytis cinerea',
  'Passalora fulva',
  'Leveillula taurica',
];

export const VALID_OBSERVATION_STATUSES: FieldObservationStatus[] = [
  'no_symptoms',
  'suspected',
  'confirmed',
];

export const VALID_GROWTH_STAGES: CropGrowthStage[] = [
  'vegetative',
  'flowering',
  'fruiting',
];

export const DEFAULT_FIELD_PROFILE: FieldProfile = {
  id: 'field-default-1',
  name: 'Field #1',
  lat: 48.45,
  lon: 34.98,
  defaultHybrid: '',
  defaultCultivationType: 'open_field',
};

/**
 * Pure calculation of Disease Incidence (%):
 *   DiseaseIncidence = (affectedPlants / inspectedPlants) * 100
 *
 * Strictly validates that:
 * - inspectedPlants is a positive integer (> 0)
 * - affectedPlants is a non-negative integer (>= 0)
 * - affectedPlants <= inspectedPlants
 *
 * Returns null if plant counts are not provided; throws/returns validation error via validateObservationInput.
 * NEVER equates DiseaseIncidence with Disease Severity!
 */
export function calculateDiseaseIncidence(
  inspectedPlants: number | null | undefined,
  affectedPlants: number | null | undefined
): { value: number | null; error: FieldObservationValidationError | null } {
  const hasInspected = inspectedPlants !== null && inspectedPlants !== undefined && !Number.isNaN(inspectedPlants);
  const hasAffected = affectedPlants !== null && affectedPlants !== undefined && !Number.isNaN(affectedPlants);

  if (!hasInspected && !hasAffected) {
    return { value: null, error: null };
  }

  if (!hasInspected || !Number.isFinite(inspectedPlants!) || inspectedPlants! <= 0 || !Number.isInteger(inspectedPlants!)) {
    return {
      value: null,
      error: {
        field: 'inspectedPlants',
        code: 'INVALID_INSPECTED_PLANTS',
        message: 'Inspected plants must be a positive integer (> 0).',
      },
    };
  }

  if (!hasAffected || !Number.isFinite(affectedPlants!) || affectedPlants! < 0 || !Number.isInteger(affectedPlants!)) {
    return {
      value: null,
      error: {
        field: 'affectedPlants',
        code: 'INVALID_AFFECTED_PLANTS',
        message: 'Affected plants must be a non-negative integer (>= 0).',
      },
    };
  }

  if (affectedPlants! > inspectedPlants!) {
    return {
      value: null,
      error: {
        field: 'affectedPlants',
        code: 'AFFECTED_EXCEEDS_INSPECTED',
        message: 'Affected plants cannot exceed inspected plants.',
      },
    };
  }

  const rawPercent = (affectedPlants! / inspectedPlants!) * 100;
  return {
    value: Math.round(rawPercent * 100) / 100,
    error: null,
  };
}

export interface FieldObservationDraft {
  id?: string;
  fieldId: string;
  date: string;
  time?: string;
  crop?: string;
  hybrid?: string;
  growthStage?: CropGrowthStage;
  disease: ExtendedDiseaseKey;
  diagnosisStatus: FieldObservationStatus;
  inspectedPlants?: number | null;
  affectedPlants?: number | null;
  severityScore?: number | null;
  severityScale?: DiseaseSeverityScale;
  photos?: FieldObservationPhoto[];
  agronomistComment?: string;
  createdAtIso?: string;
}

export function validateObservationInput(
  draft: FieldObservationDraft
): { valid: boolean; errors: FieldObservationValidationError[]; computedIncidence: number | null } {
  const errors: FieldObservationValidationError[] = [];

  if (!draft.fieldId || !draft.fieldId.trim()) {
    errors.push({
      field: 'fieldId',
      code: 'INVALID_FIELD',
      message: 'Field identifier is required.',
    });
  }

  if (!draft.date || !isValidDateString(draft.date)) {
    errors.push({
      field: 'date',
      code: 'INVALID_DATE',
      message: 'Observation date must be a valid YYYY-MM-DD calendar date.',
    });
  }

  if (!VALID_EXTENDED_DISEASES.includes(draft.disease)) {
    errors.push({
      field: 'disease',
      code: 'INVALID_DISEASE',
      message: `Unsupported disease identifier: ${String(draft.disease)}`,
    });
  }

  if (!VALID_OBSERVATION_STATUSES.includes(draft.diagnosisStatus)) {
    errors.push({
      field: 'diagnosisStatus',
      code: 'INVALID_STATUS',
      message: `Invalid diagnosis status: ${String(draft.diagnosisStatus)}`,
    });
  }

  const incidenceRes = calculateDiseaseIncidence(draft.inspectedPlants, draft.affectedPlants);
  if (incidenceRes.error) {
    errors.push(incidenceRes.error);
  }

  const scale: DiseaseSeverityScale = draft.severityScale ?? 'percent_0_100';
  if (draft.severityScore !== null && draft.severityScore !== undefined) {
    const maxAllowed = scale === 'scale_0_5' ? 5 : 100;
    if (!Number.isFinite(draft.severityScore) || draft.severityScore < 0 || draft.severityScore > maxAllowed) {
      errors.push({
        field: 'severityScore',
        code: 'INVALID_SEVERITY',
        message: `Severity score must be between 0 and ${maxAllowed}.`,
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    computedIncidence: incidenceRes.value,
  };
}

export function createFieldObservation(
  draft: FieldObservationDraft,
  nowIso: string = new Date().toISOString()
): { observation: FieldObservation | null; errors: FieldObservationValidationError[] } {
  const validation = validateObservationInput(draft);
  if (!validation.valid) {
    return { observation: null, errors: validation.errors };
  }

  const id =
    draft.id && draft.id.trim()
      ? draft.id.trim()
      : `obs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const inspectedPlants =
    draft.inspectedPlants !== null && draft.inspectedPlants !== undefined
      ? Math.trunc(draft.inspectedPlants)
      : null;
  const affectedPlants =
    draft.affectedPlants !== null && draft.affectedPlants !== undefined
      ? Math.trunc(draft.affectedPlants)
      : null;

  const observation: FieldObservation = {
    id,
    fieldId: draft.fieldId.trim(),
    date: draft.date,
    time: draft.time && /^\d{2}:\d{2}$/.test(draft.time.trim()) ? draft.time.trim() : undefined,
    crop: (draft.crop ?? 'Tomato').trim() || 'Tomato',
    hybrid: (draft.hybrid ?? '').trim(),
    growthStage:
      draft.growthStage && VALID_GROWTH_STAGES.includes(draft.growthStage)
        ? draft.growthStage
        : 'vegetative',
    disease: draft.disease,
    diagnosisStatus: draft.diagnosisStatus,
    inspectedPlants,
    affectedPlants,
    diseaseIncidencePercent: validation.computedIncidence,
    severityScore:
      draft.severityScore !== null && draft.severityScore !== undefined
        ? Math.round(draft.severityScore * 100) / 100
        : null,
    severityScale: draft.severityScale ?? 'percent_0_100',
    photos: Array.isArray(draft.photos) ? draft.photos : [],
    agronomistComment: (draft.agronomistComment ?? '').trim(),
    createdAtIso: draft.createdAtIso ?? nowIso,
    updatedAtIso: nowIso,
  };

  return { observation, errors: [] };
}

export function upsertFieldObservation(
  list: FieldObservation[],
  observation: FieldObservation
): FieldObservation[] {
  const idx = list.findIndex((o) => o.id === observation.id);
  const next =
    idx >= 0
      ? list.map((o, i) => (i === idx ? observation : o))
      : [...list, observation];
  return next.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    return (a.time ?? '').localeCompare(b.time ?? '');
  });
}

export function deleteFieldObservation(
  list: FieldObservation[],
  observationId: string
): FieldObservation[] {
  return list.filter((o) => o.id !== observationId);
}

// ============================================================================
// Safe LocalStorage Persistence (NEVER touches or erases prior app storage keys)
// ============================================================================

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // ignore
  }
  return null;
}

export function loadFieldProfiles(storage: Storage | null = getSafeStorage()): FieldProfile[] {
  if (!storage) return [DEFAULT_FIELD_PROFILE];
  try {
    const raw = storage.getItem(STORAGE_KEYS.FIELDS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter(
          (f: any) =>
            f &&
            typeof f.id === 'string' &&
            typeof f.name === 'string' &&
            Number.isFinite(Number(f.lat)) &&
            Number.isFinite(Number(f.lon))
        );
      }
    }
    // Non-destructive bootstrap from existing saved coordinates if present
    const savedLat = Number(storage.getItem('latitude'));
    const savedLon = Number(storage.getItem('longitude'));
    if (
      Number.isFinite(savedLat) &&
      Number.isFinite(savedLon) &&
      savedLat >= -90 &&
      savedLat <= 90 &&
      savedLon >= -180 &&
      savedLon <= 180 &&
      (savedLat !== 0 || savedLon !== 0)
    ) {
      return [
        {
          ...DEFAULT_FIELD_PROFILE,
          lat: savedLat,
          lon: savedLon,
        },
      ];
    }
  } catch {
    // ignore malformed storage
  }
  return [DEFAULT_FIELD_PROFILE];
}

export function saveFieldProfiles(
  fields: FieldProfile[],
  storage: Storage | null = getSafeStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEYS.FIELDS, JSON.stringify(fields));
  } catch {
    // ignore quota errors
  }
}

export function loadFieldObservations(
  storage: Storage | null = getSafeStorage()
): FieldObservation[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEYS.OBSERVATIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item: any) => item && typeof item.id === 'string' && isValidDateString(item.date));
  } catch {
    return [];
  }
}

export function saveFieldObservations(
  observations: FieldObservation[],
  storage: Storage | null = getSafeStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEYS.OBSERVATIONS, JSON.stringify(observations));
  } catch {
    // ignore quota errors
  }
}

export function loadCalibrationRuns(
  storage: Storage | null = getSafeStorage()
): CalibrationComparisonResult[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEYS.CALIBRATION_RUNS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCalibrationRuns(
  runs: CalibrationComparisonResult[],
  storage: Storage | null = getSafeStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEYS.CALIBRATION_RUNS, JSON.stringify(runs.slice(0, 50)));
  } catch {
    // ignore quota errors
  }
}

export function loadEconomicRecords(
  storage: Storage | null = getSafeStorage()
): EconomicSeasonRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEYS.ECONOMICS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveEconomicRecords(
  records: EconomicSeasonRecord[],
  storage: Storage | null = getSafeStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEYS.ECONOMICS, JSON.stringify(records));
  } catch {
    // ignore quota errors
  }
}

export function isValidCultivationType(val: string): val is CultivationTypeOption {
  return val === 'open_field' || val === 'protected_greenhouse' || val === 'high_tunnel';
}

export interface PersistedSeasonSettings {
  selectedFieldId: string;
  seasonYear: number;
  plantingDate: string;
  endDate: string;
  hybrid: string;
  cultivationType: CultivationTypeOption;
  selectedDiseases: ExtendedDiseaseKey[];
  analysisMode: 'retrospective_historical' | 'point_in_time_forecast';
  forecastAsOfDate: string;
  datasetSplitRole: 'unassigned' | 'calibration' | 'validation';
}

export function loadSavedSeasonConfig(
  storage: Storage | null = getSafeStorage()
): Partial<PersistedSeasonSettings> | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEYS.SEASON_CONFIG);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as Partial<PersistedSeasonSettings>;
  } catch {
    return null;
  }
}

export function saveSeasonConfig(
  settings: PersistedSeasonSettings,
  storage: Storage | null = getSafeStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEYS.SEASON_CONFIG, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}

