import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { PredictionResult, SprayTreatment } from '../types';
import { format, parseISO } from 'date-fns';
import { TreatmentTable } from './TreatmentTable';
import { IntegratedTableView } from './IntegratedTableView';
import { CardModal } from './modals/CardModal';
import { WeatherModal } from './modals/WeatherModal';
import { SummaryModal } from './modals/SummaryModal';
import { InfoIcon, RestartIcon, WeatherIcon, SummaryIcon, TableIcon, TxtFileIcon, UpArrowIcon, SparklesIcon } from './Icons';

interface ResultsDisplayProps {
  result: PredictionResult;
  onRestart: () => void;
}

const diseaseKeyMap: Record<string, string> = {
    'Фітофтороз': 'diseaseLateBlight',
    'Сіра гниль': 'diseaseGrayMold',
    'Альтернаріоз': 'diseaseAlternaria',
    'Бактеріоз': 'diseaseBacteriosis',
};

export const ResultsDisplay: React.FC<ResultsDisplayProps> = ({ result, onRestart }) => {
  const { t } = useTranslation();
  const [showInfo, setShowInfo] = useState(false);
  const [selectedCard, setSelectedCard] = useState<(SprayTreatment & {index: number, hourlyData?: any}) | null>(null);
  
  const [isCardModalOpen, setCardModalOpen] = useState(false);
  const [isWeatherModalOpen, setWeatherModalOpen] = useState(false);
  const [isSummaryModalOpen, setSummaryModalOpen] = useState(false);
  const [isIntegratedModalOpen, setIntegratedModalOpen] = useState(false);

  const topRef = useRef<HTMLDivElement>(null);

  const handleCardClick = (cardData: SprayTreatment, index: number) => {
    setSelectedCard({ ...cardData, index, hourlyData: result.hourlyData });
    setCardModalOpen(true);
  };
  
  const handleExportTxt = () => {
    let content = `${t('integratedSystemTitle')}\n\n`;
    result.integratedSystem.forEach(item => {
      content += `${t('tableColNum')}${item.Номер}\n`;
      content += `${t('tableColDate')}: ${item.Дата}\n`;
      content += `${t('tableColProducts')}: ${item.Препарат}\n`;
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
  
  const hasTreatments = result.lateBlight.length > 0 || result.otherDiseases.some(d => d.entries.length > 0);

  return (
    <div ref={topRef} className="bg-white/80 backdrop-blur-xl p-4 sm:p-6 md:p-8 rounded-2xl shadow-xl border border-white/30">
      <div className="results-header mb-6">
        <div className="flex justify-between items-start">
            <div>
                <h2 className="text-3xl font-bold text-emerald-800">{t('resultsTitle')}</h2>
                <p className="text-slate-600">
                    {t('resultsPeriod', { 
                        start: format(parseISO(result.inputs.plantingDate), "dd.MM.yyyy"),
                        end: format(parseISO(result.inputs.harvestDate), "dd.MM.yyyy")
                    })}
                </p>
            </div>
          <button onClick={() => setShowInfo(!showInfo)} className="p-2 text-slate-500 hover:text-emerald-600 transition-colors">
            <InfoIcon className="w-6 h-6" />
          </button>
        </div>
        {showInfo && (
          <div className="mt-4 p-4 bg-emerald-50 border-l-4 border-emerald-400 rounded-r-lg text-sm text-emerald-900">
            <p>{t('infoTooltip')}</p>
          </div>
        )}
      </div>

      <div className="sticky top-[70px] z-10 bg-white/60 backdrop-blur-lg py-3 mb-6 border-y border-slate-200/80 -mx-4 sm:-mx-6 md:-mx-8 px-4 sm:px-6 md:px-8">
        <div className="flex flex-wrap items-center gap-3">
            <button onClick={onRestart} className="flex items-center gap-2 text-sm font-semibold bg-slate-200 hover:bg-slate-300 text-slate-800 px-4 py-2 rounded-full transition shadow-sm"><RestartIcon className="w-4 h-4" /> {t('restartButton')}</button>
            <div className="flex-grow"></div>
            <button onClick={() => setWeatherModalOpen(true)} className="flex items-center justify-center h-10 w-10 bg-blue-100 hover:bg-blue-200 text-blue-800 rounded-full transition shadow-sm" title={t('weatherButton')}><WeatherIcon className="w-5 h-5" /></button>
            <button onClick={() => setSummaryModalOpen(true)} className="flex items-center justify-center h-10 w-10 bg-purple-100 hover:bg-purple-200 text-purple-800 rounded-full transition shadow-sm" title={t('summaryButton')}><SummaryIcon className="w-5 h-5" /></button>
            <button onClick={() => setIntegratedModalOpen(true)} className="flex items-center justify-center h-10 w-10 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 rounded-full transition shadow-sm" title={t('integratedSystemButton')}><TableIcon className="w-5 h-5" /></button>
        </div>
      </div>

      {!hasTreatments ? (
        <div className="text-center py-12 px-6 bg-slate-50 rounded-lg border">
            <SparklesIcon className="w-12 h-12 text-emerald-500 mx-auto mb-4"/>
            <h3 className="text-xl font-semibold text-slate-700">{t('noTreatmentsTitle')}</h3>
            <p className="mt-2 text-slate-500 max-w-md mx-auto">{t('noTreatmentsBody')}</p>
        </div>
      ) : (
        <div className="space-y-12">
            <TreatmentTable title={t('lateBlightProtection')} data={result.lateBlight} onCardClick={handleCardClick} />
            {result.otherDiseases.map(({ name, entries }) => (
                <TreatmentTable key={name} title={t('protectionAgainst', { diseaseName: t(diseaseKeyMap[name] || name) })} data={entries} onCardClick={handleCardClick} />
            ))}
        </div>
      )}
      
      <div className="mt-8 pt-6 border-t border-slate-200/80 flex flex-wrap gap-4 justify-center">
            <button onClick={handleExportTxt} className="flex items-center gap-2 bg-slate-700 hover:bg-slate-800 text-white font-semibold px-5 py-2 rounded-lg transition shadow-md"><TxtFileIcon className="w-5 h-5"/> {t('saveTxtButton')}</button>
            <button onClick={() => topRef.current?.scrollIntoView({ behavior: 'smooth' })} className="flex items-center gap-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold px-5 py-2 rounded-lg transition shadow-sm"><UpArrowIcon className="w-5 h-5"/> {t('scrollTopButton')}</button>
      </div>

      <CardModal isOpen={isCardModalOpen} onClose={() => setCardModalOpen(false)} cardData={selectedCard} />
      <WeatherModal isOpen={isWeatherModalOpen} onClose={() => setWeatherModalOpen(false)} hourlyData={result.hourlyData} />
      <SummaryModal isOpen={isSummaryModalOpen} onClose={() => setSummaryModalOpen(false)} result={result} />
      <IntegratedTableView data={result.integratedSystem} isOpen={isIntegratedModalOpen} onClose={() => setIntegratedModalOpen(false)} />
    </div>
  );
};