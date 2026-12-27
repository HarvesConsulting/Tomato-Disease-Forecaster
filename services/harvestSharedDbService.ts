import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AutoFilledForecastContext,
  BacterialSpotThresholdPreset,
  CropGrowthStage,
  CropProtectionOperationalPlan,
  CropProtectionOperationalTreatment,
  CultivationType,
  DiseaseForecastConfigDoc,
  DiseaseForecastModelSettings,
  DiseaseForecastRiskFactors,
  ExtendedDiseaseKey,
  SavedFieldForecastSummary,
  SavedFieldProfile,
  SharedFarmProfile,
  SharedFieldPassport,
  SharedFieldSeason,
} from '../types';
import { ALL_EXTENDED_DISEASES, getRecommendedDiseasesForCultivation } from './savedFieldsStore';

export const FARM_PROFILES_COLLECTION = 'farm_profiles';
export const FIELDS_COLLECTION = 'fields';
export const FIELD_SEASONS_COLLECTION = 'field_seasons';
export const DISEASE_FORECAST_CONFIGS_COLLECTION = 'disease_forecast_configs';
export const OPERATIONAL_PLANS_COLLECTION = 'operational_plans';

export const USER_SCOPED_SELECTION_STORAGE_KEY = 'tdf_shared_active_selection_v1';
export const USER_SCOPED_UID_STORAGE_KEY = 'tdf_shared_active_uid_v1';

const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const VALID_DISEASE_SET = new Set<string>(ALL_EXTENDED_DISEASES);
const VALID_FORECAST_DAYS = new Set<number>([5, 7, 10, 14]);
const VALID_BACTERIAL_THRESHOLDS = new Set<number>([0.05, 0.1, 0.15, 0.25]);

// ============================================================================
// Pure Helpers (Tested Independently of Firestore)
// ============================================================================

function getTimestampMillis(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (
    ts &&
    typeof ts === 'object' &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: unknown }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function isValidEntityId(id: unknown): id is string {
  return typeof id === 'string' && VALID_ID_REGEX.test(id.trim());
}

export function detectDefaultTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz.trim().length > 0 && tz.trim().length <= 64) {
      return tz.trim();
    }
  } catch {
    // Ignore restricted Intl environments
  }
  return 'Europe/Kyiv';
}

/**
 * Strictly determines whether a FieldSeason cropType represents Tomatoes.
 * Matches Crop Protection's CropType.Tomato ('Томат') and recognized multilingual tomato labels.
 * Rejects all non-tomato vegetable crops (Pepper, Cabbage, Potato, Onion, etc.).
 */
export function isTomatoCropType(cropType?: string | null): boolean {
  if (!cropType || typeof cropType !== 'string') return false;
  const normalized = cropType.trim().toLowerCase();
  if (!normalized) return false;

  const exactMatches = new Set([
    'томат',
    'томати',
    'томаты',
    'помідор',
    'помідори',
    'помидор',
    'помидоры',
    'tomato',
    'tomatoes',
    'tomate',
    'tomates',
    'pomidor',
    'pomidorlar',
    'қызанақ',
    'nyanya',
    'solanum lycopersicum',
  ]);
  if (exactMatches.has(normalized)) return true;

  // Match compound tomato labels such as "Томат відкритого ґрунту", "Tomato (processing)"
  return (
    /(^|[\s(/,-])(томат|помідор|помидор|tomato|tomate|pomidor|қызанақ|nyanya)/i.test(normalized) &&
    !/(картоп|potato|перец|перець|pepper|баклаж|eggplant|капуст|cabbage|цибул|onion)/i.test(
      normalized
    )
  );
}

/**
 * Maps a Crop Protection `cropStage` label to Tomato Disease Forecaster's `CropGrowthStage`.
 * Returns `null` when absent or unrecognized — NEVER fabricates a crop stage.
 */
export function mapSharedCropStageToGrowthStage(
  cropStage?: string | null
): CropGrowthStage | null {
  if (!cropStage || typeof cropStage !== 'string') return null;
  const norm = cropStage.trim().toLowerCase();
  if (!norm) return null;

  if (norm === 'vegetative' || norm === 'flowering' || norm === 'fruiting') {
    return norm;
  }
  if (
    /(вегетатив|посів|висадк|сходи|приживлен|розсад|seedling|transplant|vegetative|emerg)/i.test(
      norm
    )
  ) {
    return 'vegetative';
  }
  if (/(цвітін|бутоніз|flower|bloom|blossom|floración|floração|floraison)/i.test(norm)) {
    return 'flowering';
  }
  if (/(плод|налив|дозріван|збір|урож|fruit|ripen|harvest|matur)/i.test(norm)) {
    return 'fruiting';
  }
  return null;
}

/**
 * Infers whether the FieldPassport's `irrigationType` represents overhead / sprinkler irrigation.
 * Returns `null` if absent or unknown — NEVER guesses silently.
 */
export function inferOverheadIrrigationFromType(
  irrigationType?: string | null
): boolean | null {
  if (!irrigationType || typeof irrigationType !== 'string') return null;
  const norm = irrigationType.trim().toLowerCase();
  if (!norm) return null;

  if (/(дощуван|мікродощуван|спринкл|sprinkler|overhead|aspersi|aspersã)/i.test(norm)) {
    return true;
  }
  if (
    /(краплин|капельн|drip|богар|без полив|rainfed|dryland|none|підґрунтов|subsurface|furrow|бороз)/i.test(
      norm
    )
  ) {
    return false;
  }
  return null;
}

export function hasValidCoordinates(
  coords: { latitude?: number | null; longitude?: number | null } | null | undefined
): coords is { latitude: number; longitude: number } {
  if (!coords) return false;
  const lat = coords.latitude;
  const lon = coords.longitude;
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

export function parseCoordinatePair(
  latStr: string,
  lonStr: string
): { valid: boolean; empty: boolean; lat: number | null; lon: number | null } {
  const cleanLat = latStr.trim().replace(',', '.');
  const cleanLon = lonStr.trim().replace(',', '.');
  if (cleanLat === '' && cleanLon === '') {
    return { valid: false, empty: true, lat: null, lon: null };
  }
  if (cleanLat === '' || cleanLon === '') {
    return { valid: false, empty: false, lat: null, lon: null };
  }
  const lat = Number(cleanLat);
  const lon = Number(cleanLon);
  const valid =
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180;
  return {
    valid,
    empty: false,
    lat: valid ? Math.round(lat * 1_000_000) / 1_000_000 : null,
    lon: valid ? Math.round(lon * 1_000_000) / 1_000_000 : null,
  };
}

/**
 * Deterministic, Firestore-rule-safe document ID linking a DiseaseForecastConfig to fieldId + seasonId.
 * Always matches `^[a-zA-Z0-9_\-]{1,128}$`.
 */
export function buildDiseaseForecastConfigId(fieldId: string, seasonId: string): string {
  const cleanField = fieldId.trim().replace(/[^a-zA-Z0-9_\-]/g, '_');
  const cleanSeason = seasonId.trim().replace(/[^a-zA-Z0-9_\-]/g, '_');
  const combined = `tdf_${cleanField}__${cleanSeason}`;
  if (combined.length <= 128) {
    return combined;
  }
  // Stable FNV-1a hash fallback if composite exceeds 128 chars
  let hash = 2166136261;
  for (let i = 0; i < combined.length; i++) {
    hash ^= combined.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36);
  return `${combined.slice(0, 128 - suffix.length - 1)}_${suffix}`;
}

/**
 * Builds an auto-filled forecast context from shared FieldPassport + FieldSeason + optional DiseaseForecastConfigDoc.
 *
 * STRICT SCIENTIFIC & DATA-INTEGRITY RULES:
 * - NEVER fabricates coordinates, planting dates, or crop stages.
 * - Flags missing required data ('coordinates', 'tomato_season') explicitly.
 * - Preserves original fieldId and seasonId.
 */
export function autoFillForecastContextFromShared(
  field: SharedFieldPassport,
  season: SharedFieldSeason,
  config?: DiseaseForecastConfigDoc | null
): AutoFilledForecastContext {
  const coordsOk = hasValidCoordinates(field);
  const tomatoOk = isTomatoCropType(season.cropType);

  const plantingDate =
    season.plantingDate && ISO_DATE_REGEX.test(season.plantingDate.trim())
      ? season.plantingDate.trim()
      : null;
  const hybridName = season.hybridName?.trim() || null;
  const rawCropStage = season.cropStage?.trim() || null;
  const mappedCropStage = mapSharedCropStageToGrowthStage(rawCropStage);
  const irrigationType = field.irrigationType?.trim() || null;
  const inferredOverheadIrrigation = inferOverheadIrrigationFromType(irrigationType);

  const missingRequired: ('coordinates' | 'tomato_season')[] = [];
  if (!coordsOk) missingRequired.push('coordinates');
  if (!tomatoOk) missingRequired.push('tomato_season');

  const missingRecommended: ('plantingDate' | 'cropStage' | 'irrigationType')[] = [];
  if (!plantingDate) missingRecommended.push('plantingDate');
  if (!mappedCropStage) missingRecommended.push('cropStage');
  if (!irrigationType) missingRecommended.push('irrigationType');

  const defaultDiseases = getRecommendedDiseasesForCultivation(field.cultivationType);
  const selectedDiseases =
    config && config.selectedDiseases.length > 0
      ? config.selectedDiseases.filter((d): d is ExtendedDiseaseKey => VALID_DISEASE_SET.has(d))
      : defaultDiseases;

  const forecastDays: 5 | 7 | 10 | 14 =
    config && VALID_FORECAST_DAYS.has(config.forecastDays) ? config.forecastDays : 7;

  return {
    fieldId: field.id,
    seasonId: season.seasonId,
    farmId: field.farmId,
    fieldName: field.fieldName,
    lat: coordsOk ? field.latitude : null,
    lon: coordsOk ? field.longitude : null,
    timezone: field.timezone || detectDefaultTimezone(),
    cultivationType: field.cultivationType,
    plantingDate,
    hybridName,
    rawCropStage,
    mappedCropStage,
    irrigationType,
    inferredOverheadIrrigation,
    selectedDiseases: selectedDiseases.length > 0 ? selectedDiseases : defaultDiseases,
    customDiseasesSelected: Boolean(config?.customDiseasesSelected),
    forecastDays,
    modelSettings: config?.modelSettings,
    riskFactors: config?.riskFactors,
    isTomatoSeason: tomatoOk,
    missingRequired,
    missingRecommended,
  };
}

// ============================================================================
// User-Scoped Cache Isolation Helpers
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

export interface StoredSharedSelection {
  uid: string;
  farmId?: string | null;
  fieldId?: string | null;
  seasonId?: string | null;
}

export function loadUserScopedSharedSelection(
  uid: string,
  storage: Storage | null = getSafeStorage()
): StoredSharedSelection | null {
  if (!storage || !uid) return null;
  try {
    const storedUid = storage.getItem(USER_SCOPED_UID_STORAGE_KEY);
    if (storedUid && storedUid !== uid) {
      // Account mismatch: wipe stale selection immediately
      clearUserScopedSharedCache(storage);
      return null;
    }
    const raw = storage.getItem(USER_SCOPED_SELECTION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.uid !== uid) {
      clearUserScopedSharedCache(storage);
      return null;
    }
    return {
      uid,
      farmId: typeof parsed.farmId === 'string' ? parsed.farmId : null,
      fieldId: typeof parsed.fieldId === 'string' ? parsed.fieldId : null,
      seasonId: typeof parsed.seasonId === 'string' ? parsed.seasonId : null,
    };
  } catch {
    return null;
  }
}

export function saveUserScopedSharedSelection(
  selection: StoredSharedSelection,
  storage: Storage | null = getSafeStorage()
): void {
  if (!storage || !selection.uid) return;
  try {
    storage.setItem(USER_SCOPED_UID_STORAGE_KEY, selection.uid);
    storage.setItem(USER_SCOPED_SELECTION_STORAGE_KEY, JSON.stringify(selection));
  } catch {
    // ignore quota errors
  }
}

export function clearUserScopedSharedCache(storage: Storage | null = getSafeStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(USER_SCOPED_SELECTION_STORAGE_KEY);
    storage.removeItem(USER_SCOPED_UID_STORAGE_KEY);
  } catch {
    // ignore
  }
}

// ============================================================================
// Sanitization for DiseaseForecastConfig (Blueprint & Security Rules Sync)
// ============================================================================

export interface SaveDiseaseForecastConfigInput {
  fieldId: string;
  seasonId: string;
  selectedDiseases: ExtendedDiseaseKey[];
  customDiseasesSelected?: boolean;
  forecastDays: 5 | 7 | 10 | 14;
  modelSettings?: DiseaseForecastModelSettings;
  riskFactors?: DiseaseForecastRiskFactors;
  lastForecastSummary?: SavedFieldForecastSummary;
}

export function sanitizeDiseaseForecastConfigInput(input: SaveDiseaseForecastConfigInput): {
  configId: string;
  fieldId: string;
  seasonId: string;
  selectedDiseases: ExtendedDiseaseKey[];
  customDiseasesSelected: boolean;
  forecastDays: 5 | 7 | 10 | 14;
  modelSettings?: DiseaseForecastModelSettings;
  riskFactors?: DiseaseForecastRiskFactors;
  lastForecastSummary?: SavedFieldForecastSummary;
} {
  const fieldId = String(input.fieldId || '').trim();
  const seasonId = String(input.seasonId || '').trim();
  if (!isValidEntityId(fieldId)) {
    throw new Error('Invalid fieldId for DiseaseForecastConfig.');
  }
  if (!isValidEntityId(seasonId)) {
    throw new Error('Invalid seasonId for DiseaseForecastConfig.');
  }

  const dedupedDiseases = Array.from(
    new Set(
      (input.selectedDiseases || []).filter((d): d is ExtendedDiseaseKey =>
        VALID_DISEASE_SET.has(d)
      )
    )
  ).slice(0, 12);

  if (dedupedDiseases.length === 0) {
    throw new Error('At least one valid tomato disease model must be selected.');
  }

  const forecastDays: 5 | 7 | 10 | 14 = VALID_FORECAST_DAYS.has(input.forecastDays)
    ? input.forecastDays
    : 7;

  let modelSettings: DiseaseForecastModelSettings | undefined;
  if (input.modelSettings && typeof input.modelSettings === 'object') {
    const ms: DiseaseForecastModelSettings = {};
    if (
      input.modelSettings.leafWetnessMethod === 'rh90' ||
      input.modelSettings.leafWetnessMethod === 'dpd_rain' ||
      input.modelSettings.leafWetnessMethod === 'sensor'
    ) {
      ms.leafWetnessMethod = input.modelSettings.leafWetnessMethod;
    }
    if (
      typeof input.modelSettings.rhThreshold === 'number' &&
      Number.isFinite(input.modelSettings.rhThreshold) &&
      input.modelSettings.rhThreshold >= 50 &&
      input.modelSettings.rhThreshold <= 100
    ) {
      ms.rhThreshold = Math.round(input.modelSettings.rhThreshold * 10) / 10;
    }
    if (
      typeof input.modelSettings.dpdWetThreshold === 'number' &&
      Number.isFinite(input.modelSettings.dpdWetThreshold) &&
      input.modelSettings.dpdWetThreshold >= 0 &&
      input.modelSettings.dpdWetThreshold <= 10
    ) {
      ms.dpdWetThreshold = Math.round(input.modelSettings.dpdWetThreshold * 10) / 10;
    }
    if (
      typeof input.modelSettings.dpdDryThreshold === 'number' &&
      Number.isFinite(input.modelSettings.dpdDryThreshold) &&
      input.modelSettings.dpdDryThreshold > 0 &&
      input.modelSettings.dpdDryThreshold <= 15
    ) {
      ms.dpdDryThreshold = Math.round(input.modelSettings.dpdDryThreshold * 10) / 10;
    }
    if (
      input.modelSettings.tomcastStrategy === 'intensive' ||
      input.modelSettings.tomcastStrategy === 'standard' ||
      input.modelSettings.tomcastStrategy === 'less_intensive' ||
      input.modelSettings.tomcastStrategy === 'custom'
    ) {
      ms.tomcastStrategy = input.modelSettings.tomcastStrategy;
    }
    if (
      typeof input.modelSettings.tomcastFirstThreshold === 'number' &&
      Number.isFinite(input.modelSettings.tomcastFirstThreshold) &&
      input.modelSettings.tomcastFirstThreshold >= 1 &&
      input.modelSettings.tomcastFirstThreshold <= 200
    ) {
      ms.tomcastFirstThreshold = Math.round(input.modelSettings.tomcastFirstThreshold);
    }
    if (
      typeof input.modelSettings.tomcastSubsequentThreshold === 'number' &&
      Number.isFinite(input.modelSettings.tomcastSubsequentThreshold) &&
      input.modelSettings.tomcastSubsequentThreshold >= 1 &&
      input.modelSettings.tomcastSubsequentThreshold <= 200
    ) {
      ms.tomcastSubsequentThreshold = Math.round(input.modelSettings.tomcastSubsequentThreshold);
    }
    if (
      input.modelSettings.tomcastDayBoundary === 'midnight' ||
      input.modelSettings.tomcastDayBoundary === 'cornell_11am'
    ) {
      ms.tomcastDayBoundary = input.modelSettings.tomcastDayBoundary;
    }
    if (
      typeof input.modelSettings.bacterialSpotThreshold === 'number' &&
      VALID_BACTERIAL_THRESHOLDS.has(input.modelSettings.bacterialSpotThreshold)
    ) {
      ms.bacterialSpotThreshold = input.modelSettings
        .bacterialSpotThreshold as BacterialSpotThresholdPreset;
    }
    if (typeof input.modelSettings.confirmedLateBlightNearby === 'boolean') {
      ms.confirmedLateBlightNearby = input.modelSettings.confirmedLateBlightNearby;
    }
    if (Object.keys(ms).length > 0) {
      modelSettings = ms;
    }
  }

  let riskFactors: DiseaseForecastRiskFactors | undefined;
  if (input.riskFactors && typeof input.riskFactors === 'object') {
    const rf: DiseaseForecastRiskFactors = {};
    if (typeof input.riskFactors.damagedTissuesPresent === 'boolean') {
      rf.damagedTissuesPresent = input.riskFactors.damagedTissuesPresent;
    }
    if (
      typeof input.riskFactors.overheadIrrigationOverride === 'boolean' ||
      input.riskFactors.overheadIrrigationOverride === null
    ) {
      rf.overheadIrrigationOverride = input.riskFactors.overheadIrrigationOverride;
    }
    if (
      input.riskFactors.treatmentAnswer === 'none' ||
      input.riskFactors.treatmentAnswer === 'treated' ||
      input.riskFactors.treatmentAnswer === 'unknown'
    ) {
      rf.treatmentAnswer = input.riskFactors.treatmentAnswer;
    }
    if (Object.keys(rf).length > 0) {
      riskFactors = rf;
    }
  }

  let lastForecastSummary: SavedFieldForecastSummary | undefined;
  if (input.lastForecastSummary && typeof input.lastForecastSummary === 'object') {
    const s = input.lastForecastSummary;
    const validLevel =
      s.overallRiskLevel === 'low' ||
      s.overallRiskLevel === 'moderate' ||
      s.overallRiskLevel === 'high' ||
      s.overallRiskLevel === 'unknown'
        ? s.overallRiskLevel
        : 'unknown';
    lastForecastSummary = {
      updatedAtIso: String(s.updatedAtIso || new Date().toISOString()).slice(0, 40),
      overallRiskLevel: validLevel,
      highRiskCount: Math.max(0, Math.min(50, Math.round(Number(s.highRiskCount) || 0))),
      moderateRiskCount: Math.max(0, Math.min(50, Math.round(Number(s.moderateRiskCount) || 0))),
      unknownRiskCount: Math.max(0, Math.min(50, Math.round(Number(s.unknownRiskCount) || 0))),
      treatmentsRecommendedCount: Math.max(
        0,
        Math.min(100, Math.round(Number(s.treatmentsRecommendedCount) || 0))
      ),
      nextSprayDate: s.nextSprayDate ? String(s.nextSprayDate).slice(0, 20) : null,
      periodStart: String(s.periodStart || '').slice(0, 10),
      periodEnd: String(s.periodEnd || '').slice(0, 10),
      ...(s.timezone ? { timezone: String(s.timezone).slice(0, 64) } : {}),
    };
  }

  return {
    configId: buildDiseaseForecastConfigId(fieldId, seasonId),
    fieldId,
    seasonId,
    selectedDiseases: dedupedDiseases,
    customDiseasesSelected: Boolean(input.customDiseasesSelected),
    forecastDays,
    modelSettings,
    riskFactors,
    lastForecastSummary,
  };
}

// ============================================================================
// Firestore Real-Time Subscriptions (Strictly Owner-Scoped & Bounded)
// ============================================================================

export function subscribeSharedFarms(
  uid: string,
  onData: (farms: SharedFarmProfile[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const q = query(
    collection(db, FARM_PROFILES_COLLECTION),
    where('ownerId', '==', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: SharedFarmProfile[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: String(d.ownerId || uid),
          farmName: String(d.farmName || ''),
          region: typeof d.region === 'string' && d.region.trim() ? d.region.trim() : undefined,
          totalAreaHa:
            typeof d.totalAreaHa === 'number' && Number.isFinite(d.totalAreaHa)
              ? d.totalAreaHa
              : undefined,
          defaultPlotType:
            d.defaultPlotType === 'home' || d.defaultPlotType === 'field'
              ? d.defaultPlotType
              : undefined,
          defaultAreaUnit:
            d.defaultAreaUnit === 'га' || d.defaultAreaUnit === 'соток'
              ? d.defaultAreaUnit
              : undefined,
          notes: typeof d.notes === 'string' ? d.notes : undefined,
          isDefault: Boolean(d.isDefault),
          createdAtMs: getTimestampMillis(d.createdAt),
          updatedAtMs: getTimestampMillis(d.updatedAt),
        };
      });
      items.sort((a, b) => {
        if (Boolean(a.isDefault) !== Boolean(b.isDefault)) return a.isDefault ? -1 : 1;
        return a.farmName.localeCompare(b.farmName, 'uk');
      });
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, FARM_PROFILES_COLLECTION);
    }
  );
}

export function subscribeSharedFields(
  uid: string,
  onData: (fields: SharedFieldPassport[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const q = query(collection(db, FIELDS_COLLECTION), where('ownerId', '==', uid), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: SharedFieldPassport[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const hasLat = typeof d.latitude === 'number' && Number.isFinite(d.latitude);
        const hasLon = typeof d.longitude === 'number' && Number.isFinite(d.longitude);
        const cultivationType: CultivationType =
          d.cultivationType === 'greenhouse' ? 'greenhouse' : 'open_field';
        return {
          id: docSnap.id,
          ownerId: String(d.ownerId || uid),
          farmId: String(d.farmId || ''),
          fieldName: String(d.fieldName || ''),
          areaHa: typeof d.areaHa === 'number' && Number.isFinite(d.areaHa) ? d.areaHa : 0,
          country: String(d.country || ''),
          region: typeof d.region === 'string' && d.region.trim() ? d.region.trim() : undefined,
          latitude: hasLat && hasLon ? d.latitude : undefined,
          longitude: hasLat && hasLon ? d.longitude : undefined,
          timezone:
            typeof d.timezone === 'string' && d.timezone.trim()
              ? d.timezone.trim()
              : detectDefaultTimezone(),
          cultivationType,
          soilType:
            typeof d.soilType === 'string' && d.soilType.trim() ? d.soilType.trim() : undefined,
          irrigationType:
            typeof d.irrigationType === 'string' && d.irrigationType.trim()
              ? d.irrigationType.trim()
              : undefined,
          createdAtMs: getTimestampMillis(d.createdAt),
          updatedAtMs: getTimestampMillis(d.updatedAt),
        };
      });
      items.sort((a, b) => a.fieldName.localeCompare(b.fieldName, 'uk'));
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, FIELDS_COLLECTION);
    }
  );
}

export function subscribeSharedSeasons(
  uid: string,
  onData: (seasons: SharedFieldSeason[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const q = query(
    collection(db, FIELD_SEASONS_COLLECTION),
    where('ownerId', '==', uid),
    limit(500)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: SharedFieldSeason[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          seasonId: docSnap.id,
          fieldId: String(d.fieldId || ''),
          ownerId: String(d.ownerId || uid),
          year: typeof d.year === 'number' && Number.isFinite(d.year) ? d.year : new Date().getFullYear(),
          cropType: String(d.cropType || ''),
          hybridName:
            typeof d.hybridName === 'string' && d.hybridName.trim()
              ? d.hybridName.trim()
              : undefined,
          plantingDate:
            typeof d.plantingDate === 'string' && ISO_DATE_REGEX.test(d.plantingDate.trim())
              ? d.plantingDate.trim()
              : undefined,
          harvestDate:
            typeof d.harvestDate === 'string' && ISO_DATE_REGEX.test(d.harvestDate.trim())
              ? d.harvestDate.trim()
              : undefined,
          cropStage:
            typeof d.cropStage === 'string' && d.cropStage.trim()
              ? d.cropStage.trim()
              : undefined,
          rowSpacingCm:
            typeof d.rowSpacingCm === 'number' && Number.isFinite(d.rowSpacingCm)
              ? d.rowSpacingCm
              : undefined,
          plantSpacingCm:
            typeof d.plantSpacingCm === 'number' && Number.isFinite(d.plantSpacingCm)
              ? d.plantSpacingCm
              : undefined,
          plantDensity:
            typeof d.plantDensity === 'number' && Number.isFinite(d.plantDensity)
              ? d.plantDensity
              : undefined,
          createdAtMs: getTimestampMillis(d.createdAt),
          updatedAtMs: getTimestampMillis(d.updatedAt),
        };
      });
      items.sort((a, b) => {
        if (b.year !== a.year) return b.year - a.year;
        return (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0);
      });
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, FIELD_SEASONS_COLLECTION);
    }
  );
}

export function subscribeDiseaseForecastConfigs(
  uid: string,
  onData: (configs: DiseaseForecastConfigDoc[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const q = query(
    collection(db, DISEASE_FORECAST_CONFIGS_COLLECTION),
    where('ownerId', '==', uid),
    limit(300)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: DiseaseForecastConfigDoc[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const diseases = Array.isArray(d.selectedDiseases)
          ? d.selectedDiseases.filter((x: unknown): x is ExtendedDiseaseKey =>
              typeof x === 'string' && VALID_DISEASE_SET.has(x)
            )
          : [];
        const forecastDays: 5 | 7 | 10 | 14 = VALID_FORECAST_DAYS.has(Number(d.forecastDays))
          ? (Number(d.forecastDays) as 5 | 7 | 10 | 14)
          : 7;
        return {
          configId: docSnap.id,
          ownerId: String(d.ownerId || uid),
          fieldId: String(d.fieldId || ''),
          seasonId: String(d.seasonId || ''),
          selectedDiseases: diseases,
          customDiseasesSelected: Boolean(d.customDiseasesSelected),
          forecastDays,
          modelSettings:
            d.modelSettings && typeof d.modelSettings === 'object'
              ? (d.modelSettings as DiseaseForecastModelSettings)
              : undefined,
          riskFactors:
            d.riskFactors && typeof d.riskFactors === 'object'
              ? (d.riskFactors as DiseaseForecastRiskFactors)
              : undefined,
          lastForecastSummary:
            d.lastForecastSummary && typeof d.lastForecastSummary === 'object'
              ? (d.lastForecastSummary as SavedFieldForecastSummary)
              : undefined,
          createdAtMs: getTimestampMillis(d.createdAt),
          updatedAtMs: getTimestampMillis(d.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, DISEASE_FORECAST_CONFIGS_COLLECTION);
    }
  );
}

function parseOperationalPlanDoc(
  id: string,
  d: Record<string, unknown>,
  fallbackUid: string
): CropProtectionOperationalPlan {
  return {
    id,
    ownerId: typeof d.ownerId === 'string' && d.ownerId ? d.ownerId : fallbackUid,
    farmId: typeof d.farmId === 'string' && d.farmId.trim() ? d.farmId.trim() : undefined,
    fieldId: typeof d.fieldId === 'string' && d.fieldId.trim() ? d.fieldId.trim() : undefined,
    seasonId: typeof d.seasonId === 'string' && d.seasonId.trim() ? d.seasonId.trim() : undefined,
    basePlanId: String(d.basePlanId || ''),
    basePlanSnapshot: Array.isArray(d.basePlanSnapshot)
      ? (d.basePlanSnapshot as CropProtectionOperationalPlan['basePlanSnapshot'])
      : [],
    operationalName:
      typeof d.operationalName === 'string' && d.operationalName.trim()
        ? d.operationalName.trim()
        : undefined,
    cropType: String(d.cropType || ''),
    plotType: d.plotType === 'home' ? 'home' : 'field',
    area: typeof d.area === 'number' && Number.isFinite(d.area) ? d.area : 0,
    areaUnit: d.areaUnit === 'соток' ? 'соток' : 'га',
    sowingDate: typeof d.sowingDate === 'string' ? d.sowingDate.trim() : undefined,
    harvestDateOverride:
      typeof d.harvestDateOverride === 'string' && ISO_DATE_REGEX.test(d.harvestDateOverride.trim())
        ? d.harvestDateOverride.trim()
        : undefined,
    fieldName: typeof d.fieldName === 'string' && d.fieldName.trim() ? d.fieldName.trim() : undefined,
    hybridName:
      typeof d.hybridName === 'string' && d.hybridName.trim() ? d.hybridName.trim() : undefined,
    plan: Array.isArray(d.plan) ? (d.plan as CropProtectionOperationalTreatment[]) : [],
    createdAtMs: getTimestampMillis(d.createdAt),
    updatedAtMs: getTimestampMillis(d.updatedAt),
  };
}

/**
 * Strictly READ-ONLY real-time subscription to Crop Protection `operational_plans`
 * owned by `uid`. Disease Forecaster NEVER writes, modifies, or deletes operational plans.
 */
export function subscribeOperationalPlans(
  uid: string,
  onData: (plans: CropProtectionOperationalPlan[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const q = query(
    collection(db, OPERATIONAL_PLANS_COLLECTION),
    where('ownerId', '==', uid),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) =>
        parseOperationalPlanDoc(docSnap.id, docSnap.data() as Record<string, unknown>, uid)
      );
      items.sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0));
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, OPERATIONAL_PLANS_COLLECTION);
    }
  );
}

/**
 * Strictly READ-ONLY one-time fetch of Crop Protection `operational_plans` owned by `uid`,
 * triggered by the user's explicit Sync button in the fungicide journal.
 */
export async function fetchOperationalPlansOnce(
  uid: string
): Promise<CropProtectionOperationalPlan[]> {
  const q = query(
    collection(db, OPERATIONAL_PLANS_COLLECTION),
    where('ownerId', '==', uid),
    limit(200)
  );
  try {
    const snapshot = await getDocs(q);
    const items = snapshot.docs.map((docSnap) =>
      parseOperationalPlanDoc(docSnap.id, docSnap.data() as Record<string, unknown>, uid)
    );
    items.sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, OPERATIONAL_PLANS_COLLECTION);
  }
}

// ============================================================================
// Firestore Mutations (Strictly Compliant with Shared Security Rules)
// ============================================================================

export async function saveDiseaseForecastConfig(
  uid: string,
  input: SaveDiseaseForecastConfigInput,
  existingConfig?: DiseaseForecastConfigDoc | null
): Promise<DiseaseForecastConfigDoc> {
  const clean = sanitizeDiseaseForecastConfigInput(input);
  const docPath = `${DISEASE_FORECAST_CONFIGS_COLLECTION}/${clean.configId}`;
  const ref = doc(db, DISEASE_FORECAST_CONFIGS_COLLECTION, clean.configId);

  try {
    if (existingConfig) {
      const updatePayload: Record<string, unknown> = {
        selectedDiseases: clean.selectedDiseases,
        customDiseasesSelected: clean.customDiseasesSelected,
        forecastDays: clean.forecastDays,
        updatedAt: serverTimestamp(),
      };
      if (clean.modelSettings) updatePayload.modelSettings = clean.modelSettings;
      if (clean.riskFactors) updatePayload.riskFactors = clean.riskFactors;
      if (clean.lastForecastSummary) updatePayload.lastForecastSummary = clean.lastForecastSummary;
      await updateDoc(ref, updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        configId: clean.configId,
        ownerId: uid,
        fieldId: clean.fieldId,
        seasonId: clean.seasonId,
        selectedDiseases: clean.selectedDiseases,
        customDiseasesSelected: clean.customDiseasesSelected,
        forecastDays: clean.forecastDays,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (clean.modelSettings) createPayload.modelSettings = clean.modelSettings;
      if (clean.riskFactors) createPayload.riskFactors = clean.riskFactors;
      if (clean.lastForecastSummary) createPayload.lastForecastSummary = clean.lastForecastSummary;
      await setDoc(ref, createPayload);
    }

    const now = Date.now();
    return {
      configId: clean.configId,
      ownerId: uid,
      fieldId: clean.fieldId,
      seasonId: clean.seasonId,
      selectedDiseases: clean.selectedDiseases,
      customDiseasesSelected: clean.customDiseasesSelected,
      forecastDays: clean.forecastDays,
      modelSettings: clean.modelSettings ?? existingConfig?.modelSettings,
      riskFactors: clean.riskFactors ?? existingConfig?.riskFactors,
      lastForecastSummary: clean.lastForecastSummary ?? existingConfig?.lastForecastSummary,
      createdAtMs: existingConfig?.createdAtMs ?? now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      existingConfig ? OperationType.UPDATE : OperationType.CREATE,
      docPath
    );
  }
}

/**
 * Updates ONLY latitude, longitude, and updatedAt on a shared `fields/{fieldId}` passport
 * so all Harvest Consulting modules automatically inherit the saved coordinates.
 */
export async function updateSharedFieldCoordinates(
  fieldId: string,
  latitude: number,
  longitude: number
): Promise<void> {
  if (!isValidEntityId(fieldId)) {
    throw new Error('Invalid fieldId.');
  }
  const lat = Math.round(Number(latitude) * 1_000_000) / 1_000_000;
  const lon = Math.round(Number(longitude) * 1_000_000) / 1_000_000;
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new Error('Coordinates out of valid geographic bounds.');
  }
  const docPath = `${FIELDS_COLLECTION}/${fieldId}`;
  try {
    await updateDoc(doc(db, FIELDS_COLLECTION, fieldId), {
      latitude: lat,
      longitude: lon,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

/**
 * Optionally updates missing season details (`plantingDate`, `cropStage`) on `field_seasons/{seasonId}`.
 */
export async function updateSharedSeasonMissingDetails(
  seasonId: string,
  patch: { plantingDate?: string; cropStage?: string }
): Promise<void> {
  if (!isValidEntityId(seasonId)) {
    throw new Error('Invalid seasonId.');
  }
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.plantingDate && ISO_DATE_REGEX.test(patch.plantingDate.trim())) {
    updatePayload.plantingDate = patch.plantingDate.trim();
  }
  if (patch.cropStage && patch.cropStage.trim().length > 0) {
    updatePayload.cropStage = patch.cropStage.trim().slice(0, 100);
  }
  if (Object.keys(updatePayload).length <= 1) return;

  const docPath = `${FIELD_SEASONS_COLLECTION}/${seasonId}`;
  try {
    await updateDoc(doc(db, FIELD_SEASONS_COLLECTION, seasonId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

function cropStageToCropProtectionLabel(stage?: CropGrowthStage): string | undefined {
  if (stage === 'vegetative') return 'Вегетативний ріст';
  if (stage === 'flowering') return 'Бутонізація / цвітіння';
  if (stage === 'fruiting') return 'Плодоутворення / налив';
  return undefined;
}

/**
 * Explicit user-triggered migration: imports a local `SavedFieldProfile` into the shared
 * Harvest Consulting database (`fields`, `field_seasons`, `disease_forecast_configs`).
 *
 * NEVER removes the local record automatically — returns confirmed IDs so caller can
 * confirm with the user before deleting from `localStorage`.
 */
export async function importLocalFieldToSharedDb(
  uid: string,
  params: {
    localProfile: SavedFieldProfile;
    farmId: string;
    areaHa: number;
    country: string;
    region?: string;
    seasonYear: number;
  }
): Promise<{ fieldId: string; seasonId: string; configId: string }> {
  const { localProfile, farmId, areaHa, country, region, seasonYear } = params;
  if (!isValidEntityId(farmId)) {
    throw new Error('Valid farmId is required to import a field.');
  }
  const cleanArea = Math.round(Number(areaHa) * 1000) / 1000;
  if (!Number.isFinite(cleanArea) || cleanArea <= 0 || cleanArea > 1_000_000) {
    throw new Error('Area (ha) must be greater than 0.');
  }
  const cleanCountry = (country.trim() || 'Україна').slice(0, 80);
  const cleanName = (localProfile.name.trim() || 'Поле').slice(0, 120);
  const year = Math.min(2100, Math.max(2000, Math.round(seasonYear)));

  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const fieldId = `field_${suffix}`;
  const seasonId = `season_${suffix}`;

  const fieldPayload: Record<string, unknown> = {
    id: fieldId,
    ownerId: uid,
    farmId,
    fieldName: cleanName,
    areaHa: cleanArea,
    country: cleanCountry,
    timezone: localProfile.lastForecastSummary?.timezone || detectDefaultTimezone(),
    cultivationType: localProfile.cultivationType === 'greenhouse' ? 'greenhouse' : 'open_field',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (region && region.trim()) {
    fieldPayload.region = region.trim().slice(0, 100);
  }
  if (hasValidCoordinates({ latitude: localProfile.lat, longitude: localProfile.lon })) {
    fieldPayload.latitude = Math.round(localProfile.lat! * 1_000_000) / 1_000_000;
    fieldPayload.longitude = Math.round(localProfile.lon! * 1_000_000) / 1_000_000;
  }
  if (localProfile.overheadIrrigation) {
    fieldPayload.irrigationType = 'Дощування';
  }

  const fieldPath = `${FIELDS_COLLECTION}/${fieldId}`;
  try {
    await setDoc(doc(db, FIELDS_COLLECTION, fieldId), fieldPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, fieldPath);
  }

  const seasonPayload: Record<string, unknown> = {
    seasonId,
    fieldId,
    ownerId: uid,
    year,
    cropType: 'Томат',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (localProfile.hybrid && localProfile.hybrid.trim()) {
    seasonPayload.hybridName = localProfile.hybrid.trim().slice(0, 120);
  }
  if (localProfile.plantingDate && ISO_DATE_REGEX.test(localProfile.plantingDate.trim())) {
    seasonPayload.plantingDate = localProfile.plantingDate.trim();
  }
  const stageLabel = cropStageToCropProtectionLabel(localProfile.cropStage);
  if (stageLabel) {
    seasonPayload.cropStage = stageLabel;
  }

  const seasonPath = `${FIELD_SEASONS_COLLECTION}/${seasonId}`;
  try {
    await setDoc(doc(db, FIELD_SEASONS_COLLECTION, seasonId), seasonPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, seasonPath);
  }

  const configDoc = await saveDiseaseForecastConfig(uid, {
    fieldId,
    seasonId,
    selectedDiseases:
      localProfile.selectedDiseases && localProfile.selectedDiseases.length > 0
        ? localProfile.selectedDiseases
        : getRecommendedDiseasesForCultivation(localProfile.cultivationType),
    customDiseasesSelected: Boolean(localProfile.customDiseasesSelected),
    forecastDays: localProfile.forecastDays || 7,
    riskFactors: {
      damagedTissuesPresent: Boolean(localProfile.damagedTissuesPresent),
      treatmentAnswer: localProfile.treatmentAnswer,
    },
    lastForecastSummary: localProfile.lastForecastSummary,
  });

  return {
    fieldId,
    seasonId,
    configId: configDoc.configId,
  };
}

/**
 * Explicit user-triggered linking of a local `SavedFieldProfile` to an EXISTING shared
 * FieldPassport + Tomato FieldSeason. Never auto-matches fields by name!
 */
export async function linkLocalFieldToExistingShared(
  uid: string,
  params: {
    localProfile: SavedFieldProfile;
    targetField: SharedFieldPassport;
    targetSeason: SharedFieldSeason;
    existingConfig?: DiseaseForecastConfigDoc | null;
    copyMissingCoordinates?: boolean;
  }
): Promise<{ fieldId: string; seasonId: string; configId: string }> {
  const { localProfile, targetField, targetSeason, existingConfig, copyMissingCoordinates } = params;

  if (!isTomatoCropType(targetSeason.cropType)) {
    throw new Error('Forecast settings can only be linked to a tomato season.');
  }

  if (
    copyMissingCoordinates &&
    !hasValidCoordinates(targetField) &&
    hasValidCoordinates({ latitude: localProfile.lat, longitude: localProfile.lon })
  ) {
    await updateSharedFieldCoordinates(targetField.id, localProfile.lat!, localProfile.lon!);
  }

  const savedConfig = await saveDiseaseForecastConfig(
    uid,
    {
      fieldId: targetField.id,
      seasonId: targetSeason.seasonId,
      selectedDiseases:
        localProfile.selectedDiseases && localProfile.selectedDiseases.length > 0
          ? localProfile.selectedDiseases
          : getRecommendedDiseasesForCultivation(targetField.cultivationType),
      customDiseasesSelected: Boolean(localProfile.customDiseasesSelected),
      forecastDays: localProfile.forecastDays || 7,
      riskFactors: {
        damagedTissuesPresent: Boolean(localProfile.damagedTissuesPresent),
        treatmentAnswer: localProfile.treatmentAnswer,
      },
      lastForecastSummary: localProfile.lastForecastSummary,
    },
    existingConfig
  );

  return {
    fieldId: targetField.id,
    seasonId: targetSeason.seasonId,
    configId: savedConfig.configId,
  };
}
