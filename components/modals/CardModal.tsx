import React from 'react';
import { useTranslation } from 'react-i18next';
import type { SprayTreatment } from '../../types';
import { CloseIcon } from '../Icons';
import { HourTimeline } from '../HourTimeline';

interface CardModalProps {
  isOpen: boolean;
  onClose: () => void;
  cardData: (SprayTreatment & { index: number; hourlyData?: any }) | null;
}

const RiskBadge: React.FC<{ hours: number }> = ({ hours }) => {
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
    }

    return (
        <div className={`px-4 py-2 rounded-full text-sm font-semibold inline-block ${bgColor} ${textColor}`}>
            {text}
        </div>
    );
}

export const CardModal: React.FC<CardModalProps> = ({ isOpen, onClose, cardData }) => {
  const { t } = useTranslation();

  if (!isOpen || !cardData) return null;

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
          <h2 className="text-xl font-bold text-slate-800">{t('cardModalTitle', { index: cardData.index })}</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-800 transition-colors"><CloseIcon className="w-6 h-6"/></button>
        </div>
        <div className="p-6 overflow-y-auto space-y-8">
            <div className="text-center">
                <RiskBadge hours={cardData.backData?.condHours ?? 0} />
            </div>
            
            <div>
                <h3 className="font-semibold text-slate-700 mb-2">{t('mainInfo')}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div className="bg-slate-50 p-3 rounded-lg border"><strong>{t('cardDate')}</strong> {cardData.Дата}</div>
                    <div className="bg-slate-50 p-3 rounded-lg border"><strong>{t('cardProduct')}</strong> {cardData.Препарат}</div>
                    <div className="bg-slate-50 p-3 rounded-lg border col-span-1 sm:col-span-2"><strong>{t('cardInterval')}</strong> {cardData.Інтервал}</div>
                </div>
            </div>

            {cardData.hourlyData && (
                <div>
                    <h3 className="font-semibold text-slate-700 mb-2">{t('hourlyAnalysis')}</h3>
                    <div className="bg-slate-50 p-4 rounded-lg border">
                        <HourTimeline date={cardData.Дата} hourlyData={cardData.hourlyData} />
                    </div>
                </div>
            )}
            
             <div>
                <h3 className="font-semibold text-slate-700 mb-2">{t('weatherConditions')}</h3>
                <div className="flex justify-around text-center p-4 bg-slate-50 rounded-lg border">
                    <div>
                        <p className="text-3xl font-bold text-blue-600">{cardData.backData?.condHours ?? 0}</p>
                        <p className="text-sm text-slate-500">{t('favorableHours')}</p>
                    </div>
                    <div>
                        <p className="text-3xl font-bold text-teal-600">{cardData.backData?.rain.toFixed(1) ?? 0} <span className="text-base font-normal">mm</span></p>
                        <p className="text-sm text-slate-500">{t('precipitation')}</p>
                    </div>
                </div>
            </div>

        </div>
        <div className="p-4 border-t border-slate-200 text-right bg-slate-50 rounded-b-2xl">
            <button onClick={onClose} className="px-5 py-2 bg-slate-600 text-white rounded-lg hover:bg-slate-700 transition-colors shadow-sm">{t('closeButton')}</button>
        </div>
      </div>
    </div>
  );
};