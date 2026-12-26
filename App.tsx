import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { InputForm } from './components/InputForm';
import { StandardWizard } from './components/StandardWizard';
import { SavedFieldsDashboard } from './components/SavedFieldsDashboard';
import { StandardResultsView } from './components/StandardResultsView';
import { ResultsDisplay } from './components/ResultsDisplay';
import { LoadingSpinner } from './components/LoadingSpinner';
import { QuickTreatmentModal } from './components/modals/QuickTreatmentModal';
import { FungicideJournalModal } from './components/modals/FungicideJournalModal';
import { usePredictionEngine } from './hooks/usePredictionEngine';
import type {
  ExtendedDiseaseKey,
  FungicideApplicationEntry,
  FungicideProtectionConfig,
  PredictionInput,
  PredictionResult,
  SavedFieldProfile,
  SprayTreatment,
  StandardTreatmentAnswer,
  UiMode,
} from './types';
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
import {
  buildStandardPredictionInput,
  createDefaultWizardData,
  createQuickTreatmentJournalEntry,
  deleteSavedField,
  loadSavedFields,
  loadUiMode,
  profileFromWizardData,
  saveSavedFields,
  saveUiMode,
  summarizePredictionForField,
  upsertSavedField,
  wizardDataFromProfile,
  type StandardWizardData,
} from './services/savedFieldsStore';
import { DEFAULT_FUNGICIDE_PROTECTION_CONFIG } from './services/fungicideProtectionEngine';
import { filterFungicideJournalForField } from './services/integratedPlannerEngine';

type View =
  | 'fields'
  | 'form'
  | 'results'
  | 'weather'
  | 'summary'
  | 'integrated'
  | 'cardDetail'
  | 'riskGraph'
  | 'instructions'
  | 'models'
  | 'validation';

const useOnClickOutside = (
  ref: React.RefObject<HTMLElement>,
  handler: (event: MouseEvent | TouchEvent) => void
) => {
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

function loadSharedJournal(): FungicideApplicationEntry[] {
  try {
    const raw = localStorage.getItem('fungicideJournal');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore malformed localStorage
  }
  return [];
}

function loadSharedProtectionConfig(): FungicideProtectionConfig {
  try {
    const raw = localStorage.getItem('fungicideProtectionConfig');
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        evaluationMode: parsed.evaluationMode === 'experimental' ? 'experimental' : 'basic',
        currentLai:
          typeof parsed.currentLai === 'number' && parsed.currentLai > 0
            ? parsed.currentLai
            : null,
        plannedHarvestDate:
          typeof parsed.plannedHarvestDate === 'string' ? parsed.plannedHarvestDate : null,
        confirmedDiseaseSymptoms:
          parsed.confirmedDiseaseSymptoms && typeof parsed.confirmedDiseaseSymptoms === 'object'
            ? parsed.confirmedDiseaseSymptoms
            : {},
      };
    }
  } catch {
    // ignore malformed localStorage
  }
  return { ...DEFAULT_FUNGICIDE_PROTECTION_CONFIG };
}

const App: React.FC = () => {
  const { t, i18n } = useTranslation();

  // Persistent UI Mode (Standard by default, Expert for agronomists)
  const [uiMode, setUiMode] = useState<UiMode>(() => loadUiMode());
  const [savedFields, setSavedFields] = useState<SavedFieldProfile[]>(() => loadSavedFields());
  const [sharedJournal, setSharedJournal] = useState<FungicideApplicationEntry[]>(() =>
    loadSharedJournal()
  );
  const [sharedProtectionConfig, setSharedProtectionConfig] = useState<FungicideProtectionConfig>(
    () => loadSharedProtectionConfig()
  );

  // Active view: returning users with saved fields in Standard Mode land on My Fields
  const [currentView, setCurrentView] = useState<View>(() => {
    const initialMode = loadUiMode();
    const initialFields = loadSavedFields();
    if (initialMode === 'standard' && initialFields.length > 0) {
      return 'fields';
    }
    return 'form';
  });

  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);
  const [wizardInitialData, setWizardInitialData] = useState<StandardWizardData>(() =>
    createDefaultWizardData(
      typeof localStorage !== 'undefined' ? localStorage.getItem('savedLat') : null,
      typeof localStorage !== 'undefined' ? localStorage.getItem('savedLon') : null
    )
  );
  const [lastTreatmentAnswer, setLastTreatmentAnswer] = useState<StandardTreatmentAnswer>('none');

  const [results, setResults] = useState<PredictionResult | null>(null);
  const { isLoading, error, errorParams, generatePredictions } = usePredictionEngine();
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [selectedCard, setSelectedCard] = useState<
    (SprayTreatment & { index: number; hourlyData?: any }) | null
  >(null);
  const [isLangDropdownOpen, setLangDropdownOpen] = useState(false);
  const langDropdownRef = useRef<HTMLDivElement>(null);

  // Modals: Quick Treatment & Full Fungicide Journal
  const [quickTreatTargetFieldId, setQuickTreatTargetFieldId] = useState<string | null>(null);
  const [isQuickTreatOpen, setIsQuickTreatOpen] = useState(false);
  const [isJournalModalOpen, setIsJournalModalOpen] = useState(false);
  const [journalModalFieldId, setJournalModalFieldId] = useState<string | undefined>(undefined);

  useOnClickOutside(langDropdownRef, () => setLangDropdownOpen(false));

  // Persist shared journal & protection config
  useEffect(() => {
    try {
      localStorage.setItem('fungicideJournal', JSON.stringify(sharedJournal));
    } catch {
      // ignore
    }
  }, [sharedJournal]);

  useEffect(() => {
    try {
      localStorage.setItem('fungicideProtectionConfig', JSON.stringify(sharedProtectionConfig));
    } catch {
      // ignore
    }
  }, [sharedProtectionConfig]);

  const activeFieldProfile = useMemo(
    () => savedFields.find((f) => f.id === activeFieldId) ?? null,
    [savedFields, activeFieldId]
  );

  const quickTreatField = useMemo(
    () => savedFields.find((f) => f.id === quickTreatTargetFieldId) ?? activeFieldProfile,
    [savedFields, quickTreatTargetFieldId, activeFieldProfile]
  );

  const journalModalField = useMemo(
    () => savedFields.find((f) => f.id === journalModalFieldId) ?? null,
    [savedFields, journalModalFieldId]
  );

  const handleUiModeChange = useCallback(
    (nextMode: UiMode) => {
      setUiMode(nextMode);
      saveUiMode(nextMode);
      if (nextMode === 'standard' && currentView === 'validation') {
        setCurrentView(savedFields.length > 0 ? 'fields' : 'form');
      } else if (nextMode === 'expert' && currentView === 'fields') {
        setCurrentView('form');
      }
    },
    [currentView, savedFields.length]
  );

  const persistFieldSummary = useCallback(
    (fieldId: string | undefined, predictionData: PredictionResult) => {
      if (!fieldId) return;
      const summary = summarizePredictionForField(predictionData);
      setSavedFields((prev) => {
        const exists = prev.some((f) => f.id === fieldId);
        if (!exists) return prev;
        const next = prev.map((f) =>
          f.id === fieldId
            ? { ...f, lastForecastSummary: summary, updatedAtIso: summary.updatedAtIso }
            : f
        );
        saveSavedFields(next);
        return next;
      });
    },
    []
  );

  // Core prediction runner shared identically by Standard & Expert modes
  const handleGenerate = useCallback(
    async (inputs: PredictionInput) => {
      setResults(null);
      const predictionData = await generatePredictions(inputs);
      if (predictionData) {
        setResults(predictionData);
        persistFieldSummary(inputs.fieldId, predictionData);
        setCurrentView('results');
      }
    },
    [generatePredictions, persistFieldSummary]
  );

  // Standard 4-step wizard submit
  const handleStandardWizardSubmit = useCallback(
    async (wizardData: StandardWizardData, shouldSaveProfile: boolean) => {
      let targetFieldId = wizardData.fieldId;
      let nextFields = savedFields;

      if (shouldSaveProfile) {
        const existing = targetFieldId
          ? savedFields.find((f) => f.id === targetFieldId) ?? null
          : null;
        const fallbackName = t('savedFieldDefaultName', { num: savedFields.length + 1 });
        const profile = profileFromWizardData(wizardData, existing, fallbackName);
        targetFieldId = profile.id;
        nextFields = upsertSavedField(savedFields, profile);
        setSavedFields(nextFields);
        saveSavedFields(nextFields);
      }

      const dataWithId: StandardWizardData = { ...wizardData, fieldId: targetFieldId };
      setActiveFieldId(targetFieldId ?? null);
      setLastTreatmentAnswer(wizardData.treatmentAnswer);

      const { predictionInput, createdQuickEntry } = buildStandardPredictionInput({
        data: dataWithId,
        journal: sharedJournal,
      });

      if (createdQuickEntry) {
        setSharedJournal((prev) => [...prev, createdQuickEntry]);
      }

      await handleGenerate(predictionInput);
    },
    [savedFields, sharedJournal, handleGenerate, t]
  );

  // One-click Refresh Forecast on a Saved Field card (or from results)
  const handleRefreshFieldProfile = useCallback(
    async (profile: SavedFieldProfile, journalOverride?: FungicideApplicationEntry[]) => {
      setActiveFieldId(profile.id);
      setLastTreatmentAnswer(profile.treatmentAnswer ?? 'none');
      const data = wizardDataFromProfile(profile);
      const { predictionInput } = buildStandardPredictionInput({
        data,
        journal: journalOverride ?? sharedJournal,
      });
      await handleGenerate(predictionInput);
    },
    [sharedJournal, handleGenerate]
  );

  const handleAddNewField = () => {
    setActiveFieldId(null);
    setWizardInitialData(
      createDefaultWizardData(
        typeof localStorage !== 'undefined' ? localStorage.getItem('savedLat') : null,
        typeof localStorage !== 'undefined' ? localStorage.getItem('savedLon') : null
      )
    );
    setCurrentView('form');
  };

  const handleEditFieldSettings = (profile: SavedFieldProfile) => {
    setActiveFieldId(profile.id);
    setWizardInitialData(wizardDataFromProfile(profile));
    setCurrentView('form');
  };

  const handleDeleteFieldProfile = (fieldId: string) => {
    setSavedFields((prev) => {
      const next = deleteSavedField(prev, fieldId);
      saveSavedFields(next);
      return next;
    });
    if (activeFieldId === fieldId) {
      setActiveFieldId(null);
    }
  };

  const handleOpenQuickTreatment = (profile?: SavedFieldProfile | null) => {
    setQuickTreatTargetFieldId(profile?.id ?? activeFieldId ?? null);
    setIsQuickTreatOpen(true);
  };

  const handleSaveQuickTreatment = async (
    payload: { date: string; productName: string; targetDiseases: ExtendedDiseaseKey[] },
    shouldRefresh: boolean
  ) => {
    const targetId = quickTreatField?.id ?? activeFieldId ?? undefined;
    const entry = createQuickTreatmentJournalEntry({
      fieldId: targetId,
      applicationDate: payload.date,
      productName: payload.productName,
      targetDiseases: payload.targetDiseases,
    });
    const nextJournal = [...sharedJournal, entry];
    setSharedJournal(nextJournal);
    setLastTreatmentAnswer('treated');

    if (targetId) {
      setSavedFields((prev) => {
        const next = prev.map((f) =>
          f.id === targetId
            ? {
                ...f,
                treatmentAnswer: 'treated' as StandardTreatmentAnswer,
                lastQuickTreatment: {
                  date: payload.date,
                  productName: payload.productName,
                  targetDiseases: payload.targetDiseases,
                },
                updatedAtIso: new Date().toISOString(),
              }
            : f
        );
        saveSavedFields(next);
        return next;
      });
    }

    setIsQuickTreatOpen(false);

    if (shouldRefresh) {
      const profileToRefresh = quickTreatField ?? activeFieldProfile;
      if (profileToRefresh) {
        await handleRefreshFieldProfile(profileToRefresh, nextJournal);
      } else if (results) {
        await handleGenerate({
          ...results.inputs,
          fungicideJournal: filterFungicideJournalForField(nextJournal, results.inputs.fieldId),
        });
      }
    }
  };

  const handleOpenJournalModal = (profile?: SavedFieldProfile | null) => {
    setJournalModalFieldId(profile?.id ?? activeFieldId ?? undefined);
    setIsJournalModalOpen(true);
  };

  const handleRestart = () => {
    setResults(null);
    if (uiMode === 'standard' && savedFields.length > 0) {
      setCurrentView('fields');
    } else {
      setCurrentView('form');
    }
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

  const activeFieldJournalCount = useMemo(
    () =>
      filterFungicideJournalForField(sharedJournal, activeFieldId ?? wizardInitialData.fieldId)
        .length,
    [sharedJournal, activeFieldId, wizardInitialData.fieldId]
  );

  const renderFormOrWizard = () => {
    if (uiMode === 'expert') {
      return (
        <div className="max-w-3xl mx-auto">
          <InputForm
            onGenerate={handleGenerate}
            isLoading={isLoading}
            onOpenValidation={() => handleNavigate('validation')}
            initialProfile={activeFieldProfile}
            externalJournal={sharedJournal}
            onExternalJournalChange={setSharedJournal}
          />
        </div>
      );
    }

    return (
      <StandardWizard
        initialData={wizardInitialData}
        isEditingProfile={Boolean(activeFieldId)}
        hasSavedFields={savedFields.length > 0}
        journalCount={activeFieldJournalCount}
        isLoading={isLoading}
        onSubmit={handleStandardWizardSubmit}
        onOpenDetailedJournal={() => handleOpenJournalModal(activeFieldProfile)}
        onBackToFields={savedFields.length > 0 ? () => handleNavigate('fields') : undefined}
      />
    );
  };

  const renderContent = () => {
    if (isLoading) return <LoadingSpinner />;

    if (error) {
      return (
        <div className="space-y-6">
          <div className="max-w-2xl mx-auto p-4 bg-red-50 border border-red-200 text-red-900 rounded-xl shadow-xs">
            <p className="font-bold text-sm">{t('errorTitle')}</p>
            <p className="text-sm mt-0.5">{t(error, errorParams)}</p>
          </div>
          {currentView === 'fields' ? (
            <SavedFieldsDashboard
              fields={savedFields}
              isLoading={isLoading}
              onRefreshForecast={(p) => handleRefreshFieldProfile(p)}
              onLogTreatment={(p) => handleOpenQuickTreatment(p)}
              onEditSettings={handleEditFieldSettings}
              onDeleteField={handleDeleteFieldProfile}
              onAddNewField={handleAddNewField}
              onOpenDetailedJournal={(p) => handleOpenJournalModal(p)}
            />
          ) : (
            renderFormOrWizard()
          )}
        </div>
      );
    }

    switch (currentView) {
      case 'fields':
        return (
          <SavedFieldsDashboard
            fields={savedFields}
            isLoading={isLoading}
            onRefreshForecast={(p) => handleRefreshFieldProfile(p)}
            onLogTreatment={(p) => handleOpenQuickTreatment(p)}
            onEditSettings={handleEditFieldSettings}
            onDeleteField={handleDeleteFieldProfile}
            onAddNewField={handleAddNewField}
            onOpenDetailedJournal={(p) => handleOpenJournalModal(p)}
          />
        );
      case 'form':
        return renderFormOrWizard();
      case 'results':
        if (!results) return renderFormOrWizard();
        if (uiMode === 'standard') {
          return (
            <StandardResultsView
              result={results}
              fieldName={activeFieldProfile?.name}
              treatmentAnswer={lastTreatmentAnswer}
              hasSavedFields={savedFields.length > 0}
              onRestart={handleRestart}
              onRefreshForecast={
                activeFieldProfile
                  ? () => handleRefreshFieldProfile(activeFieldProfile)
                  : () => handleGenerate(results.inputs)
              }
              onLogTreatment={() => handleOpenQuickTreatment(activeFieldProfile)}
              onBackToFields={savedFields.length > 0 ? () => handleNavigate('fields') : undefined}
              onNavigate={handleNavigate}
              onCardSelect={handleCardSelect}
            />
          );
        }
        return (
          <ResultsDisplay
            result={results}
            onRestart={handleRestart}
            onNavigate={handleNavigate}
            onCardSelect={handleCardSelect}
          />
        );
      case 'weather':
        return (
          results && (
            <WeatherPage
              hourlyData={results.hourlyData}
              dailyData={results.diagnostics}
              contextDailyData={results.contextDiagnostics}
              wetPeriods={results.wetPeriods}
              weatherMeta={results.weatherMeta}
              onBack={() => handleNavigate('results')}
            />
          )
        );
      case 'summary':
        return results && <SummaryPage result={results} onBack={() => handleNavigate('results')} />;
      case 'integrated':
        return (
          results && (
            <IntegratedSystemPage
              data={results.integratedSystem}
              onBack={() => handleNavigate('results')}
            />
          )
        );
      case 'cardDetail':
        return (
          selectedCard && (
            <CardDetailPage cardData={selectedCard} onBack={() => handleNavigate('results')} />
          )
        );
      case 'riskGraph':
        return (
          results && <RiskGraphPage result={results} onBack={() => handleNavigate('results')} />
        );
      case 'instructions':
        return (
          <InstructionsPage
            onBack={() =>
              handleNavigate(
                results ? 'results' : savedFields.length > 0 && uiMode === 'standard' ? 'fields' : 'form'
              )
            }
          />
        );
      case 'models':
        return (
          <DiseaseModelsPage
            onBack={() =>
              handleNavigate(
                results ? 'results' : savedFields.length > 0 && uiMode === 'standard' ? 'fields' : 'form'
              )
            }
          />
        );
      case 'validation':
        return (
          <ValidationPage
            onBack={() =>
              handleNavigate(
                results ? 'results' : savedFields.length > 0 && uiMode === 'standard' ? 'fields' : 'form'
              )
            }
          />
        );
      default:
        return renderFormOrWizard();
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-stone-50 via-stone-50 to-emerald-50/70 text-slate-800 flex flex-col">
      {/* Clean Single-Row Top Header */}
      <header className="bg-white/90 backdrop-blur-md border-b border-slate-200/80 sticky top-0 z-30">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => handleNavigate(savedFields.length > 0 && uiMode === 'standard' ? 'fields' : 'form')}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            <LogoIcon className="h-8 w-8 sm:h-9 sm:w-9 text-emerald-700 shrink-0" />
            <span className="text-base sm:text-xl font-bold text-emerald-900 tracking-tight truncate">
              {t('headerTitle')}
            </span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative" ref={langDropdownRef}>
              <button
                type="button"
                onClick={() => setLangDropdownOpen((prev) => !prev)}
                className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 min-h-[38px] text-xs sm:text-sm font-semibold text-slate-700 transition-colors"
              >
                <span>{i18n.language.toUpperCase()}</span>
                <ChevronDownIcon
                  className={`w-4 h-4 transition-transform ${
                    isLangDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isLangDropdownOpen && (
                <div className="absolute right-0 mt-2 w-24 bg-white rounded-xl shadow-lg z-40 border border-slate-200">
                  <ul className="p-1">
                    {(['uk', 'en', 'es', 'pt', 'fr', 'kk', 'sw', 'az'] as const).map((lang) => (
                      <li key={lang}>
                        <button
                          type="button"
                          onClick={() => {
                            i18n.changeLanguage(lang);
                            setLangDropdownOpen(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 text-sm rounded-lg transition-colors ${
                            i18n.language.startsWith(lang)
                              ? 'bg-emerald-50 text-emerald-800 font-bold'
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
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-emerald-800 transition-colors"
              aria-label={t('openMenu')}
              title={t('openMenu')}
            >
              <MenuIcon className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Mode & Context Bar (below header — keeps top header compact on mobile) */}
      <div className="border-b border-slate-200/70 bg-white/60">
        <div className="container mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          {/* Standard / Expert Mode Segmented Control */}
          <div
            className="inline-flex items-center p-1 rounded-xl bg-slate-200/70"
            role="group"
            aria-label={t('uiModeLabel')}
          >
            <button
              type="button"
              onClick={() => handleUiModeChange('standard')}
              className={`px-3.5 py-1.5 min-h-[34px] rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                uiMode === 'standard'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('uiModeStandard')}
            </button>
            <button
              type="button"
              onClick={() => handleUiModeChange('expert')}
              className={`px-3.5 py-1.5 min-h-[34px] rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                uiMode === 'expert'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('uiModeExpert')}
            </button>
          </div>

          {/* Contextual Workspace Actions */}
          <div className="flex items-center gap-3 text-xs sm:text-sm">
            {savedFields.length > 0 && currentView !== 'fields' && (
              <button
                type="button"
                onClick={() => handleNavigate('fields')}
                className="font-semibold text-slate-600 hover:text-emerald-800 transition-colors whitespace-nowrap"
              >
                {t('savedFieldsTitle')} ({savedFields.length})
              </button>
            )}
            {uiMode === 'expert' && (
              <button
                type="button"
                onClick={() =>
                  handleNavigate(
                    currentView === 'validation' ? (results ? 'results' : 'form') : 'validation'
                  )
                }
                className={`font-semibold transition-colors whitespace-nowrap ${
                  currentView === 'validation'
                    ? 'text-emerald-800 underline underline-offset-4'
                    : 'text-slate-600 hover:text-emerald-800'
                }`}
              >
                {t('valNavButton')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="container mx-auto px-4 py-6 md:py-8 flex-grow">{renderContent()}</main>

      <footer className="text-center py-5 text-slate-500 text-xs border-t border-slate-200/60">
        <p>
          &copy; {new Date().getFullYear()} Harvest Consulting · {t('headerTitle')}.{' '}
          {t('footerRights')}
        </p>
      </footer>

      {/* Navigation Sidebar */}
      <Sidebar
        isOpen={isSidebarOpen}
        uiMode={uiMode}
        onChangeUiMode={handleUiModeChange}
        onClose={() => setSidebarOpen(false)}
        onNavigate={(view) => {
          handleNavigate(view);
          setSidebarOpen(false);
        }}
        onOpenJournal={() => handleOpenJournalModal(activeFieldProfile)}
      />

      {/* Quick Treatment Modal */}
      <QuickTreatmentModal
        isOpen={isQuickTreatOpen}
        fieldName={quickTreatField?.name}
        selectedDiseases={quickTreatField?.selectedDiseases}
        onClose={() => setIsQuickTreatOpen(false)}
        onSave={handleSaveQuickTreatment}
        onOpenFullJournal={() => handleOpenJournalModal(quickTreatField)}
      />

      {/* Separate Detailed Fungicide Journal Modal */}
      <FungicideJournalModal
        isOpen={isJournalModalOpen}
        fieldId={journalModalFieldId}
        fieldName={journalModalField?.name}
        allJournalEntries={sharedJournal}
        onChangeAllJournalEntries={setSharedJournal}
        config={sharedProtectionConfig}
        onChangeConfig={setSharedProtectionConfig}
        selectedDiseases={journalModalField?.selectedDiseases}
        onClose={() => setIsJournalModalOpen(false)}
      />
    </div>
  );
};

export default App;
