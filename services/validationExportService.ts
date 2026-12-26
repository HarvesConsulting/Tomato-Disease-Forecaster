import type {
  CropGrowthStage,
  DiseaseSeverityScale,
  ExtendedDiseaseKey,
  FieldObservation,
  FieldObservationStatus,
  FungicideApplicationEntry,
  HistoricalSeasonAnalysisResult,
  HourlyData,
  ObservationCsvImportResult,
} from '../types';
import {
  createFieldObservation,
  VALID_EXTENDED_DISEASES,
  VALID_GROWTH_STAGES,
  VALID_OBSERVATION_STATUSES,
} from './fieldObservationStore';

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvString(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...bodyLines].join('\n');
}

/**
 * 1. Export hourly weather data to CSV
 */
export function exportHourlyWeatherCsv(hourlyData: HourlyData[]): string {
  const headers = [
    'timestamp_utc',
    'local_date',
    'local_time',
    'temperature_c',
    'humidity_pct',
    'dew_point_c',
    'precipitation_mm',
    'rain_mm',
    'wind_speed_kmh',
    'wind_gusts_kmh',
    'shortwave_radiation_wm2',
    'vpd_kpa',
    'leaf_wetness_state',
    'leaf_wetness_method',
    'source',
    'quality',
  ];
  const rows = hourlyData.map((h) => [
    h.timestampUtcIso,
    h.localDate,
    h.localTimeLabel,
    h.temperature,
    h.humidity,
    h.dewPoint,
    h.precipitation,
    h.rain,
    h.windSpeed,
    h.windGusts,
    h.shortwaveRadiation,
    h.vapourPressureDeficit,
    h.leafWetnessState,
    h.wetnessMethod,
    h.source,
    h.dataQuality,
  ]);
  return toCsvString(headers, rows);
}

/**
 * 2. Export daily model results (DSV, Wallin SV, Hyre, Marcuzzo SE, heuristic 48h, sprays & observations)
 */
export function exportDailyModelResultsCsv(result: HistoricalSeasonAnalysisResult): string {
  const headers = [
    'local_date',
    'field_id',
    'year',
    'analysis_mode',
    'avg_temp_c',
    'precipitation_mm',
    'wet_hours',
    'rh90_hours',
    'weather_completeness_pct',
    'tomcast_daily_dsv',
    'tomcast_cumulative_dsv',
    'tomcast_season_dsv',
    'tomcast_threshold_reached',
    'blitecast_daily_sv',
    'blitecast_cumulative_sv',
    'blitecast_hyre_favorable',
    'blitecast_hyre_cumulative_days',
    'blitecast_first_signal',
    'blitecast_matrix_level',
    'marcuzzo_daily_se',
    'marcuzzo_cumulative_se',
    'marcuzzo_threshold_reached',
    'bacterial_speck_48h',
    'botrytis_48h',
    'leaf_mold_48h',
    'powdery_mildew_48h',
    'executed_sprays_count',
    'planned_sprays_count',
    'protected_diseases',
    'confirmed_diseases_observed',
  ];

  const rows = result.fullSeasonTimeline.map((day) => [
    day.localDate,
    result.config.fieldId,
    result.config.year,
    result.analysisMode,
    day.avgTemp,
    day.precipitationMm,
    day.wetHours,
    day.rh90Hours,
    day.weatherCompletenessPercent,
    day.tomcastDailyDSV,
    day.tomcastCumulativeDSV,
    day.tomcastSeasonDSV,
    day.tomcastThresholdReached,
    day.blitecastDailySV,
    day.blitecastCumulativeSV,
    day.blitecastHyreFavorable,
    day.blitecastHyreCumulativeDays,
    day.blitecastFirstSignalActive,
    day.blitecastMatrixLevel,
    day.bacterialSpotDailySE,
    day.bacterialSpotCumulativeSE,
    day.bacterialSpotThresholdReached,
    day.bacterialSpeck48hHours,
    day.botrytis48hHours,
    day.leafMold48hHours,
    day.powderyMildew48hHours,
    day.executedSprayIds.length,
    day.plannedSprayIds.length,
    day.protectedDiseases.join('; '),
    day.confirmedDiseasesOnDate.join('; '),
  ]);
  return toCsvString(headers, rows);
}

/**
 * 3. Export fungicide treatment journal to CSV
 */
export function exportFungicideJournalCsv(entries: FungicideApplicationEntry[]): string {
  const headers = [
    'id',
    'application_date',
    'application_time',
    'status',
    'product_name',
    'active_ingredients',
    'target_diseases',
    'mobility',
    'expected_protection_days',
    'rainfastness_hours',
    'min_retreatment_interval_days',
    'phi_days',
    'max_seasonal_applications',
    'frac_groups',
    'parameter_source',
    'notes',
  ];
  const rows = entries.map((e) => [
    e.id,
    e.applicationDate,
    e.applicationTime ?? '',
    e.status,
    e.productName,
    e.activeIngredients.join('; '),
    e.targetDiseases.join('; '),
    e.mobility,
    e.expectedProtectionDays,
    e.rainfastnessHours,
    e.minRetreatmentIntervalDays,
    e.preHarvestIntervalDays,
    e.maxApplicationsPerSeason ?? null,
    e.fracGroups.join('; '),
    e.parameterSource,
    e.notes ?? '',
  ]);
  return toCsvString(headers, rows);
}

/**
 * 4. Export field observations journal to CSV (re-importable!)
 */
export const OBSERVATION_CSV_HEADERS = [
  'id',
  'field_id',
  'date',
  'time',
  'crop',
  'hybrid',
  'growth_stage',
  'disease',
  'diagnosis_status',
  'inspected_plants',
  'affected_plants',
  'disease_incidence_pct',
  'severity_score',
  'severity_scale',
  'agronomist_comment',
];

export function exportFieldObservationsCsv(observations: FieldObservation[]): string {
  const rows = observations.map((o) => [
    o.id,
    o.fieldId,
    o.date,
    o.time ?? '',
    o.crop,
    o.hybrid,
    o.growthStage,
    o.disease,
    o.diagnosisStatus,
    o.inspectedPlants,
    o.affectedPlants,
    o.diseaseIncidencePercent,
    o.severityScore,
    o.severityScale,
    o.agronomistComment,
  ]);
  return toCsvString(OBSERVATION_CSV_HEADERS, rows);
}

/**
 * 5. Export alert episode history & validation classification to CSV
 */
export function exportAlertHistoryCsv(result: HistoricalSeasonAnalysisResult): string {
  const headers = [
    'episode_id',
    'field_id',
    'year',
    'model_id',
    'model_version',
    'disease',
    'alert_start_date',
    'alert_end_date',
    'peak_date',
    'peak_value',
    'trigger_type',
    'symptom_window_start',
    'symptom_window_end',
    'classification',
    'matched_observation_date',
    'relevant_executed_sprays',
  ];

  const rows: (string | number | boolean | null | undefined)[][] = [];
  for (const evalItem of result.modelEvaluations) {
    for (const ep of evalItem.alertEpisodes) {
      rows.push([
        ep.id,
        result.config.fieldId,
        result.config.year,
        ep.modelId,
        evalItem.modelVersion,
        ep.disease,
        ep.startDate,
        ep.endDate,
        ep.peakDate,
        ep.peakValue,
        ep.triggerType,
        ep.symptomWindowStart,
        ep.symptomWindowEnd,
        ep.classification,
        ep.matchedObservationDate ?? '',
        ep.relevantExecutedSprayIds.join('; '),
      ]);
    }
  }
  return toCsvString(headers, rows);
}

/**
 * RFC-4180 CSV line parser supporting quoted fields with commas, escaped quotes, and CRLF/LF.
 */
function parseCsvMatrix(csvText: string): string[][] {
  const normalized = csvText.replace(/^\uFEFF/, ''); // Strip UTF-8 BOM if present
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (normalized[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

const REQUIRED_IMPORT_COLUMNS = ['field_id', 'date', 'disease', 'diagnosis_status'];

/**
 * Strictly validates and imports field observations from CSV text.
 * Rejects malformed headers, invalid dates, unsupported diseases/statuses,
 * and rows where affected_plants > inspected_plants.
 */
export function importFieldObservationsFromCsv(
  csvText: string,
  defaultFieldId?: string
): ObservationCsvImportResult {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return {
      imported: [],
      errors: [{ row: 1, message: 'CSV file must contain a header row and at least one data row.' }],
      totalRows: 0,
    };
  }

  const rawHeaders = matrix[0].map((h) => h.trim().toLowerCase());
  const colIndex = new Map<string, number>();
  rawHeaders.forEach((h, idx) => colIndex.set(h, idx));

  const missingColumns = REQUIRED_IMPORT_COLUMNS.filter((req) => !colIndex.has(req));
  if (missingColumns.length > 0) {
    return {
      imported: [],
      errors: [
        {
          row: 1,
          message: `Missing required CSV columns: ${missingColumns.join(', ')}`,
        },
      ],
      totalRows: matrix.length - 1,
    };
  }

  const getCell = (row: string[], key: string): string => {
    const idx = colIndex.get(key);
    return idx !== undefined && idx < row.length ? row[idx].trim() : '';
  };

  const parseOptionalNumber = (raw: string): number | null | 'INVALID' => {
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 'INVALID';
  };

  const imported: FieldObservation[] = [];
  const errors: { row: number; message: string }[] = [];

  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    const rowNum = r + 1;

    const fieldId = getCell(row, 'field_id') || defaultFieldId || '';
    const date = getCell(row, 'date');
    const time = getCell(row, 'time') || undefined;
    const crop = getCell(row, 'crop') || 'Tomato';
    const hybrid = getCell(row, 'hybrid');
    const growthStageRaw = getCell(row, 'growth_stage') || 'vegetative';
    const diseaseRaw = getCell(row, 'disease');
    const statusRaw = getCell(row, 'diagnosis_status');
    const inspectedRaw = parseOptionalNumber(getCell(row, 'inspected_plants'));
    const affectedRaw = parseOptionalNumber(getCell(row, 'affected_plants'));
    const severityRaw = parseOptionalNumber(getCell(row, 'severity_score'));
    const scaleRaw = getCell(row, 'severity_scale') || 'percent_0_100';
    const comment = getCell(row, 'agronomist_comment');
    const existingId = getCell(row, 'id') || undefined;

    if (inspectedRaw === 'INVALID' || affectedRaw === 'INVALID' || severityRaw === 'INVALID') {
      errors.push({
        row: rowNum,
        message: 'Numeric fields (inspected_plants, affected_plants, severity_score) contain invalid numbers.',
      });
      continue;
    }

    if (!VALID_EXTENDED_DISEASES.includes(diseaseRaw as ExtendedDiseaseKey)) {
      errors.push({
        row: rowNum,
        message: `Unsupported disease "${diseaseRaw}".`,
      });
      continue;
    }

    if (!VALID_OBSERVATION_STATUSES.includes(statusRaw as FieldObservationStatus)) {
      errors.push({
        row: rowNum,
        message: `Invalid diagnosis_status "${statusRaw}" (expected no_symptoms | suspected | confirmed).`,
      });
      continue;
    }

    const growthStage: CropGrowthStage = VALID_GROWTH_STAGES.includes(growthStageRaw as CropGrowthStage)
      ? (growthStageRaw as CropGrowthStage)
      : 'vegetative';

    const severityScale: DiseaseSeverityScale =
      scaleRaw === 'scale_0_5' ? 'scale_0_5' : 'percent_0_100';

    const created = createFieldObservation({
      id: existingId,
      fieldId,
      date,
      time,
      crop,
      hybrid,
      growthStage,
      disease: diseaseRaw as ExtendedDiseaseKey,
      diagnosisStatus: statusRaw as FieldObservationStatus,
      inspectedPlants: inspectedRaw,
      affectedPlants: affectedRaw,
      severityScore: severityRaw,
      severityScale,
      agronomistComment: comment,
    });

    if (!created.observation) {
      errors.push({
        row: rowNum,
        message: created.errors.map((e) => e.message).join('; '),
      });
      continue;
    }

    imported.push(created.observation);
  }

  return {
    imported,
    errors,
    totalRows: matrix.length - 1,
  };
}

/**
 * Browser CSV file download helper (with UTF-8 BOM for clean Excel Cyrillic support)
 */
export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
