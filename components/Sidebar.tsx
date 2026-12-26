import React from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { CloseIcon, MailIcon, InstagramIcon, BookOpenIcon, ChartIcon } from './Icons';

type NavigableView = 'instructions' | 'models' | 'validation';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (view: NavigableView) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose, onNavigate }) => {
  const { t } = useTranslation();
  
  return (
    <>
      {/* Overlay */}
      <div
        onClick={onClose}
        className={`fixed inset-0 bg-black bg-opacity-60 backdrop-blur-sm z-40 transition-opacity duration-300 ease-in-out ${
          isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />
      {/* Sidebar */}
      <div
        className={`fixed top-0 right-0 h-full w-full max-w-sm bg-white shadow-2xl z-50 transform transition-transform duration-300 ease-in-out ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex flex-col h-full">
          <div className="flex justify-between items-center p-4 border-b border-slate-200">
            <h2 className="text-xl font-bold text-slate-800">{t('sidebarMenu')}</h2>
            <button onClick={onClose} className="text-slate-500 hover:text-slate-800 transition-colors">
              <CloseIcon className="w-6 h-6" />
            </button>
          </div>

          <div className="flex-grow p-6 overflow-y-auto bg-slate-50/50">
            <div className="space-y-8">

              <div>
                <ul className="space-y-3">
                  <li>
                    <button onClick={() => onNavigate('instructions')} className="flex items-center gap-3 text-slate-700 hover:text-emerald-600 transition-colors group w-full text-left">
                        <BookOpenIcon className="w-5 h-5 flex-shrink-0 text-slate-500 group-hover:text-emerald-500 transition-colors" />
                        <span className="text-sm font-medium">{t('sidebarInstructions')}</span>
                    </button>
                  </li>
                  <li>
                    <button onClick={() => onNavigate('models')} className="flex items-center gap-3 text-slate-700 hover:text-emerald-600 transition-colors group w-full text-left">
                        <ChartIcon className="w-5 h-5 flex-shrink-0 text-slate-500 group-hover:text-emerald-500 transition-colors" />
                        <span className="text-sm font-medium">{t('diseaseModelsTitle')}</span>
                    </button>
                  </li>
                  <li>
                    <button onClick={() => onNavigate('validation')} className="flex items-center gap-3 text-slate-700 hover:text-emerald-600 transition-colors group w-full text-left">
                        <ChartIcon className="w-5 h-5 flex-shrink-0 text-emerald-600 group-hover:text-emerald-500 transition-colors" />
                        <span className="text-sm font-medium">{t('valNavButton')}</span>
                    </button>
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="text-lg font-semibold text-emerald-700 mb-3">{t('aboutProgram')}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  <Trans
                    i18nKey="aboutText1"
                    components={[<strong key="about-brand" className="text-slate-700" />]}
                  />
                </p>
                <p className="text-sm text-slate-600 mt-3 leading-relaxed">
                  {t('aboutText2')}
                </p>
              </div>

              <div>
                <h3 className="text-lg font-semibold text-emerald-700 mb-3">{t('sidebarOrderModelTitle')}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                    <Trans
                        i18nKey="sidebarOrderModelText"
                        components={[
                          <a
                            key="order-email"
                            href="mailto:lashyn.aleksandr@gmail.com"
                            className="text-emerald-600 hover:underline font-medium"
                          />,
                        ]}
                    />
                </p>
              </div>

              <div>
                <h3 className="text-lg font-semibold text-emerald-700 mb-4">{t('contacts')}</h3>
                <ul className="space-y-3">
                  <li>
                    <a href="mailto:lashyn.aleksandr@gmail.com" className="flex items-center gap-3 text-slate-700 hover:text-emerald-600 transition-colors group">
                      <MailIcon className="w-5 h-5 flex-shrink-0 text-slate-500 group-hover:text-emerald-500 transition-colors" />
                      <span className="text-sm font-medium">lashyn.aleksandr@gmail.com</span>
                    </a>
                  </li>
                  <li>
                    <a href="https://www.instagram.com/harvest.consulting/" target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 text-slate-700 hover:text-emerald-600 transition-colors group">
                      <InstagramIcon className="w-5 h-5 flex-shrink-0 text-slate-500 group-hover:text-emerald-500 transition-colors" />
                      <span className="text-sm font-medium">@harvest.consulting</span>
                    </a>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="p-4 border-t border-slate-200 text-center text-xs text-slate-400">
            &copy; {new Date().getFullYear()} {t('headerTitle')}
          </div>
        </div>
      </div>
    </>
  );
};