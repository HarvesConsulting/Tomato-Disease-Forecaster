import React, { useState, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { PredictionResult, IntegratedTreatment, SprayTreatment } from '../types';
import { format, parseISO, parse, differenceInDays } from 'date-fns';
import { InfoIcon, RestartIcon, WeatherIcon, SummaryIcon, TxtFileIcon, UpArrowIcon, SparklesIcon, ChartIcon, SortUpIcon, SortDownIcon, DropletIcon, EyeIcon } from './Icons';
import { RiskDatesModal } from './modals/RiskDatesModal';
import { diseaseHexColorMap } from '../constants';
import { formatWeatherWarning } from './pages/WeatherPage';
import { TomcastSection } from './TomcastSection';
import { BlitecastSection } from './BlitecastSection';
import { OtherDiseasesSection } from './OtherDiseasesSection';

interface ResultsDisplayProps {
  result: PredictionResult;
  farmName?: string;
  fieldName?: string;
  onRestart: () => void;
  onRefreshForecast?: () => void;
  onLogTreatment?: () => void;
  onNavigate: (view: 'weather' | 'summary' | 'riskGraph') => void;
  onCardSelect: (item: SprayTreatment, index: number) => void;
  hideHeaderActions?: boolean;
}

const diseaseKeyMap: Record<string, string> = {
    'Phytophthora infestans': 'diseaseLateBlight',
    'Botrytis cinerea': 'diseaseGrayMold',
    'Alternaria solani': 'diseaseAlternaria',
    'Septoria lycopersici': 'diseaseSeptoria',
    'Colletotrichum spp.': 'diseaseAnthracnose',
    'Xanthomonas campestris': 'diseaseBacteriosis',
    'Pseudomonas syringae pv. tomato': 'diseaseBacterialSpeck',
    'Passalora fulva': 'diseaseLeafMold',
    'Leveillula taurica': 'diseasePowderyMildew',
};

const StatCard: React.FC<{ icon: React.ReactNode, label: string, value: string | number, valueClass?: string }> = ({ icon, label, value, valueClass = '' }) => (
    <div className="flex items-center gap-4 bg-slate-50 p-4 rounded-lg border h-full transition-shadow hover:shadow-md">
        <div className="flex-shrink-0">{icon}</div>
        <div>
            <p className={`text-2xl font-bold text-slate-800 ${valueClass}`}>{value}</p>
            <p className="text-sm font-medium text-slate-600">{label}</p>
        </div>
    </div>
);


export const ResultsDisplay: React.FC<ResultsDisplayProps> = ({
  result,
  farmName,
  fieldName,
  onRestart,
  onRefreshForecast,
  onLogTreatment,
  onNavigate,
  onCardSelect,
  hideHeaderActions = false,
}) => {
  const { t } = useTranslation();
  const topRef = useRef<HTMLDivElement>(null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [isRiskDatesModalOpen, setIsRiskDatesModalOpen] = useState(false);

  const sortedData = useMemo(() => {
    const data = result.integratedSystem;
    if (!data) return [];
    const sorted = [...data].sort((a, b) => {
      try {
        const dateA = parse(a.Дата, 'dd.MM.yyyy', new Date()).getTime();
        const dateB = parse(b.Дата, 'dd.MM.yyyy', new Date()).getTime();
        // FIX: Corrected a typo in the sorting logic. The subtraction should be between two numbers (dateB - dateA).
        return sortOrder === 'asc' ? dateA - dateB : dateB - dateA;
      } catch (e) {
        return 0;
      }
    });
    return sorted.map((item, index) => ({ ...item, Номер: index + 1 }));
  }, [result.integratedSystem, sortOrder]);

  const uniqueRiskDatesCount = useMemo(() => {
    if (!result.allRiskDays) return 0;
    const allDates = result.allRiskDays.flatMap(d => d.riskDays.map(rd => rd.localDate || format(rd.date, 'yyyy-MM-dd')));
    return new Set(allDates).size;
  }, [result.allRiskDays]);

  const totalInsufficientDays = useMemo(() => {
    if (!result.diseaseInsufficientDataDays) return 0;
    const values = Object.values(result.diseaseInsufficientDataDays) as number[];
    return Math.max(0, ...values);
  }, [result.diseaseInsufficientDataDays]);

  const handleSort = () => {
    setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
  };

  const formatProductDisplay = (rawProduct: string) =>
    rawProduct
      .split(', ')
      .map((part) => {
        if (part === '__TOMCAST_PRELIMINARY_ASSESSMENT__') {
          return t('tomcastPreliminaryAssessmentLabel');
        }
        if (
          part === '__LEAF_MOLD_PRELIMINARY_ASSESSMENT__' ||
          part === '__POWDERY_MILDEW_PRELIMINARY_ASSESSMENT__'
        ) {
          return t('preliminaryDiseaseAssessmentLabel');
        }
        return part;
      })
      .join(', ');

  const handleExportTxt = () => {
    let content = `${t('integratedSystemTitle')}\n\n`;
    sortedData.forEach(item => {
      content += `${t('tableColNum')} ${item.Номер}\n`;
      content += `${t('tableColDate')}: ${item.Дата}\n`;
      content += `${t('tableColProducts')}: ${formatProductDisplay(item.Препарат)}\n`;
      content += `${t('tableColDiseases')}: ${item.Хвороби.split(', ').map(d => t(diseaseKeyMap[d.trim()] || d.trim())).join(', ')}\n`;
      content += `----------------------------------\n`;
    });

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "integrated_system_report.txt");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };
  
  const handleViewCard = (item: IntegratedTreatment, index: number) => {
    const prevDate = index > 0 
        ? parse(sortedData[index - 1].Дата, 'dd.MM.yyyy', new Date())
        : parseISO(result.inputs.plantingDate);
    const currentDate = parse(item.Дата, 'dd.MM.yyyy', new Date());
    const intervalDays = differenceInDays(currentDate, prevDate);

    const recommendedHours = result.suitableHours[item.Дата] || [];

    const cardDataObject: SprayTreatment = {
        Дата: item.Дата,
        Препарат: formatProductDisplay(item.Препарат),
        Рекомендація: "—", // Not used in card detail page
        Інтервал: intervalDays,
        'Рекомендовані години': recommendedHours.join(', '),
        backData: item.backData,
    };
    
    onCardSelect(cardDataObject, item.Номер);
  };

  const hasTreatments = result.integratedSystem.length > 0;
  const totalRain = result.rainDaily.reduce((sum, day) => sum + day.rain, 0);

  const headingTitle = fieldName
    ? farmName
      ? `${farmName} · ${fieldName}`
      : fieldName
    : t('resultsTitle');

  return (
    <>
      <div ref={topRef} className="max-w-5xl mx-auto bg-white p-4 sm:p-6 rounded-2xl shadow-xs border border-slate-200/90 space-y-5">
        {/* Compact Header & Actions */}
        {!hideHeaderActions && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
                {headingTitle}
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-500 tabular-nums">
                {t('resultsPeriod', {
                  start: format(parseISO(result.inputs.plantingDate), 'dd.MM.yyyy'),
                  end: format(parseISO(result.inputs.harvestDate), 'dd.MM.yyyy'),
                })}
                {result.weatherMeta?.timezone ? ` · ${result.weatherMeta.timezone}` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onRefreshForecast ? (
                <button
                  type="button"
                  onClick={onRefreshForecast}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <RestartIcon className="w-4 h-4 shrink-0" />
                  <span>{t('simpleResRefreshForecast')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onRestart}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <RestartIcon className="w-4 h-4 shrink-0" />
                  <span>{t('restartButton')}</span>
                </button>
              )}
              {onLogTreatment && (
                <button
                  type="button"
                  onClick={onLogTreatment}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <span>{t('savedFieldLogTreatmentBtn')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('weather')}
                className="inline-flex items-center justify-center h-[40px] w-[40px] rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors"
                title={t('weatherButton')}
                aria-label={t('weatherButton')}
              >
                <WeatherIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('riskGraph')}
                className="inline-flex items-center justify-center h-[40px] w-[40px] rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors"
                title={t('riskGraphButton')}
                aria-label={t('riskGraphButton')}
              >
                <ChartIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('summary')}
                className="inline-flex items-center justify-center h-[40px] w-[40px] rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors"
                title={t('summaryButton')}
                aria-label={t('summaryButton')}
              >
                <SummaryIcon className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Dashboard */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <StatCard icon={<SparklesIcon className="w-7 h-7 text-emerald-600"/>} label={t('dashboardTotalTreatments')} value={result.integratedSystem.length} valueClass="text-emerald-700 tabular-nums"/>
          <div onClick={() => setIsRiskDatesModalOpen(true)} className="cursor-pointer group">
            <StatCard icon={<ChartIcon className="w-7 h-7 text-red-600 group-hover:scale-110 transition-transform"/>} label={t('dashboardRiskDays')} value={uniqueRiskDatesCount} valueClass="text-red-700 tabular-nums"/>
          </div>
          <StatCard icon={<DropletIcon className="w-7 h-7 text-blue-600"/>} label={t('dashboardTotalPrecip')} value={`${totalRain.toFixed(1)} mm`} valueClass="text-blue-700 tabular-nums"/>
        </div>
        
        {/* Weather quality / partial-source warnings */}
        {result.weatherMeta && result.weatherMeta.warnings.length > 0 && (
          <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs sm:text-sm space-y-1">
            {result.weatherMeta.warnings.map((w, idx) => (
              <p key={`${w.code}-${idx}`}>{formatWeatherWarning(w, t)}</p>
            ))}
          </div>
        )}

        {/* BLITECAST Section (Phytophthora infestans — Wallin + Hyre) */}
        {result.blitecast && (
          <BlitecastSection
            blitecast={result.blitecast}
            protection={result.fungicideProtection?.byDisease['Phytophthora infestans']}
          />
        )}

        {/* TOMCAST Section (Alternaria solani, Septoria lycopersici, Colletotrichum spp.) */}
        {result.tomcast && (
          <TomcastSection
            tomcast={result.tomcast}
            hourlyData={result.hourlyData}
            result={result}
          />
        )}

        {/* Other Tomato Disease Models (Validated Marcuzzo + Heuristic Agrometeorological Models) */}
        {result.otherDiseaseModels && (
          <OtherDiseasesSection
            models={result.otherDiseaseModels}
            fungicideProtection={result.fungicideProtection}
          />
        )}

        {/* Main Content: Integrated Plan or No Treatments Message */}
        {!hasTreatments ? (
          <div className="text-center py-12 px-6 bg-slate-50 rounded-lg border">
              <SparklesIcon className="w-12 h-12 text-emerald-500 mx-auto mb-4"/>
              <h3 className="text-xl font-semibold text-slate-700">
                {totalInsufficientDays > 0 ? t('insufficientData') : t('noTreatmentsTitle')}
              </h3>
              <p className="mt-2 text-slate-500 max-w-md mx-auto">
                {totalInsufficientDays > 0
                  ? t('insufficientDataNotice', { count: totalInsufficientDays })
                  : t('noTreatmentsBody')}
              </p>
          </div>
        ) : (
          <div>
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-4">
              <h3 className="text-2xl font-bold text-slate-800">{t('integratedPlanTitle')}</h3>
              <button onClick={handleExportTxt} className="flex-shrink-0 flex items-center gap-2 bg-slate-700 hover:bg-slate-800 text-white font-semibold px-4 py-2 rounded-lg transition shadow-md text-sm"><TxtFileIcon className="w-5 h-5"/> {t('exportPlan')}</button>
            </div>
            
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                    <tr>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{t('tableColNum')}</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                            <button onClick={handleSort} className="flex items-center gap-1 group transition-colors">
                                {t('tableColDate')}
                                <span className="text-slate-400 group-hover:text-slate-800">
                                    {sortOrder === 'asc' ? <SortUpIcon className="w-4 h-4" /> : <SortDownIcon className="w-4 h-4" />}
                                </span>
                            </button>
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{t('tableColProducts')}</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{t('tableColDiseases')}</th>
                        <th className="px-6 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">{t('tableColCard')}</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                    {sortedData.map((item, index) => (
                    <tr key={item.Номер} className="odd:bg-white even:bg-slate-50/50 hover:bg-emerald-50/50 transition-colors">
                        <td className="px-4 py-4 whitespace-nowrap text-sm font-medium text-slate-500">{item.Номер}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900">{item.Дата}</td>
                        <td className="px-6 py-4 text-sm text-slate-700">
                          <div>{formatProductDisplay(item.Препарат)}</div>
                          {item.requiresAgronomistConfirmation && (
                            <p className="mt-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                              {t('potentialMergeAgronomistConfirmation')}
                            </p>
                          )}
                          {item.suitableWindowAvailable === false && (
                            <p className="mt-1 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1">
                              {t('noSuitableSprayWindowBadge')}
                            </p>
                          )}
                        </td>
                        <td className="px-6 py-4 text-sm">
                            <div className="flex flex-col gap-1">
                                {item.Хвороби.split(', ').map(disease => (
                                    <span key={disease} style={{ color: diseaseHexColorMap[disease.trim()] }} className="font-semibold">
                                        {t(diseaseKeyMap[disease.trim()] || disease.trim())}
                                    </span>
                                ))}
                            </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-center text-sm font-medium">
                            <button
                                onClick={() => handleViewCard(item, index)}
                                className="inline-flex items-center gap-2 text-emerald-800 bg-emerald-100 hover:bg-emerald-200 px-3 py-1 rounded-full font-semibold transition-colors duration-200 text-sm"
                                title={t('treatmentCardTitle')}
                            >
                                <EyeIcon className="w-4 h-4" />
                                <span>{t('tableColCard')}</span>
                            </button>
                        </td>
                    </tr>
                    ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-4">
                {sortedData.map((item, index) => (
                    <div key={item.Номер} className="bg-white p-4 rounded-lg shadow-md border border-slate-200">
                        <div className="flex justify-between items-start mb-2">
                            <div>
                                <p className="text-sm text-slate-500">{t('tableColNum')} {item.Номер}</p>
                                <p className="font-bold text-lg text-slate-800">{item.Дата}</p>
                            </div>
                            <button
                                onClick={() => handleViewCard(item, index)}
                                className="inline-flex items-center gap-2 text-emerald-800 bg-emerald-100 hover:bg-emerald-200 px-3 py-1 rounded-full text-sm font-semibold transition-colors"
                                title={t('treatmentCardTitle')}
                            >
                                <EyeIcon className="w-4 h-4" />
                                <span>{t('tableColCard')}</span>
                            </button>
                        </div>
                        <div className="space-y-3 text-sm pt-3 border-t border-slate-100">
                            <div>
                                <p className="font-medium text-slate-600">{t('tableColProducts')}:</p>
                                <p className="text-slate-800">{formatProductDisplay(item.Препарат)}</p>
                                {item.requiresAgronomistConfirmation && (
                                  <p className="mt-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                                    {t('potentialMergeAgronomistConfirmation')}
                                  </p>
                                )}
                                {item.suitableWindowAvailable === false && (
                                  <p className="mt-1 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1">
                                    {t('noSuitableSprayWindowBadge')}
                                  </p>
                                )}
                            </div>
                            <div>
                                <p className="font-medium text-slate-600">{t('tableColDiseases')}:</p>
                                <div className="flex flex-col gap-1 mt-1">
                                    {item.Хвороби.split(', ').map(disease => (
                                        <span key={disease} style={{ color: diseaseHexColorMap[disease.trim()] }} className="text-sm font-semibold">
                                            {t(diseaseKeyMap[disease.trim()] || disease.trim())}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
          </div>
        )}
        
        {/* Footer Buttons */}
        <div className="pt-6 border-t border-slate-200/80 flex flex-wrap gap-4 justify-center">
          <button onClick={() => topRef.current?.scrollIntoView({ behavior: 'smooth' })} className="flex items-center gap-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold px-5 py-2 rounded-lg transition shadow-sm"><UpArrowIcon className="w-5 h-5"/> {t('scrollTopButton')}</button>
        </div>
      </div>
      <RiskDatesModal 
        isOpen={isRiskDatesModalOpen}
        onClose={() => setIsRiskDatesModalOpen(false)}
        allRiskDays={result.allRiskDays}
        diagnostics={result.diagnostics}
      />
    </>
  );
};
