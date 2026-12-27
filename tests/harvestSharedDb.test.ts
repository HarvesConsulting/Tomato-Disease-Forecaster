import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  autoFillForecastContextFromShared,
  buildDiseaseForecastConfigId,
  clearUserScopedSharedCache,
  hasValidCoordinates,
  inferOverheadIrrigationFromType,
  isTomatoCropType,
  loadUserScopedSharedSelection,
  mapSharedCropStageToGrowthStage,
  parseCoordinatePair,
  sanitizeDiseaseForecastConfigInput,
  saveUserScopedSharedSelection,
} from '../services/harvestSharedDbService';
import { sharedDbTranslations } from '../i18nSharedDb';
import type { SharedFieldPassport, SharedFieldSeason } from '../types';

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

describe('Harvest Consulting Shared DB Integration (Stage 2)', () => {
  it('enforces tomato-only crop guard across Crop Protection values and multilingual variants', () => {
    expect(isTomatoCropType('Томат')).toBe(true);
    expect(isTomatoCropType('Томати відкритого ґрунту')).toBe(true);
    expect(isTomatoCropType('Tomato')).toBe(true);
    expect(isTomatoCropType('Помідори')).toBe(true);
    expect(isTomatoCropType('Tomate')).toBe(true);
    expect(isTomatoCropType('Solanum lycopersicum')).toBe(true);

    expect(isTomatoCropType('Перець')).toBe(false);
    expect(isTomatoCropType('Капуста')).toBe(false);
    expect(isTomatoCropType('Картопля')).toBe(false);
    expect(isTomatoCropType('Цибуля')).toBe(false);
    expect(isTomatoCropType('Огірок')).toBe(false);
    expect(isTomatoCropType('')).toBe(false);
    expect(isTomatoCropType(null)).toBe(false);
    expect(isTomatoCropType(undefined)).toBe(false);
  });

  it('maps Crop Protection crop stages honestly and NEVER fabricates unknown or missing stages', () => {
    expect(mapSharedCropStageToGrowthStage('Вегетативний ріст')).toBe('vegetative');
    expect(mapSharedCropStageToGrowthStage('Висадка розсади / приживлення')).toBe('vegetative');
    expect(mapSharedCropStageToGrowthStage('Бутонізація / цвітіння')).toBe('flowering');
    expect(mapSharedCropStageToGrowthStage('Плодоутворення / налив')).toBe('fruiting');
    expect(mapSharedCropStageToGrowthStage('Дозрівання / збір урожаю')).toBe('fruiting');

    expect(mapSharedCropStageToGrowthStage('')).toBeNull();
    expect(mapSharedCropStageToGrowthStage(undefined)).toBeNull();
    expect(mapSharedCropStageToGrowthStage('Невідома стадія XYZ')).toBeNull();
  });

  it('infers overhead irrigation from FieldPassport irrigationType without guessing silently', () => {
    expect(inferOverheadIrrigationFromType('Дощування')).toBe(true);
    expect(inferOverheadIrrigationFromType('Sprinkler overhead')).toBe(true);
    expect(inferOverheadIrrigationFromType('Краплинне зрошення')).toBe(false);
    expect(inferOverheadIrrigationFromType('Богарне (без поливу)')).toBe(false);
    expect(inferOverheadIrrigationFromType('')).toBeNull();
    expect(inferOverheadIrrigationFromType(undefined)).toBeNull();
  });

  it('validates manual coordinate pairs strictly (accepts comma/dot, rejects partial or out-of-bounds)', () => {
    expect(parseCoordinatePair('48.464717', '35.046183')).toEqual({
      valid: true,
      empty: false,
      lat: 48.464717,
      lon: 35.046183,
    });
    expect(parseCoordinatePair('49,1234', '31,5678')).toEqual({
      valid: true,
      empty: false,
      lat: 49.1234,
      lon: 31.5678,
    });
    expect(parseCoordinatePair('', '')).toEqual({
      valid: false,
      empty: true,
      lat: null,
      lon: null,
    });
    expect(parseCoordinatePair('48.5', '')).toEqual({
      valid: false,
      empty: false,
      lat: null,
      lon: null,
    });
    expect(parseCoordinatePair('95.0', '35.0').valid).toBe(false);
    expect(parseCoordinatePair('48.5', '181.0').valid).toBe(false);
    expect(hasValidCoordinates({ latitude: 48.5, longitude: 35.0 })).toBe(true);
    expect(hasValidCoordinates({ latitude: undefined, longitude: undefined })).toBe(false);
  });

  it('auto-fills forecast context preserving original fieldId/seasonId and NEVER fabricates missing coordinates, plantingDate, or cropStage', () => {
    const fieldWithoutCoords: SharedFieldPassport = {
      id: 'field_orig_123',
      ownerId: 'user_abc',
      farmId: 'farm_1',
      fieldName: 'Поле №3 (Південь)',
      areaHa: 12.5,
      country: 'Україна',
      timezone: 'Europe/Kyiv',
      cultivationType: 'open_field',
      irrigationType: 'Дощування',
    };

    const tomatoSeasonMissingDetails: SharedFieldSeason = {
      seasonId: 'season_orig_456',
      fieldId: 'field_orig_123',
      ownerId: 'user_abc',
      year: 2026,
      cropType: 'Томат',
      hybridName: 'Бобкат F1',
    };

    const ctx = autoFillForecastContextFromShared(fieldWithoutCoords, tomatoSeasonMissingDetails);
    expect(ctx.fieldId).toBe('field_orig_123');
    expect(ctx.seasonId).toBe('season_orig_456');
    expect(ctx.isTomatoSeason).toBe(true);
    expect(ctx.lat).toBeNull();
    expect(ctx.lon).toBeNull();
    expect(ctx.plantingDate).toBeNull();
    expect(ctx.mappedCropStage).toBeNull();
    expect(ctx.inferredOverheadIrrigation).toBe(true);
    expect(ctx.missingRequired).toContain('coordinates');
    expect(ctx.missingRequired).not.toContain('tomato_season');
    expect(ctx.missingRecommended).toEqual(expect.arrayContaining(['plantingDate', 'cropStage']));

    const pepperSeason: SharedFieldSeason = {
      seasonId: 'season_pepper_789',
      fieldId: 'field_orig_123',
      ownerId: 'user_abc',
      year: 2026,
      cropType: 'Перець',
    };
    const nonTomatoCtx = autoFillForecastContextFromShared(
      { ...fieldWithoutCoords, latitude: 48.5, longitude: 35.0 },
      pepperSeason
    );
    expect(nonTomatoCtx.isTomatoSeason).toBe(false);
    expect(nonTomatoCtx.missingRequired).toContain('tomato_season');
    expect(nonTomatoCtx.missingRequired).not.toContain('coordinates');
  });

  it('builds valid deterministic DiseaseForecastConfig IDs <= 128 chars and sanitizes settings without duplicating field passport fields', () => {
    const shortId = buildDiseaseForecastConfigId('field_1', 'season_2026');
    expect(shortId).toBe('tdf_field_1__season_2026');
    expect(/^[a-zA-Z0-9_\-]{1,128}$/.test(shortId)).toBe(true);

    const longId = buildDiseaseForecastConfigId('f'.repeat(80), 's'.repeat(80));
    expect(longId.length).toBeLessThanOrEqual(128);
    expect(/^[a-zA-Z0-9_\-]{1,128}$/.test(longId)).toBe(true);

    const clean = sanitizeDiseaseForecastConfigInput({
      fieldId: 'field_1',
      seasonId: 'season_2026',
      selectedDiseases: ['Phytophthora infestans', 'Alternaria solani'],
      customDiseasesSelected: true,
      forecastDays: 10,
      modelSettings: {
        leafWetnessMethod: 'dpd_rain',
        rhThreshold: 90,
        tomcastFirstThreshold: 35,
        bacterialSpotThreshold: 0.15,
      },
      riskFactors: {
        damagedTissuesPresent: true,
        overheadIrrigationOverride: null,
        treatmentAnswer: 'treated',
      },
    });

    expect(clean.configId).toBe('tdf_field_1__season_2026');
    expect(clean.forecastDays).toBe(10);
    expect(clean.selectedDiseases).toEqual(['Phytophthora infestans', 'Alternaria solani']);
    expect('fieldName' in clean).toBe(false);
    expect('latitude' in clean).toBe(false);
    expect('plantingDate' in clean).toBe(false);
  });

  it('strictly isolates user-scoped shared selection cache across account switches and sign-out', () => {
    const storage = createMemoryStorage();
    saveUserScopedSharedSelection(
      { uid: 'user_A', farmId: 'farm_A', fieldId: 'field_A', seasonId: 'season_A' },
      storage
    );
    expect(loadUserScopedSharedSelection('user_A', storage)).toEqual({
      uid: 'user_A',
      farmId: 'farm_A',
      fieldId: 'field_A',
      seasonId: 'season_A',
    });

    // Switching to user_B MUST immediately clear user_A's cached selection and return null
    expect(loadUserScopedSharedSelection('user_B', storage)).toBeNull();
    expect(loadUserScopedSharedSelection('user_A', storage)).toBeNull();

    saveUserScopedSharedSelection(
      { uid: 'user_B', farmId: 'farm_B', fieldId: 'field_B', seasonId: 'season_B' },
      storage
    );
    clearUserScopedSharedCache(storage);
    expect(loadUserScopedSharedSelection('user_B', storage)).toBeNull();
  });

  it('maintains 100% translation key parity across all 8 languages in sharedDbTranslations', () => {
    const baseKeys = Object.keys(sharedDbTranslations.uk).sort();
    expect(baseKeys.length).toBeGreaterThan(60);
    for (const lang of ['en', 'es', 'pt', 'fr', 'kk', 'az', 'sw'] as const) {
      const langKeys = Object.keys(sharedDbTranslations[lang]).sort();
      expect(langKeys).toEqual(baseKeys);
    }
  });

  it('preserves all Crop Protection collections and enforces hardened owner-scoped rules in firestore.rules', () => {
    const rulesText = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
    // Default deny + strict verified auth
    expect(rulesText).toContain('allow read, write: if false;');
    expect(rulesText).toContain('request.auth.token.email_verified == true');

    // Preserved Crop Protection shared collections
    for (const coll of [
      'match /users/{userId}',
      'match /farm_profiles/{farmId}',
      'match /fields/{fieldId}',
      'match /field_seasons/{seasonId}',
      'match /protection_plans/{planId}',
      'match /compatibility_rules/{ruleId}',
      'match /product_formulations/{mappingId}',
      'match /product_rotation_limits/{limitId}',
      'match /protection_templates/{templateId}',
      'match /product_prices/{priceId}',
      'match /custom_products/{productId}',
      'match /product_stock/{stockId}',
      'match /operational_plans/{operationalPlanId}',
      'match /procurement_requests/{requestId}',
      'match /community_messages/{messageId}',
      'match /crop_reference_entries/{entryId}',
      'match /disease_forecast_configs/{configId}',
    ]) {
      expect(rulesText).toContain(coll);
    }

    // Hardened invariants on disease_forecast_configs
    expect(rulesText).toContain('ownsField(incoming().fieldId)');
    expect(rulesText).toContain('ownsFieldSeason(incoming().seasonId)');
    expect(rulesText).toContain(
      'get(/databases/$(database)/documents/field_seasons/$(incoming().seasonId)).data.fieldId == incoming().fieldId'
    );
    expect(rulesText).toContain('incoming().createdAt == existing().createdAt');
    expect(rulesText).toContain('incoming().updatedAt == request.time');
  });

  it('points firebase-applet-config.json to the exact shared Harvest Consulting Firebase project and named Firestore DB', () => {
    const rawConfig = readFileSync(resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(rawConfig);
    expect(parsed.projectId).toBe('harvest-management-513017');
    expect(parsed.firestoreDatabaseId).toBe('ai-studio-6083b7ac-dc85-45f7-99e3-185de9cc83f5');
  });
});
