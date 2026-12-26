import React from 'react';
import { useTranslation, Trans } from 'react-i18next';
import type { UiMode } from '../types';
import { CloseIcon, MailIcon, InstagramIcon, BookOpenIcon, ChartIcon } from './Icons';

type NavigableView = 'fields' | 'instructions' | 'models' | 'validation';

interface SidebarProps {
  isOpen: boolean;
  uiMode: UiMode;
  onChangeUiMode: (mode: UiMode) => void;
  onClose: () => void;
  onNavigate: (view: NavigableView) => void;
  onOpenJournal: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  uiMode,
  onChangeUiMode,
  onClose,
  onNavigate,
  onOpenJournal,
}) => {
  const { t } = useTranslation();

  return (
    <>
      {/* Overlay */}
      <div
        onClick={onClose}
        className={`fixed inset-0 bg-black/50 backdrop-blur-xs z-40 transition-opacity duration-200 ${
          isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />
      {/* Sidebar Drawer */}
      <div
        className={`fixed top-0 right-0 h-full w-full max-w-sm bg-white shadow-2xl z-50 transform transition-transform duration-200 ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex flex-col h-full">
          <div className="flex justify-between items-center p-4 border-b border-slate-200">
            <h2 className="text-lg font-bold text-slate-900">{t('sidebarMenu')}</h2>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
              aria-label={t('closeButton')}
            >
              <CloseIcon className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-grow p-5 overflow-y-auto bg-slate-50/50 space-y-7">
            {/* Interface Mode Switcher */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-500">{t('uiModeLabel')}</p>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-200/80">
                <button
                  type="button"
                  onClick={() => {
                    onChangeUiMode('standard');
                    onClose();
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
                    uiMode === 'standard'
                      ? 'bg-white text-emerald-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('uiModeStandard')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeUiMode('expert');
                    onClose();
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
                    uiMode === 'expert'
                      ? 'bg-white text-emerald-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('uiModeExpert')}
                </button>
              </div>
              <p className="text-xs text-slate-500">
                {uiMode === 'standard' ? t('uiModeStandardDesc') : t('uiModeExpertDesc')}
              </p>
            </div>

            {/* Navigation */}
            <nav>
              <ul className="space-y-2">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('fields')}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-700 hover:bg-white hover:text-emerald-700 transition-colors w-full text-left"
                  >
                    <BookOpenIcon className="w-5 h-5 shrink-0 text-slate-500" />
                    <span className="text-sm font-semibold">{t('savedFieldsTitle')}</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenJournal();
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-700 hover:bg-white hover:text-emerald-700 transition-colors w-full text-left"
                  >
                    <BookOpenIcon className="w-5 h-5 shrink-0 text-slate-500" />
                    <span className="text-sm font-semibold">{t('savedFieldOpenJournalBtn')}</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('instructions')}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-700 hover:bg-white hover:text-emerald-700 transition-colors w-full text-left"
                  >
                    <BookOpenIcon className="w-5 h-5 shrink-0 text-slate-500" />
                    <span className="text-sm font-medium">{t('sidebarInstructions')}</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('models')}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-700 hover:bg-white hover:text-emerald-700 transition-colors w-full text-left"
                  >
                    <ChartIcon className="w-5 h-5 shrink-0 text-slate-500" />
                    <span className="text-sm font-medium">{t('diseaseModelsTitle')}</span>
                  </button>
                </li>
                {/* Historical Validation is an Expert tool; hidden in Standard Mode */}
                {uiMode === 'expert' && (
                  <li>
                    <button
                      type="button"
                      onClick={() => onNavigate('validation')}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-700 hover:bg-white hover:text-emerald-700 transition-colors w-full text-left"
                    >
                      <ChartIcon className="w-5 h-5 shrink-0 text-emerald-600" />
                      <span className="text-sm font-semibold">{t('valNavButton')}</span>
                    </button>
                  </li>
                )}
              </ul>
            </nav>

            <div className="border-t border-slate-200/80 pt-5">
              <h3 className="text-sm font-bold text-emerald-800 mb-2">{t('aboutProgram')}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                <Trans
                  i18nKey="aboutText1"
                  components={[<strong key="about-brand" className="text-slate-700" />]}
                />
              </p>
              <p className="text-xs text-slate-600 mt-2.5 leading-relaxed">{t('aboutText2')}</p>
            </div>

            <div>
              <h3 className="text-sm font-bold text-emerald-800 mb-2">
                {t('sidebarOrderModelTitle')}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                <Trans
                  i18nKey="sidebarOrderModelText"
                  components={[
                    <a
                      key="order-email"
                      href="mailto:lashyn.aleksandr@gmail.com"
                      className="text-emerald-700 hover:underline font-medium"
                    />,
                  ]}
                />
              </p>
            </div>

            <div>
              <h3 className="text-sm font-bold text-emerald-800 mb-3">{t('contacts')}</h3>
              <ul className="space-y-2.5">
                <li>
                  <a
                    href="mailto:lashyn.aleksandr@gmail.com"
                    className="flex items-center gap-3 text-slate-700 hover:text-emerald-700 transition-colors"
                  >
                    <MailIcon className="w-4 h-4 shrink-0 text-slate-500" />
                    <span className="text-xs font-medium">lashyn.aleksandr@gmail.com</span>
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.instagram.com/harvest.consulting/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 text-slate-700 hover:text-emerald-700 transition-colors"
                  >
                    <InstagramIcon className="w-4 h-4 shrink-0 text-slate-500" />
                    <span className="text-xs font-medium">@harvest.consulting</span>
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="p-4 border-t border-slate-200 text-center text-xs text-slate-400">
            &copy; {new Date().getFullYear()} Harvest Consulting · {t('headerTitle')}
          </div>
        </div>
      </div>
    </>
  );
};
