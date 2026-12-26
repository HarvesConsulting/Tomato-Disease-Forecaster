import React from 'react';
import { useTranslation } from 'react-i18next';
import type { PredictionResult } from '../../types';
import { ArrowLeftIcon } from '../Icons';

interface SummaryPageProps {
  onBack: () => void;
  result: PredictionResult;
}

const diseaseKeyMap: Record<string, string> = {
    'Phytophthora infestans': 'diseaseLateBlight',
    'Botrytis cinerea': 'diseaseGrayMold',
    'Alternaria solani': 'diseaseAlternaria',
    'Septoria lycopersici': 'diseaseSeptoria',
    'Colletotrichum spp.': 'diseaseAnthracnose',
    'Xanthomonas campestris': 'diseaseBacteriosis',
};

export const SummaryPage: React.FC<SummaryPageProps> = ({ onBack, result }) => {
  const { t } = useTranslation();
  
  const totalRain = result.rainDaily.reduce((sum, day) => sum + day.rain, 0);
  const totalCondHours = result.diagnostics.reduce((sum, day) => sum + day.condHours, 0);
  const totalTreatments = result.integratedSystem.length;

  return (
    <div className="bg-white/80 backdrop-blur-xl p-4 sm:p-6 md:p-8 rounded-2xl shadow-xl border border-white/30">
        <div className="flex items-center gap-4 mb-6">
            <button onClick={onBack} className="flex items-center gap-2 text-sm font-semibold bg-slate-200 hover:bg-slate-300 text-slate-800 px-4 py-2 rounded-full transition shadow-sm">
                <ArrowLeftIcon className="w-4 h-4" /> {t('backToResults')}
            </button>
            <h2 className="text-xl font-bold text-slate-800">{t('summaryModalTitle')}</h2>
        </div>

        <div className="p-2 md:p-6 overflow-y-auto space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
                <div className="bg-blue-100/70 border border-blue-200 p-4 rounded-lg">
                    <p className="text-3xl font-bold text-blue-600">{totalRain.toFixed(1)}</p>
                    <p className="text-sm text-blue-800 font-medium">{t('totalPrecip')}</p>
                </div>
                <div className="bg-emerald-100/70 border border-emerald-200 p-4 rounded-lg">
                    <p className="text-3xl font-bold text-emerald-600">{totalCondHours}</p>
                    <p className="text-sm text-emerald-800 font-medium">{t('totalFavorableHours')}</p>
                </div>
                 <div className="bg-purple-100/70 border border-purple-200 p-4 rounded-lg">
                    <p className="text-3xl font-bold text-purple-600">{totalTreatments}</p>
                    <p className="text-sm text-purple-800 font-medium">{t('totalTreatments')}</p>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div>
                    <h3 className="font-semibold text-slate-700 mb-2">{t('treatmentsByDisease')}</h3>
                    <ul className="space-y-2 text-sm bg-white p-3 rounded-lg border">
                        <li className="flex justify-between items-center p-2 bg-slate-50/80 rounded">
                            <span className="font-medium text-slate-700">{t('diseaseLateBlight')}</span>
                            <span className="font-bold text-lg text-slate-800">{result.lateBlight.length}</span>
                        </li>
                        {result.otherDiseases.map(d => (
                            <li key={d.name} className="flex justify-between items-center p-2 bg-slate-50/80 rounded">
                                <span className="font-medium text-slate-700">
                                  {d.name.split(', ').map(part => t(diseaseKeyMap[part.trim()] || part.trim())).join(', ')}
                                </span>
                                <span className="font-bold text-lg text-slate-800">{d.entries.length}</span>
                            </li>
                        ))}
                    </ul>
                </div>
                <div>
                    <h3 className="font-semibold text-slate-700 mb-2">{t('riskDaysByDisease')}</h3>
                    <ul className="space-y-2 text-sm bg-white p-3 rounded-lg border">
                        {Object.entries(result.diseaseRiskDays).map(([diseaseName, count]) => (
                            <li key={diseaseName} className="flex justify-between items-center p-2 bg-slate-50/80 rounded">
                                <span className="font-medium text-slate-700">{t(diseaseKeyMap[diseaseName] || diseaseName)}</span>
                                <span className="font-bold text-lg text-slate-800">{count}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            </div>
            
        </div>
    </div>
  );
};