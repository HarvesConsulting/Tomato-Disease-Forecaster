import React from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { ArrowLeftIcon } from '../Icons';

interface InstructionsPageProps {
  onBack: () => void;
}

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
    <div className="bg-slate-50 p-6 rounded-lg border border-slate-200">
        <h3 className="text-xl font-bold text-emerald-700 mb-4">{title}</h3>
        <div className="space-y-3 text-slate-700 text-sm leading-relaxed">{children}</div>
    </div>
);

export const InstructionsPage: React.FC<InstructionsPageProps> = ({ onBack }) => {
  const { t } = useTranslation();

  return (
    <div className="bg-white/80 backdrop-blur-xl p-4 sm:p-6 md:p-8 rounded-2xl shadow-xl border border-white/30">
        <div className="flex items-center gap-4 mb-6">
            <button onClick={onBack} className="flex items-center gap-2 text-sm font-semibold bg-slate-200 hover:bg-slate-300 text-slate-800 px-4 py-2 rounded-full transition shadow-sm">
                <ArrowLeftIcon className="w-4 h-4" /> {t('backToForm')}
            </button>
            <h2 className="text-xl font-bold text-slate-800">{t('instructionsTitle')}</h2>
        </div>

        <div className="space-y-6">
            <Section title={t('inst_intro_title')}>
                <p>{t('inst_intro_text')}</p>
            </Section>

            <Section title={t('inst_auth_title')}>
                <p>{t('inst_auth_text')}</p>
            </Section>

            <Section title={t('inst_step1_title')}>
                <p>{t('inst_step1_text')}</p>
            </Section>

            <Section title={t('inst_step2_title')}>
                <p><Trans i18nKey="inst_step2_forecast" components={[<strong key="step2-forecast" className="text-slate-800" />]} /></p>
                <p><Trans i18nKey="inst_step2_archive" components={[<strong key="step2-archive" className="text-slate-800" />]} /></p>
            </Section>

            <Section title={t('inst_step3_title')}>
                <p>{t('inst_step3_text')}</p>
            </Section>
            
            <Section title={t('inst_step4_title')}>
                <p>{t('inst_step4_text')}</p>
            </Section>

            <Section title={t('inst_generate_title')}>
                <p>{t('inst_generate_text')}</p>
            </Section>
            
            <Section title={t('inst_results_title')}>
                <p>{t('inst_results_text')}</p>
                <p>{t('inst_results_toolbar')}</p>
            </Section>

            <Section title={t('inst_export_title')}>
                <p>{t('inst_export_text')}</p>
            </Section>
        </div>
    </div>
  );
};