import type React from 'react';

export type WeatherDataSource = 'archive' | 'forecast';
export type HourlyQualityStatus = 'ok' | 'partial' | 'invalid' | 'missing';
export type ModelDataStatus = 'ok' | 'insufficient_data';
export type PrecipitationConsistency = 'consistent' | 'mismatch' | 'unavailable';

export type LeafWetnessMethod = 'rh90' | 'dpd_rain' | 'sensor';
export type LeafWetnessState = 'wet' | 'dry' | 'unknown';
export type LeafWetnessReason =
  | 'rain'
  | 'probable_dew'
  | 'retained_wetness'
  | 'high_humidity'
  | 'dry'
  | 'unknown';
export type LeafWetnessMeasurementSource =
  | 'estimated_weather_model'
  | 'confirmed_sensor_measurement';

export interface LeafWetnessConfig {
  method: LeafWetnessMethod;
  rhThreshold: number; // default: 90 (%)
  dpdWetThreshold: number; // default: 1.8 (°C)
  dpdDryThreshold: number; // default: 2.2 (°C)
  allowExplicitDpdFallbackToRh90?: boolean; // default: false (never silent)
}

export interface LeafWetnessSensorReading {
  timestampUtc: number; // Unix seconds (UTC)
  isWet: boolean;
  sensorId?: string;
  rawValue?: number;
}

export interface WetPeriod {
  id: string;
  startTimestampUtc: number;
  endTimestampUtc: number;
  startUtcIso: string;
  endUtcIso: string;
  startLocalDate: string;
  startLocalTime: string;
  endLocalDate: string;
  endLocalTime: string;
  durationHours: number;
  meanTemperature: number | null;
  minTemperature: number | null;
  maxTemperature: number | null;
  precipitationSum: number | null;
  dataCompleteness: number; // 0..100%
  isTruncatedStart: boolean;
  isTruncatedEnd: boolean;
  crossesMidnight: boolean;
  reasons: LeafWetnessReason[];
  method: LeafWetnessMethod;
  measurementSource: LeafWetnessMeasurementSource;
}

export interface DailyLeafWetnessSummary {
  localDate: string;
  totalWetHours: number;
  maxConsecutiveWetHours: number;
  meanWetTemperature: number | null;
  minWetTemperature: number | null;
  maxWetTemperature: number | null;
  wetPeriodsCount: number;
  rainWetHours: number;
  estimatedDewHours: number;
  highHumidityWetHours: number;
  unknownWetnessHours: number;
  dataCompleteness: number;
  isLwdIncomplete: boolean;
}

export type DiseaseKey =
  | 'Phytophthora infestans'
  | 'Botrytis cinerea'
  | 'Alternaria solani'
  | 'Septoria lycopersici'
  | 'Colletotrichum spp.'
  | 'Xanthomonas campestris';

export type ExtendedDiseaseKey =
  | DiseaseKey
  | 'Pseudomonas syringae pv. tomato'
  | 'Passalora fulva'
  | 'Leveillula taurica';

export type ScientificModelTier =
  | 'validated_model'
  | 'adapted_model'
  | 'heuristic_model';

export type CultivationType = 'open_field' | 'greenhouse';

export type CropGrowthStage = 'vegetative' | 'flowering' | 'fruiting';

export interface GreenhouseSensorReading {
  timestampUtc: number; // Unix seconds (UTC)
  temperatureC: number | null;
  relativeHumidity: number | null;
  leafWetnessState?: LeafWetnessState;
  sensorId?: string;
}

export interface CultivationContext {
  cultivationType: CultivationType;
  cropStage: CropGrowthStage;
  overheadIrrigation: boolean;
  damagedTissuesPresent: boolean;
  /**
   * Optional indoor greenhouse sensor readings keyed by UTC Unix seconds.
   * When cultivationType === 'greenhouse' and readings are absent, outdoor weather is used
   * with an explicit limited-reliability warning.
   */
  greenhouseSensorReadings?: Record<number, GreenhouseSensorReading>;
}

export type TomcastDiseaseKey =
  | 'Alternaria solani'
  | 'Septoria lycopersici'
  | 'Colletotrichum spp.';

export type TomcastStrategyPreset =
  | 'intensive'
  | 'standard'
  | 'less_intensive'
  | 'custom';

export type TomcastDayBoundary = 'midnight' | 'cornell_11am';

export type TomcastDailyStatus =
  | 'ok'
  | 'outside_model_range'
  | 'incomplete'
  | 'unknown';

export type TomcastThresholdStatus =
  | 'far'
  | 'accumulating'
  | 'approaching'
  | 'reached'
  | 'incomplete'
  | 'unknown_baseline';

export type TomcastDataProvenance =
  | 'confirmed_sensor'
  | 'historical_model'
  | 'forecast_model'
  | 'mixed';

export interface TomcastConfig {
  strategy: TomcastStrategyPreset;
  firstApplicationThreshold: number; // default: 35 DSV
  subsequentApplicationThreshold: number; // default: 15 DSV
  dayBoundary: TomcastDayBoundary; // default: 'midnight'
  cropPlantingDate?: string; // 'YYYY-MM-DD'
  lastTomcastApplicationDate?: string; // 'YYYY-MM-DD'
  initialAccumulatedDSV?: number | null;
}

export interface TomcastDailyPeriodInput {
  periodDate: string; // 'YYYY-MM-DD' in field local timezone
  dayBoundary: TomcastDayBoundary;
  wetHours: number;
  meanWetTemperature: number | null;
  unknownWetnessHours: number;
  expectedHours: number;
  observedHours: number;
  dataCompleteness: number; // 0..100%
  isIncomplete: boolean;
  wetnessMethod: LeafWetnessMethod;
  provenance: TomcastDataProvenance;
  isForecast: boolean;
}

export interface TomcastDailyDSVResult {
  periodDate: string;
  dayBoundary: TomcastDayBoundary;
  wetHours: number;
  meanWetTemperature: number | null;
  roundedWetTemperature: number | null;
  dsv: number | null; // 0..4 when valid; null if incomplete/unknown/outsideModelRange
  status: TomcastDailyStatus;
  outsideModelRange: boolean;
  dataCompleteness: number;
  unknownWetnessHours: number;
  wetnessMethod: LeafWetnessMethod;
  provenance: TomcastDataProvenance;
  isForecast: boolean;
  isApplicationDayUncertain?: boolean;
}

export interface TomcastAccumulatedDay extends TomcastDailyDSVResult {
  dailyKnownDsvContribution: number;
  cycleAccumulatedDSV: number;
  seasonAccumulatedDSV: number;
  activeThreshold: number;
  remainingToThreshold: number;
  thresholdProgress: number; // Real un-clamped % (may exceed 100%)
  barProgressPercent: number; // Clamped 0..100% for graphical bar only
  thresholdStatus: TomcastThresholdStatus;
  isIncompleteAccumulation: boolean;
}

export interface TomcastThresholdCrossing {
  alreadyReachedBeforeForecast: boolean;
  reachedInWindow: boolean;
  crossingDate: string | null;
  crossingIsForecast: boolean;
  crossingDSV: number | null;
  activeThreshold: number;
  status: TomcastThresholdStatus;
}

export interface TomcastConditionalScenario {
  assumedApplicationDate: string;
  dailySeries: TomcastAccumulatedDay[];
  projectedCycleDSV: number;
  crossingDate: string | null;
  isConditional: true;
}

export interface TomcastForecastResult {
  config: TomcastConfig;
  selectedTomcastDiseases: TomcastDiseaseKey[];
  fieldTimeZone: string;
  dayBoundary: TomcastDayBoundary;
  wetnessMethod: LeafWetnessMethod;
  cycleStartDate: string | null;
  accumulationAnchorType:
    | 'last_application'
    | 'crop_planting'
    | 'manual_initial'
    | 'unknown_baseline';
  baselineUnknown: boolean;
  applicationDayUncertaintyDate: string | null;
  activeThreshold: number;
  historicalAccumulatedDSV: number;
  forecastAddedDSV: number;
  projectedTotalCycleDSV: number;
  seasonAccumulatedDSV: number;
  historicalThresholdProgress: number;
  projectedThresholdProgress: number;
  remainingFromHistorical: number;
  remainingFromProjected: number;
  currentStatus: TomcastThresholdStatus;
  projectedStatus: TomcastThresholdStatus;
  thresholdCrossing: TomcastThresholdCrossing;
  dailySeries: TomcastAccumulatedDay[];
  displaySeries: TomcastAccumulatedDay[];
  conditionalScenario: TomcastConditionalScenario | null;
  qualitySummary: {
    totalDays: number;
    completeDays: number;
    incompleteDays: number;
    outsideModelRangeDays: number;
    hasIncompleteAccumulation: boolean;
    dataCompletenessPercent: number;
    provenanceBreakdown: {
      sensorDays: number;
      historicalDays: number;
      forecastDays: number;
    };
  };
}

export type WallinTempBand = '7.2_11.6' | '11.7_15.0' | '15.1_26.6' | 'outside';

export type BlitecastMatrixLevel = -1 | 0 | 1 | 2;

export type BlitecastRiskStatus =
  | 'confirmed_disease_alert'
  | 'pre_threshold'
  | 'first_signal_reached'
  | 'no_signal'
  | 'warning'
  | 'elevated_pressure'
  | 'high_pressure';

export type BlitecastFirstSignalTrigger =
  | 'wallin_18_sv'
  | 'hyre_10_days'
  | 'both'
  | null;

export interface BlitecastConfig {
  /**
   * Practical start date of crop vegetation (YYYY-MM-DD).
   * For transplanted tomatoes, seedling transplanting date is used as the practical adaptation start.
   */
  vegetationStartDate?: string;
  /**
   * Whether Late Blight (Phytophthora infestans) has been confirmed on this field or nearby fields.
   * When true, the user is warned immediately regardless of accumulated SV or Hyre days.
   */
  confirmedLateBlightNearby?: boolean;
}

export interface WallinHumidityPeriod {
  id: string;
  startTimestampUtc: number;
  endTimestampUtc: number;
  startLocalDate: string;
  startLocalTime: string;
  endLocalDate: string;
  endLocalTime: string;
  creditedDate: string;
  durationHours: number;
  meanTemperature: number | null;
  roundedTemperature: number | null;
  tempBand: WallinTempBand;
  kFactor: number | null;
  sv: number | null;
  crossesMidnight: boolean;
  isOngoing: boolean; // Unfinished at end of hourly series -> preliminary calculation
  isPreliminary: boolean;
  isForecast: boolean;
  isTruncatedStart: boolean;
  isTruncatedEnd: boolean;
  hasMissingTemperature: boolean;
  missingTempHours: number;
  status: 'ok' | 'incomplete';
}

export interface HyreDailyResult {
  localDate: string;
  fiveDayAvgTemp: number | null;
  tenDayRainfallMm: number | null;
  dailyMinTemp: number | null;
  isTempConditionMet: boolean | null; // 5d avg < 25.5°C
  isRainConditionMet: boolean | null; // 10d rain >= 30 mm
  isMinTempConditionMet: boolean | null; // min temp >= 7.2°C
  isFavorable: boolean;
  status: 'favorable' | 'unfavorable' | 'incomplete';
  cumulativeFavorableDays: number;
  consecutiveFavorableDays: number;
  isForecast: boolean;
}

export interface BlitecastMatrixResult {
  level: BlitecastMatrixLevel;
  status: 'no_signal' | 'warning' | 'elevated_pressure' | 'high_pressure';
  last7DaysSV: number;
  last7DaysHyreFavorableDays: number;
  historicalSprayIntervalDays: 7 | 5 | null; // Historical 1975 potato reference only, never modern fungicide advice
}

export interface BlitecastDailyPoint {
  localDate: string;
  isForecast: boolean;
  dailySV: number;
  dailyPreliminarySV: number;
  hasPreliminaryPeriod: boolean;
  cumulativeSV: number;
  periodsEndingToday: number;
  hyre: HyreDailyResult;
  last7DaysSV: number;
  last7DaysHyreFavorableDays: number;
  firstSignalActive: boolean;
  matrixResult: BlitecastMatrixResult | null;
  hasIncompleteData: boolean;
}

export interface BlitecastForecastResult {
  config: BlitecastConfig;
  fieldTimeZone: string;
  effectiveStartDate: string;
  vegetationStartMissing: boolean;
  confirmedLateBlightNearby: boolean;

  // Threshold constants
  wallinThresholdSV: 18;
  hyreThresholdDays: 10;

  // Historical vs forecast separated seasonal totals (NEVER reset on fungicide sprays)
  historicalCumulativeSV: number;
  forecastAddedSV: number;
  projectedCumulativeSV: number;
  wallinProgressBarPercent: number; // Clamped 0..100% for graphical bar only (NOT infection probability)

  historicalHyreFavorableDays: number;
  projectedHyreFavorableDays: number;
  historicalConsecutiveHyreDays: number;
  projectedConsecutiveHyreDays: number;
  maxConsecutiveHyreDays: number;

  // Rolling 7-day metrics (current observed & end-of-forecast projected)
  currentLast7DaysSV: number;
  currentLast7DaysHyreDays: number;
  projectedLast7DaysSV: number;
  projectedLast7DaysHyreDays: number;

  // First signal & symptom window (7–14 days, NOT a waiting period before protection)
  firstSignalReached: boolean;
  firstSignalAlreadyReachedBeforeForecast: boolean;
  firstSignalDate: string | null;
  firstSignalIsForecast: boolean;
  firstSignalTrigger: BlitecastFirstSignalTrigger;
  symptomWindowStartDate: string | null;
  symptomWindowEndDate: string | null;

  // Post-first-signal matrix results
  currentMatrixResult: BlitecastMatrixResult | null;
  projectedMatrixResult: BlitecastMatrixResult | null;

  // Overall status & explanation key
  currentRiskStatus: BlitecastRiskStatus;
  projectedRiskStatus: BlitecastRiskStatus;
  explanationCode:
    | 'confirmed_nearby'
    | 'high_pressure'
    | 'elevated_pressure'
    | 'post_alert_warning'
    | 'post_alert_no_signal'
    | 'first_signal_wallin'
    | 'first_signal_hyre'
    | 'first_signal_both'
    | 'pre_threshold_monitoring';

  // Last RH >= 90% period diagnostics
  lastHumidityPeriod: WallinHumidityPeriod | null;
  wallinPeriods: WallinHumidityPeriod[];

  // Daily series (full season from effectiveStartDate and display window)
  dailySeries: BlitecastDailyPoint[];
  displaySeries: BlitecastDailyPoint[];

  // Data quality & reliability tracking
  qualitySummary: {
    hasIncompleteHistory: boolean;
    historyStartsAfterVegetationDate: boolean;
    earliestAvailableDate: string | null;
    missingHourlyGapsCount: number;
    totalMissingHours: number;
    unknownHumidityHours: number;
    incompleteHyreDaysCount: number;
    incompleteWallinPeriodsCount: number;
    hasOngoingPreliminaryPeriod: boolean;
    warnings: (
      | 'VEGETATION_START_MISSING'
      | 'INCOMPLETE_HISTORY_COVERAGE'
      | 'MISSING_HOURLY_DATA'
      | 'INCOMPLETE_HYRE_WINDOW'
      | 'ONGOING_PRELIMINARY_PERIOD'
    )[];
  };
}

export type BacterialSpotThresholdPreset = 0.05 | 0.1 | 0.15 | 0.25;

export interface BacterialSpotConfig {
  threshold: BacterialSpotThresholdPreset; // default: 0.15 (experimental starting threshold)
  vegetationStartDate?: string;
  lastConfirmedApplicationDate?: string;
}

export interface BacterialSpotDailyPoint {
  localDate: string;
  isForecast: boolean;
  meanTempC: number | null;
  leafWetnessHours: number | null;
  dailySE: number | null;
  cycleAccumulatedSE: number;
  seasonAccumulatedSE: number; // Never resets during season
  isExtrapolated: boolean; // Outside experimental matrix (T: 15..30°C, H: 6..48h)
  outsideModelRange: boolean; // T <= 8°C or T >= 32°C -> 0 with flag
  isConfirmedApplicationDay: boolean;
  status: 'ok' | 'outside_model_range' | 'incomplete';
}

export interface BacterialSpotForecastResult {
  modelId: 'bacterial_spot_marcuzzo_2009';
  scientificTier: 'validated_model';
  config: BacterialSpotConfig;
  cultivationType: CultivationType;
  usesIndoorSensorData: boolean;
  activeThreshold: BacterialSpotThresholdPreset;
  effectiveStartDate: string;
  cycleStartDate: string;
  /**
   * Explicitly marks when post-application SE cycle reset is active.
   * Original Marcuzzo (2009) models cumulative daily SE; resetting cycle SE after an executed
   * bactericide application is an experimental cycle-tracking convention, while seasonAccumulatedSE
   * NEVER resets during the season.
   */
  isExperimentalCycleReset?: boolean;
  executedApplicationDatesUsed?: string[];
  historicalCycleSE: number;
  forecastAddedSE: number;
  projectedCycleSE: number;
  seasonAccumulatedSE: number; // Never resets
  thresholdReached: boolean;
  thresholdAlreadyReachedBeforeForecast: boolean;
  thresholdCrossingDate: string | null;
  thresholdCrossingIsForecast: boolean;
  trend: 'increasing' | 'stable';
  dailySeries: BacterialSpotDailyPoint[];
  displaySeries: BacterialSpotDailyPoint[];
  reasonCodes: string[];
  scientificSources: string[];
  qualitySummary: {
    dataCompletenessPercent: number;
    incompleteDaysCount: number;
    extrapolatedDaysCount: number;
    outsideModelRangeDaysCount: number;
    hasIncompleteHistory: boolean;
    warnings: string[];
  };
}

export interface HeuristicThresholdsConfig {
  bacterialSpeck48hHours: number; // default: 12
  botrytis48hHours: number;       // default: 10
  leafMold48hHours: number;       // default: 12
  powderyMildew48hHours: number;  // default: 16
}

export type HeuristicRiskLevel = 'low' | 'moderate' | 'elevated';

export interface BacterialSpeckForecastResult {
  modelId: 'bacterial_speck_heuristic';
  scientificTier: 'heuristic_model';
  cultivationType: CultivationType;
  usesIndoorSensorData: boolean;
  overheadIrrigation: boolean;
  warningThreshold48h: number;
  currentFavorable24h: number;
  currentFavorable48h: number;
  currentFavorable72h: number;
  projectedPeakFavorable24h: number;
  projectedPeakFavorable48h: number;
  projectedPeakFavorable72h: number;
  optimalHours48h: number;
  rainSplashHours72h: number;
  maxContinuousWetHours: number;
  latestContinuousWetHours: number;
  currentLevel: HeuristicRiskLevel;
  projectedLevel: HeuristicRiskLevel;
  trend: 'increasing' | 'decreasing' | 'stable';
  reasonCodes: string[];
  scientificSources: string[];
  qualitySummary: {
    dataCompletenessPercent: number;
    missingOrUnknownHours: number;
    hasIncompleteData: boolean;
    warnings: string[];
  };
}

export interface BotrytisForecastResult {
  modelId: 'botrytis_heuristic';
  scientificTier: 'heuristic_model';
  cultivationType: CultivationType;
  usesIndoorSensorData: boolean;
  cropStage: CropGrowthStage;
  damagedTissuesPresent: boolean;
  warningThreshold48h: number;
  currentWet18to24_24h: number;
  currentWet18to24_48h: number;
  projectedPeakWet18to24_24h: number;
  projectedPeakWet18to24_48h: number;
  condensationHours48h: number;
  highRhHours48h: number;
  maxContinuousWetHours: number;
  latestContinuousWetHours: number;
  currentLevel: HeuristicRiskLevel;
  projectedLevel: HeuristicRiskLevel;
  trend: 'increasing' | 'decreasing' | 'stable';
  reasonCodes: string[];
  scientificSources: string[];
  qualitySummary: {
    dataCompletenessPercent: number;
    missingOrUnknownHours: number;
    hasIncompleteData: boolean;
    warnings: string[];
  };
}

export interface LeafMoldForecastResult {
  modelId: 'leaf_mold_heuristic';
  scientificTier: 'heuristic_model';
  cultivationType: CultivationType;
  usesIndoorSensorData: boolean;
  warningThreshold48h: number;
  currentRh85Hours24h: number;
  currentRh85Hours48h: number;
  currentRh85Hours72h: number;
  currentFavorable24h: number; // RH >= 85% & 20–25°C
  currentFavorable48h: number;
  currentFavorable72h: number;
  projectedPeakFavorable24h: number;
  projectedPeakFavorable48h: number;
  projectedPeakFavorable72h: number;
  maxContinuousHighRhHours: number;
  latestContinuousHighRhHours: number;
  currentLevel: HeuristicRiskLevel;
  projectedLevel: HeuristicRiskLevel;
  trend: 'increasing' | 'decreasing' | 'stable';
  reasonCodes: string[];
  scientificSources: string[];
  qualitySummary: {
    dataCompletenessPercent: number;
    missingOrUnknownHours: number;
    hasIncompleteData: boolean;
    warnings: string[];
  };
}

export interface PowderyMildewForecastResult {
  modelId: 'powdery_mildew_indicators';
  scientificTier: 'heuristic_model';
  cultivationType: CultivationType;
  usesIndoorSensorData: boolean;
  cropStage: CropGrowthStage;
  warningThreshold48h: number;
  currentFavorable24h: number;
  currentFavorable48h: number;
  currentFavorable72h: number;
  projectedPeakFavorable24h: number;
  projectedPeakFavorable48h: number;
  projectedPeakFavorable72h: number;
  optimalWarmModerateRhHours48h: number;
  maxContinuousFavorableHours: number;
  meanWindowTempC: number | null;
  meanWindowRh: number | null;
  currentLevel: HeuristicRiskLevel;
  projectedLevel: HeuristicRiskLevel;
  trend: 'increasing' | 'decreasing' | 'stable';
  reasonCodes: string[];
  scientificSources: string[];
  qualitySummary: {
    dataCompletenessPercent: number;
    missingOrUnknownHours: number;
    hasIncompleteData: boolean;
    warnings: string[];
  };
}

export interface OtherDiseasesForecastBundle {
  bacterialSpot?: BacterialSpotForecastResult | null;
  bacterialSpeck?: BacterialSpeckForecastResult | null;
  botrytis?: BotrytisForecastResult | null;
  leafMold?: LeafMoldForecastResult | null;
  powderyMildew?: PowderyMildewForecastResult | null;
}

export type FungicideMobility =
  | 'contact'
  | 'translaminar'
  | 'systemic_acropetal'
  | 'systemic_ambimobile'
  | 'mixed'
  | 'unknown';

export type FungicideApplicationStatus = 'planned' | 'executed';

export type FungicideParameterSource =
  | 'manual_label'
  | 'harvest_consulting_catalog'
  | 'migrated_legacy_date'
  | 'unknown';

export type FungicideEvaluationMode = 'basic' | 'experimental';

export type ProtectionBasicStatus =
  | 'active'
  | 'approaching_end'
  | 'expired'
  | 'unknown_duration'
  | 'no_application';

export type ProtectionInfectionRiskLevel = 'high' | 'moderate' | 'low' | 'unknown';

export interface FungicideApplicationEntry {
  id: string;
  /** Optional field identifier for strict multi-field isolation (legacy entries without fieldId are migrated safely). */
  fieldId?: string;
  /** Optional season identifier for strict multi-season isolation within the same field. */
  seasonId?: string;
  /** Optional farm identifier from Harvest Consulting shared DB. */
  farmId?: string;
  applicationDate: string; // 'YYYY-MM-DD' in field local timezone
  applicationTime?: string | null; // Optional 'HH:mm' in field local timezone
  productName: string;
  /** Optional label/applied rate string from Crop Protection or manual entry (e.g., '2.5 кг/га', '0.6 л/га'). */
  applicationRate?: string | null;
  activeIngredients: string[];
  targetDiseases: ExtendedDiseaseKey[];
  mobility: FungicideMobility;
  expectedProtectionDays: number | null; // Per label; never fabricated
  rainfastnessHours: number | null; // Time required for binding/absorption per label
  minRetreatmentIntervalDays: number | null;
  preHarvestIntervalDays: number | null; // PHI (строк очікування)
  maxApplicationsPerSeason?: number | null;
  fracGroups: string[];
  status: FungicideApplicationStatus;
  parameterSource: FungicideParameterSource;
  /** Origin of this journal entry: manually entered in Disease Forecaster or read-only synced from Crop Protection. */
  entrySource?: 'manual' | 'crop_protection';
  /** Read-only provenance identifiers for entries synced from Crop Protection `operational_plans`. */
  sourceOperationalPlanId?: string;
  sourceOperationalId?: string;
  sourceTreatmentNumber?: number;
  sourceOperationalStatus?: CropProtectionOperationalStatus;
  /** Shared identifier grouping multiple fungicides applied together in a single tank mix. */
  tankMixGroupId?: string;
  tankMixSize?: number;
  isInterimTreatment?: boolean;
  /** Optional ISO timestamp when this entry was last synced from Crop Protection. */
  syncedAtIso?: string;
  notes?: string;
  /**
   * Optional experimental parameters — strictly user/catalog supplied, never fabricated.
   * NOTE: experimentalHalfLifeDays is a protective-index decay parameter, NOT chemical a.i. half-life.
   */
  experimentalHalfLifeDays?: number | null;
  experimentalR50Mm?: number | null;
  laiAtApplication?: number | null;
}

/**
 * Architectural contract for future Harvest Consulting crop protection product catalog integration.
 */
export interface FungicideProductCatalogEntry {
  catalogId: string;
  source: 'harvest_consulting_catalog';
  productName: string;
  activeIngredients: string[];
  targetDiseases: ExtendedDiseaseKey[];
  mobility: FungicideMobility;
  expectedProtectionDays: number | null;
  rainfastnessHours: number | null;
  minRetreatmentIntervalDays: number | null;
  preHarvestIntervalDays: number | null;
  maxApplicationsPerSeason: number | null;
  fracGroups: string[];
  experimentalHalfLifeDays?: number | null;
  experimentalR50Mm?: number | null;
  labelRevisionDate?: string;
}

export interface FungicideCatalogProvider {
  providerName: string;
  searchProducts: (query: string) => Promise<FungicideProductCatalogEntry[]>;
  getProductById: (catalogId: string) => Promise<FungicideProductCatalogEntry | null>;
}

export interface FungicideProtectionConfig {
  evaluationMode: FungicideEvaluationMode;
  currentLai?: number | null;
  plannedHarvestDate?: string | null;
  confirmedDiseaseSymptoms?: Partial<Record<ExtendedDiseaseKey, boolean>>;
}

export interface FungicideRainAnalysis {
  rainBeforeRainfastnessMm: number | null;
  rainAfterRainfastnessMm: number | null;
  totalAccumulatedRainMm: number;
  observedRainMm: number;
  forecastRainMm: number;
  maxHourlyIntensityMmPerHr: number;
  rainEventCount: number;
  rainStartedBeforeRainfastness: boolean;
  hasMissingRainHours: boolean;
}

export interface FungicideSolarAnalysis {
  accumulatedSolarWhPerM2: number;
  accumulatedSolarMjPerM2: number;
  observedSolarMjPerM2: number;
  forecastSolarMjPerM2: number;
  validRadiationHours: number;
  missingRadiationHours: number;
}

export interface ExperimentalProtectionIndexResult {
  isExperimental: true;
  canComputeFullPI: boolean;
  pi: number | null; // 0..100 when all required params known, else null
  kt: number | null; // 0..1
  kr: number | null; // 0..1
  kg: number | null; // 0..1
  missingParameters: string[];
}

export interface FungicideComplianceStatus {
  minIntervalDays: number | null;
  daysUntilMinIntervalMet: number | null;
  minIntervalViolatedIfSprayedNow: boolean;
  preHarvestIntervalDays: number | null;
  phiSafeIfSprayedNow: boolean | null;
  seasonProductApplicationsCount: number;
  maxApplicationsPerSeason: number | null;
  maxApplicationsReached: boolean;
  recentFracGroups: string[];
  consecutiveSameFracWarning: boolean;
  missingLabelFields: string[];
}

export type ProtectionRecommendationActionCode =
  | 'CONFIRMED_SYMPTOMS_URGENT_REVIEW'
  | 'HIGH_RISK_UNPROTECTED_EVALUATE'
  | 'HIGH_RISK_PROTECTION_ENDING_EVALUATE'
  | 'HIGH_RISK_CHECK_CONSTRAINTS'
  | 'MODERATE_RISK_MONITOR'
  | 'PROTECTED_MONITOR'
  | 'LOW_RISK_NO_ACTION_NEEDED'
  | 'INCOMPLETE_DATA_VERIFY';

export interface ProtectionActionRecommendation {
  actionCode: ProtectionRecommendationActionCode;
  severity: 'critical' | 'warning' | 'caution' | 'info';
  infectionRiskLevel: ProtectionInfectionRiskLevel;
  reasonCodes: string[];
  constraintWarningCodes: string[];
  confirmedSymptomsPresent: boolean;
}

export interface DiseaseProtectionTimelinePoint {
  localDate: string;
  dataSource: 'observed' | 'forecast';
  infectionRiskIndex: number | null; // 0..100 visual risk level; never lowered by fungicide
  infectionRiskLevel: ProtectionInfectionRiskLevel;
  actualProtectionStatus: ProtectionBasicStatus;
  plannedScenarioProtectionStatus: ProtectionBasicStatus;
  actualActiveProtection: boolean;
  plannedScenarioActiveProtection: boolean;
  executedApplicationOnDay: boolean;
  plannedApplicationOnDay: boolean;
  dailyRainMm: number;
}

export interface DiseaseProtectionEvaluation {
  disease: ExtendedDiseaseKey;
  infectionRiskLevel: ProtectionInfectionRiskLevel;
  lastExecutedApplication: FungicideApplicationEntry | null;
  nextPlannedApplication: FungicideApplicationEntry | null;
  totalExecutedApplicationsForDisease: number;
  daysSinceApplication: number | null;
  expectedProtectionEndDate: string | null;
  remainingProtectionDays: number | null;
  basicStatus: ProtectionBasicStatus;
  forecastScenarioStatus: ProtectionBasicStatus;
  rainAnalysis: FungicideRainAnalysis | null;
  solarAnalysis: FungicideSolarAnalysis | null;
  experimentalIndex: ExperimentalProtectionIndexResult | null;
  compliance: FungicideComplianceStatus;
  recommendation: ProtectionActionRecommendation;
  warningCodes: string[];
  parameterReliability: {
    source: FungicideParameterSource;
    completenessLabel: 'complete' | 'partial' | 'unknown';
    missingFields: string[];
  };
  dailyTimeline: DiseaseProtectionTimelinePoint[];
}

export interface FungicideProtectionSummary {
  evaluationMode: FungicideEvaluationMode;
  referenceDate: string;
  journalEntriesCount: number;
  executedCount: number;
  plannedCount: number;
  migratedFromLegacyDate: boolean;
  byDisease: Partial<Record<ExtendedDiseaseKey, DiseaseProtectionEvaluation>>;
}

/**
 * Verified tank-mix compatibility record supplied explicitly by an external catalog or agronomist.
 * The planner NEVER fabricates compatibility records when missing.
 */
export interface TankMixCompatibilityRule {
  productA: string;
  productB: string;
  compatible: boolean;
  verifiedSource: string;
  cropRegistered?: boolean;
  countryRegistered?: string;
  notes?: string;
}

export interface PredictionInput {
  fieldId?: string;
  lat: number;
  lon: number;
  plantingDate: string;
  harvestDate: string;
  selectedDiseases: string[];
  mode: 'forecast' | 'archive';
  lastApplicationDate?: string;
  leafWetnessConfig?: LeafWetnessConfig;
  tomcastConfig?: Partial<TomcastConfig>;
  blitecastConfig?: Partial<BlitecastConfig>;
  cultivationContext?: Partial<CultivationContext>;
  bacterialSpotConfig?: Partial<BacterialSpotConfig>;
  heuristicThresholds?: Partial<HeuristicThresholdsConfig>;
  fungicideJournal?: FungicideApplicationEntry[];
  fungicideProtectionConfig?: Partial<FungicideProtectionConfig>;
  /**
   * Optional explicitly verified tank-mix compatibility rules.
   * When absent or unverified for a product pair, treatments are NEVER silently auto-merged.
   */
  verifiedTankMixRules?: TankMixCompatibilityRule[];
  /**
   * Optional comparative/experimental mode to inspect legacy heuristic outputs alongside
   * the unified scientific models. NEVER drives the primary calendar or recommendations.
   */
  useLegacyComparativeMode?: boolean;
}

export interface WeatherWarning {
  code:
    | 'ARCHIVE_SOURCE_UNAVAILABLE'
    | 'FORECAST_SOURCE_UNAVAILABLE'
    | 'ARCHIVE_DELAY_GAP'
    | 'MISSING_HOURS'
    | 'INCOMPLETE_DATA'
    | 'PRECIPITATION_MISMATCH'
    | 'ARCHIVE_FUTURE_CLAMPED';
  source?: WeatherDataSource;
  periodStart?: string; // 'YYYY-MM-DD'
  periodEnd?: string;   // 'YYYY-MM-DD'
  details?: string;
  count?: number;
}

export interface MissingHourRange {
  startUtcIso: string;
  endUtcIso: string;
  missingHours: number;
}

export interface WeatherMetadata {
  timezone: string;
  timezoneAbbreviation: string;
  utcOffsetSeconds: number;
  latitude: number;
  longitude: number;
  sourcesUsed: WeatherDataSource[];
  fetchedAtUtc: string;
  fieldToday: string; // 'YYYY-MM-DD' in field local timezone
  contextPeriod: {
    startDate: string;
    endDate: string;
  } | null;
  requestedPeriod: {
    startDate: string;
    endDate: string;
  };
  leafWetnessConfig?: LeafWetnessConfig;
  units: {
    temperature: '°C';
    humidity: '%';
    dewPoint: '°C';
    precipitation: 'mm';
    rain: 'mm';
    windSpeed: 'km/h';
    windGusts: 'km/h';
    shortwaveRadiation: 'W/m²';
    vapourPressureDeficit: 'kPa';
  };
  qualitySummary: {
    totalExpectedHours: number;
    totalObservedHours: number;
    totalValidCoreHours: number;
    completenessPercent: number;
    duplicateRecordsRemoved: number;
    missingHoursCount: number;
    missingRanges: MissingHourRange[];
    invalidValuesCount: number;
    insufficientDataDaysCount: number;
    precipitationMismatchDays: string[];
  };
  warnings: WeatherWarning[];
}

export interface DailyData {
  date: Date;
  localDate: string; // 'YYYY-MM-DD' in field local timezone
  wetHours: number; // Synchronized with totalWetHours from selected LWD method
  condHours: number; // For late blight
  grayMoldFavorableHours: number;
  alternariaFavorableHours: number;
  bacteriosisFavorableHours: number;
  rain?: number;

  // Extended daily aggregates (Stage 1)
  minTemp: number | null;
  maxTemp: number | null;
  avgTemp: number | null;
  minHumidity: number | null;
  maxHumidity: number | null;
  avgHumidity: number | null;
  precipitationSum: number | null;
  apiDailyPrecipitationSum: number | null;
  precipitationConsistency: PrecipitationConsistency;
  precipitationDiscrepancyMm: number | null;
  rh90Hours: number; // Kept strictly separate from totalWetHours for future BLITECAST
  rainHours: number;
  expectedHours: number;
  observedHours: number;
  validCoreHours: number;
  completenessPercent: number;
  isContextDay?: boolean;
  modelDataStatus: Record<DiseaseKey, ModelDataStatus>;

  // Daily Leaf Wetness Duration metrics (Stage 2)
  totalWetHours: number;
  maxConsecutiveWetHours: number;
  meanWetTemperature: number | null;
  minWetTemperature: number | null;
  maxWetTemperature: number | null;
  wetPeriodsCount: number;
  rainWetHours: number;
  estimatedDewHours: number;
  highHumidityWetHours: number;
  unknownWetnessHours: number;
  dataCompleteness: number;
  isLwdIncomplete: boolean;
}

export interface HourlyData {
  // Canonical UTC & field local timestamps
  timestampUtc: number; // Unix seconds (UTC)
  timestampUtcIso: string;
  localDate: string; // 'YYYY-MM-DD' in field local timezone
  localHour: number; // 0..23 in field local timezone
  localMinute: number; // 0..59 in field local timezone
  localTimeLabel: string; // 'HH:mm' in field local timezone

  // Legacy-compatible fields
  date: Date;
  hour: number;

  // Meteorological parameters (null when missing/invalid; never auto-replaced with 0)
  temperature: number | null;
  humidity: number | null;
  dewPoint: number | null;
  precipitation: number | null;
  rain: number | null;
  windspeed: number | null;
  windSpeed: number | null;
  windGusts: number | null;
  shortwaveRadiation: number | null;
  vapourPressureDeficit: number | null;

  // Provenance & Quality Control
  source: WeatherDataSource;
  quality: HourlyQualityStatus;
  dataQuality: HourlyQualityStatus;
  qualityIssues: string[];
  isContextPeriod?: boolean;

  // Leaf Wetness Duration fields (Stage 2)
  leafWetnessState: LeafWetnessState;
  leafWetnessReason: LeafWetnessReason;
  wetnessMethod: LeafWetnessMethod;
  dewPointDepression: number | null;
  consecutiveWetHours: number;
  wetPeriodId: string | null;
  measurementSource: LeafWetnessMeasurementSource;
}

export interface RainData {
  date: Date;
  localDate: string;
  rain: number;
  precipitationSum?: number | null;
}

export interface SprayTreatment {
  Дата: string;
  localDate?: string;
  Препарат: string;
  Рекомендація: React.ReactNode;
  Інтервал: number;
  'Рекомендовані години': string;
  backData: {
    rain: number;
    condHours: number;
    hasInsufficientData?: boolean;
  };
}

export type TreatmentUrgencyLevel = 'urgent' | 'standard' | 'advisory';

export type TreatmentMergeStatus =
  | 'standalone'
  | 'merged_verified'
  | 'potential_merge_requires_confirmation'
  | 'kept_separate_urgent_or_window'
  | 'kept_separate_incompatible';

export interface PotentialMergeAdvisory {
  candidateDate: string;
  targetDiseases: ExtendedDiseaseKey[];
  candidateProducts: string[];
  dayDifference: number;
  compatibilityStatus: 'verified_compatible' | 'unverified_requires_confirmation' | 'incompatible';
  requiresAgronomistConfirmation: boolean;
  canAutoMerge: boolean;
  reasonCodes: string[];
  /** Exact user-facing notice when agronomist confirmation is needed */
  confirmationNotice?: string;
}

export interface UnifiedDiseaseRiskSummary {
  disease: ExtendedDiseaseKey;
  sourceModel:
    | 'blitecast'
    | 'tomcast'
    | 'marcuzzo_2009'
    | 'bacterial_speck_48h'
    | 'botrytis_48h'
    | 'leaf_mold_48h'
    | 'powdery_mildew_48h';
  scientificTier: ScientificModelTier;
  /** Independent meteorological infection risk (NEVER lowered by fungicide sprays) */
  infectionRiskLevel: ProtectionInfectionRiskLevel;
  hasInsufficientData: boolean;
  insufficientDataDaysCount: number;
  riskDays: RiskDay[];
  recommendedActionDates: string[];
  urgency: TreatmentUrgencyLevel;
  suppressedByActiveProtection: boolean;
  suppressionReasonCode?: string;
}

export interface IntegratedTreatment {
  Номер: number;
  Дата: string;
  localDate?: string;
  Препарат: string;
  Рекомендація: React.ReactNode[];
  backData: {
    rain: number;
    condHours: number;
    hasInsufficientData?: boolean;
  };
  Хвороби: string;
  urgency?: TreatmentUrgencyLevel;
  sourceModels?: string[];
  suitableWindowAvailable?: boolean;
  mergeStatus?: TreatmentMergeStatus;
  requiresAgronomistConfirmation?: boolean;
  potentialMergeAdvisory?: PotentialMergeAdvisory | null;
  advisoryReasonCodes?: string[];
}

export interface DiseaseSummary {
  name: string;
  riskDates: (Date | string)[];
}

export interface RiskDay {
  date: Date;
  localDate?: string;
  favorableHours: number;
}

export interface LegacyComparativeSnapshot {
  lateBlight: SprayTreatment[];
  diseaseRiskDays: Record<string, number>;
  isExperimentalComparativeOnly: true;
}

export interface PredictionResult {
  inputs: PredictionInput;
  lateBlight: SprayTreatment[];
  otherDiseases: {
    name: string;
    entries: SprayTreatment[];
  }[];
  integratedSystem: IntegratedTreatment[];
  /** Single source of truth for disease risk assessments across UI, calendar, and recommendations */
  unifiedDiseaseRisks?: Partial<Record<ExtendedDiseaseKey, UnifiedDiseaseRiskSummary>>;
  /** Explicit potential merge advisories requiring agronomist confirmation (never silently merged) */
  potentialMergeAdvisories?: PotentialMergeAdvisory[];
  /** Optional legacy heuristic comparison ONLY populated when inputs.useLegacyComparativeMode === true */
  legacyComparative?: LegacyComparativeSnapshot | null;
  diagnostics: DailyData[];
  contextDiagnostics?: DailyData[];
  rainDaily: RainData[];
  hourlyData: HourlyData[];
  wetPeriods?: WetPeriod[];
  suitableHours: Record<string, string[]>;
  diseaseRiskDays: Record<string, number>;
  diseaseInsufficientDataDays?: Record<string, number>;
  allRiskDays: { diseaseName: string; riskDays: RiskDay[] }[];
  weatherMeta?: WeatherMetadata;
  tomcast?: TomcastForecastResult | null;
  blitecast?: BlitecastForecastResult | null;
  otherDiseaseModels?: OtherDiseasesForecastBundle | null;
  fungicideProtection?: FungicideProtectionSummary | null;
}

// ============================================================================
// Stage 7: Historical Testing & Field Validation System Types
// ============================================================================

export type CultivationTypeOption = 'open_field' | 'protected_greenhouse' | 'high_tunnel';

export type HistoricalAnalysisMode =
  | 'retrospective_historical'
  | 'as_of_simulation'
  | 'point_in_time_forecast'
  | 'historical_forecast_verification';

export type DatasetSplitRole = 'unassigned' | 'calibration' | 'validation';

export type FieldObservationStatus = 'no_symptoms' | 'suspected' | 'confirmed';

export type DiseaseSeverityScale = 'percent_0_100' | 'scale_0_5';

export interface FieldProfile {
  id: string;
  name: string;
  lat: number;
  lon: number;
  defaultHybrid?: string;
  defaultCultivationType: CultivationTypeOption;
}

export interface FieldObservationPhoto {
  id: string;
  name: string;
  dataUrl: string;
  addedAtIso: string;
}

export interface FieldObservation {
  id: string;
  fieldId: string;
  date: string; // 'YYYY-MM-DD'
  time?: string; // Optional 'HH:mm'
  crop: string;
  hybrid: string;
  growthStage: CropGrowthStage;
  disease: ExtendedDiseaseKey;
  diagnosisStatus: FieldObservationStatus;
  inspectedPlants: number | null;
  affectedPlants: number | null;
  /** DiseaseIncidence = affectedPlants / inspectedPlants * 100 (NEVER equated with severity) */
  diseaseIncidencePercent: number | null;
  /** Separate severity assessment (NEVER merged with incidence) */
  severityScore: number | null;
  severityScale: DiseaseSeverityScale;
  photos: FieldObservationPhoto[];
  agronomistComment: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface FieldObservationValidationError {
  field: string;
  code:
    | 'INVALID_DATE'
    | 'INVALID_FIELD'
    | 'INVALID_DISEASE'
    | 'INVALID_STATUS'
    | 'INVALID_INSPECTED_PLANTS'
    | 'INVALID_AFFECTED_PLANTS'
    | 'AFFECTED_EXCEEDS_INSPECTED'
    | 'INVALID_SEVERITY';
  message: string;
}

export interface HistoricalSeasonConfig {
  fieldId: string;
  fieldName: string;
  lat: number;
  lon: number;
  year: number;
  plantingDate: string; // Seedling transplanting date 'YYYY-MM-DD'
  endDate: string; // Vegetation end date 'YYYY-MM-DD'
  displayStartDate?: string; // Optional display sub-window start (NEVER resets seasonal indices)
  displayEndDate?: string; // Optional display sub-window end (NEVER resets seasonal indices)
  hybrid: string;
  cultivationType: CultivationTypeOption;
  selectedDiseases: ExtendedDiseaseKey[];
  analysisMode: HistoricalAnalysisMode;
  /** Required for 'as_of_simulation' / 'point_in_time_forecast'; strictly forbids using weather after this date */
  forecastAsOfDate?: string;
  /** Optional 'HH:mm' cutoff in field local timezone for sub-day cutoff precision */
  forecastAsOfTime?: string;
  /** Indicates whether genuine archived historical weather forecasts generated on past dates are supplied */
  hasHistoricalForecastArchive?: boolean;
  datasetSplitRole: DatasetSplitRole;
  leafWetnessConfig?: LeafWetnessConfig;
  tomcastConfig?: Partial<TomcastConfig>;
  blitecastConfig?: Partial<BlitecastConfig>;
  bacterialSpotConfig?: Partial<BacterialSpotConfig>;
  heuristicThresholds?: Partial<HeuristicThresholdsConfig>;
  fungicideProtectionConfig?: Partial<FungicideProtectionConfig>;
}

export interface ExperimentalCalibrationParams {
  tomcastFirstThreshold?: number;
  tomcastSubsequentThreshold?: number;
  blitecastWallinThresholdSV?: number;
  blitecastHyreThresholdDays?: number;
  bacterialSpotThresholdSE?: number;
  bacterialSpeck48hHours?: number;
  botrytis48hHours?: number;
  leafMold48hHours?: number;
  powderyMildew48hHours?: number;
}

export type AlertEpisodeClassification =
  | 'confirmed_lead'
  | 'protected_no_symptoms'
  | 'unconfirmed_alert'
  | 'insufficient_scouting'
  | 'censored_end_of_season';

export interface AlertEpisode {
  id: string;
  modelId: string;
  disease: ExtendedDiseaseKey;
  startDate: string;
  endDate: string;
  peakDate: string;
  peakValue: number | null;
  triggerType: string;
  expectedSymptomWindowDays: [number, number];
  symptomWindowStart: string;
  symptomWindowEnd: string;
  classification: AlertEpisodeClassification;
  matchedObservationId?: string;
  matchedObservationDate?: string;
  relevantExecutedSprayIds: string[];
}

export interface ModelValidationMetrics {
  modelId: string;
  modelName: string;
  modelVersion: string;
  disease: ExtendedDiseaseKey;
  isScientificValidatedModel: boolean;
  dateFirstAlert: string | null;
  dateFirstConfirmedDetection: string | null;
  /** LeadTime = DateFirstConfirmedDetection - DateFirstRelevantAlert (negative if symptoms preceded alert) */
  leadTimeDays: number | null;
  symptomsBeforeFirstAlert: boolean;
  independentAlertEpisodesCount: number;
  alertEpisodes: AlertEpisode[];
  confirmedObservationsCount: number;
  suspectedObservationsCount: number;
  noSymptomsObservationsCount: number;
  missedConfirmedCasesCount: number;
  protectedAlertEpisodesCount: number;
  unconfirmedAlertsCount: number;
  insufficientScoutingAlertsCount: number;
  censoredAlertsCount: number;
  scoutedDaysCount: number;
  seasonDaysCount: number;
  /** Completeness of field scouting records across the season (unrecorded days are NEVER treated as disease-free) */
  observationCompletenessPercent: number;
  /** Strict guard: NEVER compute statistical reliability with insufficient confirmed observations */
  reliabilityCalculable: boolean;
  reliabilityInsufficientReason: string | null;
  detectionRatePercent: number | null;
  confirmedAlertSharePercent: number | null;
  hasIncompleteWeather: boolean;
  weatherCompletenessPercent: number;
}

export interface HistoricalSeasonDayPoint {
  localDate: string;
  precipitationMm: number | null;
  avgTemp: number | null;
  wetHours: number;
  rh90Hours: number;
  weatherCompletenessPercent: number;
  isWeatherIncomplete: boolean;
  // Disease model daily & cumulative indices (NEVER reset by display window changes)
  tomcastDailyDSV: number | null;
  tomcastCumulativeDSV: number | null;
  tomcastSeasonDSV: number | null;
  tomcastThresholdReached: boolean;
  blitecastDailySV: number | null;
  blitecastCumulativeSV: number | null;
  blitecastHyreFavorable: boolean;
  blitecastHyreCumulativeDays: number | null;
  blitecastFirstSignalActive: boolean;
  blitecastMatrixLevel: BlitecastMatrixLevel | null;
  bacterialSpotDailySE: number | null;
  bacterialSpotCumulativeSE: number | null;
  bacterialSpotThresholdReached: boolean;
  bacterialSpeck48hHours: number | null;
  bacterialSpeckAlert: boolean;
  botrytis48hHours: number | null;
  botrytisAlert: boolean;
  leafMold48hHours: number | null;
  leafMoldAlert: boolean;
  powderyMildew48hHours: number | null;
  powderyMildewAlert: boolean;
  // Protection & spray overlay (executed vs planned strictly separated)
  executedSprayIds: string[];
  plannedSprayIds: string[];
  protectedDiseases: ExtendedDiseaseKey[];
  // Field observations on this date
  observationIds: string[];
  confirmedDiseasesOnDate: ExtendedDiseaseKey[];
  suspectedDiseasesOnDate: ExtendedDiseaseKey[];
  noSymptomsDiseasesOnDate: ExtendedDiseaseKey[];
}

export interface HistoricalSeasonAnalysisResult {
  config: HistoricalSeasonConfig;
  effectiveStartDate: string;
  effectiveEndDate: string;
  displayStartDate: string;
  displayEndDate: string;
  analysisMode: HistoricalAnalysisMode;
  /** Canonical normalized validation mode clearly distinguishing the 3 verification paradigms */
  canonicalValidationMode?:
    | 'retrospective_historical'
    | 'as_of_simulation'
    | 'historical_forecast_verification';
  forecastAsOfDate: string | null;
  forecastAsOfTime?: string | null;
  futureDataExcludedAfterDate: string | null;
  /** True when user requested historical forecast verification without an actual forecast archive */
  historicalForecastArchiveUnavailable?: boolean;
  historicalForecastNoticeCode?: string | null;
  fieldTimeZone: string;
  weatherSourceSummary: string;
  weatherMeta: WeatherMetadata;
  hourlyData: HourlyData[];
  /** Full-season daily timeline (complete seasonal accumulations) */
  fullSeasonTimeline: HistoricalSeasonDayPoint[];
  /** Display-filtered slice of fullSeasonTimeline (retaining exact full-season accumulated indices) */
  displayTimeline: HistoricalSeasonDayPoint[];
  /** Per-model evaluation metrics */
  modelEvaluations: ModelValidationMetrics[];
  /** Raw underlying model outputs (unchanged mathematical engines) */
  tomcast: TomcastForecastResult | null;
  blitecast: BlitecastForecastResult | null;
  otherDiseaseModels: OtherDiseasesForecastBundle | null;
  fungicideProtection: FungicideProtectionSummary | null;
  /** All field observations matched to this field & season */
  seasonObservations: FieldObservation[];
  /** Executed & planned fungicide sprays matched to this season */
  executedSprays: FungicideApplicationEntry[];
  plannedSprays: FungicideApplicationEntry[];
  /** Season summary metadata */
  seasonTotals: {
    seasonDays: number;
    weatherCompletenessPercent: number;
    incompleteWeatherDays: number;
    totalPrecipitationMm: number;
    finalSeasonDSV: number | null;
    finalSeasonWallinSV: number | null;
    finalSeasonHyreDays: number | null;
    finalSeasonMarcuzzoSE: number | null;
  };
  generatedAtIso: string;
}

export interface CalibrationComparisonResult {
  id: string;
  timestampIso: string;
  fieldId: string;
  fieldName: string;
  year: number;
  datasetSplitRole: DatasetSplitRole;
  weatherSource: string;
  modelVersions: Record<string, string>;
  scientificParameters: ExperimentalCalibrationParams;
  experimentalParameters: ExperimentalCalibrationParams;
  scientificEvaluations: ModelValidationMetrics[];
  experimentalEvaluations: ModelValidationMetrics[];
  singleCaseGuardTriggered: boolean;
  warnings: string[];
}

export interface EconomicSeasonRecord {
  id: string;
  fieldId: string;
  year: number;
  strategyLabel: string;
  sprayCount: number | null;
  productCostTotal: number | null;
  applicationCostTotal: number | null;
  actualYieldTonsPerHa: number | null;
  marketableSharePercent: number | null;
  currency: string;
  notes: string;
  updatedAtIso: string;
}

export interface EconomicComparisonComputedRow {
  record: EconomicSeasonRecord;
  totalProtectionCost: number | null;
  costPerSpray: number | null;
  marketableYieldTonsPerHa: number | null;
  protectionCostPerTon: number | null;
}

export interface ObservationCsvImportResult {
  imported: FieldObservation[];
  errors: { row: number; message: string }[];
  totalRows: number;
}

// ============================================================================
// Simplified Standard / Expert UI & Saved Field Profiles
// ============================================================================

export type UiMode = 'standard' | 'expert';

export type StandardTreatmentAnswer = 'none' | 'treated' | 'unknown';

export interface StandardQuickTreatment {
  date: string; // 'YYYY-MM-DD'
  productName: string;
  targetDiseases?: ExtendedDiseaseKey[];
}

export interface SavedFieldForecastSummary {
  updatedAtIso: string;
  overallRiskLevel: ProtectionInfectionRiskLevel;
  highRiskCount: number;
  moderateRiskCount: number;
  unknownRiskCount: number;
  treatmentsRecommendedCount: number;
  nextSprayDate: string | null;
  periodStart: string;
  periodEnd: string;
  timezone?: string;
}

export interface SavedFieldProfile {
  id: string;
  name: string;
  lat: number | null;
  lon: number | null;
  plantingDate?: string; // Seedling transplanting date 'YYYY-MM-DD'
  cultivationType: 'open_field' | 'greenhouse';
  cropStage?: CropGrowthStage;
  overheadIrrigation?: boolean;
  damagedTissuesPresent?: boolean;
  hybrid?: string;
  forecastDays: 5 | 7 | 10 | 14;
  selectedDiseases: ExtendedDiseaseKey[];
  customDiseasesSelected?: boolean;
  treatmentAnswer?: StandardTreatmentAnswer;
  lastQuickTreatment?: StandardQuickTreatment;
  lastForecastSummary?: SavedFieldForecastSummary;
  createdAtIso: string;
  updatedAtIso: string;
}

// ============================================================================
// Harvest Consulting Shared Database (Crop Protection <-> Disease Forecaster)
// ============================================================================

export interface SharedFarmProfile {
  id: string;
  ownerId: string;
  farmName: string;
  region?: string;
  totalAreaHa?: number;
  defaultPlotType?: 'field' | 'home';
  defaultAreaUnit?: 'га' | 'соток';
  notes?: string;
  isDefault?: boolean;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface SharedFieldPassport {
  id: string;
  ownerId: string;
  farmId: string;
  fieldName: string;
  areaHa: number;
  country: string;
  region?: string;
  latitude?: number;
  longitude?: number;
  timezone: string;
  cultivationType: CultivationType;
  soilType?: string;
  irrigationType?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface SharedFieldSeason {
  seasonId: string;
  fieldId: string;
  ownerId: string;
  year: number;
  cropType: string;
  hybridName?: string;
  plantingDate?: string; // 'YYYY-MM-DD'
  harvestDate?: string; // 'YYYY-MM-DD'
  cropStage?: string;
  rowSpacingCm?: number;
  plantSpacingCm?: number;
  plantDensity?: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface DiseaseForecastModelSettings {
  leafWetnessMethod?: LeafWetnessMethod;
  rhThreshold?: number;
  dpdWetThreshold?: number;
  dpdDryThreshold?: number;
  tomcastStrategy?: TomcastStrategyPreset;
  tomcastFirstThreshold?: number;
  tomcastSubsequentThreshold?: number;
  tomcastDayBoundary?: TomcastDayBoundary;
  bacterialSpotThreshold?: BacterialSpotThresholdPreset;
  confirmedLateBlightNearby?: boolean;
}

export interface DiseaseForecastRiskFactors {
  damagedTissuesPresent?: boolean;
  overheadIrrigationOverride?: boolean | null;
  treatmentAnswer?: StandardTreatmentAnswer;
}

/**
 * Disease Forecaster-specific settings stored in Firestore `disease_forecast_configs/{configId}`.
 * Linked strictly to shared `fieldId` and `seasonId` WITHOUT duplicating FieldPassport or FieldSeason attributes.
 */
export interface DiseaseForecastConfigDoc {
  configId: string;
  ownerId: string;
  fieldId: string;
  seasonId: string;
  selectedDiseases: ExtendedDiseaseKey[];
  customDiseasesSelected: boolean;
  forecastDays: 5 | 7 | 10 | 14;
  modelSettings?: DiseaseForecastModelSettings;
  riskFactors?: DiseaseForecastRiskFactors;
  lastForecastSummary?: SavedFieldForecastSummary;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface AutoFilledForecastContext {
  fieldId: string;
  seasonId: string;
  farmId: string;
  fieldName: string;
  lat: number | null;
  lon: number | null;
  timezone: string;
  cultivationType: CultivationType;
  plantingDate: string | null;
  hybridName: string | null;
  rawCropStage: string | null;
  mappedCropStage: CropGrowthStage | null;
  irrigationType: string | null;
  inferredOverheadIrrigation: boolean | null;
  selectedDiseases: ExtendedDiseaseKey[];
  customDiseasesSelected: boolean;
  forecastDays: 5 | 7 | 10 | 14;
  modelSettings?: DiseaseForecastModelSettings;
  riskFactors?: DiseaseForecastRiskFactors;
  isTomatoSeason: boolean;
  missingRequired: ('coordinates' | 'tomato_season')[];
  missingRecommended: ('plantingDate' | 'cropStage' | 'irrigationType')[];
}

// ============================================================================
// Stage 3: Read-Only Crop Protection Operational Plans Integration
// ============================================================================

export type CropProtectionOperationalStatus =
  | 'planned'
  | 'planned_modified'
  | 'executed'
  | 'executed_modified';

export type CropProtectionRotDiseaseKey =
  | 'alternaria'
  | 'grayMold'
  | 'anthracnose'
  | 'septoria'
  | 'stemphylium'
  | 'fusarium'
  | 'powderyMildew'
  | 'whiteMold'
  | 'phoma'
  | 'cladosporium';

export type CropProtectionRotDetails = Partial<Record<CropProtectionRotDiseaseKey, boolean>>;

export interface CropProtectionProduct {
  type?: 'fungicide' | 'insecticide' | 'herbicide' | string;
  productName: string;
  manufacturer?: string;
  formulation?: string;
  activeIngredient?: string;
  activeIngredientEN?: string;
  fracCode?: string;
  resistanceCode?: string;
  category?: 1 | 2 | 3; // 1: contact, 2: systemic, 3: biological
  systemicType?: string;
  applicationType?: 'soil' | 'foliar';
  rateHome?: string;
  rateField?: string;
  controls?: {
    bacteriosis?: boolean;
    phytophthora?: boolean;
    rots?: boolean;
    rootRots?: boolean;
    [key: string]: unknown;
  };
  rotDetails?: CropProtectionRotDetails;
}

export interface CropProtectionOperationalTreatment {
  treatmentNumber: number;
  products?: CropProtectionProduct[];
  uncoveredTargets?: string[];
  interval?: number;
  operationalId?: string;
  baseTreatmentIndex?: number;
  baseTreatmentNumber?: number;
  scheduledDateOverride?: string;
  status: CropProtectionOperationalStatus;
  modificationNote?: string;
  actualDate?: string;
  actualArea?: number;
  actualProducts?: CropProtectionProduct[];
  executionNote?: string;
  executedAtMs?: number;
  isAddedOperationally?: boolean;
  isCancelled?: boolean;
  isInterimTreatment?: boolean;
  interimFieldName?: string;
  interimCropType?: string;
  interimArea?: number;
  interimAreaUnit?: 'соток' | 'га';
  interimPlotType?: 'home' | 'field';
}

export interface CropProtectionOperationalPlan {
  id: string;
  ownerId: string;
  farmId?: string;
  fieldId?: string;
  seasonId?: string;
  basePlanId: string;
  basePlanSnapshot?: Array<{
    treatmentNumber: number;
    products?: CropProtectionProduct[];
    interval?: number;
  }>;
  operationalName?: string;
  cropType: string;
  plotType: 'home' | 'field';
  area: number;
  areaUnit: 'соток' | 'га';
  sowingDate?: string;
  harvestDateOverride?: string;
  fieldName?: string;
  hybridName?: string;
  plan: CropProtectionOperationalTreatment[];
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type CropProtectionSyncWarningCode =
  | 'missing_actual_date'
  | 'contradictory_actual_date'
  | 'executed_modified_empty_actual_products'
  | 'executed_modified_fallback_planned_products'
  | 'interim_crop_mismatch'
  | 'interim_field_mismatch'
  | 'untyped_product_skipped'
  | 'unknown_product_parameters'
  | 'unlinked_plan_ignored';

export interface CropProtectionSyncWarning {
  code: CropProtectionSyncWarningCode;
  operationalPlanId: string;
  operationalId?: string;
  treatmentNumber?: number;
  productName?: string;
  actualDate?: string;
  detail?: string;
}

export interface PotentialManualImportDuplicate {
  pairKey: string;
  manualEntry: FungicideApplicationEntry;
  importedEntry: FungicideApplicationEntry;
  dayDiff: number;
  matchReason: 'same_product' | 'shared_active_ingredient' | 'same_date_and_target';
}

export interface CropProtectionFieldSyncResult {
  fieldId: string;
  seasonId: string;
  farmId?: string;
  matchedPlanIds: string[];
  executedEntries: FungicideApplicationEntry[];
  plannedEntries: FungicideApplicationEntry[];
  cancelledCount: number;
  nonFungicideProductsSkipped: number;
  warnings: CropProtectionSyncWarning[];
  syncedAtIso: string;
}


