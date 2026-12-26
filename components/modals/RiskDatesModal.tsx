import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { format, isSameDay } from 'date-fns';
import { CloseIcon, CalendarIcon } from '../Icons';
import type { PredictionResult, DailyData } from '../../types';

interface RiskDatesModalProps {
  isOpen: boolean;
  onClose: () => void;
  allRiskDays: PredictionResult['allRiskDays'];
  diagnostics: DailyData[];
}

const diseaseKeyMap: Record<string, string> = {
    'Phytophthora infestans': 'diseaseLateBlight',
    'Botrytis cinerea': 'diseaseGrayMold',
    'Alternaria solani': 'diseaseAlternaria',
    'Septoria lycopersici': 'diseaseSeptoria',
    'Colletotrichum spp.': 'diseaseAnthracnose',
    'Xanthomonas campestris': 'diseaseBacteriosis',
};

const diseaseDataKeyMap: Record<string, keyof DailyData> = {
    'Phytophthora infestans': 'condHours',
    'Botrytis cinerea': 'grayMoldFavorableHours',
    'Alternaria solani': 'alternariaFavorableHours',
    'Septoria lycopersici': 'alternariaFavorableHours',
    'Colletotrichum spp.': 'alternariaFavorableHours',
    'Xanthomonas campestris': 'bacteriosisFavorableHours',
};

export const RiskDatesModal: React.FC<RiskDatesModalProps> = ({ isOpen, onClose, allRiskDays, diagnostics }) => {
    const { t } = useTranslation();
    const [expandedDetailsKey, setExpandedDetailsKey] = useState<string | null>(null);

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
                    {allRiskDays.map(({ diseaseName, riskDays }) => {
                        const detailsForThisDisease = expandedDetailsKey?.startsWith(diseaseName);
                        const selectedDateStr = detailsForThisDisease ? expandedDetailsKey.split('__')[1] : null;

                        let selectedDayData: DailyData | undefined;
                        if (selectedDateStr) {
                            selectedDayData = diagnostics.find(d => d.localDate === selectedDateStr || isSameDay(d.date, new Date(selectedDateStr)));
                        }
                        
                        return (
                        <div key={diseaseName} className="bg-white p-4 rounded-lg border border-slate-200">
                            <h3 className="font-bold text-md text-emerald-800 mb-3">{t(diseaseKeyMap[diseaseName] || diseaseName)}</h3>
                            {riskDays.length > 0 ? (
                                <div>
                                    <div className="flex flex-wrap gap-2">
                                        {riskDays.map(({ date, localDate }, index) => {
                                            const canonicalDate = localDate || format(date, 'yyyy-MM-dd');
                                            const dateKey = `${diseaseName}__${canonicalDate}`;
                                            const isSelected = expandedDetailsKey === dateKey;
                                            return (
                                            <button 
                                                key={index}
                                                onClick={() => setExpandedDetailsKey(isSelected ? null : dateKey)}
                                                className={`flex items-center gap-2 text-slate-700 px-3 py-1 rounded-full text-sm font-medium transition-all duration-200 ${
                                                    isSelected ? 'bg-emerald-600 text-white shadow-md' : 'bg-slate-100 hover:bg-slate-200'
                                                }`}
                                            >
                                                <CalendarIcon className={`w-4 h-4 ${isSelected ? 'text-white' : 'text-slate-500'}`} />
                                                <span>{format(date, 'dd.MM.yyyy')}</span>
                                            </button>
                                            )
                                        })}
                                    </div>
                                    
                                    {selectedDayData && (
                                    <div className="mt-4 pt-4 border-t border-slate-200/80">
                                        <h4 className="font-semibold text-slate-700 mb-2 text-sm">{t('riskDayWeatherTitle', { date: format(selectedDayData.date, 'dd.MM.yyyy') })}</h4>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                                            <div className="p-2 bg-slate-100/70 rounded border text-center">
                                                <p className="font-bold text-lg text-red-600">{String(selectedDayData[diseaseDataKeyMap[diseaseName]])}</p>
                                                <p className="text-xs text-slate-500 font-medium">{t('favorableHours')}</p>
                                            </div>
                                            <div className="p-2 bg-slate-100/70 rounded border text-center">
                                                <p className="font-bold text-lg text-sky-600">{selectedDayData.wetHours}</p>
                                                <p className="text-xs text-slate-500 font-medium">{t('wetHours')}</p>
                                            </div>
                                            <div className="p-2 bg-slate-100/70 rounded border text-center">
                                                <p className="font-bold text-lg text-blue-600">{(selectedDayData.rain ?? 0).toFixed(1)}</p>
                                                <p className="text-xs text-slate-500 font-medium">{t('precipitationShort')}</p>
                                            </div>
                                        </div>
                                    </div>
                                    )}
                                </div>
                            ) : (
                                <p className="text-sm text-slate-500 italic">{t('noRiskDates')}</p>
                            )}
                        </div>
                    )})}
                </div>
                 <div className="p-4 border-t border-slate-200 flex justify-end bg-slate-50">
                    <button onClick={onClose} className="px-4 py-2 bg-slate-200 text-slate-800 rounded-md hover:bg-slate-300 transition shadow-sm">{t('closeButton')}</button>
                </div>
            </div>
        </div>
    );
};