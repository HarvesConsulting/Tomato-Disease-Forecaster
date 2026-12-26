import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  CalibrationComparisonResult,
  CultivationTypeOption,
  DatasetSplitRole,
  EconomicSeasonRecord,
  ExperimentalCalibrationParams,
  ExtendedDiseaseKey,
  FieldObservation,
  FieldProfile,
  FungicideApplicationEntry,
  HistoricalAnalysisMode,
  HistoricalSeasonAnalysisResult,
  HistoricalSeasonConfig,
  LeafWetnessConfig,
} from '../../types';
import {
  fetchCombinedWeather,
  type CombinedWeatherResult,
} from '../../services/weatherEngine';
import { DEFAULT_LEAF_WETNESS_CONFIG } from '../../services/leafWetnessEngine';
import {
  loadCalibrationRuns,
  loadEconomicRecords,
  loadFieldObservations,
  loadFieldProfiles,
  loadSavedSeasonConfig,
  saveCalibrationRuns,
  saveEconomicRecords,
  saveFieldObservations,
  saveFieldProfiles,
  saveSeasonConfig,
  VALID_EXTENDED_DISEASES,
} from '../../services/fieldObservationStore';
import {
  compareScientificVsExperimentalCalibration,
  evaluateEconomicComparison,
  resolveHistoricalSeasonContextStartDate,
  runHistoricalSeasonAnalysis,
  SCIENTIFIC_MODEL_DEFAULTS,
} from '../../services/historicalValidationEngine';
import {
  downloadCsvFile,
  exportAlertHistoryCsv,
  exportDailyModelResultsCsv,
  exportFieldObservationsCsv,
  exportFungicideJournalCsv,
  exportHourlyWeatherCsv,
} from '../../services/validationExportService';
import {
  IncidenceSeverityChart,
  UnifiedSeasonTimelineChart,
} from '../ValidationCharts';
import { FieldObservationPanel } from '../FieldObservationPanel';
import { ArrowLeftIcon } from '../Icons';

const DISEASE_I18N_MAP: Record<ExtendedDiseaseKey, string> = {
  'Phytophthora infestans': 'diseaseLateBlight',
  'Alternaria solani': 'diseaseAlternaria',
  'Septoria lycopersici': 'diseaseSeptoria',
  'Colletotrichum spp.': 'diseaseAnthracnose',
  'Xanthomonas campestris': 'diseaseBacteriosis',
  'Pseudomonas syringae pv. tomato': 'diseaseBacterialSpeck',
  'Botrytis cinerea': 'diseaseGrayMold',
  'Passalora fulva': 'diseaseLeafMold',
  'Leveillula taurica': 'diseasePowderyMildew',
};

type ValidationTab = 'season' | 'observations' | 'calibration' | 'economics';

interface ValidationPageProps {
  onBack: () => void;
}

function loadFungicideJournalSafe(): FungicideApplicationEntry[] {
  try {
    const raw = localStorage.getItem('fungicideJournal');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadLwdConfigSafe(): LeafWetnessConfig {
  try {
    const raw = localStorage.getItem('lwdConfig');
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_LEAF_WETNESS_CONFIG,
        ...parsed,
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_LEAF_WETNESS_CONFIG };
}

export const ValidationPage: React.FC<ValidationPageProps> = ({ onBack }) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<ValidationTab>('season');

  // Persistent state (strictly separate storage keys — never erases prior app data)
  const [fields, setFields] = useState<FieldProfile[]>(() => loadFieldProfiles());
  const [observations, setObservations] = useState<FieldObservation[]>(() => loadFieldObservations());
  const [calibrationRuns, setCalibrationRuns] = useState<CalibrationComparisonResult[]>(() =>
    loadCalibrationRuns()
  );
  const [economicRecords, setEconomicRecords] = useState<EconomicSeasonRecord[]>(() =>
    loadEconomicRecords()
  );
  const [fungicideJournal] = useState<FungicideApplicationEntry[]>(() => loadFungicideJournalSafe());

  useEffect(() => {
    saveFieldProfiles(fields);
  }, [fields]);

  useEffect(() => {
    saveFieldObservations(observations);
  }, [observations]);

  useEffect(() => {
    saveCalibrationRuns(calibrationRuns);
  }, [calibrationRuns]);

  useEffect(() => {
    saveEconomicRecords(economicRecords);
  }, [economicRecords]);

  // Season analysis form state (persisted non-destructively in localStorage)
  const currentYear = new Date().getFullYear();
  const defaultPastYear = currentYear - 1;
  const savedSeason = useMemo(() => loadSavedSeasonConfig(), []);

  const [selectedFieldId, setSelectedFieldId] = useState<string>(() => {
    const candidate = savedSeason?.selectedFieldId;
    if (candidate && fields.some((f) => f.id === candidate)) return candidate;
    return fields[0]?.id ?? 'field-default-1';
  });
  const activeField = useMemo(
    () => fields.find((f) => f.id === selectedFieldId) ?? fields[0],
    [fields, selectedFieldId]
  );

  const [seasonYear, setSeasonYear] = useState<number>(
    () => (savedSeason?.seasonYear && Number.isFinite(savedSeason.seasonYear) ? savedSeason.seasonYear : defaultPastYear)
  );
  const [plantingDate, setPlantingDate] = useState<string>(
    () => savedSeason?.plantingDate || `${defaultPastYear}-05-10`
  );
  const [endDate, setEndDate] = useState<string>(
    () => savedSeason?.endDate || `${defaultPastYear}-09-15`
  );
  const [displayStartDate, setDisplayStartDate] = useState<string>('');
  const [displayEndDate, setDisplayEndDate] = useState<string>('');
  const [hybrid, setHybrid] = useState<string>(
    () => savedSeason?.hybrid ?? activeField?.defaultHybrid ?? ''
  );
  const [cultivationType, setCultivationType] = useState<CultivationTypeOption>(
    () => savedSeason?.cultivationType ?? activeField?.defaultCultivationType ?? 'open_field'
  );
  const [selectedDiseases, setSelectedDiseases] = useState<ExtendedDiseaseKey[]>(() =>
    Array.isArray(savedSeason?.selectedDiseases) && savedSeason!.selectedDiseases.length > 0
      ? savedSeason!.selectedDiseases
      : [
          'Phytophthora infestans',
          'Alternaria solani',
          'Septoria lycopersici',
          'Xanthomonas campestris',
          'Botrytis cinerea',
        ]
  );
  const [analysisMode, setAnalysisMode] = useState<HistoricalAnalysisMode>(
    () => savedSeason?.analysisMode ?? 'retrospective_historical'
  );
  const [forecastAsOfDate, setForecastAsOfDate] = useState<string>(
    () => savedSeason?.forecastAsOfDate || `${defaultPastYear}-07-15`
  );
  const [forecastAsOfTime, setForecastAsOfTime] = useState<string>('');
  const [datasetSplitRole, setDatasetSplitRole] = useState<DatasetSplitRole>(
    () => savedSeason?.datasetSplitRole ?? 'validation'
  );

  useEffect(() => {
    saveSeasonConfig({
      selectedFieldId,
      seasonYear,
      plantingDate,
      endDate,
      hybrid,
      cultivationType,
      selectedDiseases,
      analysisMode,
      forecastAsOfDate,
      datasetSplitRole,
    });
  }, [
    selectedFieldId,
    seasonYear,
    plantingDate,
    endDate,
    hybrid,
    cultivationType,
    selectedDiseases,
    analysisMode,
    forecastAsOfDate,
    datasetSplitRole,
  ]);

  // New field creator state
  const [showAddField, setShowAddField] = useState(false);
  const [newFieldName, setNewFieldName] = useState('');
  const [newFieldLat, setNewFieldLat] = useState('48.45');
  const [newFieldLon, setNewFieldLon] = useState('34.98');

  // Loaded weather & analysis state
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedWeather, setLoadedWeather] = useState<CombinedWeatherResult | null>(null);
  const [chartDisease, setChartDisease] = useState<ExtendedDiseaseKey>('Phytophthora infestans');

  // Experimental calibration inputs (never alter SCIENTIFIC_MODEL_DEFAULTS)
  const [expParams, setExpParams] = useState<ExperimentalCalibrationParams>({
    tomcastFirstThreshold: SCIENTIFIC_MODEL_DEFAULTS.tomcastFirstThreshold,
    tomcastSubsequentThreshold: SCIENTIFIC_MODEL_DEFAULTS.tomcastSubsequentThreshold,
    blitecastWallinThresholdSV: SCIENTIFIC_MODEL_DEFAULTS.blitecastWallinThresholdSV,
    blitecastHyreThresholdDays: SCIENTIFIC_MODEL_DEFAULTS.blitecastHyreThresholdDays,
    bacterialSpotThresholdSE: SCIENTIFIC_MODEL_DEFAULTS.bacterialSpotThresholdSE,
    bacterialSpeck48hHours: SCIENTIFIC_MODEL_DEFAULTS.bacterialSpeck48hHours,
    botrytis48hHours: SCIENTIFIC_MODEL_DEFAULTS.botrytis48hHours,
    leafMold48hHours: SCIENTIFIC_MODEL_DEFAULTS.leafMold48hHours,
    powderyMildew48hHours: SCIENTIFIC_MODEL_DEFAULTS.powderyMildew48hHours,
  });
  const [latestCalibration, setLatestCalibration] = useState<CalibrationComparisonResult | null>(
    calibrationRuns[0] ?? null
  );

  // Economic record draft state
  const [econStrategyLabel, setEconStrategyLabel] = useState('');
  const [econSprayCount, setEconSprayCount] = useState('');
  const [econProductCost, setEconProductCost] = useState('');
  const [econAppCost, setEconAppCost] = useState('');
  const [econYield, setEconYield] = useState('');
  const [econMarketable, setEconMarketable] = useState('');
  const [econCurrency, setEconCurrency] = useState('USD');
  const [econNotes, setEconNotes] = useState('');

  const handleYearChange = (nextYear: number) => {
    setSeasonYear(nextYear);
    setPlantingDate(`${nextYear}-${plantingDate.slice(5) || '05-10'}`);
    setEndDate(`${nextYear}-${endDate.slice(5) || '09-15'}`);
    setForecastAsOfDate(`${nextYear}-${forecastAsOfDate.slice(5) || '07-15'}`);
    setDisplayStartDate('');
    setDisplayEndDate('');
    setLoadedWeather(null);
  };

  const handleAddField = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(newFieldLat);
    const lon = Number(newFieldLon);
    if (!newFieldName.trim() || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return;
    const created: FieldProfile = {
      id: `field-${Date.now()}`,
      name: newFieldName.trim(),
      lat,
      lon,
      defaultCultivationType: cultivationType,
    };
    setFields((prev) => [...prev, created]);
    setSelectedFieldId(created.id);
    setNewFieldName('');
    setShowAddField(false);
  };

  const seasonConfig: HistoricalSeasonConfig = useMemo(
    () => ({
      fieldId: activeField?.id ?? 'field-default-1',
      fieldName: activeField?.name ?? 'Field #1',
      lat: activeField?.lat ?? 48.45,
      lon: activeField?.lon ?? 34.98,
      year: seasonYear,
      plantingDate,
      endDate,
      displayStartDate: displayStartDate || undefined,
      displayEndDate: displayEndDate || undefined,
      hybrid,
      cultivationType,
      selectedDiseases,
      analysisMode,
      forecastAsOfDate:
        analysisMode === 'as_of_simulation' ||
        analysisMode === 'point_in_time_forecast' ||
        analysisMode === 'historical_forecast_verification'
          ? forecastAsOfDate
          : undefined,
      forecastAsOfTime:
        (analysisMode === 'as_of_simulation' || analysisMode === 'point_in_time_forecast') &&
        forecastAsOfTime
          ? forecastAsOfTime
          : undefined,
      hasHistoricalForecastArchive: false,
      datasetSplitRole,
      leafWetnessConfig: loadLwdConfigSafe(),
    }),
    [
      activeField,
      seasonYear,
      plantingDate,
      endDate,
      displayStartDate,
      displayEndDate,
      hybrid,
      cultivationType,
      selectedDiseases,
      analysisMode,
      forecastAsOfDate,
      forecastAsOfTime,
      datasetSplitRole,
    ]
  );

  // Recompute reactively when displayStartDate/displayEndDate or observations change
  // WITHOUT re-fetching weather and WITHOUT resetting full-season accumulated indices!
  const analysisResult: HistoricalSeasonAnalysisResult | null = useMemo(() => {
    if (!loadedWeather) return null;
    return runHistoricalSeasonAnalysis({
      weather: loadedWeather,
      seasonConfig,
      fungicideJournal,
      observations,
    });
  }, [loadedWeather, seasonConfig, fungicideJournal, observations]);

  const handleRunHistoricalAnalysis = async () => {
    if (selectedDiseases.length === 0) {
      setLoadError(t('valErrorSelectDisease'));
      return;
    }
    setIsLoading(true);
    setLoadError(null);
    try {
      const contextStart = resolveHistoricalSeasonContextStartDate(seasonConfig, fungicideJournal);
      const isCutoffMode =
        analysisMode === 'as_of_simulation' ||
        analysisMode === 'point_in_time_forecast' ||
        analysisMode === 'historical_forecast_verification';
      const effectiveFetchEnd =
        isCutoffMode && forecastAsOfDate < endDate
          ? forecastAsOfDate
          : endDate;

      const weather = await fetchCombinedWeather(
        seasonConfig.lat,
        seasonConfig.lon,
        seasonConfig.plantingDate,
        effectiveFetchEnd,
        {
          mode: 'archive',
          tomcastContextStartDate: contextStart,
          leafWetnessConfig: seasonConfig.leafWetnessConfig,
        }
      );
      setLoadedWeather(weather);
      if (!selectedDiseases.includes(chartDisease)) {
        setChartDisease(selectedDiseases[0]);
      }
    } catch (err: any) {
      setLoadError(err?.message || t('errorFetchWeather'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleRunCalibrationComparison = () => {
    if (!loadedWeather) return;
    const comparison = compareScientificVsExperimentalCalibration({
      weather: loadedWeather,
      seasonConfig,
      fungicideJournal,
      observations,
      experimentalParameters: expParams,
    });
    setLatestCalibration(comparison);
    setCalibrationRuns((prev) => [comparison, ...prev.slice(0, 49)]);
  };

  const handleAddEconomicRecord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!econStrategyLabel.trim()) return;
    const parseNum = (v: string) => (v.trim() === '' ? null : Number(v));
    const rec: EconomicSeasonRecord = {
      id: `econ-${Date.now()}`,
      fieldId: seasonConfig.fieldId,
      year: seasonYear,
      strategyLabel: econStrategyLabel.trim(),
      sprayCount: parseNum(econSprayCount),
      productCostTotal: parseNum(econProductCost),
      applicationCostTotal: parseNum(econAppCost),
      actualYieldTonsPerHa: parseNum(econYield),
      marketableSharePercent: parseNum(econMarketable),
      currency: econCurrency.trim() || 'USD',
      notes: econNotes.trim(),
      updatedAtIso: new Date().toISOString(),
    };
    setEconomicRecords((prev) => [rec, ...prev]);
    setEconStrategyLabel('');
    setEconSprayCount('');
    setEconProductCost('');
    setEconAppCost('');
    setEconYield('');
    setEconMarketable('');
    setEconNotes('');
  };

  const economicEvaluation = useMemo(
    () => evaluateEconomicComparison(economicRecords),
    [economicRecords]
  );

  // Per-field observation summary across all fields
  const perFieldStats = useMemo(() => {
    return fields.map((field) => {
      const fObs = observations.filter((o) => o.fieldId === field.id);
      return {
        field,
        totalObs: fObs.length,
        confirmedCount: fObs.filter((o) => o.diagnosisStatus === 'confirmed').length,
        suspectedCount: fObs.filter((o) => o.diagnosisStatus === 'suspected').length,
        noSymptomsCount: fObs.filter((o) => o.diagnosisStatus === 'no_symptoms').length,
      };
    });
  }, [fields, observations]);

  const toggleDisease = (d: ExtendedDiseaseKey) => {
    setSelectedDiseases((prev) =>
      prev.includes(d) ? prev.filter((item) => item !== d) : [...prev, d]
    );
  };

  return (
    <div className="max-w-6xl mx-auto bg-white/85 backdrop-blur-xl rounded-2xl shadow-xl border border-white/40 p-4 sm:p-6 md:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-sm font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-lg transition"
          >
            <ArrowLeftIcon className="w-4 h-4" />
            {t('backButton')}
          </button>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-emerald-900">
              {t('valPageTitle')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">{t('valPageSubtitle')}</p>
          </div>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            ['season', t('valTabSeason')],
            ['observations', `${t('valTabObservations')} (${observations.length})`],
            ['calibration', t('valTabCalibration')],
            ['economics', t('valTabEconomicsExport')],
          ] as [ValidationTab, string][]
        ).map(([tabKey, label]) => (
          <button
            key={tabKey}
            onClick={() => setActiveTab(tabKey)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
              activeTab === tabKey
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Integrated Fungicide Journal Summary */}
      <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
        <span>
          {t('valIntegratedJournalSummary', {
            executed: fungicideJournal.filter((s) => s.status === 'executed').length,
            planned: fungicideJournal.filter((s) => s.status === 'planned').length,
          })}
        </span>
      </div>

      {/* TAB 1: HISTORICAL SEASON ANALYSIS */}
      {activeTab === 'season' && (
        <div className="space-y-6">
          <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-800">{t('valSeasonSetupTitle')}</h3>
              <button
                type="button"
                onClick={() => setShowAddField((v) => !v)}
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                + {t('valAddFieldButton')}
              </button>
            </div>

            {showAddField && (
              <form
                onSubmit={handleAddField}
                className="p-3 rounded-lg bg-white border border-emerald-200 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {t('valFieldNameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={newFieldName}
                    onChange={(e) => setNewFieldName(e.target.value)}
                    placeholder="Field North"
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Lat</label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={newFieldLat}
                    onChange={(e) => setNewFieldLat(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Lon</label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={newFieldLon}
                    onChange={(e) => setNewFieldLon(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-md bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
                >
                  {t('valSaveFieldButton')}
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valFieldLabel')}
                </label>
                <select
                  value={selectedFieldId}
                  onChange={(e) => {
                    setSelectedFieldId(e.target.value);
                    setLoadedWeather(null);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white"
                >
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.lat.toFixed(2)}, {f.lon.toFixed(2)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valYearLabel')}
                </label>
                <input
                  type="number"
                  min={2010}
                  max={currentYear}
                  value={seasonYear}
                  onChange={(e) => handleYearChange(Number(e.target.value) || defaultPastYear)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valPlantingDateLabel')}
                </label>
                <input
                  type="date"
                  value={plantingDate}
                  onChange={(e) => {
                    setPlantingDate(e.target.value);
                    setLoadedWeather(null);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valEndDateLabel')}
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setLoadedWeather(null);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valObsHybridLabel')}
                </label>
                <input
                  type="text"
                  value={hybrid}
                  onChange={(e) => setHybrid(e.target.value)}
                  placeholder={t('valHybridPlaceholder')}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valCultivationTypeLabel')}
                </label>
                <select
                  value={cultivationType}
                  onChange={(e) => setCultivationType(e.target.value as CultivationTypeOption)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white"
                >
                  <option value="open_field">{t('valCultivationOpenField')}</option>
                  <option value="high_tunnel">{t('valCultivationTunnel')}</option>
                  <option value="protected_greenhouse">{t('valCultivationGreenhouse')}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valAnalysisModeLabel')}
                </label>
                <select
                  value={analysisMode}
                  onChange={(e) => {
                    setAnalysisMode(e.target.value as HistoricalAnalysisMode);
                    setLoadedWeather(null);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white"
                >
                  <option value="retrospective_historical">{t('valModeRetrospective')}</option>
                  <option value="as_of_simulation">{t('valModeAsOfSimulation')}</option>
                  <option value="historical_forecast_verification">
                    {t('valModeHistoricalForecastVerification')}
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valDatasetRoleLabel')}
                </label>
                <select
                  value={datasetSplitRole}
                  onChange={(e) => setDatasetSplitRole(e.target.value as DatasetSplitRole)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white"
                >
                  <option value="validation">{t('valRoleValidation')}</option>
                  <option value="calibration">{t('valRoleCalibration')}</option>
                  <option value="unassigned">{t('valRoleUnassigned')}</option>
                </select>
              </div>
            </div>

            {(analysisMode === 'as_of_simulation' ||
              analysisMode === 'point_in_time_forecast' ||
              analysisMode === 'historical_forecast_verification') && (
              <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 space-y-2">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-indigo-900 mb-1">
                      {t('valForecastAsOfDateLabel')}
                    </label>
                    <input
                      type="date"
                      value={forecastAsOfDate}
                      min={plantingDate}
                      max={endDate}
                      onChange={(e) => {
                        setForecastAsOfDate(e.target.value);
                        setLoadedWeather(null);
                      }}
                      className="rounded-md border border-indigo-300 px-2.5 py-1.5 text-sm bg-white"
                    />
                  </div>
                  {(analysisMode === 'as_of_simulation' ||
                    analysisMode === 'point_in_time_forecast') && (
                    <div>
                      <label className="block text-xs font-semibold text-indigo-900 mb-1">
                        {t('valForecastAsOfTimeLabel')}
                      </label>
                      <input
                        type="time"
                        value={forecastAsOfTime}
                        onChange={(e) => setForecastAsOfTime(e.target.value)}
                        className="rounded-md border border-indigo-300 px-2.5 py-1.5 text-sm bg-white"
                      />
                    </div>
                  )}
                  <p className="text-xs text-indigo-800 max-w-xl">{t('valPointInTimeNoLeakNote')}</p>
                </div>
                {analysisMode === 'historical_forecast_verification' && (
                  <p className="text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                    {t('valHistoricalForecastArchiveUnavailableNotice')}
                  </p>
                )}
              </div>
            )}

            {/* Disease Selection */}
            <div>
              <span className="block text-xs font-semibold text-slate-600 mb-2">
                {t('valSelectModelsLabel')}
              </span>
              <div className="flex flex-wrap gap-2">
                {VALID_EXTENDED_DISEASES.map((d) => {
                  const checked = selectedDiseases.includes(d);
                  return (
                    <label
                      key={d}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer border transition ${
                        checked
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDisease(d)}
                        className="accent-emerald-600"
                      />
                      {t(DISEASE_I18N_MAP[d] || d)}
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={isLoading}
                onClick={handleRunHistoricalAnalysis}
                className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold shadow-sm transition"
              >
                {isLoading ? t('valLoadingWeather') : t('valRunAnalysisButton')}
              </button>

              {loadedWeather && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span className="font-semibold">{t('valDisplayWindowLabel')}:</span>
                  <input
                    type="date"
                    value={displayStartDate}
                    min={plantingDate}
                    max={endDate}
                    onChange={(e) => setDisplayStartDate(e.target.value)}
                    className="rounded border border-slate-300 px-2 py-1 text-xs bg-white"
                  />
                  <span>—</span>
                  <input
                    type="date"
                    value={displayEndDate}
                    min={displayStartDate || plantingDate}
                    max={endDate}
                    onChange={(e) => setDisplayEndDate(e.target.value)}
                    className="rounded border border-slate-300 px-2 py-1 text-xs bg-white"
                  />
                  {(displayStartDate || displayEndDate) && (
                    <button
                      type="button"
                      onClick={() => {
                        setDisplayStartDate('');
                        setDisplayEndDate('');
                      }}
                      className="text-emerald-700 hover:underline font-semibold"
                    >
                      {t('valResetWindowButton')}
                    </button>
                  )}
                </div>
              )}
            </div>

            {loadError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {loadError}
              </div>
            )}
          </div>

          {/* Season Results & Charts */}
          {analysisResult && (
            <div className="space-y-5">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="p-3 rounded-xl bg-white border border-slate-200">
                  <p className="text-[11px] text-slate-500">{t('valMetricSeasonDays')}</p>
                  <p className="text-lg font-bold text-slate-800">
                    {analysisResult.seasonTotals.seasonDays}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200">
                  <p className="text-[11px] text-slate-500">{t('weatherMetaCompleteness')}</p>
                  <p className="text-lg font-bold text-slate-800">
                    {analysisResult.seasonTotals.weatherCompletenessPercent}%
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200">
                  <p className="text-[11px] text-slate-500">{t('valMetricTotalRain')}</p>
                  <p className="text-lg font-bold text-sky-700">
                    {analysisResult.seasonTotals.totalPrecipitationMm} mm
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200">
                  <p className="text-[11px] text-slate-500">TOMCAST DSV</p>
                  <p className="text-lg font-bold text-emerald-700">
                    {analysisResult.seasonTotals.finalSeasonDSV ?? '—'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200">
                  <p className="text-[11px] text-slate-500">BLITECAST SV / Hyre</p>
                  <p className="text-lg font-bold text-indigo-700">
                    {analysisResult.seasonTotals.finalSeasonWallinSV ?? '—'} /{' '}
                    {analysisResult.seasonTotals.finalSeasonHyreDays ?? '—'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200">
                  <p className="text-[11px] text-slate-500">Marcuzzo SE</p>
                  <p className="text-lg font-bold text-amber-700">
                    {analysisResult.seasonTotals.finalSeasonMarcuzzoSE !== null
                      ? analysisResult.seasonTotals.finalSeasonMarcuzzoSE.toFixed(3)
                      : '—'}
                  </p>
                </div>
              </div>

              {analysisResult.futureDataExcludedAfterDate && (
                <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 font-medium">
                  {t('valFutureDataExcludedBanner', {
                    date: analysisResult.futureDataExcludedAfterDate,
                  })}
                </div>
              )}

              <UnifiedSeasonTimelineChart
                result={analysisResult}
                selectedDisease={chartDisease}
                onSelectDisease={setChartDisease}
              />

              <IncidenceSeverityChart
                observations={analysisResult.seasonObservations}
                selectedDisease={chartDisease}
              />
            </div>
          )}

          {/* Per-field summary table */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <h4 className="text-sm font-bold text-slate-800">{t('valPerFieldStatsTitle')}</h4>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-1.5 pr-3">{t('valFieldLabel')}</th>
                    <th className="py-1.5 pr-3">Lat / Lon</th>
                    <th className="py-1.5 pr-3">{t('valObsTotalCol')}</th>
                    <th className="py-1.5 pr-3">{t('valObsStatusConfirmed')}</th>
                    <th className="py-1.5 pr-3">{t('valObsStatusSuspected')}</th>
                    <th className="py-1.5">{t('valObsStatusNoSymptoms')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {perFieldStats.map((row) => (
                    <tr key={row.field.id}>
                      <td className="py-1.5 pr-3 font-semibold text-slate-800">
                        {row.field.name}
                      </td>
                      <td className="py-1.5 pr-3 font-mono text-slate-500">
                        {row.field.lat.toFixed(3)}, {row.field.lon.toFixed(3)}
                      </td>
                      <td className="py-1.5 pr-3">{row.totalObs}</td>
                      <td className="py-1.5 pr-3 text-red-700 font-semibold">
                        {row.confirmedCount}
                      </td>
                      <td className="py-1.5 pr-3 text-amber-700">{row.suspectedCount}</td>
                      <td className="py-1.5 text-green-700">{row.noSymptomsCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: FIELD OBSERVATIONS JOURNAL */}
      {activeTab === 'observations' && (
        <FieldObservationPanel
          fields={fields}
          activeFieldId={selectedFieldId}
          observations={observations}
          onChangeObservations={setObservations}
        />
      )}

      {/* TAB 3: MODEL EVALUATION & EXPERIMENTAL CALIBRATION */}
      {activeTab === 'calibration' && (
        <div className="space-y-6">
          {!analysisResult ? (
            <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700">{t('valNeedAnalysisFirst')}</p>
              <button
                type="button"
                onClick={() => setActiveTab('season')}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
              >
                {t('valGoToSeasonTab')}
              </button>
            </div>
          ) : (
            <>
              {/* Per-model Evaluation Table */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div>
                  <h3 className="text-base font-bold text-slate-800">
                    {t('valModelEvaluationTitle')}
                  </h3>
                  <p className="text-xs text-slate-500">{t('valModelEvaluationNote')}</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3">{t('valColModelDisease')}</th>
                        <th className="py-2 pr-3">{t('valColFirstAlert')}</th>
                        <th className="py-2 pr-3">{t('valColFirstDetection')}</th>
                        <th className="py-2 pr-3">{t('valColLeadTime')}</th>
                        <th className="py-2 pr-3">{t('valColEpisodes')}</th>
                        <th className="py-2 pr-3">{t('valColMissed')}</th>
                        <th className="py-2 pr-3">{t('valColProtected')}</th>
                        <th className="py-2 pr-3">{t('valColUnconfirmed')}</th>
                        <th className="py-2 pr-3">{t('valColScoutingComp')}</th>
                        <th className="py-2">{t('valColReliability')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analysisResult.modelEvaluations.map((ev) => (
                        <tr key={ev.disease} className="hover:bg-slate-50">
                          <td className="py-2 pr-3">
                            <p className="font-semibold text-slate-800">
                              {t(DISEASE_I18N_MAP[ev.disease] || ev.disease)}
                            </p>
                            <p className="text-[10px] text-slate-400">{ev.modelVersion}</p>
                          </td>
                          <td className="py-2 pr-3 font-mono">{ev.dateFirstAlert ?? '—'}</td>
                          <td className="py-2 pr-3 font-mono">
                            {ev.dateFirstConfirmedDetection ?? '—'}
                          </td>
                          <td className="py-2 pr-3 font-semibold">
                            {ev.leadTimeDays !== null ? (
                              <span
                                className={
                                  ev.leadTimeDays >= 0 ? 'text-emerald-700' : 'text-red-700'
                                }
                              >
                                {ev.leadTimeDays >= 0 ? `+${ev.leadTimeDays}` : ev.leadTimeDays} d
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2 pr-3">{ev.independentAlertEpisodesCount}</td>
                          <td className="py-2 pr-3 text-red-700 font-semibold">
                            {ev.missedConfirmedCasesCount}
                          </td>
                          <td className="py-2 pr-3 text-emerald-700 font-semibold">
                            {ev.protectedAlertEpisodesCount}
                          </td>
                          <td className="py-2 pr-3">{ev.unconfirmedAlertsCount}</td>
                          <td className="py-2 pr-3">
                            {ev.observationCompletenessPercent}% ({ev.scoutedDaysCount}d)
                          </td>
                          <td className="py-2">
                            {ev.reliabilityCalculable ? (
                              <span className="text-emerald-800 font-semibold">
                                {t('valDetectionRateShort')}: {ev.detectionRatePercent}%
                              </span>
                            ) : (
                              <span className="text-amber-700">
                                {t('valReliabilityInsufficient')}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Experimental Calibration Mode */}
              <div className="bg-amber-50/50 rounded-xl border border-amber-200 p-4 sm:p-5 space-y-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-amber-950">
                      {t('valCalibrationTitle')}
                    </h3>
                    <span className="px-2 py-0.5 rounded bg-amber-200 text-amber-900 text-[11px] font-bold">
                      {t('lwdExperimentalBadge')}
                    </span>
                  </div>
                  <p className="text-xs text-amber-900 mt-1">{t('valCalibrationWarning')}</p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      TOMCAST 1st DSV (def: {SCIENTIFIC_MODEL_DEFAULTS.tomcastFirstThreshold})
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={100}
                      value={expParams.tomcastFirstThreshold ?? 35}
                      onChange={(e) =>
                        setExpParams((p) => ({
                          ...p,
                          tomcastFirstThreshold: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      TOMCAST Next DSV (def: {SCIENTIFIC_MODEL_DEFAULTS.tomcastSubsequentThreshold})
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={60}
                      value={expParams.tomcastSubsequentThreshold ?? 20}
                      onChange={(e) =>
                        setExpParams((p) => ({
                          ...p,
                          tomcastSubsequentThreshold: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      BLITECAST SV (def: {SCIENTIFIC_MODEL_DEFAULTS.blitecastWallinThresholdSV})
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={40}
                      value={expParams.blitecastWallinThresholdSV ?? 18}
                      onChange={(e) =>
                        setExpParams((p) => ({
                          ...p,
                          blitecastWallinThresholdSV: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Marcuzzo SE (def: {SCIENTIFIC_MODEL_DEFAULTS.bacterialSpotThresholdSE})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0.02}
                      max={1}
                      value={expParams.bacterialSpotThresholdSE ?? 0.15}
                      onChange={(e) =>
                        setExpParams((p) => ({
                          ...p,
                          bacterialSpotThresholdSE: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Botrytis 48h (def: {SCIENTIFIC_MODEL_DEFAULTS.botrytis48hHours})
                    </label>
                    <input
                      type="number"
                      min={4}
                      max={36}
                      value={expParams.botrytis48hHours ?? 12}
                      onChange={(e) =>
                        setExpParams((p) => ({
                          ...p,
                          botrytis48hHours: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm bg-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleRunCalibrationComparison}
                    className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                  >
                    {t('valCompareCalibrationButton')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpParams({ ...SCIENTIFIC_MODEL_DEFAULTS })}
                    className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold"
                  >
                    {t('lwdResetDefaults')}
                  </button>
                </div>

                {latestCalibration && (
                  <div className="bg-white rounded-lg border border-amber-200 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-800">
                        {latestCalibration.fieldName} ({latestCalibration.year}) —{' '}
                        {t('valDatasetRoleLabel')}: {latestCalibration.datasetSplitRole}
                      </span>
                      <span className="text-slate-500">
                        {t('weatherMetaSource')}: {latestCalibration.weatherSource}
                      </span>
                    </div>
                    {latestCalibration.singleCaseGuardTriggered && (
                      <div className="p-2 rounded bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                        {t('valSingleCaseGuardWarning')}
                      </div>
                    )}
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-1.5 pr-3">{t('valObsDiseaseLabel')}</th>
                            <th className="py-1.5 pr-3">{t('valCalSciFirstAlert')}</th>
                            <th className="py-1.5 pr-3">{t('valCalExpFirstAlert')}</th>
                            <th className="py-1.5 pr-3">{t('valCalSciEpisodes')}</th>
                            <th className="py-1.5 pr-3">{t('valCalExpEpisodes')}</th>
                            <th className="py-1.5 pr-3">{t('valCalSciLead')}</th>
                            <th className="py-1.5">{t('valCalExpLead')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {latestCalibration.scientificEvaluations.map((sci, idx) => {
                            const exp = latestCalibration.experimentalEvaluations[idx];
                            return (
                              <tr key={sci.disease}>
                                <td className="py-1.5 pr-3 font-semibold">
                                  {t(DISEASE_I18N_MAP[sci.disease] || sci.disease)}
                                </td>
                                <td className="py-1.5 pr-3 font-mono">
                                  {sci.dateFirstAlert ?? '—'}
                                </td>
                                <td className="py-1.5 pr-3 font-mono text-amber-800">
                                  {exp?.dateFirstAlert ?? '—'}
                                </td>
                                <td className="py-1.5 pr-3">{sci.independentAlertEpisodesCount}</td>
                                <td className="py-1.5 pr-3 font-semibold text-amber-800">
                                  {exp?.independentAlertEpisodesCount ?? '—'}
                                </td>
                                <td className="py-1.5 pr-3">
                                  {sci.leadTimeDays !== null ? `${sci.leadTimeDays} d` : '—'}
                                </td>
                                <td className="py-1.5 font-semibold text-amber-800">
                                  {exp?.leadTimeDays !== null && exp?.leadTimeDays !== undefined
                                    ? `${exp.leadTimeDays} d`
                                    : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {calibrationRuns.length > 0 && (
                  <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-2">
                    <h4 className="text-xs font-bold text-slate-700">
                      {t('valCalibrationHistoryTitle')} ({calibrationRuns.length})
                    </h4>
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11px] text-left">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-1 pr-2">{t('valFieldLabel')} / {t('valYearLabel')}</th>
                            <th className="py-1 pr-2">{t('valDatasetRoleLabel')}</th>
                            <th className="py-1 pr-2">{t('valCalibrationWeatherSourceCol')}</th>
                            <th className="py-1 pr-2">{t('valCalibrationModelVersionCol')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {calibrationRuns.slice(0, 10).map((run) => (
                            <tr key={run.id}>
                              <td className="py-1 pr-2 font-medium whitespace-nowrap">
                                {run.fieldName} ({run.year})
                              </td>
                              <td className="py-1 pr-2">
                                <span
                                  className={`inline-block px-1.5 py-0.5 rounded font-semibold ${
                                    run.datasetSplitRole === 'calibration'
                                      ? 'bg-amber-100 text-amber-900'
                                      : run.datasetSplitRole === 'validation'
                                        ? 'bg-emerald-100 text-emerald-900'
                                        : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {run.datasetSplitRole}
                                </span>
                              </td>
                              <td className="py-1 pr-2 font-mono text-slate-600">
                                {run.weatherSource}
                              </td>
                              <td className="py-1 pr-2 text-slate-600">
                                DSV {run.experimentalParameters.tomcastFirstThreshold}/{run.experimentalParameters.tomcastSubsequentThreshold}, SV {run.experimentalParameters.blitecastWallinThresholdSV}, SE {run.experimentalParameters.bacterialSpotThresholdSE}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: ECONOMICS & CSV EXPORT */}
      {activeTab === 'economics' && (
        <div className="space-y-6">
          {/* CSV Export Suite */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <h3 className="text-base font-bold text-slate-800">{t('valCsvExportTitle')}</h3>
            <p className="text-xs text-slate-500">{t('valCsvExportSubtitle')}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!analysisResult}
                onClick={() =>
                  analysisResult &&
                  downloadCsvFile(
                    `hourly_weather_${analysisResult.config.year}.csv`,
                    exportHourlyWeatherCsv(analysisResult.hourlyData)
                  )
                }
                className="px-3 py-2 rounded-lg bg-sky-50 hover:bg-sky-100 disabled:opacity-40 text-sky-900 border border-sky-200 text-xs font-semibold"
              >
                {t('valExportHourlyWeatherCsv')}
              </button>
              <button
                type="button"
                disabled={!analysisResult}
                onClick={() =>
                  analysisResult &&
                  downloadCsvFile(
                    `daily_models_${analysisResult.config.year}.csv`,
                    exportDailyModelResultsCsv(analysisResult)
                  )
                }
                className="px-3 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 text-emerald-900 border border-emerald-200 text-xs font-semibold"
              >
                {t('valExportDailyModelsCsv')}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadCsvFile(
                    'fungicide_journal.csv',
                    exportFungicideJournalCsv(fungicideJournal)
                  )
                }
                className="px-3 py-2 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 text-xs font-semibold"
              >
                {t('valExportJournalCsv')}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadCsvFile(
                    'field_observations.csv',
                    exportFieldObservationsCsv(observations)
                  )
                }
                className="px-3 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-semibold"
              >
                {t('valExportObsCsv')}
              </button>
              <button
                type="button"
                disabled={!analysisResult}
                onClick={() =>
                  analysisResult &&
                  downloadCsvFile(
                    `alert_history_${analysisResult.config.year}.csv`,
                    exportAlertHistoryCsv(analysisResult)
                  )
                }
                className="px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-900 border border-rose-200 text-xs font-semibold"
              >
                {t('valExportAlertsCsv')}
              </button>
            </div>
          </div>

          {/* Economic Comparison (Strictly Factual Manual Input Only) */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-800">{t('valEconTitle')}</h3>
              <p className="text-xs text-slate-500">{t('valEconNoFabricationNote')}</p>
            </div>

            <form
              onSubmit={handleAddEconomicRecord}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valEconStrategyLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={econStrategyLabel}
                  onChange={(e) => setEconStrategyLabel(e.target.value)}
                  placeholder="Model-guided / Calendar"
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valEconSprayCount')}
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={econSprayCount}
                  onChange={(e) => setEconSprayCount(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valEconProductCost')}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={econProductCost}
                  onChange={(e) => setEconProductCost(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valEconAppCost')}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={econAppCost}
                  onChange={(e) => setEconAppCost(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valEconActualYield')}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={econYield}
                  onChange={(e) => setEconYield(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valEconMarketableShare')} (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={econMarketable}
                  onChange={(e) => setEconMarketable(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valEconCurrency')}
                </label>
                <input
                  type="text"
                  value={econCurrency}
                  onChange={(e) => setEconCurrency(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('valEconNotesLabel')}
                </label>
                <input
                  type="text"
                  value={econNotes}
                  onChange={(e) => setEconNotes(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                >
                  {t('valAddEconButton')}
                </button>
              </div>
            </form>

            {economicEvaluation.rows.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-3">{t('valEconEmpty')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">{t('valEconStrategyLabel')}</th>
                      <th className="py-2 pr-3">{t('valYearLabel')}</th>
                      <th className="py-2 pr-3">{t('valEconSprayCount')}</th>
                      <th className="py-2 pr-3">{t('valEconTotalCost')}</th>
                      <th className="py-2 pr-3">{t('valEconCostPerSpray')}</th>
                      <th className="py-2 pr-3">{t('valEconActualYield')}</th>
                      <th className="py-2 pr-3">{t('valEconMarketableYield')}</th>
                      <th className="py-2 pr-3">{t('valEconCostPerTon')}</th>
                      <th className="py-2 text-right">{t('valActionsCol')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {economicEvaluation.rows.map((row) => (
                      <tr key={row.record.id}>
                        <td className="py-2 pr-3">
                          <p className="font-semibold">{row.record.strategyLabel}</p>
                          {row.record.notes && (
                            <p className="text-[11px] text-slate-400">{row.record.notes}</p>
                          )}
                        </td>
                        <td className="py-2 pr-3">{row.record.year}</td>
                        <td className="py-2 pr-3">{row.record.sprayCount ?? '—'}</td>
                        <td className="py-2 pr-3">
                          {row.totalProtectionCost !== null
                            ? `${row.totalProtectionCost} ${row.record.currency}`
                            : '—'}
                        </td>
                        <td className="py-2 pr-3">
                          {row.costPerSpray !== null
                            ? `${row.costPerSpray} ${row.record.currency}`
                            : '—'}
                        </td>
                        <td className="py-2 pr-3">
                          {row.record.actualYieldTonsPerHa !== null
                            ? `${row.record.actualYieldTonsPerHa} t/ha`
                            : '—'}
                        </td>
                        <td className="py-2 pr-3">
                          {row.marketableYieldTonsPerHa !== null
                            ? `${row.marketableYieldTonsPerHa} t/ha`
                            : '—'}
                        </td>
                        <td className="py-2 pr-3">
                          {row.protectionCostPerTon !== null
                            ? `${row.protectionCostPerTon} ${row.record.currency}/t`
                            : '—'}
                        </td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setEconomicRecords((prev) =>
                                prev.filter((item) => item.id !== row.record.id)
                              )
                            }
                            className="text-red-600 hover:underline font-semibold"
                          >
                            {t('valDeleteButton')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
