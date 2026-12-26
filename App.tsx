import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { InputForm } from './components/InputForm';
import { ResultsDisplay } from './components/ResultsDisplay';
import { LoadingSpinner } from './components/LoadingSpinner';
import { usePredictionEngine } from './hooks/usePredictionEngine';
import type { PredictionInput, PredictionResult, SprayTreatment } from './types';
import { LogoIcon, MenuIcon, ChevronDownIcon } from './components/Icons';
import { Sidebar } from './components/Sidebar';
import { WeatherPage } from './components/pages/WeatherPage';
import { SummaryPage } from './components/pages/SummaryPage';
import { IntegratedSystemPage } from './components/pages/IntegratedSystemPage';
import { CardDetailPage } from './components/pages/CardDetailPage';
import { DiseaseModelsPage } from './components/pages/DiseaseModelsPage';
import { RiskGraphPage } from './components/pages/RiskCalendarPage';
import { InstructionsPage } from './components/pages/InstructionsPage';
import { ValidationPage } from './components/pages/ValidationPage';

type View = 'form' | 'results' | 'weather' | 'summary' | 'integrated' | 'cardDetail' | 'riskGraph' | 'instructions' | 'models' | 'validation';

// Helper hook to detect clicks outside a component
const useOnClickOutside = (ref: React.RefObject<HTMLElement>, handler: (event: MouseEvent | TouchEvent) => void) => {
  useEffect(() => {
    const listener = (event: MouseEvent | TouchEvent) => {
      if (!ref.current || ref.current.contains(event.target as Node)) {
        return;
      }
      handler(event);
    };
    document.addEventListener('mousedown', listener);
    document.addEventListener('touchstart', listener);
    return () => {
      document.removeEventListener('mousedown', listener);
      document.removeEventListener('touchstart', listener);
    };
  }, [ref, handler]);
};


const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<View>('form');
  const [results, setResults] = useState<PredictionResult | null>(null);
  const { isLoading, error, errorParams, generatePredictions } = usePredictionEngine();
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [selectedCard, setSelectedCard] = useState<(SprayTreatment & {index: number, hourlyData?: any}) | null>(null);
  const { t, i18n } = useTranslation();
  const [isLangDropdownOpen, setLangDropdownOpen] = useState(false);
  const langDropdownRef = useRef<HTMLDivElement>(null);

  useOnClickOutside(langDropdownRef, () => setLangDropdownOpen(false));

  const handleGenerate = useCallback(async (inputs: PredictionInput) => {
    setResults(null);
    const predictionData = await generatePredictions(inputs);
    if (predictionData) {
      setResults(predictionData);
      setCurrentView('results');
    }
  }, [generatePredictions]);

  const handleRestart = () => {
    setResults(null);
    setCurrentView('form');
  };

  const handleNavigate = (view: View) => {
    setCurrentView(view);
  };

  const handleCardSelect = (cardData: SprayTreatment, index: number) => {
    if (results) {
        setSelectedCard({ ...cardData, index, hourlyData: results.hourlyData });
        setCurrentView('cardDetail');
    }
  };

  const renderContent = () => {
    if (isLoading) return <LoadingSpinner />;

    if (error) {
        return (
          <div className="max-w-3xl mx-auto">
            <InputForm onGenerate={handleGenerate} isLoading={isLoading} onOpenValidation={() => handleNavigate('validation')} />
            <div className="mt-6 p-4 bg-red-100 border-l-4 border-red-500 text-red-800 rounded-r-lg shadow-md">
                <p className="font-bold">{t('errorTitle')}</p>
                <p>{t(error, errorParams)}</p>
            </div>
          </div>
        )
    }

    switch(currentView) {
        case 'form':
            return <div className="max-w-3xl mx-auto"><InputForm onGenerate={handleGenerate} isLoading={isLoading} onOpenValidation={() => handleNavigate('validation')} /></div>;
        case 'results':
            return results && <ResultsDisplay result={results} onRestart={handleRestart} onNavigate={handleNavigate} onCardSelect={handleCardSelect} />;
        case 'weather':
            return results && (
              <WeatherPage
                hourlyData={results.hourlyData}
                dailyData={results.diagnostics}
                contextDailyData={results.contextDiagnostics}
                wetPeriods={results.wetPeriods}
                weatherMeta={results.weatherMeta}
                onBack={() => handleNavigate('results')}
              />
            );
        case 'summary':
            return results && <SummaryPage result={results} onBack={() => handleNavigate('results')} />;
        case 'integrated':
            return results && <IntegratedSystemPage data={results.integratedSystem} onBack={() => handleNavigate('results')} />;
        case 'cardDetail':
            return selectedCard && <CardDetailPage cardData={selectedCard} onBack={() => handleNavigate('results')} />;
        case 'riskGraph':
            return results && <RiskGraphPage result={results} onBack={() => handleNavigate('results')} />;
        case 'instructions':
            return <InstructionsPage onBack={() => handleNavigate(results ? 'results' : 'form')} />;
        case 'models':
            return <DiseaseModelsPage onBack={() => handleNavigate(results ? 'results' : 'form')} />;
        case 'validation':
            return <ValidationPage onBack={() => handleNavigate(results ? 'results' : 'form')} />;
        default:
            return <div className="max-w-3xl mx-auto"><InputForm onGenerate={handleGenerate} isLoading={isLoading} onOpenValidation={() => handleNavigate('validation')} /></div>;
    }
  }


  return (
    <div className="min-h-screen bg-gradient-to-br from-stone-50 to-emerald-100 font-sans text-slate-800 flex flex-col">
      <header className="bg-white/80 backdrop-blur-lg shadow-sm sticky top-0 z-30">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <LogoIcon className="h-10 w-10 text-emerald-600" />
            <h1 className="text-xl md:text-2xl font-bold text-emerald-800 tracking-tight">
              {t('headerTitle')}
            </h1>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={() => handleNavigate(currentView === 'validation' ? (results ? 'results' : 'form') : 'validation')}
              className={`hidden sm:inline-flex items-center rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                currentView === 'validation'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
              }`}
              title={t('valNavButton')}
            >
              {t('valNavButton')}
            </button>
            <div className="relative" ref={langDropdownRef}>
              <button
                onClick={() => setLangDropdownOpen(prev => !prev)}
                className="flex items-center space-x-1 rounded-full bg-slate-200/70 p-1 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-300/80 transition-colors"
              >
                <span>{i18n.language.toUpperCase()}</span>
                <ChevronDownIcon className={`w-4 h-4 transition-transform ${isLangDropdownOpen ? 'rotate-180' : ''}`} />
              </button>
              {isLangDropdownOpen && (
                <div className="absolute right-0 mt-2 w-24 bg-white rounded-md shadow-lg z-40 border border-slate-200/80">
                  <ul className="p-1">
                    {(['uk', 'en', 'es', 'pt', 'fr', 'kk', 'sw', 'az'] as const).map((lang) => (
                      <li key={lang}>
                        <button
                          onClick={() => {
                            i18n.changeLanguage(lang);
                            setLangDropdownOpen(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 text-sm rounded-md transition-colors ${
                            i18n.language.startsWith(lang) 
                              ? 'bg-emerald-100 text-emerald-800 font-semibold' 
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {lang.toUpperCase()}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <button
              onClick={() => {
                  setSidebarOpen(true);
              }}
              className="p-2 rounded-full text-slate-600 hover:bg-slate-200/70 hover:text-emerald-700 transition-colors"
              aria-label={t('openMenu')}
              title={t('openMenu')}
            >
              <MenuIcon className="h-6 w-6" />
            </button>
          </div>
        </div>
      </header>
      <main className="container mx-auto p-4 md:p-8 flex-grow">
        {renderContent()}
      </main>
      <footer className="text-center py-4 text-slate-500 text-sm">
        <p>&copy; {new Date().getFullYear()} {t('headerTitle')}. {t('footerRights')}</p>
      </footer>
      <Sidebar isOpen={isSidebarOpen} onClose={() => setSidebarOpen(false)} onNavigate={(view) => { handleNavigate(view); setSidebarOpen(false); }} />
    </div>
  );
};

export default App;