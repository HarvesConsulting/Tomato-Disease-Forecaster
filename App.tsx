import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { addDays, format } from 'date-fns';
import { InputForm } from './components/InputForm';
import { StandardWizard } from './components/StandardWizard';
import { SavedFieldsDashboard } from './components/SavedFieldsDashboard';
import { SharedFieldsWorkspace } from './components/SharedFieldsWorkspace';
import { DemoModeBanner } from './components/DemoModeBanner';
import { StandardResultsView } from './components/StandardResultsView';
import { ResultsDisplay } from './components/ResultsDisplay';
import { LoadingSpinner } from './components/LoadingSpinner';
import { QuickTreatmentModal } from './components/modals/QuickTreatmentModal';
import { FungicideJournalModal } from './components/modals/FungicideJournalModal';
import { MissingForecastDataModal } from './components/modals/MissingForecastDataModal';
import { LocalFieldsMigrationModal } from './components/modals/LocalFieldsMigrationModal';
import { usePredictionEngine } from './hooks/usePredictionEngine';
import { useFirebaseAuth } from './contexts/FirebaseAuthContext';
import type {
  CropGrowthStage,
  CropProtectionFieldSyncResult,
  CropProtectionOperationalPlan,
  DiseaseForecastConfigDoc,
  DiseaseForecastModelSettings,
  ExtendedDiseaseKey,
  FungicideApplicationEntry,
  FungicideProtectionConfig,
  PotentialManualImportDuplicate,
  PredictionInput,
  PredictionResult,
  SavedFieldProfile,
  SharedFarmProfile,
  SharedFieldPassport,
  SharedFieldSeason,
  SprayTreatment,
  StandardTreatmentAnswer,
  UiMode,
} from './types';
import type { CropProtectionJournalSyncProps } from './components/FungicideJournalPanel';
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
import {
  autoFillForecastContextFromShared,
  buildDiseaseForecastConfigId,
  fetchOperationalPlansOnce,
  hasValidCoordinates,
  isTomatoCropType,
  loadUserScopedSharedSelection,
  saveDiseaseForecastConfig,
  saveUserScopedSharedSelection,
  subscribeDiseaseForecastConfigs,
  subscribeOperationalPlans,
  subscribeSharedFarms,
  subscribeSharedFields,
  subscribeSharedSeasons,
  updateSharedFieldCoordinates,
  updateSharedSeasonMissingDetails,
} from './services/harvestSharedDbService';
import {
  adaptCropProtectionOperationalPlansForFieldSeason,
  detectManualImportDuplicates,
  filterJournalForFieldAndSeason,
  mergeSyncedCropProtectionEntries,
} from './services/cropProtectionTreatmentAdapter';
import {
  createDemoWorkspaceSnapshot,
  DEMO_OWNER_ID,
  runDemoForecastForField,
  type DemoWorkspaceSnapshot,
} from './services/demoModeService';
import { DEFAULT_LEAF_WETNESS_CONFIG } from './services/leafWetnessEngine';
import { DEFAULT_TOMCAST_CONFIG, isTomcastDisease } from './services/tomcastEngine';
import { DEFAULT_BACTERIAL_SPOT_CONFIG } from './services/bacterialSpotEngine';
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
      if (Array.isArray(parsed)) {
        // Never hydrate Crop Protection operational_plans entries from localStorage —
        // always load them live & strictly scoped per authenticated Firebase user.
        return parsed.filter((entry) => entry && entry.entrySource !== 'crop_protection');
      }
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

function stageToCropProtectionLabel(stage: CropGrowthStage): string {
  if (stage === 'vegetative') return 'Вегетативний ріст';
  if (stage === 'flowering') return 'Бутонізація / цвітіння';
  return 'Плодоутворення / налив';
}

const App: React.FC = () => {
  const { t, i18n } = useTranslation();
  const {
    user,
    authReady,
    isSigningIn,
    authErrorCode,
    signInWithGoogle,
    reauthenticateWithGoogle,
    signOutUser,
    clearAuthError,
  } = useFirebaseAuth();

  // Persistent UI Mode (Standard by default, Expert for agronomists)
  const [uiMode, setUiMode] = useState<UiMode>(() => loadUiMode());
  // Local legacy saved fields (tdf_saved_field_profiles_v1) — preserved until user migrates & confirms removal
  const [savedFields, setSavedFields] = useState<SavedFieldProfile[]>(() => loadSavedFields());
  const [sharedJournal, setSharedJournal] = useState<FungicideApplicationEntry[]>(() =>
    loadSharedJournal()
  );
  const [sharedProtectionConfig, setSharedProtectionConfig] = useState<FungicideProtectionConfig>(
    () => loadSharedProtectionConfig()
  );

  // Shared Harvest Consulting Firestore state (strictly isolated per authenticated uid)
  const [sharedFarms, setSharedFarms] = useState<SharedFarmProfile[]>([]);
  const [sharedFields, setSharedFields] = useState<SharedFieldPassport[]>([]);
  const [sharedSeasons, setSharedSeasons] = useState<SharedFieldSeason[]>([]);
  const [sharedConfigs, setSharedConfigs] = useState<DiseaseForecastConfigDoc[]>([]);
  // Stage 3: Read-only Crop Protection operational_plans state (strictly owner-scoped, never mutated)
  const [operationalPlans, setOperationalPlans] = useState<CropProtectionOperationalPlan[]>([]);
  const [isSyncingOperationalPlans, setIsSyncingOperationalPlans] = useState<boolean>(false);
  const [operationalSyncError, setOperationalSyncError] = useState<string | null>(null);
  const [lastOperationalSyncAtIso, setLastOperationalSyncAtIso] = useState<string | null>(null);
  const [dismissedDuplicatePairs, setDismissedDuplicatePairs] = useState<string[]>([]);
  const [isSharedLoading, setIsSharedLoading] = useState<boolean>(false);
  const [sharedDbError, setSharedDbError] = useState<string | null>(null);
  const [selectedFarmId, setSelectedFarmId] = useState<string>('__all__');
  const [selectedSeasonByField, setSelectedSeasonByField] = useState<Record<string, string>>({});
  const [activeSharedTarget, setActiveSharedTarget] = useState<{
    fieldId: string;
    seasonId: string;
  } | null>(null);

  // Interactive Guest Demo Mode (auto-activates on first visit without Google sign-in;
  // strictly in-memory — never writes to Firestore or localStorage)
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  const [demoSnapshot, setDemoSnapshot] = useState<DemoWorkspaceSnapshot | null>(null);
  const [demoJournal, setDemoJournal] = useState<FungicideApplicationEntry[]>([]);
  const [demoConfigs, setDemoConfigs] = useState<DiseaseForecastConfigDoc[]>([]);
  const hasAutoInitializedDemoRef = useRef<boolean>(false);

  // Missing Data Modal & Migration Modal state
  const [missingDataTarget, setMissingDataTarget] = useState<{
    field: SharedFieldPassport;
    season: SharedFieldSeason;
  } | null>(null);
  const [isSavingMissingData, setIsSavingMissingData] = useState(false);
  const [missingDataError, setMissingDataError] = useState<string | null>(null);
  const [isMigrationModalOpen, setIsMigrationModalOpen] = useState(false);

  // Active view — open the one-time Standard forecast by coordinates by default,
  // with "Мої поля" / Harvest Consulting shared workspace one click away
  const [currentView, setCurrentView] = useState<View>('form');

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
  const [isAccountDropdownOpen, setAccountDropdownOpen] = useState(false);
  const langDropdownRef = useRef<HTMLDivElement>(null);
  const accountDropdownRef = useRef<HTMLDivElement>(null);
  const previousUidRef = useRef<string | null>(null);

  // Modals: Quick Treatment & Full Fungicide Journal
  const [quickTreatTargetFieldId, setQuickTreatTargetFieldId] = useState<string | null>(null);
  const [quickTreatTargetSeasonId, setQuickTreatTargetSeasonId] = useState<string | null>(null);
  const [quickTreatTargetFieldName, setQuickTreatTargetFieldName] = useState<string | undefined>(
    undefined
  );
  const [quickTreatTargetDiseases, setQuickTreatTargetDiseases] = useState<
    ExtendedDiseaseKey[] | undefined
  >(undefined);
  const [isQuickTreatOpen, setIsQuickTreatOpen] = useState(false);
  const [isJournalModalOpen, setIsJournalModalOpen] = useState(false);
  const [journalModalFieldId, setJournalModalFieldId] = useState<string | undefined>(undefined);
  const [journalModalSeasonId, setJournalModalSeasonId] = useState<string | undefined>(undefined);

  useOnClickOutside(langDropdownRef, () => setLangDropdownOpen(false));
  useOnClickOutside(accountDropdownRef, () => setAccountDropdownOpen(false));

  // Subscribe to Harvest Consulting shared Firestore collections whenever user is authenticated.
  // Immediately clears all in-memory user data on sign-out or account switch!
  useEffect(() => {
    if (!authReady) return;
    const uid = user?.uid ?? null;

    if (previousUidRef.current !== uid) {
      // Multi-user isolation: wipe all previous user state, synced treatments & prediction results immediately
      setSharedFarms([]);
      setSharedFields([]);
      setSharedSeasons([]);
      setSharedConfigs([]);
      setOperationalPlans([]);
      setIsSyncingOperationalPlans(false);
      setOperationalSyncError(null);
      setLastOperationalSyncAtIso(null);
      setDismissedDuplicatePairs([]);
      setSharedJournal((prev) => prev.filter((entry) => entry.entrySource !== 'crop_protection'));
      setSharedDbError(null);
      setSelectedFarmId('__all__');
      setSelectedSeasonByField({});
      setActiveSharedTarget(null);
      setMissingDataTarget(null);
      setIsMigrationModalOpen(false);
      if (previousUidRef.current !== null) {
        setResults(null);
        setSelectedCard(null);
      }
      previousUidRef.current = uid;
    }

    if (!uid) {
      setIsSharedLoading(false);
      return;
    }

    const savedSelection = loadUserScopedSharedSelection(uid);
    if (savedSelection?.farmId) {
      setSelectedFarmId(savedSelection.farmId);
    }

    setIsSharedLoading(true);
    setSharedDbError(null);
    let loadedFarms = false;
    let loadedFields = false;
    let loadedSeasons = false;

    const markLoaded = () => {
      if (loadedFarms && loadedFields && loadedSeasons) {
        setIsSharedLoading(false);
      }
    };

    const handleSubError = (err: unknown) => {
      setIsSharedLoading(false);
      const msg = err instanceof Error ? err.message : String(err);
      setSharedDbError(msg);
    };

    const unsubFarms = subscribeSharedFarms(
      uid,
      (farms) => {
        setSharedFarms(farms);
        setSelectedFarmId((prev) => {
          if (farms.length === 0) return '__all__';
          if (prev !== '__all__' && farms.some((f) => f.id === prev)) return prev;
          if (farms.length === 1) return farms[0].id;
          const defaultFarm = farms.find((f) => f.isDefault);
          return defaultFarm ? defaultFarm.id : farms[0].id;
        });
        loadedFarms = true;
        markLoaded();
      },
      handleSubError
    );

    const unsubFields = subscribeSharedFields(
      uid,
      (fields) => {
        setSharedFields(fields);
        loadedFields = true;
        markLoaded();
      },
      handleSubError
    );

    const unsubSeasons = subscribeSharedSeasons(
      uid,
      (seasons) => {
        setSharedSeasons(seasons);
        loadedSeasons = true;
        markLoaded();
      },
      handleSubError
    );

    const unsubConfigs = subscribeDiseaseForecastConfigs(
      uid,
      (configs) => {
        setSharedConfigs(configs);
      },
      (err) => {
        // Do not block viewing farms/fields/seasons if configs collection hasn't been initialized yet
        console.warn('Disease forecast configs listener warning:', err);
      }
    );

    const unsubOperationalPlans = subscribeOperationalPlans(
      uid,
      (plans) => {
        setOperationalPlans(plans);
        setOperationalSyncError(null);
        setLastOperationalSyncAtIso(new Date().toISOString());
      },
      (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        setOperationalSyncError(msg);
        console.warn('Operational plans read-only listener warning:', err);
      }
    );

    return () => {
      unsubFarms();
      unsubFields();
      unsubSeasons();
      unsubConfigs();
      unsubOperationalPlans();
    };
  }, [authReady, user?.uid]);

  const enterDemoMode = useCallback((initialView: 'results' | 'fields' = 'results') => {
    const snapshot = createDemoWorkspaceSnapshot();
    setDemoSnapshot(snapshot);
    setDemoJournal(snapshot.journal);
    setDemoConfigs(snapshot.configs);
    setIsDemoMode(true);
    setSelectedFarmId(snapshot.farms[0]?.id ?? '__all__');
    setActiveSharedTarget({
      fieldId: snapshot.defaultFieldId,
      seasonId: snapshot.defaultSeasonId,
    });
    setActiveFieldId(null);
    setLastTreatmentAnswer('treated');
    setResults(snapshot.defaultResult);
    setSelectedCard(null);
    setCurrentView(initialView);
  }, []);

  // Automatic first-visit Demo Mode when visitor has not signed into Google;
  // cleanly exits Demo Mode with zero leakage the instant the user signs into Google.
  useEffect(() => {
    if (!authReady) return;
    if (user) {
      hasAutoInitializedDemoRef.current = true;
      if (isDemoMode) {
        setIsDemoMode(false);
        setDemoSnapshot(null);
        setDemoJournal([]);
        setDemoConfigs([]);
        setActiveSharedTarget(null);
        setResults(null);
        setSelectedCard(null);
        if (currentView !== 'fields') {
          setCurrentView('form');
        }
      }
      return;
    }

    if (!hasAutoInitializedDemoRef.current) {
      hasAutoInitializedDemoRef.current = true;
      enterDemoMode('results');
    }
  }, [authReady, user, isDemoMode, currentView, enterDemoMode]);

  const isGuestDemoActive = Boolean(isDemoMode && !user && demoSnapshot);
  const effectiveOwnerId = user?.uid ?? (isGuestDemoActive ? DEMO_OWNER_ID : null);
  const effectiveFarms = isGuestDemoActive && demoSnapshot ? demoSnapshot.farms : sharedFarms;
  const effectiveFields = isGuestDemoActive && demoSnapshot ? demoSnapshot.fields : sharedFields;
  const effectiveSeasons = isGuestDemoActive && demoSnapshot ? demoSnapshot.seasons : sharedSeasons;
  const effectiveConfigs = isGuestDemoActive ? demoConfigs : sharedConfigs;
  const effectiveOperationalPlans =
    isGuestDemoActive && demoSnapshot ? demoSnapshot.operationalPlans : operationalPlans;
  const effectiveJournal = isGuestDemoActive ? demoJournal : sharedJournal;
  const setEffectiveJournal = isGuestDemoActive ? setDemoJournal : setSharedJournal;

  // Persist user-scoped farm selection
  useEffect(() => {
    if (!user?.uid) return;
    saveUserScopedSharedSelection({
      uid: user.uid,
      farmId: selectedFarmId,
      fieldId: activeSharedTarget?.fieldId ?? null,
      seasonId: activeSharedTarget?.seasonId ?? null,
    });
  }, [user?.uid, selectedFarmId, activeSharedTarget]);

  // Persist ONLY manual journal entries to localStorage — never duplicate Crop Protection
  // operational_plans records into browser storage (strict single source of truth + multi-user safety)
  useEffect(() => {
    try {
      const manualOnly = sharedJournal.filter((entry) => entry.entrySource !== 'crop_protection');
      localStorage.setItem('fungicideJournal', JSON.stringify(manualOnly));
    } catch {
      // ignore
    }
  }, [sharedJournal]);

  // Stage 3: Adapt read-only Crop Protection operational_plans per tomato (fieldId, seasonId)
  const syncResultsByFieldSeason = useMemo(() => {
    const map = new Map<string, CropProtectionFieldSyncResult>();
    if (!effectiveOwnerId) return map;

    const fieldById = new Map<string, SharedFieldPassport>();
    for (const field of effectiveFields) {
      fieldById.set(field.id, field);
    }

    const syncedAtIso = lastOperationalSyncAtIso ?? new Date().toISOString();
    for (const season of effectiveSeasons) {
      if (!isTomatoCropType(season.cropType)) continue;
      const field = fieldById.get(season.fieldId);
      if (!field) continue;

      const result = adaptCropProtectionOperationalPlansForFieldSeason({
        plans: effectiveOperationalPlans,
        ownerId: effectiveOwnerId,
        field,
        season,
        todayIso: isGuestDemoActive ? demoSnapshot?.todayIso : undefined,
        syncedAtIso,
      });
      map.set(`${field.id}::${season.seasonId}`, result);
    }
    return map;
  }, [
    effectiveOwnerId,
    effectiveFields,
    effectiveSeasons,
    effectiveOperationalPlans,
    isGuestDemoActive,
    demoSnapshot?.todayIso,
    lastOperationalSyncAtIso,
  ]);

  // Idempotently merge synced Crop Protection treatments into in-memory sharedJournal
  // while preserving every manual entry and removing stale/cancelled/unlinked synced records.
  useEffect(() => {
    if (!user?.uid) return;
    setSharedJournal((prev) => {
      let next = prev.filter((entry) => entry.entrySource !== 'crop_protection');
      for (const syncResult of syncResultsByFieldSeason.values()) {
        const combined = [...syncResult.executedEntries, ...syncResult.plannedEntries];
        if (combined.length > 0) {
          next = mergeSyncedCropProtectionEntries(next, combined, {
            fieldId: syncResult.fieldId,
            seasonId: syncResult.seasonId,
          });
        }
      }
      if (
        prev.length === next.length &&
        JSON.stringify(prev) === JSON.stringify(next)
      ) {
        return prev;
      }
      return next;
    });
  }, [user?.uid, syncResultsByFieldSeason]);

  const syncedExecutedCountByFieldSeason = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const [key, res] of syncResultsByFieldSeason.entries()) {
      counts[key] = res.executedEntries.length;
    }
    return counts;
  }, [syncResultsByFieldSeason]);

  const handleSyncOperationalPlansNow = useCallback(async () => {
    if (!user?.uid) return;
    setIsSyncingOperationalPlans(true);
    setOperationalSyncError(null);
    try {
      const freshPlans = await fetchOperationalPlansOnce(user.uid);
      setOperationalPlans(freshPlans);
      setLastOperationalSyncAtIso(new Date().toISOString());
    } catch (err) {
      setOperationalSyncError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSyncingOperationalPlans(false);
    }
  }, [user?.uid]);

  const handleConfirmDuplicateMatch = useCallback(
    (manualEntryId: string) => {
      setEffectiveJournal((prev) => prev.filter((entry) => entry.id !== manualEntryId));
    },
    [setEffectiveJournal]
  );

  const handleDismissDuplicate = useCallback((pairKey: string) => {
    setDismissedDuplicatePairs((prev) => (prev.includes(pairKey) ? prev : [...prev, pairKey]));
  }, []);

  const buildSyncPropsForScope = useCallback(
    (fieldId?: string, seasonId?: string): CropProtectionJournalSyncProps | undefined => {
      if (!effectiveOwnerId || !fieldId || !seasonId) return undefined;
      const syncResult = syncResultsByFieldSeason.get(`${fieldId}::${seasonId}`);
      return {
        isEnabled: true,
        isSyncing: isGuestDemoActive ? false : isSyncingOperationalPlans,
        lastSyncedAtIso: isGuestDemoActive
          ? syncResult?.syncedAtIso ?? new Date().toISOString()
          : lastOperationalSyncAtIso,
        syncError: isGuestDemoActive ? null : operationalSyncError,
        executedCount: syncResult?.executedEntries.length ?? 0,
        plannedCount: syncResult?.plannedEntries.length ?? 0,
        warnings: syncResult?.warnings ?? [],
        onSyncNow: isGuestDemoActive
          ? () => {
              // Demo mode: refresh timestamp locally without touching Firestore
              setLastOperationalSyncAtIso(new Date().toISOString());
            }
          : () => void handleSyncOperationalPlansNow(),
      };
    },
    [
      effectiveOwnerId,
      isGuestDemoActive,
      syncResultsByFieldSeason,
      isSyncingOperationalPlans,
      lastOperationalSyncAtIso,
      operationalSyncError,
      handleSyncOperationalPlansNow,
    ]
  );

  const dismissedDuplicateSet = useMemo(
    () => new Set(dismissedDuplicatePairs),
    [dismissedDuplicatePairs]
  );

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

  const activeSharedField = useMemo(
    () =>
      activeSharedTarget
        ? effectiveFields.find((f) => f.id === activeSharedTarget.fieldId) ?? null
        : null,
    [effectiveFields, activeSharedTarget]
  );

  const activeSharedSeason = useMemo(
    () =>
      activeSharedTarget
        ? effectiveSeasons.find((s) => s.seasonId === activeSharedTarget.seasonId) ?? null
        : null,
    [effectiveSeasons, activeSharedTarget]
  );

  const activeSharedConfig = useMemo(() => {
    if (!activeSharedTarget) return null;
    const id = buildDiseaseForecastConfigId(
      activeSharedTarget.fieldId,
      activeSharedTarget.seasonId
    );
    return effectiveConfigs.find((c) => c.configId === id) ?? null;
  }, [effectiveConfigs, activeSharedTarget]);

  const activeSharedAutoFill = useMemo(() => {
    if (!activeSharedField || !activeSharedSeason) return null;
    return autoFillForecastContextFromShared(
      activeSharedField,
      activeSharedSeason,
      activeSharedConfig
    );
  }, [activeSharedField, activeSharedSeason, activeSharedConfig]);

  const activeSharedLabel = useMemo(() => {
    if (!activeSharedField || !activeSharedSeason) return undefined;
    return t('sharedContextBanner', {
      field: activeSharedField.fieldName,
      year: activeSharedSeason.year,
      crop: activeSharedSeason.cropType,
    });
  }, [activeSharedField, activeSharedSeason, t]);

  const journalModalField = useMemo(() => {
    if (!journalModalFieldId) return null;
    const sf = effectiveFields.find((f) => f.id === journalModalFieldId);
    if (sf) {
      const season = journalModalSeasonId
        ? effectiveSeasons.find((s) => s.seasonId === journalModalSeasonId)
        : undefined;
      const config = season
        ? effectiveConfigs.find(
            (c) => c.configId === buildDiseaseForecastConfigId(sf.id, season.seasonId)
          )
        : undefined;
      return {
        name: season ? `${sf.fieldName} (${season.year})` : sf.fieldName,
        selectedDiseases: config?.selectedDiseases,
      };
    }
    const lf = savedFields.find((f) => f.id === journalModalFieldId);
    if (lf) return { name: lf.name, selectedDiseases: lf.selectedDiseases };
    return null;
  }, [
    effectiveFields,
    effectiveSeasons,
    effectiveConfigs,
    savedFields,
    journalModalFieldId,
    journalModalSeasonId,
  ]);

  const journalModalSyncProps = useMemo(
    () => buildSyncPropsForScope(journalModalFieldId, journalModalSeasonId),
    [buildSyncPropsForScope, journalModalFieldId, journalModalSeasonId]
  );

  const journalModalDuplicates = useMemo<PotentialManualImportDuplicate[]>(() => {
    if (!journalModalFieldId) return [];
    const scoped = filterJournalForFieldAndSeason(
      effectiveJournal,
      journalModalFieldId,
      journalModalSeasonId,
      { includeLegacyUnscoped: !journalModalSeasonId }
    );
    return detectManualImportDuplicates(scoped, dismissedDuplicateSet);
  }, [effectiveJournal, journalModalFieldId, journalModalSeasonId, dismissedDuplicateSet]);

  const activeSharedSyncProps = useMemo(
    () => buildSyncPropsForScope(activeSharedField?.id, activeSharedSeason?.seasonId),
    [buildSyncPropsForScope, activeSharedField?.id, activeSharedSeason?.seasonId]
  );

  const activeSharedDuplicates = useMemo<PotentialManualImportDuplicate[]>(() => {
    if (!activeSharedField || !activeSharedSeason) return [];
    const scoped = filterJournalForFieldAndSeason(
      effectiveJournal,
      activeSharedField.id,
      activeSharedSeason.seasonId,
      { includeLegacyUnscoped: false }
    );
    return detectManualImportDuplicates(scoped, dismissedDuplicateSet);
  }, [effectiveJournal, activeSharedField, activeSharedSeason, dismissedDuplicateSet]);

  const handleUiModeChange = useCallback(
    (nextMode: UiMode) => {
      setUiMode(nextMode);
      saveUiMode(nextMode);
      if (nextMode === 'standard' && currentView === 'validation') {
        setCurrentView('form');
      }
    },
    [currentView]
  );

  const persistFieldSummary = useCallback(
    (
      fieldId: string | undefined,
      predictionData: PredictionResult,
      sharedOverride?: {
        fieldId: string;
        seasonId: string;
        forecastDays?: 5 | 7 | 10 | 14;
        customDiseasesSelected?: boolean;
        modelSettings?: DiseaseForecastModelSettings;
        riskFactors?: {
          damagedTissuesPresent?: boolean;
          overheadIrrigationOverride?: boolean | null;
          treatmentAnswer?: StandardTreatmentAnswer;
        };
      }
    ) => {
      const summary = summarizePredictionForField(predictionData);

      // Update shared Firestore disease_forecast_configs if running on a shared field + season
      const targetShared = sharedOverride ?? (activeSharedTarget ? { ...activeSharedTarget } : null);
      if (user?.uid && targetShared) {
        const configId = buildDiseaseForecastConfigId(targetShared.fieldId, targetShared.seasonId);
        const existingConfig = sharedConfigs.find((c) => c.configId === configId) ?? null;
        void saveDiseaseForecastConfig(
          user.uid,
          {
            fieldId: targetShared.fieldId,
            seasonId: targetShared.seasonId,
            selectedDiseases: predictionData.inputs.selectedDiseases as ExtendedDiseaseKey[],
            customDiseasesSelected:
              targetShared.customDiseasesSelected ?? existingConfig?.customDiseasesSelected ?? false,
            forecastDays: targetShared.forecastDays ?? existingConfig?.forecastDays ?? 7,
            modelSettings: targetShared.modelSettings ?? existingConfig?.modelSettings,
            riskFactors: targetShared.riskFactors ?? existingConfig?.riskFactors,
            lastForecastSummary: summary,
          },
          existingConfig
        ).catch((err) => {
          console.warn('Could not persist shared disease_forecast_configs summary:', err);
        });
      }

      if (!fieldId) return;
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
    [user?.uid, activeSharedTarget, sharedConfigs]
  );

  // Core prediction runner shared identically by Standard & Expert modes
  const handleGenerate = useCallback(
    async (
      inputs: PredictionInput,
      meta?: {
        forecastDays?: 5 | 7 | 10 | 14;
        modelSettings?: DiseaseForecastModelSettings;
        sharedOverride?: {
          fieldId: string;
          seasonId: string;
          forecastDays?: 5 | 7 | 10 | 14;
          customDiseasesSelected?: boolean;
          modelSettings?: DiseaseForecastModelSettings;
          riskFactors?: {
            damagedTissuesPresent?: boolean;
            overheadIrrigationOverride?: boolean | null;
            treatmentAnswer?: StandardTreatmentAnswer;
          };
        };
      }
    ) => {
      setResults(null);
      const predictionData = await generatePredictions(inputs);
      if (predictionData) {
        setResults(predictionData);
        const sharedInfo =
          meta?.sharedOverride ??
          (activeSharedTarget
            ? {
                fieldId: activeSharedTarget.fieldId,
                seasonId: activeSharedTarget.seasonId,
                forecastDays: meta?.forecastDays,
                modelSettings: meta?.modelSettings,
                riskFactors: {
                  damagedTissuesPresent: Boolean(inputs.cultivationContext?.damagedTissuesPresent),
                  overheadIrrigationOverride:
                    typeof inputs.cultivationContext?.overheadIrrigation === 'boolean'
                      ? inputs.cultivationContext.overheadIrrigation
                      : null,
                },
              }
            : undefined);
        persistFieldSummary(inputs.fieldId, predictionData, sharedInfo);
        setCurrentView('results');
      }
    },
    [generatePredictions, persistFieldSummary, activeSharedTarget]
  );

  // Build PredictionInput for a shared Harvest Consulting field + tomato season
  const runForecastForSharedFieldSeason = useCallback(
    async (
      field: SharedFieldPassport,
      season: SharedFieldSeason,
      overrides?: {
        lat?: number;
        lon?: number;
        plantingDate?: string;
        cropStage?: CropGrowthStage;
        journalOverride?: FungicideApplicationEntry[];
      }
    ) => {
      if (!isTomatoCropType(season.cropType)) return;
      const configId = buildDiseaseForecastConfigId(field.id, season.seasonId);
      const existingConfig = effectiveConfigs.find((c) => c.configId === configId) ?? null;

      // In Guest Demo Mode, compute the real mathematical forecast immediately from demo weather
      // without touching Firestore or external APIs.
      if (isGuestDemoActive && demoSnapshot) {
        const scopedDemoJournal = filterJournalForFieldAndSeason(
          overrides?.journalOverride ?? demoJournal,
          field.id,
          season.seasonId,
          { includeLegacyUnscoped: false }
        );
        const demoResult = runDemoForecastForField({
          field,
          season,
          journal: scopedDemoJournal,
          todayIso: demoSnapshot.todayIso,
          forecastDays: existingConfig?.forecastDays ?? 7,
          selectedDiseases: existingConfig?.selectedDiseases,
        });
        const summary = summarizePredictionForField(demoResult);
        setDemoConfigs((prev) =>
          prev.map((cfg) =>
            cfg.configId === configId
              ? { ...cfg, lastForecastSummary: summary, updatedAtMs: Date.now() }
              : cfg
          )
        );
        setActiveSharedTarget({ fieldId: field.id, seasonId: season.seasonId });
        setActiveFieldId(null);
        setLastTreatmentAnswer(existingConfig?.riskFactors?.treatmentAnswer ?? 'treated');
        setResults(demoResult);
        setSelectedCard(null);
        setCurrentView('results');
        return;
      }

      const autoFill = autoFillForecastContextFromShared(field, season, existingConfig);

      const lat = overrides?.lat ?? autoFill.lat;
      const lon = overrides?.lon ?? autoFill.lon;
      if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) {
        setMissingDataError(null);
        setMissingDataTarget({ field, season });
        return;
      }

      const todayDate = new Date();
      const startStr = format(todayDate, 'yyyy-MM-dd');
      const endStr = format(addDays(todayDate, autoFill.forecastDays), 'yyyy-MM-dd');
      const cropStart = overrides?.plantingDate ?? autoFill.plantingDate ?? undefined;
      const effectiveStage: CropGrowthStage = overrides?.cropStage ?? autoFill.mappedCropStage ?? 'vegetative';
      const effectiveOverhead =
        typeof autoFill.riskFactors?.overheadIrrigationOverride === 'boolean'
          ? autoFill.riskFactors.overheadIrrigationOverride
          : Boolean(autoFill.inferredOverheadIrrigation);
      const selectedDiseases = autoFill.selectedDiseases;
      const hasTomcast = selectedDiseases.some(isTomcastDisease);
      const hasLateBlight = selectedDiseases.includes('Phytophthora infestans');
      const hasBacterialSpot = selectedDiseases.includes('Xanthomonas campestris');
      const ms = autoFill.modelSettings;

      const scopedJournal = filterJournalForFieldAndSeason(
        overrides?.journalOverride ?? sharedJournal,
        field.id,
        season.seasonId,
        { includeLegacyUnscoped: false }
      );

      setActiveSharedTarget({ fieldId: field.id, seasonId: season.seasonId });
      setActiveFieldId(null);
      setLastTreatmentAnswer(autoFill.riskFactors?.treatmentAnswer ?? 'none');

      const predictionInput: PredictionInput = {
        fieldId: field.id,
        lat,
        lon,
        plantingDate: startStr,
        harvestDate: endStr,
        selectedDiseases,
        mode: 'forecast',
        leafWetnessConfig: {
          ...DEFAULT_LEAF_WETNESS_CONFIG,
          ...(ms?.leafWetnessMethod ? { method: ms.leafWetnessMethod } : {}),
          ...(typeof ms?.rhThreshold === 'number' ? { rhThreshold: ms.rhThreshold } : {}),
          ...(typeof ms?.dpdWetThreshold === 'number' ? { dpdWetThreshold: ms.dpdWetThreshold } : {}),
          ...(typeof ms?.dpdDryThreshold === 'number' ? { dpdDryThreshold: ms.dpdDryThreshold } : {}),
        },
        tomcastConfig: hasTomcast
          ? {
              ...DEFAULT_TOMCAST_CONFIG,
              ...(ms?.tomcastStrategy ? { strategy: ms.tomcastStrategy } : {}),
              ...(typeof ms?.tomcastFirstThreshold === 'number'
                ? { firstApplicationThreshold: ms.tomcastFirstThreshold }
                : {}),
              ...(typeof ms?.tomcastSubsequentThreshold === 'number'
                ? { subsequentApplicationThreshold: ms.tomcastSubsequentThreshold }
                : {}),
              ...(ms?.tomcastDayBoundary ? { dayBoundary: ms.tomcastDayBoundary } : {}),
              cropPlantingDate: cropStart,
            }
          : undefined,
        blitecastConfig: hasLateBlight
          ? {
              vegetationStartDate: cropStart,
              confirmedLateBlightNearby: Boolean(ms?.confirmedLateBlightNearby),
            }
          : undefined,
        cultivationContext: {
          cultivationType: field.cultivationType,
          cropStage: effectiveStage,
          overheadIrrigation: effectiveOverhead,
          damagedTissuesPresent: Boolean(autoFill.riskFactors?.damagedTissuesPresent),
        },
        bacterialSpotConfig: hasBacterialSpot
          ? {
              ...DEFAULT_BACTERIAL_SPOT_CONFIG,
              ...(ms?.bacterialSpotThreshold ? { threshold: ms.bacterialSpotThreshold } : {}),
              vegetationStartDate: cropStart,
            }
          : undefined,
        fungicideJournal: scopedJournal,
        fungicideProtectionConfig: {
          ...DEFAULT_FUNGICIDE_PROTECTION_CONFIG,
          evaluationMode: 'basic',
        },
        useLegacyComparativeMode: false,
      };

      await handleGenerate(predictionInput, {
        sharedOverride: {
          fieldId: field.id,
          seasonId: season.seasonId,
          forecastDays: autoFill.forecastDays,
          customDiseasesSelected: autoFill.customDiseasesSelected,
          modelSettings: autoFill.modelSettings,
          riskFactors: autoFill.riskFactors,
        },
      });
    },
    [
      effectiveConfigs,
      isGuestDemoActive,
      demoSnapshot,
      demoJournal,
      sharedJournal,
      handleGenerate,
    ]
  );

  const handleSelectDemoField = useCallback(
    (fieldId: string) => {
      if (!demoSnapshot) return;
      const field = demoSnapshot.fields.find((f) => f.id === fieldId);
      const season = demoSnapshot.seasons.find((s) => s.fieldId === fieldId);
      if (field && season) {
        void runForecastForSharedFieldSeason(field, season);
      }
    },
    [demoSnapshot, runForecastForSharedFieldSeason]
  );

  const handleConfirmMissingForecastData = async (payload: {
    lat: number;
    lon: number;
    saveCoordsToPassport: boolean;
    plantingDate?: string;
    cropStage?: CropGrowthStage;
    saveSeasonDetails: boolean;
  }) => {
    if (!missingDataTarget) return;
    const { field, season } = missingDataTarget;
    setIsSavingMissingData(true);
    setMissingDataError(null);

    try {
      if (payload.saveCoordsToPassport) {
        await updateSharedFieldCoordinates(field.id, payload.lat, payload.lon);
      }
      if (payload.saveSeasonDetails && (payload.plantingDate || payload.cropStage)) {
        await updateSharedSeasonMissingDetails(season.seasonId, {
          plantingDate: payload.plantingDate,
          cropStage: payload.cropStage ? stageToCropProtectionLabel(payload.cropStage) : undefined,
        });
      }
      setMissingDataTarget(null);
      await runForecastForSharedFieldSeason(field, season, {
        lat: payload.lat,
        lon: payload.lon,
        plantingDate: payload.plantingDate,
        cropStage: payload.cropStage,
      });
    } catch (err) {
      setMissingDataError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSavingMissingData(false);
    }
  };

  const handleConfigureSharedField = (field: SharedFieldPassport, season: SharedFieldSeason) => {
    const configId = buildDiseaseForecastConfigId(field.id, season.seasonId);
    const existingConfig = effectiveConfigs.find((c) => c.configId === configId) ?? null;
    const autoFill = autoFillForecastContextFromShared(field, season, existingConfig);

    setActiveSharedTarget({ fieldId: field.id, seasonId: season.seasonId });
    setActiveFieldId(null);

    setWizardInitialData({
      fieldId: field.id,
      seasonId: season.seasonId,
      fieldName: field.fieldName,
      lat: autoFill.lat,
      lon: autoFill.lon,
      cultivationType: autoFill.cultivationType,
      cropPlantingDate: autoFill.plantingDate ?? '',
      cropStage: autoFill.mappedCropStage ?? 'vegetative',
      overheadIrrigation:
        typeof autoFill.riskFactors?.overheadIrrigationOverride === 'boolean'
          ? autoFill.riskFactors.overheadIrrigationOverride
          : Boolean(autoFill.inferredOverheadIrrigation),
      damagedTissuesPresent: Boolean(autoFill.riskFactors?.damagedTissuesPresent),
      hybrid: autoFill.hybridName ?? '',
      treatmentAnswer: autoFill.riskFactors?.treatmentAnswer ?? 'none',
      quickTreatment: { date: '', productName: '', targetDiseases: [] },
      forecastDays: autoFill.forecastDays,
      selectedDiseases: autoFill.selectedDiseases,
      customDiseasesSelected: autoFill.customDiseasesSelected,
    });
    setCurrentView('form');
  };

  // Standard 4-step wizard submit (supports shared Harvest Consulting config save, demo mode, local profile save, and one-time forecast)
  const handleStandardWizardSubmit = useCallback(
    async (wizardData: StandardWizardData, shouldSaveProfile: boolean) => {
      let targetFieldId = wizardData.fieldId;

      if (isGuestDemoActive && demoSnapshot && activeSharedField && activeSharedSeason) {
        const dataWithId: StandardWizardData = {
          ...wizardData,
          fieldId: activeSharedField.id,
          seasonId: activeSharedSeason.seasonId,
        };
        setLastTreatmentAnswer(wizardData.treatmentAnswer);

        const scopedDemoJournal = filterJournalForFieldAndSeason(
          demoJournal,
          activeSharedField.id,
          activeSharedSeason.seasonId,
          { includeLegacyUnscoped: false }
        );
        const { createdQuickEntry } = buildStandardPredictionInput({
          data: dataWithId,
          journal: scopedDemoJournal,
        });

        let nextDemoJournal = demoJournal;
        if (createdQuickEntry) {
          const stampedQuickEntry: FungicideApplicationEntry = {
            ...createdQuickEntry,
            seasonId: activeSharedSeason.seasonId,
            farmId: activeSharedField.farmId,
            entrySource: 'manual',
          };
          nextDemoJournal = [...demoJournal, stampedQuickEntry];
          setDemoJournal(nextDemoJournal);
        }

        const demoResult = runDemoForecastForField({
          field: activeSharedField,
          season: activeSharedSeason,
          journal: nextDemoJournal,
          todayIso: demoSnapshot.todayIso,
          forecastDays: wizardData.forecastDays,
          selectedDiseases: wizardData.selectedDiseases,
        });
        const configId = buildDiseaseForecastConfigId(
          activeSharedField.id,
          activeSharedSeason.seasonId
        );
        const summary = summarizePredictionForField(demoResult);
        setDemoConfigs((prev) =>
          prev.map((cfg) =>
            cfg.configId === configId
              ? {
                  ...cfg,
                  forecastDays: wizardData.forecastDays,
                  selectedDiseases: wizardData.selectedDiseases,
                  customDiseasesSelected: wizardData.customDiseasesSelected,
                  lastForecastSummary: summary,
                  updatedAtMs: Date.now(),
                }
              : cfg
          )
        );
        setResults(demoResult);
        setSelectedCard(null);
        setCurrentView('results');
        return;
      }

      if (user?.uid && activeSharedTarget && activeSharedField && activeSharedSeason) {
        // Save missing coordinates to shared passport if passport lacked them
        if (
          !hasValidCoordinates(activeSharedField) &&
          typeof wizardData.lat === 'number' &&
          typeof wizardData.lon === 'number'
        ) {
          void updateSharedFieldCoordinates(
            activeSharedField.id,
            wizardData.lat,
            wizardData.lon
          ).catch((err) => console.warn('Failed to update shared coordinates:', err));
        }

        const dataWithId: StandardWizardData = {
          ...wizardData,
          fieldId: activeSharedField.id,
          seasonId: activeSharedSeason.seasonId,
        };
        setLastTreatmentAnswer(wizardData.treatmentAnswer);

        const scopedSharedJournal = filterJournalForFieldAndSeason(
          sharedJournal,
          activeSharedField.id,
          activeSharedSeason.seasonId,
          { includeLegacyUnscoped: false }
        );
        const { predictionInput, createdQuickEntry } = buildStandardPredictionInput({
          data: dataWithId,
          journal: scopedSharedJournal,
        });

        if (createdQuickEntry) {
          const stampedQuickEntry: FungicideApplicationEntry = {
            ...createdQuickEntry,
            seasonId: activeSharedSeason.seasonId,
            farmId: activeSharedField.farmId,
            entrySource: 'manual',
          };
          setSharedJournal((prev) => [...prev, stampedQuickEntry]);
          predictionInput.fungicideJournal = [
            ...(predictionInput.fungicideJournal ?? []).filter((e) => e.id !== createdQuickEntry.id),
            stampedQuickEntry,
          ];
        }

        await handleGenerate(predictionInput, {
          sharedOverride: {
            fieldId: activeSharedField.id,
            seasonId: activeSharedSeason.seasonId,
            forecastDays: wizardData.forecastDays,
            customDiseasesSelected: wizardData.customDiseasesSelected,
            riskFactors: {
              damagedTissuesPresent: wizardData.damagedTissuesPresent,
              overheadIrrigationOverride: wizardData.overheadIrrigation,
              treatmentAnswer: wizardData.treatmentAnswer,
            },
          },
        });
        return;
      }

      if (shouldSaveProfile && !user) {
        const existing = targetFieldId
          ? savedFields.find((f) => f.id === targetFieldId) ?? null
          : null;
        const fallbackName = t('savedFieldDefaultName', { num: savedFields.length + 1 });
        const profile = profileFromWizardData(wizardData, existing, fallbackName);
        targetFieldId = profile.id;
        const nextFields = upsertSavedField(savedFields, profile);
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
    [
      user,
      isGuestDemoActive,
      demoSnapshot,
      demoJournal,
      activeSharedTarget,
      activeSharedField,
      activeSharedSeason,
      savedFields,
      sharedJournal,
      handleGenerate,
      t,
    ]
  );

  // Allow saving a local field profile without coordinates (before running a forecast)
  const handleSaveLocalFieldWithoutForecast = (wizardData: StandardWizardData) => {
    const existing = wizardData.fieldId
      ? savedFields.find((f) => f.id === wizardData.fieldId) ?? null
      : null;
    const fallbackName = t('savedFieldDefaultName', { num: savedFields.length + 1 });
    const profile = profileFromWizardData(wizardData, existing, fallbackName);
    const nextFields = upsertSavedField(savedFields, profile);
    setSavedFields(nextFields);
    saveSavedFields(nextFields);
    setActiveFieldId(profile.id);
    setCurrentView('fields');
  };

  // One-click Refresh Forecast on a Local Saved Field card
  const handleRefreshFieldProfile = useCallback(
    async (profile: SavedFieldProfile, journalOverride?: FungicideApplicationEntry[]) => {
      if (typeof profile.lat !== 'number' || typeof profile.lon !== 'number') {
        setActiveFieldId(profile.id);
        setWizardInitialData(wizardDataFromProfile(profile));
        setCurrentView('form');
        return;
      }
      setActiveSharedTarget(null);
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

  const handleStartOneTimeForecast = () => {
    if (isDemoMode) {
      setIsDemoMode(false);
    }
    setActiveSharedTarget(null);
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
    setActiveSharedTarget(null);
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

  const handleOpenQuickTreatmentLocal = (profile?: SavedFieldProfile | null) => {
    const target = profile ?? activeFieldProfile;
    setQuickTreatTargetFieldId(target?.id ?? activeSharedField?.id ?? activeFieldId ?? null);
    setQuickTreatTargetSeasonId(activeSharedSeason?.seasonId ?? null);
    setQuickTreatTargetFieldName(target?.name ?? activeSharedField?.fieldName);
    setQuickTreatTargetDiseases(
      target?.selectedDiseases ?? activeSharedAutoFill?.selectedDiseases
    );
    setIsQuickTreatOpen(true);
  };

  const handleOpenQuickTreatmentShared = (
    field: SharedFieldPassport,
    season?: SharedFieldSeason
  ) => {
    const config = season
      ? effectiveConfigs.find(
          (c) => c.configId === buildDiseaseForecastConfigId(field.id, season.seasonId)
        )
      : null;
    if (season) {
      setActiveSharedTarget({ fieldId: field.id, seasonId: season.seasonId });
    }
    setQuickTreatTargetFieldId(field.id);
    setQuickTreatTargetSeasonId(season?.seasonId ?? null);
    setQuickTreatTargetFieldName(field.fieldName);
    setQuickTreatTargetDiseases(config?.selectedDiseases);
    setIsQuickTreatOpen(true);
  };

  const handleSaveQuickTreatment = async (
    payload: { date: string; productName: string; targetDiseases: ExtendedDiseaseKey[] },
    shouldRefresh: boolean
  ) => {
    const targetId = quickTreatTargetFieldId ?? activeSharedField?.id ?? activeFieldId ?? undefined;
    const targetSeasonId = quickTreatTargetSeasonId ?? activeSharedSeason?.seasonId ?? undefined;
    const baseEntry = createQuickTreatmentJournalEntry({
      fieldId: targetId,
      applicationDate: payload.date,
      productName: payload.productName,
      targetDiseases: payload.targetDiseases,
    });
    const entry: FungicideApplicationEntry = {
      ...baseEntry,
      seasonId: targetSeasonId,
      entrySource: 'manual',
    };
    const nextJournal = [...effectiveJournal, entry];
    setEffectiveJournal(nextJournal);
    setLastTreatmentAnswer('treated');

    if (!isGuestDemoActive && targetId && savedFields.some((f) => f.id === targetId)) {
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
      if (activeSharedField && activeSharedSeason && targetId === activeSharedField.id) {
        await runForecastForSharedFieldSeason(activeSharedField, activeSharedSeason, {
          journalOverride: nextJournal,
        });
      } else {
        const localProfile =
          savedFields.find((f) => f.id === targetId) ?? activeFieldProfile;
        if (localProfile) {
          await handleRefreshFieldProfile(localProfile, nextJournal);
        } else if (results) {
          await handleGenerate({
            ...results.inputs,
            fungicideJournal: filterFungicideJournalForField(nextJournal, results.inputs.fieldId),
          });
        }
      }
    }
  };

  const handleOpenJournalModal = (fieldIdOverride?: string, seasonIdOverride?: string) => {
    const resolvedFieldId =
      fieldIdOverride ?? activeSharedField?.id ?? activeFieldId ?? undefined;
    let resolvedSeasonId = seasonIdOverride;
    if (!resolvedSeasonId && resolvedFieldId) {
      if (activeSharedField?.id === resolvedFieldId && activeSharedSeason) {
        resolvedSeasonId = activeSharedSeason.seasonId;
      } else if (selectedSeasonByField[resolvedFieldId]) {
        resolvedSeasonId = selectedSeasonByField[resolvedFieldId];
      } else {
        const fieldSeasons = effectiveSeasons.filter((s) => s.fieldId === resolvedFieldId);
        const preferred =
          fieldSeasons.find((s) => isTomatoCropType(s.cropType)) ?? fieldSeasons[0];
        resolvedSeasonId = preferred?.seasonId;
      }
    }
    setJournalModalFieldId(resolvedFieldId);
    setJournalModalSeasonId(resolvedSeasonId);
    setIsJournalModalOpen(true);
  };

  const handleRestart = () => {
    setResults(null);
    if (activeSharedTarget || activeFieldId) {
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

  const activeFieldJournalCount = useMemo(() => {
    if (activeSharedField && activeSharedSeason) {
      return filterJournalForFieldAndSeason(
        effectiveJournal,
        activeSharedField.id,
        activeSharedSeason.seasonId,
        { includeLegacyUnscoped: false }
      ).length;
    }
    return filterFungicideJournalForField(
      effectiveJournal,
      activeSharedField?.id ?? activeFieldId ?? wizardInitialData.fieldId
    ).length;
  }, [
    effectiveJournal,
    activeSharedField,
    activeSharedSeason,
    activeFieldId,
    wizardInitialData.fieldId,
  ]);

  const renderFormOrWizard = () => {
    if (uiMode === 'expert') {
      return (
        <div className="max-w-3xl mx-auto">
          <InputForm
            onGenerate={(inputs, meta) => void handleGenerate(inputs, meta)}
            isLoading={isLoading}
            onOpenValidation={() => handleNavigate('validation')}
            initialProfile={activeFieldProfile}
            sharedContext={activeSharedAutoFill}
            sharedContextLabel={activeSharedLabel}
            onBackToShared={() => handleNavigate('fields')}
            externalJournal={effectiveJournal}
            onExternalJournalChange={setEffectiveJournal}
            cropProtectionSync={activeSharedSyncProps}
            potentialDuplicates={activeSharedDuplicates}
            onConfirmDuplicateMatch={handleConfirmDuplicateMatch}
            onDismissDuplicate={handleDismissDuplicate}
          />
        </div>
      );
    }

    return (
      <div>
        <StandardWizard
          initialData={wizardInitialData}
          isEditingProfile={Boolean(activeFieldId || activeSharedTarget)}
          hasSavedFields={savedFields.length > 0 || Boolean(user) || isGuestDemoActive}
          isSharedFieldMode={Boolean((user || isGuestDemoActive) && activeSharedTarget)}
          sharedContextLabel={activeSharedLabel}
          journalCount={activeFieldJournalCount}
          isLoading={isLoading}
          onSubmit={handleStandardWizardSubmit}
          onSaveWithoutForecast={
            !user && !isGuestDemoActive ? handleSaveLocalFieldWithoutForecast : undefined
          }
          onOpenDetailedJournal={() => handleOpenJournalModal()}
          onBackToFields={() => handleNavigate('fields')}
        />
      </div>
    );
  };

  const renderFieldsDashboard = () => {
    if (!authReady) {
      return (
        <div className="max-w-xl mx-auto my-8 p-8 rounded-2xl bg-white border border-slate-200/80 shadow-xs text-center space-y-3">
          <div className="mx-auto h-7 w-7 rounded-full border-2 border-emerald-700 border-t-transparent animate-spin" />
          <p className="text-sm font-medium text-slate-600">{t('sharedLoadingData')}</p>
        </div>
      );
    }

    if (user || isGuestDemoActive) {
      return (
        <SharedFieldsWorkspace
          userDisplayName={
            user ? user.displayName || '' : effectiveFarms[0]?.farmName || 'Harvest Demo Agro'
          }
          userEmail={user ? user.email || '' : ''}
          farms={effectiveFarms}
          fields={effectiveFields}
          seasons={effectiveSeasons}
          configs={effectiveConfigs}
          selectedFarmId={selectedFarmId}
          selectedSeasonByField={selectedSeasonByField}
          isLoadingData={isGuestDemoActive ? false : isSharedLoading}
          isForecastLoading={isLoading}
          dbError={isGuestDemoActive ? null : sharedDbError}
          localFieldsCount={isGuestDemoActive ? 0 : savedFields.length}
          isDemoMode={isGuestDemoActive}
          isSigningIn={isSigningIn}
          syncedExecutedCountByFieldSeason={syncedExecutedCountByFieldSeason}
          onSelectFarm={setSelectedFarmId}
          onSelectSeasonForField={(fieldId, seasonId) =>
            setSelectedSeasonByField((prev) => ({ ...prev, [fieldId]: seasonId }))
          }
          onRunForecast={(field, season) => void runForecastForSharedFieldSeason(field, season)}
          onConfigureForecast={handleConfigureSharedField}
          onLogTreatment={handleOpenQuickTreatmentShared}
          onOpenFieldJournal={(field, season) =>
            handleOpenJournalModal(field.id, season?.seasonId)
          }
          onOpenMigrationModal={() => setIsMigrationModalOpen(true)}
          onStartOneTimeForecast={handleStartOneTimeForecast}
          onOpenDetailedJournal={() => handleOpenJournalModal()}
          onSignInWithGoogle={() => void signInWithGoogle()}
          onSwitchAccount={() => void reauthenticateWithGoogle()}
          onSignOut={() => void signOutUser()}
        />
      );
    }

    return (
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Harvest Consulting Shared DB Start / Sign-In Screen */}
        <section className="rounded-2xl bg-white border border-emerald-200/90 shadow-xs p-6 sm:p-8 space-y-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold text-emerald-700">Harvest Consulting</p>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              {t('sharedAuthBannerTitle')}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {t('sharedAuthBannerBody')}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center flex-wrap gap-3">
            <button
              type="button"
              disabled={isSigningIn}
              onClick={() => void signInWithGoogle()}
              className="px-6 py-3 min-h-[46px] rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white text-sm font-bold transition-colors shadow-xs whitespace-nowrap"
            >
              {isSigningIn ? t('sharedAuthSigningIn') : t('sharedAuthSignInGoogle')}
            </button>

            <button
              type="button"
              onClick={() => enterDemoMode('results')}
              className="px-5 py-3 min-h-[46px] rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-sm font-semibold transition-colors whitespace-nowrap"
            >
              {t('demoStartDemoBtn')}
            </button>

            <button
              type="button"
              onClick={handleStartOneTimeForecast}
              className="px-5 py-3 min-h-[46px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors whitespace-nowrap"
            >
              {t('sharedOneTimeForecastBtn')}
            </button>
          </div>

          <p className="text-xs text-slate-500 border-t border-slate-100 pt-4">
            {t('sharedAuthReauthHint')}
          </p>
        </section>

        {/* Optional local legacy fields saved on this browser */}
        {savedFields.length > 0 && (
          <SavedFieldsDashboard
            fields={savedFields}
            isLoading={isLoading}
            onRefreshForecast={(p) => void handleRefreshFieldProfile(p)}
            onLogTreatment={(p) => handleOpenQuickTreatmentLocal(p)}
            onEditSettings={handleEditFieldSettings}
            onDeleteField={handleDeleteFieldProfile}
            onAddNewField={handleStartOneTimeForecast}
            onOpenDetailedJournal={(p) => handleOpenJournalModal(p?.id)}
          />
        )}
      </div>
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
          {currentView === 'fields' ? renderFieldsDashboard() : renderFormOrWizard()}
        </div>
      );
    }

    switch (currentView) {
      case 'fields':
        return renderFieldsDashboard();
      case 'form':
        return renderFormOrWizard();
      case 'results':
        if (!results) return renderFormOrWizard();
        if (uiMode === 'standard') {
          return (
            <StandardResultsView
              result={results}
              fieldName={activeSharedField?.fieldName ?? activeFieldProfile?.name}
              treatmentAnswer={lastTreatmentAnswer}
              hasSavedFields={Boolean(user) || isGuestDemoActive || savedFields.length > 0}
              onRestart={handleRestart}
              onRefreshForecast={
                activeSharedField && activeSharedSeason
                  ? () => void runForecastForSharedFieldSeason(activeSharedField, activeSharedSeason)
                  : activeFieldProfile
                  ? () => void handleRefreshFieldProfile(activeFieldProfile)
                  : () => void handleGenerate(results.inputs)
              }
              onLogTreatment={() =>
                activeSharedField
                  ? handleOpenQuickTreatmentShared(activeSharedField, activeSharedSeason ?? undefined)
                  : handleOpenQuickTreatmentLocal(activeFieldProfile)
              }
              onBackToFields={() => handleNavigate('fields')}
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
            onBack={() => handleNavigate(results ? 'results' : 'form')}
          />
        );
      case 'models':
        return (
          <DiseaseModelsPage
            onBack={() => handleNavigate(results ? 'results' : 'form')}
          />
        );
      case 'validation':
        return (
          <ValidationPage
            onBack={() => handleNavigate(results ? 'results' : 'form')}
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
        <div className="container mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleStartOneTimeForecast}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            <LogoIcon className="h-8 w-8 sm:h-9 sm:w-9 text-emerald-700 shrink-0" />
            <span className="text-base sm:text-xl font-bold text-emerald-900 tracking-tight truncate">
              {t('headerTitle')}
            </span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {/* Google Auth Button / Account Menu */}
            {authReady &&
              (user ? (
                <div className="relative" ref={accountDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setAccountDropdownOpen((prev) => !prev)}
                    className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100 px-2.5 py-1.5 min-h-[38px] text-xs font-semibold text-emerald-900 transition-colors max-w-[160px] sm:max-w-[220px]"
                  >
                    <span className="truncate">{user.displayName || user.email}</span>
                    <ChevronDownIcon
                      className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                        isAccountDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isAccountDropdownOpen && (
                    <div className="absolute right-0 mt-2 w-60 bg-white rounded-xl shadow-lg z-40 border border-slate-200 p-2 space-y-1">
                      <div className="px-3 py-2 border-b border-slate-100">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {user.displayName || user.email}
                        </p>
                        {user.email && (
                          <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAccountDropdownOpen(false);
                          void reauthenticateWithGoogle();
                        }}
                        className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                      >
                        {t('sharedAuthSwitchAccount')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAccountDropdownOpen(false);
                          void signOutUser();
                        }}
                        className="w-full text-left px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        {t('sharedAuthSignOut')}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={() => void signInWithGoogle()}
                  className="px-3 py-1.5 min-h-[38px] rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  {isSigningIn ? t('sharedAuthSigningIn') : t('sharedAuthSignInGoogle')}
                </button>
              ))}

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

      {/* Auth Error Alert */}
      {authErrorCode && (
        <div className="bg-red-50 border-b border-red-200 px-4 py-2.5">
          <div className="container mx-auto flex items-center justify-between gap-3 text-xs text-red-900">
            <span>{t(authErrorCode)}</span>
            <button
              type="button"
              onClick={clearAuthError}
              className="font-bold text-red-700 hover:underline shrink-0"
            >
              {t('closeButton')}
            </button>
          </div>
        </div>
      )}

      {/* Workspace Mode & Context Bar */}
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
            {currentView !== 'fields' && (
              <button
                type="button"
                onClick={() => handleNavigate('fields')}
                className="font-semibold text-slate-600 hover:text-emerald-800 transition-colors whitespace-nowrap"
              >
                {user
                  ? `${t('savedFieldsTitle')} (${sharedFields.length})`
                  : isGuestDemoActive
                  ? t('demoBannerOpenFieldsBtn', { count: effectiveFields.length })
                  : savedFields.length > 0
                  ? `${t('savedFieldsTitle')} (${savedFields.length})`
                  : t('savedFieldsTitle')}
              </button>
            )}
            {!user && !isGuestDemoActive && (
              <button
                type="button"
                onClick={() => enterDemoMode('results')}
                className="font-semibold text-amber-800 hover:text-amber-950 transition-colors whitespace-nowrap"
              >
                {t('demoContextOpenBtn')}
              </button>
            )}
            {currentView !== 'form' && (
              <button
                type="button"
                onClick={handleStartOneTimeForecast}
                className="font-semibold text-slate-600 hover:text-emerald-800 transition-colors whitespace-nowrap"
              >
                {t('sharedOneTimeForecastBtn')}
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

      {/* Interactive Guest Demo Mode Banner (non-sticky; zero Google sign-in required) */}
      {isGuestDemoActive && demoSnapshot && (
        <DemoModeBanner
          demoFields={demoSnapshot.fields}
          activeDemoFieldId={activeSharedField?.id ?? null}
          showFieldSwitcher={
            currentView === 'results' ||
            currentView === 'weather' ||
            currentView === 'riskGraph' ||
            currentView === 'summary' ||
            currentView === 'integrated'
          }
          isSigningIn={isSigningIn}
          onSelectDemoField={handleSelectDemoField}
          onTryOwnField={handleStartOneTimeForecast}
          onSignInWithGoogle={() => void signInWithGoogle()}
        />
      )}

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
        onOpenJournal={() => handleOpenJournalModal()}
      />

      {/* Quick Treatment Modal */}
      <QuickTreatmentModal
        isOpen={isQuickTreatOpen}
        fieldName={quickTreatTargetFieldName}
        selectedDiseases={quickTreatTargetDiseases}
        onClose={() => setIsQuickTreatOpen(false)}
        onSave={handleSaveQuickTreatment}
        onOpenFullJournal={() =>
          handleOpenJournalModal(
            quickTreatTargetFieldId ?? undefined,
            quickTreatTargetSeasonId ?? undefined
          )
        }
      />

      {/* Separate Detailed Fungicide Journal Modal */}
      <FungicideJournalModal
        isOpen={isJournalModalOpen}
        fieldId={journalModalFieldId}
        seasonId={journalModalSeasonId}
        fieldName={journalModalField?.name}
        allJournalEntries={effectiveJournal}
        onChangeAllJournalEntries={setEffectiveJournal}
        config={sharedProtectionConfig}
        onChangeConfig={setSharedProtectionConfig}
        selectedDiseases={journalModalField?.selectedDiseases}
        cropProtectionSync={journalModalSyncProps}
        potentialDuplicates={journalModalDuplicates}
        onConfirmDuplicateMatch={handleConfirmDuplicateMatch}
        onDismissDuplicate={handleDismissDuplicate}
        onClose={() => setIsJournalModalOpen(false)}
      />

      {/* Missing Coordinates / Optional Season Data Modal */}
      <MissingForecastDataModal
        isOpen={Boolean(missingDataTarget)}
        field={missingDataTarget?.field ?? null}
        season={missingDataTarget?.season ?? null}
        isSaving={isSavingMissingData}
        errorMessage={missingDataError}
        onClose={() => setMissingDataTarget(null)}
        onConfirm={(payload) => void handleConfirmMissingForecastData(payload)}
      />

      {/* Local Fields Migration Modal (tdf_saved_field_profiles_v1 -> Shared Firebase) */}
      {user && (
        <LocalFieldsMigrationModal
          isOpen={isMigrationModalOpen}
          uid={user.uid}
          localFields={savedFields}
          farms={sharedFarms}
          sharedFields={sharedFields}
          sharedSeasons={sharedSeasons}
          configs={sharedConfigs}
          onClose={() => setIsMigrationModalOpen(false)}
          onRemoveLocalField={handleDeleteFieldProfile}
        />
      )}
    </div>
  );
};

export default App;
