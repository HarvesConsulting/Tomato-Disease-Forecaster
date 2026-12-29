import React from 'react';
import { useTranslation } from 'react-i18next';
import type { SharedFieldPassport } from '../types';

interface DemoModeBannerProps {
  demoFields: SharedFieldPassport[];
  activeDemoFieldId: string | null;
  showFieldSwitcher: boolean;
  isSigningIn: boolean;
  onSelectDemoField: (fieldId: string) => void;
  onTryOwnField: () => void;
  onSignInWithGoogle: () => void;
}

export const DemoModeBanner: React.FC<DemoModeBannerProps> = ({
  demoFields,
  activeDemoFieldId,
  showFieldSwitcher,
  isSigningIn,
  onSelectDemoField,
  onTryOwnField,
  onSignInWithGoogle,
}) => {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t('demoBannerLabel')}
      className="border-b border-amber-200/90 bg-amber-50/75"
    >
      <div className="container mx-auto px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <p className="text-xs sm:text-sm text-amber-950 leading-snug">
            <span className="font-bold text-amber-900">{t('demoBannerLabel')}</span>
            <span className="mx-2 text-amber-700/70" aria-hidden="true">
              ·
            </span>
            <span className="text-amber-900/90">{t('demoBannerBody')}</span>
          </p>

          {showFieldSwitcher && demoFields.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="text-xs font-semibold text-amber-900/80 whitespace-nowrap">
                {t('demoFieldSwitcherLabel')}
              </span>
              <div
                className="inline-flex items-center p-0.5 rounded-lg bg-amber-100/80 border border-amber-200/80"
                role="group"
                aria-label={t('demoFieldSwitcherLabel')}
              >
                {demoFields.map((field) => {
                  const isActive = field.id === activeDemoFieldId;
                  return (
                    <button
                      key={field.id}
                      type="button"
                      onClick={() => onSelectDemoField(field.id)}
                      className={`px-3 py-1 min-h-[32px] rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-white text-emerald-900 shadow-xs'
                          : 'text-amber-950/80 hover:text-amber-950'
                      }`}
                    >
                      {field.fieldName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onTryOwnField}
            className="px-3.5 py-2 min-h-[38px] rounded-lg border border-amber-300/90 bg-white hover:bg-amber-50 text-slate-800 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            {t('demoBannerTryOwnBtn')}
          </button>
          <button
            type="button"
            disabled={isSigningIn}
            onClick={onSignInWithGoogle}
            className="px-3.5 py-2 min-h-[38px] rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            {isSigningIn ? t('sharedAuthSigningIn') : t('demoBannerSignInBtn')}
          </button>
        </div>
      </div>
    </section>
  );
};
