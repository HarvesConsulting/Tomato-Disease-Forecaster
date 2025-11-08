import React, { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { InputForm } from './components/InputForm';
import { ResultsDisplay } from './components/ResultsDisplay';
import { LoadingSpinner } from './components/LoadingSpinner';
import { usePredictionEngine } from './hooks/usePredictionEngine';
import type { PredictionInput, PredictionResult, SprayTreatment } from './types';
import { LogoIcon, MenuIcon, LogoutIcon } from './components/Icons';
import { Sidebar } from './components/Sidebar';
import { LoginScreen } from './components/LoginScreen';
import { WeatherPage } from './components/pages/WeatherPage';
import { SummaryPage } from './components/pages/SummaryPage';
import { IntegratedSystemPage } from './components/pages/IntegratedSystemPage';
import { CardDetailPage } from './components/pages/CardDetailPage';
import { DiseaseModelsPage } from './components/pages/DiseaseModelsPage';
import { RiskGraphPage } from './components/pages/RiskCalendarPage';
import { InstructionsPage } from './components/pages/InstructionsPage';

type View = 'login' | 'form' | 'results' | 'weather' | 'summary' | 'integrated' | 'cardDetail' | 'riskGraph' | 'instructions';

const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<View>('login');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [results, setResults] = useState<PredictionResult | null>(null);
  const { isLoading, error, generatePredictions } = usePredictionEngine();
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [selectedCard, setSelectedCard] = useState<(SprayTreatment & {index: number, hourlyData?: any}) | null>(null);
  const { t, i18n } = useTranslation();

  const handleLogin = (user: string, pass: string): boolean => {
    if (user === 'admin' && pass === 'password') {
      setIsLoggedIn(true);
      setLoginError(null);
      return true;
    }
    setLoginError('loginErrorInvalid');
    return false;
  };

  const handleLoginSuccess = () => {
    setCurrentView('form');
  };

  const handleLogout = () => {
    setIsLoggedIn(false);
    setCurrentView('login');
    setResults(null);
    setSidebarOpen(false);
  };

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
    if (!isLoggedIn) {
        return <LoginScreen onLogin={handleLogin} onLoginSuccess={handleLoginSuccess} loginError={loginError ? t(loginError) : null} />;
    }
    
    if (isLoading) return <LoadingSpinner />;

    if (error) {
        return (
          <div className="max-w-3xl mx-auto">
            <InputForm onGenerate={handleGenerate} isLoading={isLoading} />
            <div className="mt-6 p-4 bg-red-100 border-l-4 border-red-500 text-red-800 rounded-r-lg shadow-md">
                <p className="font-bold">{t('errorTitle')}</p>
                <p>{t(error)}</p>
            </div>
          </div>
        )
    }

    switch(currentView) {
        case 'form':
            return <div className="max-w-3xl mx-auto"><InputForm onGenerate={handleGenerate} isLoading={isLoading} /></div>;
        case 'results':
            return results && <ResultsDisplay result={results} onRestart={handleRestart} onNavigate={handleNavigate} onCardSelect={handleCardSelect} />;
        case 'weather':
            return results && <WeatherPage hourlyData={results.hourlyData} onBack={() => handleNavigate('results')} />;
        case 'summary':
            return results && <SummaryPage result={results} onBack={() => handleNavigate('results')} />;
        case 'integrated':
            return results && <IntegratedSystemPage data={results.integratedSystem} onBack={() => handleNavigate('results')} />;
        case 'cardDetail':
            return selectedCard && <CardDetailPage cardData={selectedCard} onBack={() => handleNavigate('results')} />;
        case 'riskGraph':
            return results && <RiskGraphPage result={results} onBack={() => handleNavigate('results')} />;
        case 'instructions':
            return <InstructionsPage onBack={() => handleNavigate('form')} />;
        default:
            return <div className="max-w-3xl mx-auto"><InputForm onGenerate={handleGenerate} isLoading={isLoading} /></div>;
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
            <div className="flex items-center space-x-1 rounded-full bg-slate-200/70 p-1">
              {(['uk', 'en', 'az'] as const).map((lang) => (
                <button
                  key={lang}
                  onClick={() => i18n.changeLanguage(lang)}
                  className={`px-3 py-1 text-sm font-semibold rounded-full transition-all duration-300 ${
                    i18n.language.startsWith(lang) ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:bg-white/50'
                  }`}
                >
                  {lang.toUpperCase()}
                </button>
              ))}
            </div>
            {isLoggedIn && (
              <>
                <button
                  onClick={handleLogout}
                  className="p-2 rounded-full text-slate-600 hover:bg-slate-200/70 hover:text-red-600 transition-colors"
                  aria-label={t('logoutButtonLabel')}
                  title={t('logoutButtonLabel')}
                >
                  <LogoutIcon className="h-6 w-6" />
                </button>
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
              </>
            )}
          </div>
        </div>
      </header>
      <main className="container mx-auto p-4 md:p-8 flex-grow">
        {renderContent()}
      </main>
      <footer className="text-center py-4 text-slate-500 text-sm">
        <p>&copy; {new Date().getFullYear()} {t('headerTitle')}. {t('footerRights')}</p>
      </footer>
      {isLoggedIn && <Sidebar isOpen={isSidebarOpen} onClose={() => setSidebarOpen(false)} onNavigate={(view) => { handleNavigate(view); setSidebarOpen(false); }} />}
    </div>
  );
};

export default App;