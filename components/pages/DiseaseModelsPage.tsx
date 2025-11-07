import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeftIcon } from '../Icons';

interface DiseaseModelsPageProps {
  onBack: () => void;
}

const ModelCard: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
    <div className="bg-slate-50 p-6 rounded-lg border border-slate-200">
        <h3 className="text-xl font-bold text-emerald-700 mb-3">{title}</h3>
        <div className="space-y-2 text-slate-700 text-sm leading-relaxed">{children}</div>
    </div>
);

const Condition: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
    <li className="flex justify-between items-start py-1">
        <span className="font-semibold text-slate-600 mr-2">{label}:</span>
        <span className="text-right font-medium">{value}</span>
    </li>
);

export const DiseaseModelsPage: React.FC<DiseaseModelsPageProps> = ({ onBack }) => {
  const { t } = useTranslation();

  return (
    <div className="bg-white/80 backdrop-blur-xl p-4 sm:p-6 md:p-8 rounded-2xl shadow-xl border border-white/30">
        <div className="flex items-center gap-4 mb-6">
            <button onClick={onBack} className="flex items-center gap-2 text-sm font-semibold bg-slate-200 hover:bg-slate-300 text-slate-800 px-4 py-2 rounded-full transition shadow-sm">
                <ArrowLeftIcon className="w-4 h-4" /> {t('backButton')}
            </button>
            <h2 className="text-xl font-bold text-slate-800">{t('diseaseModelsTitle')}</h2>
        </div>

        <div className="space-y-6">
            <ModelCard title={t('modelLateBlightTitle')}>
                <p>{t('modelFavorableHourDef')}</p>
                <ul className="bg-white p-3 rounded-md my-2 border">
                    <Condition label={t('modelConditionTemp')} value={t('modelLateBlightTemp')} />
                    <Condition label={t('modelConditionMoisture')} value={t('modelSharedMoisture')} />
                </ul>
                <p>{t('modelRiskDef')}</p>
                 <ul className="bg-white p-3 rounded-md my-2 border">
                    <Condition label={t('modelLateBlightRiskHours')} value="≥ 3" />
                </ul>
                <p><strong>{t('modelTreatmentLogicTitle')}:</strong> {t('modelLateBlightTreatmentLogic')}</p>
            </ModelCard>

            <ModelCard title={t('modelGrayMoldTitle')}>
                <p>{t('modelFavorableHourDef')}</p>
                <ul className="bg-white p-3 rounded-md my-2 border">
                    <Condition label={t('modelConditionTemp')} value={t('modelGrayMoldTemp')} />
                    <Condition label={t('modelConditionMoisture')} value={t('modelSharedMoisture')} />
                </ul>
                <p>{t('modelRiskDef')}</p>
                <ul className="bg-white p-3 rounded-md my-2 border">
                     <Condition label={t('modelFavorableHoursPerDay')} value="≥ 6" />
                </ul>
            </ModelCard>
            
            <ModelCard title={t('modelAlternariaTitle')}>
                <p>{t('modelFavorableHourDef')}</p>
                <ul className="bg-white p-3 rounded-md my-2 border">
                    <Condition label={t('modelConditionTemp')} value={t('modelAlternariaTemp')} />
                    <Condition label={t('modelConditionMoisture')} value={t('modelSharedMoisture')} />
                </ul>
                <p>{t('modelRiskDef')}</p>
                <ul className="bg-white p-3 rounded-md my-2 border">
                    <Condition label={t('modelFavorableHoursPerDay')} value="≥ 5" />
                </ul>
            </ModelCard>
            
            <ModelCard title={t('modelBacteriosisTitle')}>
                <p>{t('modelFavorableHourDef')}</p>
                <ul className="bg-white p-3 rounded-md my-2 border">
                    <Condition label={t('modelConditionTemp')} value={t('modelBacteriosisTemp')} />
                    <Condition label={t('modelConditionMoisture')} value={t('modelSharedMoisture')} />
                </ul>
                <p>{t('modelRiskDef')}</p>
                 <ul className="bg-white p-3 rounded-md my-2 border">
                    <li className="py-1">{t('modelBacteriosisRiskCondition')}</li>
                 </ul>
            </ModelCard>
        </div>
    </div>
  );
};