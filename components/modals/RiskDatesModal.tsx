import React from 'react';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import { CloseIcon, CalendarIcon } from '../Icons';
import type { PredictionResult } from '../../types';

interface RiskDatesModalProps {
  isOpen: boolean;
  onClose: () => void;
  allRiskDays: PredictionResult['allRiskDays'];
}

const diseaseKeyMap: Record<string, string> = {
    'Phytophthora infestans': 'diseaseLateBlight',
    'Botrytis cinerea': 'diseaseGrayMold',
    'Alternaria solani': 'diseaseAlternaria',
    'Xanthomonas campestris': 'diseaseBacteriosis',
};

export const RiskDatesModal: React.FC<RiskDatesModalProps> = ({ isOpen, onClose, allRiskDays }) => {
    const { t } = useTranslation();

    if (!isOpen) return null;

    return (
        <div 
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 flex items-center justify-center p-4 transition-opacity duration-300"
            onClick={onClose}
        >
            <div 
                className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex justify-between items-center p-4 border-b border-slate-200">
                    <h2 className="text-xl font-bold text-slate-800">{t('riskDatesModalTitle')}</h2>
                    <button onClick={onClose} className="text-slate-500 hover:text-slate-800 transition-colors">
                        <CloseIcon className="w-6 h-6" />
                    </button>
                </div>
                <div className="overflow-y-auto p-6 bg-slate-50/50 space-y-4">
                    {allRiskDays.map(({ diseaseName, riskDays }) => (
                        <div key={diseaseName} className="bg-white p-4 rounded-lg border border-slate-200">
                            <h3 className="font-bold text-md text-emerald-800 mb-3">{t(diseaseKeyMap[diseaseName] || diseaseName)}</h3>
                            {riskDays.length > 0 ? (
                                <div className="flex flex-wrap gap-2">
                                    {riskDays.map(({ date }, index) => (
                                        <div key={index} className="flex items-center gap-2 bg-slate-100 text-slate-700 px-3 py-1 rounded-full text-sm font-medium">
                                            <CalendarIcon className="w-4 h-4 text-slate-500" />
                                            <span>{format(date, 'dd.MM.yyyy')}</span>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-sm text-slate-500 italic">{t('noRiskDates')}</p>
                            )}
                        </div>
                    ))}
                </div>
                 <div className="p-4 border-t border-slate-200 flex justify-end bg-slate-50">
                    <button onClick={onClose} className="px-4 py-2 bg-slate-200 text-slate-800 rounded-md hover:bg-slate-300 transition shadow-sm">{t('closeButton')}</button>
                </div>
            </div>
        </div>
    );
};
