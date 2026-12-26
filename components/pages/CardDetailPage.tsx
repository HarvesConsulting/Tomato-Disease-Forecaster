import React from 'react';
import { useTranslation } from 'react-i18next';
import type { SprayTreatment } from '../../types';
import { ArrowLeftIcon, CalendarIcon, InfoIcon } from '../Icons';
import { HourTimeline } from '../HourTimeline';

interface CardDetailPageProps {
  onBack: () => void;
  cardData: (SprayTreatment & { index: number; hourlyData?: any });
}

const RiskBadge: React.FC<{ hours: number; hasInsufficientData?: boolean }> = ({
  hours,
  hasInsufficientData,
}) => {
  const { t } = useTranslation();
  let bgColor = 'bg-emerald-100';
  let textColor = 'text-emerald-800';
  let text = t('riskLow');

  if (hours > 20) {
    bgColor = 'bg-red-100';
    textColor = 'text-red-800';
    text = t('riskHigh');
  } else if (hours > 10) {
    bgColor = 'bg-amber-100';
    textColor = 'text-amber-800';
    text = t('riskMedium');
  } else if (hasInsufficientData) {
    bgColor = 'bg-amber-100';
    textColor = 'text-amber-900';
    text = t('insufficientData');
  }

  return (
    <div className={`px-4 py-2 rounded-full text-sm font-semibold inline-block ${bgColor} ${textColor}`}>
      {text}
    </div>
  );
};

export const CardDetailPage: React.FC<CardDetailPageProps> = ({ onBack, cardData }) => {
  const { t } = useTranslation();

  return (
    <div className="bg-white/80 backdrop-blur-xl p-4 sm:p-6 md:p-8 rounded-2xl shadow-xl border border-white/30">
        <div className="flex items-center gap-4 mb-6">
            <button onClick={onBack} className="flex items-center gap-2 text-sm font-semibold bg-slate-200 hover:bg-slate-300 text-slate-800 px-4 py-2 rounded-full transition shadow-sm">
                <ArrowLeftIcon className="w-4 h-4" /> {t('backToResults')}
            </button>
            <h2 className="text-xl font-bold text-slate-800">{t('cardModalTitle', { index: cardData.index })}</h2>
        </div>
        
        <div className="p-2 md:p-6 overflow-y-auto space-y-8">
            <div className="text-center">
                <RiskBadge
                  hours={cardData.backData?.condHours ?? 0}
                  hasInsufficientData={cardData.backData?.hasInsufficientData}
                />
            </div>
            
            <div>
                <h3 className="text-lg font-semibold text-slate-700 mb-3">{t('mainInfo')}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex items-center gap-4 bg-slate-50 p-4 rounded-lg border">
                        <CalendarIcon className="w-8 h-8 text-emerald-600 flex-shrink-0"/>
                        <div>
                            <p className="text-sm font-medium text-slate-600">{t('cardDate')}</p>
                            <p className="text-lg font-bold text-slate-800">{cardData.Дата}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-4 bg-slate-50 p-4 rounded-lg border">
                        <InfoIcon className="w-8 h-8 text-emerald-600 flex-shrink-0"/>
                        <div>
                            <p className="text-sm font-medium text-slate-600">{t('cardIntervalDays')}</p>
                            <p className="text-lg font-bold text-slate-800">{cardData.Інтервал}</p>
                        </div>
                    </div>
                    <div className="flex items-start gap-4 bg-slate-50 p-4 rounded-lg border sm:col-span-2">
                        <InfoIcon className="w-8 h-8 text-emerald-600 flex-shrink-0"/>
                        <div>
                            <p className="text-sm font-medium text-slate-600">{t('cardProduct')}</p>
                            <p className="text-lg font-bold text-slate-800 leading-tight">{cardData.Препарат}</p>
                        </div>
                    </div>
                </div>
            </div>

            {cardData.hourlyData && (
                <div>
                    <h3 className="text-lg font-semibold text-slate-700 mb-3">{t('hourlyAnalysis')}</h3>
                    <div className="bg-slate-50 p-4 rounded-lg border">
                        <HourTimeline date={cardData.Дата} hourlyData={cardData.hourlyData} />
                    </div>
                </div>
            )}
            
             <div>
                <h3 className="text-lg font-semibold text-slate-700 mb-3">{t('weatherConditions')}</h3>
                <div className="grid grid-cols-2 gap-4 text-center">
                    <div className="bg-slate-50 p-4 rounded-lg border">
                        <p className="text-4xl font-bold text-blue-600">{cardData.backData?.condHours ?? 0}</p>
                        <p className="text-sm text-slate-500 mt-1">{t('favorableHours')}</p>
                    </div>
                    <div className="bg-slate-50 p-4 rounded-lg border">
                        <p className="text-4xl font-bold text-teal-600">{cardData.backData?.rain.toFixed(1) ?? 0} <span className="text-xl font-medium text-slate-500">mm</span></p>
                        <p className="text-sm text-slate-500 mt-1">{t('precipitation')}</p>
                    </div>
                </div>
            </div>

        </div>
    </div>
  );
};