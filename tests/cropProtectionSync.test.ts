import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  adaptCropProtectionOperationalPlansForFieldSeason,
  buildStableCropProtectionEntryId,
  buildTankMixGroupId,
  detectManualImportDuplicates,
  doesOperationalPlanMatchFieldSeason,
  filterJournalForFieldAndSeason,
  mergeSyncedCropProtectionEntries,
  resolveCropProtectionScheduledDate,
} from '../services/cropProtectionTreatmentAdapter';
import {
  harvestFungicideCatalogProvider,
  lookupHarvestFungicideCatalog,
} from '../services/harvestFungicideCatalog';
import { evaluateFungicideProtection } from '../services/fungicideProtectionEngine';
import { cropProtectionSyncTranslations } from '../i18nCropProtectionSync';
import { buildDailyAggregates } from '../services/weatherQuality';
import { fieldLocalToLegacyDate, utcSecondsToFieldLocal } from '../services/timezoneUtils';
import type {
  CropProtectionOperationalPlan,
  FungicideApplicationEntry,
  HourlyData,
  SharedFieldPassport,
  SharedFieldSeason,
} from '../types';

function makeField(overrides?: Partial<SharedFieldPassport>): SharedFieldPassport {
  return {
    id: 'field-tomato-1',
    ownerId: 'user-owner-1',
    farmId: 'farm-1',
    fieldName: 'Поле №1 Південне',
    areaHa: 12.5,
    country: 'Україна',
    region: 'Херсонська',
    latitude: 46.6354,
    longitude: 32.6169,
    timezone: 'Europe/Kyiv',
    cultivationType: 'open_field',
    irrigationType: 'drip',
    createdAtMs: Date.parse('2026-04-01T08:00:00Z'),
    updatedAtMs: Date.parse('2026-04-01T08:00:00Z'),
    ...overrides,
  };
}

function makeSeason(overrides?: Partial<SharedFieldSeason>): SharedFieldSeason {
  return {
    seasonId: 'season-2026-1',
    fieldId: 'field-tomato-1',
    ownerId: 'user-owner-1',
    year: 2026,
    cropType: 'Томат',
    hybridName: 'Бобкат F1',
    plantingDate: '2026-05-01',
    harvestDate: '2026-08-25',
    cropStage: 'Вегетативний ріст',
    ...overrides,
  };
}

function makeOperationalPlan(
  overrides?: Partial<CropProtectionOperationalPlan>
): CropProtectionOperationalPlan {
  return {
    id: 'op-plan-1',
    ownerId: 'user-owner-1',
    farmId: 'farm-1',
    fieldId: 'field-tomato-1',
    seasonId: 'season-2026-1',
    basePlanId: 'base-plan-1',
    cropType: 'Томат',
    plotType: 'field',
    area: 12.5,
    areaUnit: 'га',
    sowingDate: '2026-05-01',
    fieldName: 'Поле №1 Південне',
    hybridName: 'Бобкат F1',
    plan: [],
    ...overrides,
  };
}

function makeDryHourlyWindow(startDate: string, numDays: number): HourlyData[] {
  const [y, m, d] = startDate.split('-').map(Number);
  const startEpoch = Date.UTC(y, m - 1, d) / 1000;
  const out: HourlyData[] = [];
  for (let dayIdx = 0; dayIdx < numDays; dayIdx++) {
    for (let h = 0; h < 24; h++) {
      const ts = startEpoch + dayIdx * 86400 + h * 3600;
      const parts = utcSecondsToFieldLocal(ts, 'UTC');
      out.push({
        timestampUtc: ts,
        timestampUtcIso: new Date(ts * 1000).toISOString(),
        localDate: parts.localDate,
        localHour: parts.localHour,
        localMinute: parts.localMinute,
        localTimeLabel: parts.localTimeLabel,
        date: fieldLocalToLegacyDate(parts.localDate, parts.localHour, parts.localMinute),
        hour: parts.localHour,
        temperature: 22,
        humidity: 70,
        dewPoint: 16,
        precipitation: 0,
        rain: 0,
        windspeed: 4,
        windSpeed: 4,
        windGusts: 7,
        shortwaveRadiation: 200,
        vapourPressureDeficit: 0.8,
        source: 'forecast',
        quality: 'ok',
        dataQuality: 'ok',
        qualityIssues: [],
        leafWetnessState: 'dry',
        leafWetnessReason: 'dry',
        wetnessMethod: 'rh90',
        dewPointDepression: 6,
        consecutiveWetHours: 0,
        wetPeriodId: null,
        measurementSource: 'estimated_weather_model',
      });
    }
  }
  return out;
}

describe('Crop Protection Operational Plans Read-Only Sync (Stage 3)', () => {
  it('1. imports an executed fungicide treatment with verified catalog parameters and strict actualDate', () => {
    const field = makeField();
    const season = makeSeason();
    const plan = makeOperationalPlan({
      plan: [
        {
          treatmentNumber: 1,
          operationalId: 'tr-op-1',
          interval: 10,
          status: 'executed',
          actualDate: '2026-06-05',
          products: [
            {
              productName: 'Ревус Топ',
              activeIngredient: 'Мандіпропамід + Дифеноконазол',
              type: 'fungicide',
              rateField: '0.6 л/га',
              controls: { phytophthora: true, rots: true },
            },
          ],
        },
      ],
    });

    const result = adaptCropProtectionOperationalPlansForFieldSeason({
      plans: [plan],
      ownerId: 'user-owner-1',
      field,
      season,
      syncedAtIso: '2026-06-06T09:00:00Z',
    });

    expect(result.matchedPlanIds).toEqual(['op-plan-1']);
    expect(result.executedEntries).toHaveLength(1);
    expect(result.plannedEntries).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);

    const entry = result.executedEntries[0];
    expect(entry.entrySource).toBe('crop_protection');
    expect(entry.status).toBe('executed');
    expect(entry.applicationDate).toBe('2026-06-05');
    expect(entry.fieldId).toBe(field.id);
    expect(entry.seasonId).toBe(season.seasonId);
    expect(entry.farmId).toBe(field.farmId);
    expect(entry.sourceOperationalPlanId).toBe('op-plan-1');
    expect(entry.sourceOperationalId).toBe('tr-op-1');
    expect(entry.sourceOperationalStatus).toBe('executed');
    expect(entry.applicationRate).toBe('0.6 л/га');
    expect(entry.targetDiseases).toContain('Phytophthora infestans');
    expect(entry.targetDiseases).toContain('Alternaria solani');
    expect(entry.fracGroups).toContain('40');
    expect(entry.fracGroups).toContain('3');
    expect(entry.expectedProtectionDays).toBe(10);
    expect(entry.rainfastnessHours).toBe(1);
    expect(entry.minRetreatmentIntervalDays).toBe(7);
    expect(entry.preHarvestIntervalDays).toBe(14);
    expect(entry.parameterSource).toBe('harvest_consulting_catalog');
  });

  it('2. handles executed_modified using actualProducts instead of planned products and warns on missing/contradictory actual data', () => {
    const field = makeField();
    const season = makeSeason();
    const plan = makeOperationalPlan({
      plan: [
        // Case A: executed_modified with actualProducts replacing planned products
        {
          treatmentNumber: 1,
          operationalId: 'tr-mod-1',
          interval: 7,
          status: 'executed_modified',
          actualDate: '2026-06-08',
          products: [
            {
              productName: 'Ридоміл Голд',
              activeIngredient: 'Металаксил-М + Манкоцеб',
              type: 'fungicide',
              rateField: '2.5 кг/га',
            },
          ],
          actualProducts: [
            {
              productName: 'Інфініто',
              activeIngredient: 'Флуопіколід + Пропамокарб гідрохлорид',
              type: 'fungicide',
              rateField: '1.6 л/га',
            },
          ],
        },
        // Case B: executed without actualDate -> MUST skip & warn, NEVER substitute planned date
        {
          treatmentNumber: 2,
          operationalId: 'tr-missing-date',
          interval: 10,
          scheduledDateOverride: '2026-06-15',
          status: 'executed',
          products: [
            {
              productName: 'Квадріс',
              activeIngredient: 'Азоксистробін',
              type: 'fungicide',
              rateField: '0.6 л/га',
            },
          ],
        },
        // Case C: executed_modified with explicitly empty actualProducts array -> contradictory, skip & warn
        {
          treatmentNumber: 3,
          operationalId: 'tr-empty-actual-products',
          interval: 7,
          status: 'executed_modified',
          actualDate: '2026-06-18',
          products: [
            {
              productName: 'Ревус Топ',
              type: 'fungicide',
            },
          ],
          actualProducts: [],
        },
      ],
    });

    const result = adaptCropProtectionOperationalPlansForFieldSeason({
      plans: [plan],
      ownerId: 'user-owner-1',
      field,
      season,
      syncedAtIso: '2026-06-19T08:00:00Z',
    });

    // Only Case A produces an executed entry, using actualProducts ("Інфініто"), NOT planned ("Ридоміл Голд")
    expect(result.executedEntries).toHaveLength(1);
    expect(result.executedEntries[0].productName).toBe('Інфініто');
    expect(result.executedEntries[0].applicationDate).toBe('2026-06-08');
    expect(result.executedEntries[0].applicationRate).toBe('1.6 л/га');
    expect(result.executedEntries[0].sourceOperationalStatus).toBe('executed_modified');

    // Verify explicit warnings emitted for Case B and Case C
    expect(result.warnings.some((w) => w.code === 'missing_actual_date')).toBe(true);
    expect(result.warnings.some((w) => w.code === 'executed_modified_empty_actual_products')).toBe(
      true
    );
  });

  it('3. strictly ignores cancelled treatments even when marked executed', () => {
    const field = makeField();
    const season = makeSeason();
    const plan = makeOperationalPlan({
      plan: [
        {
          treatmentNumber: 1,
          operationalId: 'tr-cancelled-1',
          interval: 7,
          status: 'executed',
          actualDate: '2026-06-04',
          isCancelled: true,
          products: [{ productName: 'Ревус Топ', type: 'fungicide', rateField: '0.6 л/га' }],
        },
        {
          treatmentNumber: 2,
          operationalId: 'tr-cancelled-2',
          interval: 7,
          status: 'planned',
          scheduledDateOverride: '2026-06-20',
          isCancelled: true,
          products: [{ productName: 'Квадріс', type: 'fungicide', rateField: '0.6 л/га' }],
        },
      ],
    });

    const result = adaptCropProtectionOperationalPlansForFieldSeason({
      plans: [plan],
      ownerId: 'user-owner-1',
      field,
      season,
    });

    expect(result.executedEntries).toHaveLength(0);
    expect(result.plannedEntries).toHaveLength(0);
    expect(result.cancelledCount).toBe(2);
  });

  it('4. separates planned / planned_modified treatments from actual protection and proves they never reduce current disease protection risk', () => {
    const field = makeField();
    const season = makeSeason();
    const plan = makeOperationalPlan({
      sowingDate: '2026-06-01',
      plan: [
        {
          treatmentNumber: 1,
          operationalId: 'tr-planned-1',
          interval: 10,
          status: 'planned',
          products: [{ productName: 'Ревус Топ', type: 'fungicide', rateField: '0.6 л/га' }],
        },
        {
          treatmentNumber: 2,
          operationalId: 'tr-planned-mod-2',
          interval: 7,
          scheduledDateOverride: '2026-06-20',
          status: 'planned_modified',
          products: [{ productName: 'Скор', type: 'fungicide', rateField: '0.5 л/га' }],
        },
      ],
    });

    expect(resolveCropProtectionScheduledDate(plan, 0)).toBe('2026-06-11');
    expect(resolveCropProtectionScheduledDate(plan, 1)).toBe('2026-06-20');

    const result = adaptCropProtectionOperationalPlansForFieldSeason({
      plans: [plan],
      ownerId: 'user-owner-1',
      field,
      season,
    });

    expect(result.executedEntries).toHaveLength(0);
    expect(result.plannedEntries).toHaveLength(2);
    expect(result.plannedEntries.every((e) => e.status === 'planned')).toBe(true);
    // Planned entries are sorted desc by date
    expect(result.plannedEntries.map((e) => e.applicationDate).sort()).toEqual([
      '2026-06-11',
      '2026-06-20',
    ]);

    // Verify in unmodified fungicideProtectionEngine that planned treatments NEVER count as active protection
    const hourly = makeDryHourlyWindow('2026-06-10', 12);
    const { daily } = buildDailyAggregates(hourly, { fieldTimeZone: 'UTC' });
    const summary = evaluateFungicideProtection({
      selectedDiseases: ['Phytophthora infestans', 'Alternaria solani'],
      journal: [...result.executedEntries, ...result.plannedEntries],
      fieldId: field.id,
      hourly,
      daily,
      requestedStartDate: '2026-06-10',
      requestedEndDate: '2026-06-21',
      fieldToday: '2026-06-10',
      mode: 'forecast',
      diseaseRiskLevels: {
        'Phytophthora infestans': 'high',
        'Alternaria solani': 'high',
      },
    });

    expect(summary.byDisease['Phytophthora infestans']?.basicStatus).toBe('no_application');
    expect(summary.byDisease['Phytophthora infestans']?.lastExecutedApplication).toBeNull();
    expect(summary.byDisease['Phytophthora infestans']?.nextPlannedApplication?.applicationDate).toBe(
      '2026-06-11'
    );
    expect(summary.byDisease['Phytophthora infestans']?.recommendation.actionCode).toBe(
      'HIGH_RISK_UNPROTECTED_EVALUATE'
    );
  });

  it('5. splits a multi-fungicide tank mix into separate entries and strictly excludes insecticides, herbicides, fertilizers, and untyped products', () => {
    const field = makeField();
    const season = makeSeason();
    const plan = makeOperationalPlan({
      plan: [
        {
          treatmentNumber: 2,
          operationalId: 'tr-tankmix-2',
          interval: 10,
          status: 'executed',
          actualDate: '2026-06-12',
          products: [
            {
              productName: 'Інфініто',
              activeIngredient: 'Флуопіколід + Пропамокарб гідрохлорид',
              type: 'fungicide',
              rateField: '1.5 л/га',
            },
            {
              productName: 'Скор',
              activeIngredient: 'Дифеноконазол',
              type: 'fungicide',
              rateField: '0.5 л/га',
            },
            {
              productName: 'Кораген',
              activeIngredient: 'Хлорантраніліпрол',
              type: 'insecticide',
              rateField: '0.175 л/га',
            },
            {
              productName: 'Зенкор Ліквід',
              activeIngredient: 'Метрибузин',
              type: 'herbicide',
              rateField: '0.6 л/га',
            },
            {
              productName: 'Плантафол 20-20-20',
              activeIngredient: 'NPK',
              type: 'fertilizer',
              rateField: '2.0 кг/га',
            },
            {
              productName: 'Загадковий Стимулятор',
              rateField: '1.0 л/га',
            },
          ],
        },
      ],
    });

    const result = adaptCropProtectionOperationalPlansForFieldSeason({
      plans: [plan],
      ownerId: 'user-owner-1',
      field,
      season,
    });

    expect(result.executedEntries).toHaveLength(2);
    expect(result.nonFungicideProductsSkipped).toBe(4);
    expect(result.warnings.some((w) => w.code === 'untyped_product_skipped')).toBe(true);

    const expectedGroupId = buildTankMixGroupId('op-plan-1', 'tr-tankmix-2');
    const byName = new Map(result.executedEntries.map((e) => [e.productName, e]));
    const infinito = byName.get('Інфініто')!;
    const score = byName.get('Скор')!;

    expect(infinito).toBeDefined();
    expect(score).toBeDefined();
    expect(infinito.id).not.toBe(score.id);
    expect(infinito.tankMixGroupId).toBe(expectedGroupId);
    expect(score.tankMixGroupId).toBe(expectedGroupId);
    expect(infinito.tankMixSize).toBe(2);
    expect(score.tankMixSize).toBe(2);
    expect(infinito.targetDiseases).toContain('Phytophthora infestans');
    expect(score.targetDiseases).toContain('Alternaria solani');
  });

  it('6. never fabricates missing parameters for unrecognized fungicides and never suppresses high disease risk', async () => {
    const field = makeField();
    const season = makeSeason();
    const plan = makeOperationalPlan({
      plan: [
        {
          treatmentNumber: 1,
          operationalId: 'tr-unknown-prod',
          interval: 7,
          status: 'executed',
          actualDate: '2026-06-11',
          products: [
            {
              productName: 'Експериментальний БіоФунгіцид Х-99',
              activeIngredient: 'Невідома діюча речовина',
              type: 'fungicide',
              rateField: '1.0 л/га',
              controls: { phytophthora: true },
            },
          ],
        },
      ],
    });

    expect(lookupHarvestFungicideCatalog('Експериментальний БіоФунгіцид Х-99')).toBeNull();
    expect(await harvestFungicideCatalogProvider.searchProducts('Неіснуючий Препарат')).toEqual([]);

    const result = adaptCropProtectionOperationalPlansForFieldSeason({
      plans: [plan],
      ownerId: 'user-owner-1',
      field,
      season,
    });

    expect(result.executedEntries).toHaveLength(1);
    const entry = result.executedEntries[0];
    expect(entry.expectedProtectionDays).toBeNull();
    expect(entry.rainfastnessHours).toBeNull();
    expect(entry.minRetreatmentIntervalDays).toBeNull();
    expect(entry.preHarvestIntervalDays).toBeNull();
    expect(entry.maxApplicationsPerSeason).toBeNull();
    expect(entry.parameterSource).toBe('unknown');
    expect(entry.targetDiseases).toEqual(['Phytophthora infestans']);
    expect(result.warnings.some((w) => w.code === 'unknown_product_parameters')).toBe(true);

    // Feed into unmodified fungicideProtectionEngine under HIGH late blight risk
    const hourly = makeDryHourlyWindow('2026-06-10', 8);
    const { daily } = buildDailyAggregates(hourly, { fieldTimeZone: 'UTC' });
    const summary = evaluateFungicideProtection({
      selectedDiseases: ['Phytophthora infestans'],
      journal: result.executedEntries,
      fieldId: field.id,
      hourly,
      daily,
      requestedStartDate: '2026-06-12',
      requestedEndDate: '2026-06-17',
      fieldToday: '2026-06-12',
      mode: 'forecast',
      diseaseRiskLevels: {
        'Phytophthora infestans': 'high',
      },
    });

    const lbEval = summary.byDisease['Phytophthora infestans']!;
    expect(lbEval.basicStatus).toBe('unknown_duration');
    // Unknown protection duration MUST NEVER suppress high risk!
    expect(lbEval.recommendation.actionCode).toBe('HIGH_RISK_UNPROTECTED_EVALUATE');
  });

  it('7. re-sync is strictly idempotent, preserves manual entries, and updates corrected actualDate in place', () => {
    const field = makeField();
    const season = makeSeason();

    const manualEntry: FungicideApplicationEntry = {
      id: 'manual-entry-1',
      fieldId: field.id,
      seasonId: season.seasonId,
      entrySource: 'manual',
      applicationDate: '2026-05-25',
      applicationTime: null,
      productName: 'Чемпіон',
      activeIngredients: ['Гідроксид міді'],
      targetDiseases: ['Xanthomonas campestris'],
      mobility: 'contact',
      expectedProtectionDays: 7,
      rainfastnessHours: 4,
      minRetreatmentIntervalDays: 7,
      preHarvestIntervalDays: 14,
      maxApplicationsPerSeason: null,
      fracGroups: ['M01'],
      status: 'executed',
      parameterSource: 'manual_label',
    };

    const planV1 = makeOperationalPlan({
      plan: [
        {
          treatmentNumber: 1,
          operationalId: 'tr-sync-1',
          interval: 7,
          status: 'executed',
          actualDate: '2026-06-05',
          products: [{ productName: 'Ревус Топ', type: 'fungicide', rateField: '0.6 л/га' }],
        },
      ],
    });

    const sync1 = adaptCropProtectionOperationalPlansForFieldSeason({
      plans: [planV1],
      ownerId: 'user-owner-1',
      field,
      season,
    });

    // First sync
    const journalAfterSync1 = mergeSyncedCropProtectionEntries(
      [manualEntry],
      [...sync1.executedEntries, ...sync1.plannedEntries],
      { fieldId: field.id, seasonId: season.seasonId }
    );
    expect(journalAfterSync1).toHaveLength(2);

    // Second identical re-sync -> zero duplicates
    const sync2 = adaptCropProtectionOperationalPlansForFieldSeason({
      plans: [planV1],
      ownerId: 'user-owner-1',
      field,
      season,
    });
    const journalAfterSync2 = mergeSyncedCropProtectionEntries(
      journalAfterSync1,
      [...sync2.executedEntries, ...sync2.plannedEntries],
      { fieldId: field.id, seasonId: season.seasonId }
    );
    expect(journalAfterSync2).toHaveLength(2);

    // Now agronomist corrects actualDate in Crop Protection from 2026-06-05 -> 2026-06-07
    const planV2 = makeOperationalPlan({
      plan: [
        {
          treatmentNumber: 1,
          operationalId: 'tr-sync-1',
          interval: 7,
          status: 'executed_modified',
          actualDate: '2026-06-07',
          actualProducts: [{ productName: 'Ревус Топ', type: 'fungicide', rateField: '0.6 л/га' }],
        },
      ],
    });

    const sync3 = adaptCropProtectionOperationalPlansForFieldSeason({
      plans: [planV2],
      ownerId: 'user-owner-1',
      field,
      season,
    });
    const journalAfterSync3 = mergeSyncedCropProtectionEntries(
      journalAfterSync2,
      [...sync3.executedEntries, ...sync3.plannedEntries],
      { fieldId: field.id, seasonId: season.seasonId }
    );

    expect(journalAfterSync3).toHaveLength(2);
    const updatedImported = journalAfterSync3.find((e) => e.entrySource === 'crop_protection')!;
    const preservedManual = journalAfterSync3.find((e) => e.id === 'manual-entry-1')!;
    expect(preservedManual).toBeDefined();
    expect(updatedImported.id).toBe(
      buildStableCropProtectionEntryId({
        operationalPlanId: 'op-plan-1',
        operationalId: 'tr-sync-1',
        productName: 'Ревус Топ',
        productOccurrenceIndex: 0,
      })
    );
    expect(updatedImported.applicationDate).toBe('2026-06-07');
  });

  it('8. enforces strict multi-user, multi-farm, multi-field, multi-season, and interim treatment isolation (never matches by fieldName alone)', () => {
    const fieldA = makeField({ id: 'field-A', farmId: 'farm-1', fieldName: 'Поле №1' });
    const season2026A = makeSeason({ seasonId: 'season-2026-A', fieldId: 'field-A', year: 2026 });
    const season2025A = makeSeason({ seasonId: 'season-2025-A', fieldId: 'field-A', year: 2025 });

    const plans: CropProtectionOperationalPlan[] = [
      // Exact match for Field A + Season 2026 (including valid interim + mismatched interim treatments)
      makeOperationalPlan({
        id: 'plan-match-2026',
        ownerId: 'user-owner-1',
        farmId: 'farm-1',
        fieldId: 'field-A',
        seasonId: 'season-2026-A',
        fieldName: 'Поле №1',
        plan: [
          {
            treatmentNumber: 1,
            operationalId: 'tr-valid',
            status: 'executed',
            actualDate: '2026-06-10',
            products: [{ productName: 'Ревус Топ', type: 'fungicide' }],
          },
          // Interim treatment belonging to ANOTHER crop (Pepper) -> must be excluded with warning
          {
            treatmentNumber: 2,
            operationalId: 'tr-interim-pepper',
            status: 'executed',
            actualDate: '2026-06-11',
            isInterimTreatment: true,
            interimCropType: 'Перець',
            interimFieldName: 'Поле №1',
            products: [{ productName: 'Квадріс', type: 'fungicide' }],
          },
          // Interim treatment belonging to ANOTHER field -> must be excluded with warning
          {
            treatmentNumber: 3,
            operationalId: 'tr-interim-other-field',
            status: 'executed',
            actualDate: '2026-06-12',
            isInterimTreatment: true,
            interimCropType: 'Томат',
            interimFieldName: 'Поле №99 Інше',
            products: [{ productName: 'Скор', type: 'fungicide' }],
          },
        ],
      }),
      // Different season on same field
      makeOperationalPlan({
        id: 'plan-season-2025',
        ownerId: 'user-owner-1',
        farmId: 'farm-1',
        fieldId: 'field-A',
        seasonId: 'season-2025-A',
        plan: [
          {
            treatmentNumber: 1,
            operationalId: 'tr-2025',
            status: 'executed',
            actualDate: '2025-06-10',
            products: [{ productName: 'Квадріс', type: 'fungicide' }],
          },
        ],
      }),
      // Different field B
      makeOperationalPlan({
        id: 'plan-field-B',
        ownerId: 'user-owner-1',
        farmId: 'farm-1',
        fieldId: 'field-B',
        seasonId: 'season-2026-B',
        plan: [
          {
            treatmentNumber: 1,
            operationalId: 'tr-field-B',
            status: 'executed',
            actualDate: '2026-06-10',
            products: [{ productName: 'Інфініто', type: 'fungicide' }],
          },
        ],
      }),
      // Different farmId
      makeOperationalPlan({
        id: 'plan-other-farm',
        ownerId: 'user-owner-1',
        farmId: 'farm-2',
        fieldId: 'field-A',
        seasonId: 'season-2026-A',
        plan: [
          {
            treatmentNumber: 1,
            operationalId: 'tr-other-farm',
            status: 'executed',
            actualDate: '2026-06-10',
            products: [{ productName: 'Скор', type: 'fungicide' }],
          },
        ],
      }),
      // Different ownerId
      makeOperationalPlan({
        id: 'plan-other-owner',
        ownerId: 'user-owner-2',
        farmId: 'farm-1',
        fieldId: 'field-A',
        seasonId: 'season-2026-A',
        plan: [
          {
            treatmentNumber: 1,
            operationalId: 'tr-other-owner',
            status: 'executed',
            actualDate: '2026-06-10',
            products: [{ productName: 'Танос', type: 'fungicide' }],
          },
        ],
      }),
      // Same fieldName ONLY, missing fieldId/seasonId -> MUST NOT match by name alone!
      makeOperationalPlan({
        id: 'plan-name-only-unlinked',
        ownerId: 'user-owner-1',
        farmId: 'farm-1',
        fieldId: undefined,
        seasonId: undefined,
        fieldName: 'Поле №1',
        plan: [
          {
            treatmentNumber: 1,
            operationalId: 'tr-name-only',
            status: 'executed',
            actualDate: '2026-06-10',
            products: [{ productName: 'Ридоміл Голд', type: 'fungicide' }],
          },
        ],
      }),
    ];

    expect(
      doesOperationalPlanMatchFieldSeason(plans[5], {
        ownerId: 'user-owner-1',
        farmId: fieldA.farmId,
        fieldId: fieldA.id,
        seasonId: season2026A.seasonId,
      })
    ).toEqual({ matches: false, reason: 'unlinked_field_or_season' });

    const res2026 = adaptCropProtectionOperationalPlansForFieldSeason({
      plans,
      ownerId: 'user-owner-1',
      field: fieldA,
      season: season2026A,
    });

    expect(res2026.matchedPlanIds).toEqual(['plan-match-2026']);
    expect(res2026.executedEntries).toHaveLength(1);
    expect(res2026.executedEntries[0].productName).toBe('Ревус Топ');
    expect(res2026.warnings.some((w) => w.code === 'interim_crop_mismatch')).toBe(true);
    expect(res2026.warnings.some((w) => w.code === 'interim_field_mismatch')).toBe(true);
    expect(res2026.warnings.some((w) => w.code === 'unlinked_plan_ignored')).toBe(true);

    const res2025 = adaptCropProtectionOperationalPlansForFieldSeason({
      plans,
      ownerId: 'user-owner-1',
      field: fieldA,
      season: season2025A,
    });
    expect(res2025.matchedPlanIds).toEqual(['plan-season-2025']);
    expect(res2025.executedEntries).toHaveLength(1);
    expect(res2025.executedEntries[0].productName).toBe('Квадріс');

    // Verify filterJournalForFieldAndSeason never leaks between 2025 and 2026 on same field
    const combined = [...res2026.executedEntries, ...res2025.executedEntries];
    const only2026 = filterJournalForFieldAndSeason(combined, fieldA.id, season2026A.seasonId, {
      includeLegacyUnscoped: false,
    });
    expect(only2026).toHaveLength(1);
    expect(only2026[0].seasonId).toBe('season-2026-A');
  });

  it('9. detects potential duplicates between manual entries and imported Crop Protection entries and respects dismissals', () => {
    const manual: FungicideApplicationEntry = {
      id: 'manual-dup-1',
      fieldId: 'field-1',
      seasonId: 'season-1',
      entrySource: 'manual',
      applicationDate: '2026-06-10',
      applicationTime: null,
      productName: 'Ревус Топ',
      activeIngredients: [],
      targetDiseases: ['Phytophthora infestans'],
      mobility: 'unknown',
      expectedProtectionDays: null,
      rainfastnessHours: null,
      minRetreatmentIntervalDays: null,
      preHarvestIntervalDays: null,
      maxApplicationsPerSeason: null,
      fracGroups: [],
      status: 'executed',
      parameterSource: 'unknown',
    };

    const imported: FungicideApplicationEntry = {
      ...manual,
      id: 'cp__plan__tr__abc',
      entrySource: 'crop_protection',
      applicationDate: '2026-06-11', // within ±2 days
      activeIngredients: ['Мандіпропамід', 'Дифеноконазол'],
      expectedProtectionDays: 10,
      parameterSource: 'harvest_consulting_catalog',
    };

    const found = detectManualImportDuplicates([manual, imported]);
    expect(found).toHaveLength(1);
    expect(found[0].matchReason).toBe('same_product');
    expect(found[0].dayDiff).toBe(1);

    const afterDismiss = detectManualImportDuplicates(
      [manual, imported],
      new Set([found[0].pairKey])
    );
    expect(afterDismiss).toHaveLength(0);
  });

  it('10. enforces complete 8-language translation parity and read-only safety on operational_plans', () => {
    const langs = ['uk', 'en', 'es', 'pt', 'fr', 'kk', 'az', 'sw'] as const;
    const baseKeys = Object.keys(cropProtectionSyncTranslations.uk).sort();
    expect(baseKeys.length).toBeGreaterThan(20);

    for (const lang of langs) {
      const langKeys = Object.keys(cropProtectionSyncTranslations[lang]).sort();
      expect(langKeys).toEqual(baseKeys);
      for (const k of baseKeys) {
        expect(cropProtectionSyncTranslations[lang][k].trim().length).toBeGreaterThan(0);
      }
    }

    // Static verification: Disease Forecaster NEVER writes, updates, or deletes operational_plans
    const dbServiceSource = readFileSync(
      resolve(process.cwd(), 'services/harvestSharedDbService.ts'),
      'utf8'
    );
    expect(dbServiceSource).not.toMatch(
      /\b(setDoc|updateDoc|deleteDoc|addDoc)\s*\(\s*doc\([^)]*OPERATIONAL_PLANS_COLLECTION/
    );
    expect(dbServiceSource).not.toMatch(
      /\b(setDoc|updateDoc|deleteDoc|addDoc)\s*\(\s*collection\([^)]*OPERATIONAL_PLANS_COLLECTION/
    );
    expect(dbServiceSource).not.toMatch(
      /\b(setDoc|updateDoc|deleteDoc|addDoc)\s*\([^)]*['"]operational_plans['"]/
    );
  });
});
