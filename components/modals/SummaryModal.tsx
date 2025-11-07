import React from 'react';
import { useTranslation } from 'react-i18next';
import type { PredictionResult } from '../../types';
import { CloseIcon } from '../Icons';

interface SummaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  result: PredictionResult;
}

const diseaseKeyMap: Record<string, string> = {
    'Фітофтороз': 'diseaseLateBlight',
    'Сіра гниль': 'diseaseGrayMold',
    'Альтернаріоз': 'diseaseAlternaria',
    'Бактеріоз': 'diseaseBacteriosis',
};

export const SummaryModal: React.FC<SummaryModalProps> = ({ isOpen, onClose, result }) => {
  const { t } = useTranslation();
  
  if (!isOpen) return null;
  
  const totalRain = result.rainDaily.reduce((sum, day) => sum + day.rain, 0);
  const totalCondHours = result.diagnostics.reduce((sum, day) => sum + day.condHours, 0);
  const totalTreatments = result.integratedSystem.length;

  return (
    <div 
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 flex items-center justify-center p-4"
        onClick={onClose}
    >
      <div 
        className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center p-4 border-b border-slate-200">
          <h2 className="text-xl font-bold text-slate-800">{t('summaryModalTitle')}</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-800 transition-colors"><CloseIcon className="w-6 h-6"/></button>
        </div>
        <div className="p-6 overflow-y-auto space-y-6 bg-slate-50/50">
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

            <div>
                <h3 className="font-semibold text-slate-700 mb-2">{t('treatmentsByDisease')}</h3>
                <ul className="space-y-2 text-sm bg-white p-3 rounded-lg border">
                    <li className="flex justify-between items-center p-2 bg-slate-50/80 rounded">
                        <span className="font-medium text-slate-700">{t('diseaseLateBlight')}</span>
                        <span className="font-bold text-lg text-slate-800">{result.lateBlight.length}</span>
                    </li>
                    {result.otherDiseases.map(d => (
                         <li key={d.name} className="flex justify-between items-center p-2 bg-slate-50/80 rounded">
                            <span className="font-medium text-slate-700">{t(diseaseKeyMap[d.name] || d.name)}</span>
                            <span className="font-bold text-lg text-slate-800">{d.entries.length}</span>
                        </li>
                    ))}
                </ul>
            </div>
            
        </div>
        <div className="p-4 border-t border-slate-200 text-right bg-slate-50 rounded-b-2xl">
            <button onClick={onClose} className="px-4 py-2 bg-slate-200 text-slate-800 rounded-lg hover:bg-slate-300 transition shadow-sm">{t('closeButton')}</button>
        </div>
      </div>
    </div>
  );
};