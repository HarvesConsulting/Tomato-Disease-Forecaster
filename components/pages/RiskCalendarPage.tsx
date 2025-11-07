import React from 'react';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import { ArrowLeftIcon } from '../Icons';
import type { RiskDay } from '../../types';

interface RiskCalendarPageProps {
  onBack: () => void;
  allRiskDays: { diseaseName: string; riskDays: RiskDay[] }[];
}

const diseaseKeyMap: Record<string, string> = {
    'Фітофтороз': 'diseaseLateBlight',
    'Сіра гниль': 'diseaseGrayMold',
    'Альтернаріоз': 'diseaseAlternaria',
    'Бактеріоз': 'diseaseBacteriosis',
};

const diseaseColorMap: Record<string, string> = {
    'Фітофтороз': 'bg-red-100 text-red-800 border-red-200',
    'Сіра гниль': 'bg-purple-100 text-purple-800 border-purple-200',
    'Альтернаріоз': 'bg-emerald-100 text-emerald-800 border-emerald-200',
    'Бактеріоз': 'bg-blue-100 text-blue-800 border-blue-200',
};


export const RiskCalendarPage: React.FC<RiskCalendarPageProps> = ({ onBack, allRiskDays }) => {
  const { t } = useTranslation();

  const hasRisks = allRiskDays.some(disease => disease.riskDays.length > 0);

  return (
    <div className="bg-white/80 backdrop-blur-xl p-4 sm:p-6 md:p-8 rounded-2xl shadow-xl border border-white/30">
        <div className="flex items-center gap-4 mb-6">
            <button onClick={onBack} className="flex items-center gap-2 text-sm font-semibold bg-slate-200 hover:bg-slate-300 text-slate-800 px-4 py-2 rounded-full transition shadow-sm">
                <ArrowLeftIcon className="w-4 h-4" /> {t('backToResults')}
            </button>
            <h2 className="text-xl font-bold text-slate-800">{t('riskCalendarTitle')}</h2>
        </div>

        {hasRisks ? (
            <div className="space-y-6">
                {allRiskDays.map(({ diseaseName, riskDays }) => (
                    riskDays.length > 0 && (
                        <div key={diseaseName}>
                            <h3 className={`text-lg font-semibold mb-3 p-2 rounded-lg ${diseaseColorMap[diseaseName] || 'bg-slate-100'}`}>
                                {t(diseaseKeyMap[diseaseName] || diseaseName)}
                            </h3>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                                {riskDays
                                    .sort((a, b) => a.date.getTime() - b.date.getTime())
                                    .map(riskDay => (
                                        <div key={riskDay.date.toISOString()} className="bg-white border border-slate-200 rounded-lg p-3 text-center shadow-sm flex flex-col justify-between">
                                            <div>
                                                <p className="font-bold text-lg text-slate-800">{format(riskDay.date, 'dd.MM')}</p>
                                                <p className="text-xs text-slate-500 -mt-1">{format(riskDay.date, 'yyyy')}</p>
                                            </div>
                                            <div className="mt-2 pt-2 border-t border-slate-100">
                                                <p className="text-2xl font-bold text-emerald-600">{riskDay.favorableHours}</p>
                                                <p className="text-xs text-slate-500 uppercase font-semibold">{t('riskCalendarHours')}</p>
                                            </div>
                                        </div>
                                    ))
                                }
                            </div>
                        </div>
                    )
                ))}
            </div>
        ) : (
            <div className="text-center py-12 px-6 bg-slate-50 rounded-lg border">
                <h3 className="text-xl font-semibold text-slate-700">{t('noRiskDaysFound')}</h3>
            </div>
        )}
    </div>
  );
};