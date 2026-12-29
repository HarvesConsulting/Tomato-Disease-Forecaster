import {
  buildPredictionResult,
} from '../hooks/usePredictionEngine';
import { adaptCropProtectionOperationalPlansForFieldSeason } from './cropProtectionTreatmentAdapter';
import { DEFAULT_BACTERIAL_SPOT_CONFIG } from './bacterialSpotEngine';
import { DEFAULT_FUNGICIDE_PROTECTION_CONFIG } from './fungicideProtectionEngine';
import { buildDiseaseForecastConfigId } from './harvestSharedDbService';
import { computeLeafWetness, DEFAULT_LEAF_WETNESS_CONFIG } from './leafWetnessEngine';
import {
  getRecommendedDiseasesForCultivation,
  summarizePredictionForField,
} from './savedFieldsStore';
import {
  addCalendarDays,
  compareDateStrings,
  fieldLocalToLegacyDate,
  utcSecondsToFieldLocal,
} from './timezoneUtils';
import { DEFAULT_TOMCAST_CONFIG, isTomcastDisease } from './tomcastEngine';
import type { CombinedWeatherResult } from './weatherEngine';
import { buildDailyAggregates } from './weatherQuality';
import type {
  CropGrowthStage,
  CropProtectionOperationalPlan,
  DiseaseForecastConfigDoc,
  ExtendedDiseaseKey,
  FungicideApplicationEntry,
  HourlyData,
  PredictionInput,
  PredictionResult,
  SharedFarmProfile,
  SharedFieldPassport,
  SharedFieldSeason,
} from '../types';

export const DEMO_OWNER_ID = 'demo-guest-visitor';
export const DEMO_FARM_ID = 'demo-farm-harvest';
export const DEMO_OPEN_FIELD_ID = 'demo-field-south-1';
export const DEMO_OPEN_SEASON_ID = 'demo-season-south-1';
export const DEMO_GREENHOUSE_FIELD_ID = 'demo-field-greenhouse-2';
export const DEMO_GREENHOUSE_SEASON_ID = 'demo-season-greenhouse-2';

export interface DemoWorkspaceSnapshot {
  todayIso: string;
  farms: SharedFarmProfile[];
  fields: SharedFieldPassport[];
  seasons: SharedFieldSeason[];
  operationalPlans: CropProtectionOperationalPlan[];
  journal: FungicideApplicationEntry[];
  configs: DiseaseForecastConfigDoc[];
  defaultFieldId: string;
  defaultSeasonId: string;
  defaultResult: PredictionResult;
}

function getLocalTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Generates deterministic, realistic hourly weather data for demo tomato fields
 * and passes it through the real Leaf Wetness and Daily Aggregation pipelines.
 */
export function buildDemoWeatherForField(params: {
  fieldId: string;
  lat: number;
  lon: number;
  timezone: string;
  todayIso: string;
  forecastDays: number;
  contextDays?: number;
}): CombinedWeatherResult {
  const { fieldId, lat, lon, timezone, todayIso, forecastDays } = params;
  const contextDays = params.contextDays ?? 16;
  const contextStartDate = addCalendarDays(todayIso, -contextDays);
  const requestedStartDate = todayIso;
  const requestedEndDate = addCalendarDays(todayIso, forecastDays);
  const isGreenhouseField = fieldId === DEMO_GREENHOUSE_FIELD_ID;

  const [sy, sm, sd] = contextStartDate.split('-').map(Number);
  const startUtcSeconds = Math.floor(Date.UTC(sy, sm - 1, sd, 0, 0, 0) / 1000);
  const totalDays = contextDays + forecastDays + 1;

  const rawHourly: HourlyData[] = [];

  for (let dayIdx = 0; dayIdx < totalDays; dayIdx++) {
    const dayOffsetFromToday = dayIdx - contextDays; // negative = archive context, >= 0 = forecast
    const isRainEventDay = isGreenhouseField
      ? dayOffsetFromToday === -5 || dayOffsetFromToday === 2
      : dayOffsetFromToday === -7 ||
        dayOffsetFromToday === -2 ||
        dayOffsetFromToday === 1 ||
        dayOffsetFromToday === 4;
    const isHumidNightDay = isGreenhouseField
      ? dayOffsetFromToday >= -6
      : dayOffsetFromToday === -8 ||
        dayOffsetFromToday === -3 ||
        dayOffsetFromToday === -2 ||
        dayOffsetFromToday === -1 ||
        dayOffsetFromToday === 0 ||
        dayOffsetFromToday === 1 ||
        dayOffsetFromToday === 2 ||
        dayOffsetFromToday === 4;

    for (let h = 0; h < 24; h++) {
      const ts = startUtcSeconds + dayIdx * 86400 + h * 3600;
      const parts = utcSecondsToFieldLocal(ts, 'UTC');
      const isForecast = compareDateStrings(parts.localDate, todayIso) >= 0;

      // Diurnal temperature cycle typical of summer tomato growing season (16°C night .. 27°C afternoon)
      const phase = ((h - 5) / 24) * 2 * Math.PI;
      const diurnal = Math.sin(phase);
      const baseTemp = isGreenhouseField ? 21.5 : 20.5;
      const amp = isGreenhouseField ? 5.0 : 6.2;
      const dayWave = Math.sin(dayIdx * 0.65) * 1.4;
      const temperature = Math.round((baseTemp + diurnal * amp + dayWave) * 10) / 10;

      // Diurnal humidity with realistic night dew periods & clean morning/evening spray windows
      let humidity = isGreenhouseField ? 79 - diurnal * 14 : 74 - diurnal * 20;
      if (isHumidNightDay && (h <= 6 || h >= 21)) {
        humidity = isGreenhouseField ? 93 + (h % 3) : 92 + (h % 4);
      }
      if (isRainEventDay && h >= 12 && h <= 16) {
        humidity = 95;
      }
      // Guarantee clean dry spray windows on forecast day 0 & day 1 morning/evening (06:00–09:00, 18:00–20:00)
      if ((dayOffsetFromToday === 0 || dayOffsetFromToday === 1) && (h >= 7 && h <= 9)) {
        humidity = 68;
      }
      if ((dayOffsetFromToday === 0 || dayOffsetFromToday === 2) && (h >= 18 && h <= 20)) {
        humidity = 65;
      }
      humidity = Math.max(42, Math.min(99, Math.round(humidity)));

      // Rain events (afternoon showers, keeping morning/evening spray windows clear)
      let rain = 0;
      if (isRainEventDay && h >= 13 && h <= 15) {
        rain = h === 14 ? 4.8 : 2.1;
      }
      if (!isGreenhouseField && dayOffsetFromToday === -2 && h >= 2 && h <= 4) {
        rain = 3.2;
      }

      const dewPoint = Math.round((temperature - (100 - humidity) / 5) * 10) / 10;

      // Calm wind in morning/evening spray windows (3..7 km/h), moderate afternoon breeze (11..15 km/h)
      const windSpeed =
        h >= 6 && h <= 9
          ? 4.2
          : h >= 18 && h <= 20
          ? 5.1
          : h >= 12 && h <= 16
          ? 12.8
          : 6.4;
      const windGusts = Math.round((windSpeed * 1.35) * 10) / 10;

      // Shortwave solar radiation bell curve during daylight (06:00..20:00)
      const solar =
        h >= 6 && h <= 20
          ? Math.round(
              Math.max(0, Math.sin(((h - 6) / 14) * Math.PI)) * (isRainEventDay ? 280 : 690)
            )
          : 0;

      const vpd = Math.round(Math.max(0.1, ((100 - humidity) / 100) * 2.4) * 100) / 100;

      rawHourly.push({
        timestampUtc: ts,
        timestampUtcIso: new Date(ts * 1000).toISOString(),
        localDate: parts.localDate,
        localHour: parts.localHour,
        localMinute: parts.localMinute,
        localTimeLabel: parts.localTimeLabel,
        date: fieldLocalToLegacyDate(parts.localDate, parts.localHour, parts.localMinute),
        hour: parts.localHour,
        temperature,
        humidity,
        dewPoint,
        precipitation: rain,
        rain,
        windspeed: windSpeed,
        windSpeed,
        windGusts,
        shortwaveRadiation: solar,
        vapourPressureDeficit: vpd,
        source: isForecast ? 'forecast' : 'archive',
        quality: 'ok',
        dataQuality: 'ok',
        qualityIssues: [],
        isContextPeriod: !isForecast,
        leafWetnessState: 'unknown',
        leafWetnessReason: 'unknown',
        wetnessMethod: DEFAULT_LEAF_WETNESS_CONFIG.method,
        dewPointDepression: Math.round((temperature - dewPoint) * 10) / 10,
        consecutiveWetHours: 0,
        wetPeriodId: null,
        measurementSource: 'estimated_weather_model',
      });
    }
  }

  const lwd = computeLeafWetness(rawHourly, DEFAULT_LEAF_WETNESS_CONFIG);
  const aggregated = buildDailyAggregates(lwd.hourly, {
    fieldTimeZone: 'UTC',
    requestedStartDate,
  });

  return {
    hourly: lwd.hourly,
    daily: aggregated.daily,
    rain: aggregated.rain,
    wetPeriods: lwd.wetPeriods,
    meta: {
      timezone,
      timezoneAbbreviation: 'EEST',
      utcOffsetSeconds: 10800,
      latitude: lat,
      longitude: lon,
      sourcesUsed: ['archive', 'forecast'],
      fetchedAtUtc: new Date().toISOString(),
      fieldToday: todayIso,
      contextPeriod: {
        startDate: contextStartDate,
        endDate: addCalendarDays(todayIso, -1),
      },
      requestedPeriod: {
        startDate: requestedStartDate,
        endDate: requestedEndDate,
      },
      leafWetnessConfig: { ...DEFAULT_LEAF_WETNESS_CONFIG },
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
}

export function buildDemoFieldPredictionInput(params: {
  field: SharedFieldPassport;
  season: SharedFieldSeason;
  journal: FungicideApplicationEntry[];
  todayIso: string;
  forecastDays?: 5 | 7 | 10 | 14;
  selectedDiseases?: ExtendedDiseaseKey[];
}): PredictionInput {
  const { field, season, journal, todayIso } = params;
  const forecastDays = params.forecastDays ?? 7;
  const selectedDiseases =
    params.selectedDiseases && params.selectedDiseases.length > 0
      ? params.selectedDiseases
      : getRecommendedDiseasesForCultivation(field.cultivationType);

  const hasTomcast = selectedDiseases.some(isTomcastDisease);
  const hasLateBlight = selectedDiseases.includes('Phytophthora infestans');
  const hasBacterialSpot = selectedDiseases.includes('Xanthomonas campestris');
  const cropStage: CropGrowthStage =
    field.id === DEMO_GREENHOUSE_FIELD_ID ? 'fruiting' : 'flowering';

  return {
    fieldId: field.id,
    lat: field.latitude ?? 46.4825,
    lon: field.longitude ?? 30.7233,
    plantingDate: todayIso,
    harvestDate: addCalendarDays(todayIso, forecastDays),
    selectedDiseases,
    mode: 'forecast',
    leafWetnessConfig: { ...DEFAULT_LEAF_WETNESS_CONFIG },
    tomcastConfig: hasTomcast
      ? {
          ...DEFAULT_TOMCAST_CONFIG,
          cropPlantingDate: season.plantingDate,
        }
      : undefined,
    blitecastConfig: hasLateBlight
      ? {
          vegetationStartDate: season.plantingDate,
          confirmedLateBlightNearby: false,
        }
      : undefined,
    cultivationContext: {
      cultivationType: field.cultivationType,
      cropStage,
      overheadIrrigation: false,
      damagedTissuesPresent: false,
    },
    bacterialSpotConfig: hasBacterialSpot
      ? {
          ...DEFAULT_BACTERIAL_SPOT_CONFIG,
          vegetationStartDate: season.plantingDate,
        }
      : undefined,
    fungicideJournal: journal,
    fungicideProtectionConfig: {
      ...DEFAULT_FUNGICIDE_PROTECTION_CONFIG,
      evaluationMode: 'basic',
    },
    useLegacyComparativeMode: false,
  };
}

/**
 * Computes a complete real-model PredictionResult for a demo field using the
 * unmodified mathematical engines (BLITECAST, TOMCAST, Marcuzzo, Botrytis,
 * Powdery Mildew, Leaf Mold, Fungicide Protection, and Spray Windows).
 */
export function runDemoForecastForField(params: {
  field: SharedFieldPassport;
  season: SharedFieldSeason;
  journal: FungicideApplicationEntry[];
  todayIso?: string;
  forecastDays?: 5 | 7 | 10 | 14;
  selectedDiseases?: ExtendedDiseaseKey[];
}): PredictionResult {
  const todayIso = params.todayIso ?? getLocalTodayIso();
  const forecastDays = params.forecastDays ?? 7;

  const weather = buildDemoWeatherForField({
    fieldId: params.field.id,
    lat: params.field.latitude ?? 46.4825,
    lon: params.field.longitude ?? 30.7233,
    timezone: params.field.timezone || 'Europe/Kyiv',
    todayIso,
    forecastDays,
  });

  const scopedJournal = params.journal.filter(
    (entry) =>
      entry.fieldId === params.field.id &&
      (!entry.seasonId || entry.seasonId === params.season.seasonId)
  );

  const input = buildDemoFieldPredictionInput({
    field: params.field,
    season: params.season,
    journal: scopedJournal,
    todayIso,
    forecastDays,
    selectedDiseases: params.selectedDiseases,
  });

  return buildPredictionResult(input, weather);
}

/**
 * Builds the complete in-memory Demo Workspace snapshot for first-time visitors
 * exploring the platform without signing into Google.
 * Strictly client-side & read-only relative to Firestore / localStorage.
 */
export function createDemoWorkspaceSnapshot(todayIsoInput?: string): DemoWorkspaceSnapshot {
  const todayIso = todayIsoInput ?? getLocalTodayIso();
  const currentYear = Number(todayIso.slice(0, 4)) || new Date().getFullYear();
  const nowMs = Date.now();
  const syncedAtIso = new Date(nowMs).toISOString();

  const farms: SharedFarmProfile[] = [
    {
      id: DEMO_FARM_ID,
      ownerId: DEMO_OWNER_ID,
      farmName: 'Harvest Demo Agro',
      region: 'Одеська область',
      totalAreaHa: 15.3,
      defaultPlotType: 'field',
      defaultAreaUnit: 'га',
      isDefault: true,
      createdAtMs: nowMs - 86400 * 30 * 1000,
      updatedAtMs: nowMs,
    },
  ];

  const fields: SharedFieldPassport[] = [
    {
      id: DEMO_OPEN_FIELD_ID,
      ownerId: DEMO_OWNER_ID,
      farmId: DEMO_FARM_ID,
      fieldName: 'Поле №1 Південне (Демо)',
      areaHa: 14.5,
      country: 'Україна',
      region: 'Одеська область',
      latitude: 46.4825,
      longitude: 30.7233,
      timezone: 'Europe/Kyiv',
      cultivationType: 'open_field',
      soilType: 'Чорнозем південний',
      irrigationType: 'Крапельне зрошення',
      createdAtMs: nowMs - 86400 * 30 * 1000,
      updatedAtMs: nowMs,
    },
    {
      id: DEMO_GREENHOUSE_FIELD_ID,
      ownerId: DEMO_OWNER_ID,
      farmId: DEMO_FARM_ID,
      fieldName: 'Теплиця №2 Західна (Демо)',
      areaHa: 0.8,
      country: 'Україна',
      region: 'Львівська область',
      latitude: 49.8397,
      longitude: 24.0297,
      timezone: 'Europe/Kyiv',
      cultivationType: 'greenhouse',
      soilType: 'Субстрат / ґрунт',
      irrigationType: 'Крапельне зрошення',
      createdAtMs: nowMs - 86400 * 45 * 1000,
      updatedAtMs: nowMs,
    },
  ];

  const seasons: SharedFieldSeason[] = [
    {
      seasonId: DEMO_OPEN_SEASON_ID,
      fieldId: DEMO_OPEN_FIELD_ID,
      ownerId: DEMO_OWNER_ID,
      year: currentYear,
      cropType: 'Томат',
      hybridName: 'Бобкат F1',
      plantingDate: addCalendarDays(todayIso, -38),
      harvestDate: addCalendarDays(todayIso, 55),
      cropStage: 'Бутонізація / цвітіння',
      rowSpacingCm: 140,
      plantSpacingCm: 35,
      plantDensity: 20400,
    },
    {
      seasonId: DEMO_GREENHOUSE_SEASON_ID,
      fieldId: DEMO_GREENHOUSE_FIELD_ID,
      ownerId: DEMO_OWNER_ID,
      year: currentYear,
      cropType: 'Томат',
      hybridName: 'Пінк Хіт F1',
      plantingDate: addCalendarDays(todayIso, -52),
      harvestDate: addCalendarDays(todayIso, 70),
      cropStage: 'Плодоутворення / налив',
      rowSpacingCm: 120,
      plantSpacingCm: 40,
      plantDensity: 20800,
    },
  ];

  const operationalPlans: CropProtectionOperationalPlan[] = [
    {
      id: 'demo-op-plan-open',
      ownerId: DEMO_OWNER_ID,
      farmId: DEMO_FARM_ID,
      fieldId: DEMO_OPEN_FIELD_ID,
      seasonId: DEMO_OPEN_SEASON_ID,
      basePlanId: 'demo-base-open',
      operationalName: 'Оперативний план захисту — Поле №1 Південне',
      cropType: 'Томат',
      plotType: 'field',
      area: 14.5,
      areaUnit: 'га',
      sowingDate: addCalendarDays(todayIso, -38),
      fieldName: 'Поле №1 Південне (Демо)',
      hybridName: 'Бобкат F1',
      plan: [
        {
          treatmentNumber: 1,
          operationalId: 'demo-tr-open-1',
          interval: 14,
          status: 'executed',
          actualDate: addCalendarDays(todayIso, -12),
          products: [
            {
              productName: 'Ревус Топ',
              activeIngredient: 'Мандіпропамід + Дифеноконазол',
              type: 'fungicide',
              rateField: '0.6 л/га',
              controls: { phytophthora: true, rots: true },
            },
          ],
          executionNote: 'Профілактична обробка перед дощовим фронтом',
        },
        {
          treatmentNumber: 2,
          operationalId: 'demo-tr-open-2',
          interval: 7,
          status: 'executed_modified',
          actualDate: addCalendarDays(todayIso, -4),
          products: [
            {
              productName: 'Квадріс',
              activeIngredient: 'Азоксистробін',
              type: 'fungicide',
              rateField: '0.6 л/га',
            },
          ],
          actualProducts: [
            {
              productName: 'Скор',
              activeIngredient: 'Дифеноконазол',
              type: 'fungicide',
              rateField: '0.5 л/га',
              controls: { rots: true },
            },
            {
              productName: 'Кораген',
              activeIngredient: 'Хлорантраніліпрол',
              type: 'insecticide',
              rateField: '0.175 л/га',
            },
          ],
          modificationNote: 'Заміна на Скор проти альтернаріозу + бакова суміш з інсектицидом',
        },
        {
          treatmentNumber: 3,
          operationalId: 'demo-tr-open-3',
          interval: 7,
          scheduledDateOverride: addCalendarDays(todayIso, 4),
          status: 'planned',
          products: [
            {
              productName: 'Інфініто',
              activeIngredient: 'Флуопіколід + Пропамокарб гідрохлорид',
              type: 'fungicide',
              rateField: '1.6 л/га',
              controls: { phytophthora: true },
            },
          ],
        },
      ],
    },
    {
      id: 'demo-op-plan-greenhouse',
      ownerId: DEMO_OWNER_ID,
      farmId: DEMO_FARM_ID,
      fieldId: DEMO_GREENHOUSE_FIELD_ID,
      seasonId: DEMO_GREENHOUSE_SEASON_ID,
      basePlanId: 'demo-base-greenhouse',
      operationalName: 'Оперативний план захисту — Теплиця №2 Західна',
      cropType: 'Томат',
      plotType: 'field',
      area: 0.8,
      areaUnit: 'га',
      sowingDate: addCalendarDays(todayIso, -52),
      fieldName: 'Теплиця №2 Західна (Демо)',
      hybridName: 'Пінк Хіт F1',
      plan: [
        {
          treatmentNumber: 1,
          operationalId: 'demo-tr-gh-1',
          interval: 10,
          status: 'executed',
          actualDate: addCalendarDays(todayIso, -3),
          products: [
            {
              productName: 'Світч',
              activeIngredient: 'Ципродиніл + Флудіоксоніл',
              type: 'fungicide',
              rateField: '1.0 кг/га',
              controls: { rots: true },
            },
          ],
          executionNote: 'Захист від сірої гнилі в період плодоутворення',
        },
        {
          treatmentNumber: 2,
          operationalId: 'demo-tr-gh-2',
          interval: 7,
          scheduledDateOverride: addCalendarDays(todayIso, 5),
          status: 'planned',
          products: [
            {
              productName: 'Квадріс',
              activeIngredient: 'Азоксистробін',
              type: 'fungicide',
              rateField: '0.6 л/га',
            },
          ],
        },
      ],
    },
  ];

  // Adapt demo Crop Protection operational plans using the exact Stage 3 adapter
  const journal: FungicideApplicationEntry[] = [];
  for (let i = 0; i < fields.length; i++) {
    const syncRes = adaptCropProtectionOperationalPlansForFieldSeason({
      plans: operationalPlans,
      ownerId: DEMO_OWNER_ID,
      field: fields[i],
      season: seasons[i],
      todayIso,
      syncedAtIso,
    });
    journal.push(...syncRes.executedEntries, ...syncRes.plannedEntries);
  }

  // Run real mathematical engines for both demo fields to generate genuine forecasts & card summaries
  const openResult = runDemoForecastForField({
    field: fields[0],
    season: seasons[0],
    journal,
    todayIso,
    forecastDays: 7,
  });

  const greenhouseResult = runDemoForecastForField({
    field: fields[1],
    season: seasons[1],
    journal,
    todayIso,
    forecastDays: 7,
  });

  const configs: DiseaseForecastConfigDoc[] = [
    {
      configId: buildDiseaseForecastConfigId(fields[0].id, seasons[0].seasonId),
      ownerId: DEMO_OWNER_ID,
      fieldId: fields[0].id,
      seasonId: seasons[0].seasonId,
      selectedDiseases: openResult.inputs.selectedDiseases as ExtendedDiseaseKey[],
      customDiseasesSelected: false,
      forecastDays: 7,
      riskFactors: {
        damagedTissuesPresent: false,
        overheadIrrigationOverride: false,
        treatmentAnswer: 'treated',
      },
      lastForecastSummary: summarizePredictionForField(openResult),
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    },
    {
      configId: buildDiseaseForecastConfigId(fields[1].id, seasons[1].seasonId),
      ownerId: DEMO_OWNER_ID,
      fieldId: fields[1].id,
      seasonId: seasons[1].seasonId,
      selectedDiseases: greenhouseResult.inputs.selectedDiseases as ExtendedDiseaseKey[],
      customDiseasesSelected: false,
      forecastDays: 7,
      riskFactors: {
        damagedTissuesPresent: false,
        overheadIrrigationOverride: false,
        treatmentAnswer: 'treated',
      },
      lastForecastSummary: summarizePredictionForField(greenhouseResult),
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    },
  ];

  return {
    todayIso,
    farms,
    fields,
    seasons,
    operationalPlans,
    journal,
    configs,
    defaultFieldId: fields[0].id,
    defaultSeasonId: seasons[0].seasonId,
    defaultResult: openResult,
  };
}
