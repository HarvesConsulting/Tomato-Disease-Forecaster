import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AutoFilledForecastContext,
  BacterialSpotConfig,
  BacterialSpotThresholdPreset,
  BlitecastConfig,
  CropGrowthStage,
  CultivationContext,
  DiseaseForecastModelSettings,
  FungicideApplicationEntry,
  FungicideProtectionConfig,
  HeuristicThresholdsConfig,
  LeafWetnessConfig,
  PotentialManualImportDuplicate,
  PredictionInput,
  SavedFieldProfile,
  TomcastConfig,
  TomcastStrategyPreset,
} from '../types';
import { format, addDays, parseISO, differenceInDays } from 'date-fns';
import { SparklesIcon, ChevronDownIcon, InfoIcon, CalendarIcon } from './Icons';
import { CalendarDatePicker } from './CalendarDatePicker';
import {
  FungicideJournalPanel,
  type CropProtectionJournalSyncProps,
} from './FungicideJournalPanel';
import { CoordinateInputPanel } from './CoordinateInputPanel';
import { parseCoordinatePair } from '../services/harvestSharedDbService';
import { filterJournalForFieldAndSeason } from '../services/cropProtectionTreatmentAdapter';
import { DEFAULT_LEAF_WETNESS_CONFIG } from '../services/leafWetnessEngine';
import {
  DEFAULT_TOMCAST_CONFIG,
  TOMCAST_STRATEGY_PRESETS,
  isTomcastDisease,
} from '../services/tomcastEngine';
import {
  BACTERIAL_SPOT_THRESHOLD_PRESETS,
  DEFAULT_BACTERIAL_SPOT_CONFIG,
} from '../services/bacterialSpotEngine';
import { DEFAULT_BACTERIAL_SPECK_THRESHOLD_48H } from '../services/bacterialSpeckEngine';
import { DEFAULT_BOTRYTIS_THRESHOLD_48H } from '../services/botrytisEngine';
import { DEFAULT_LEAF_MOLD_THRESHOLD_48H } from '../services/leafMoldEngine';
import { DEFAULT_POWDERY_MILDEW_THRESHOLD_48H } from '../services/powderyMildewEngine';
import {
  DEFAULT_FUNGICIDE_PROTECTION_CONFIG,
  migrateLegacyLastApplicationDate,
} from '../services/fungicideProtectionEngine';

interface InputFormProps {
  onGenerate: (
    inputs: PredictionInput,
    meta?: {
      forecastDays?: 5 | 7 | 10 | 14;
      modelSettings?: DiseaseForecastModelSettings;
    }
  ) => void;
  isLoading: boolean;
  onOpenValidation?: () => void;
  initialProfile?: SavedFieldProfile | null;
  sharedContext?: AutoFilledForecastContext | null;
  sharedContextLabel?: string;
  onBackToShared?: () => void;
  externalJournal?: FungicideApplicationEntry[];
  onExternalJournalChange?: (entries: FungicideApplicationEntry[]) => void;
  cropProtectionSync?: CropProtectionJournalSyncProps;
  potentialDuplicates?: PotentialManualImportDuplicate[];
  onConfirmDuplicateMatch?: (manualEntryId: string, importedEntryId: string) => void;
  onDismissDuplicate?: (pairKey: string) => void;
}

const ALL_DISEASES = [
    'Phytophthora infestans',
    'Botrytis cinerea',
    'Alternaria solani',
    'Septoria lycopersici',
    'Colletotrichum spp.',
    'Xanthomonas campestris',
    'Pseudomonas syringae pv. tomato',
    'Passalora fulva',
    'Leveillula taurica',
];
const diseaseKeyMap: Record<string, string> = {
    'Phytophthora infestans': 'diseaseLateBlight',
    'Botrytis cinerea': 'diseaseGrayMold',
    'Alternaria solani': 'diseaseAlternaria',
    'Septoria lycopersici': 'diseaseSeptoria',
    'Colletotrichum spp.': 'diseaseAnthracnose',
    'Xanthomonas campestris': 'diseaseBacteriosis',
    'Pseudomonas syringae pv. tomato': 'diseaseBacterialSpeck',
    'Passalora fulva': 'diseaseLeafMold',
    'Leveillula taurica': 'diseasePowderyMildew',
};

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


export const InputForm: React.FC<InputFormProps> = ({
  onGenerate,
  isLoading,
  onOpenValidation,
  initialProfile,
  sharedContext,
  sharedContextLabel,
  onBackToShared,
  externalJournal,
  onExternalJournalChange,
  cropProtectionSync,
  potentialDuplicates,
  onConfirmDuplicateMatch,
  onDismissDuplicate,
}) => {
  const { t } = useTranslation();
  
  // State for form fields that MUST trigger re-renders
  const [mode, setMode] = useState<'forecast' | 'archive'>('forecast');
  const [plantingDate, setPlantingDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [harvestDate, setHarvestDate] = useState(format(addDays(new Date(), 14), 'yyyy-MM-dd'));
  const [forecastDays, setForecastDays] = useState(14);
  const [lastApplicationDate, setLastApplicationDate] = useState('');
  const [selectedDiseases, setSelectedDiseases] = useState<string[]>(ALL_DISEASES);
  const [error, setError] = useState('');
  const [isDiseaseDropdownOpen, setIsDiseaseDropdownOpen] = useState(false);
  const [activePicker, setActivePicker] = useState<string | null>(null);
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [lwdConfig, setLwdConfig] = useState<LeafWetnessConfig>(() => {
    try {
      const saved = localStorage.getItem('lwdConfig');
      if (saved) {
        const parsed = JSON.parse(saved);
        const method = parsed.method === 'dpd_rain' ? 'dpd_rain' : 'rh90';
        const rhThreshold = Number(parsed.rhThreshold);
        const dpdWetThreshold = Number(parsed.dpdWetThreshold);
        const dpdDryThreshold = Number(parsed.dpdDryThreshold);
        if (
          Number.isFinite(rhThreshold) &&
          rhThreshold >= 50 &&
          rhThreshold <= 100 &&
          Number.isFinite(dpdWetThreshold) &&
          Number.isFinite(dpdDryThreshold) &&
          dpdWetThreshold >= 0 &&
          dpdWetThreshold < dpdDryThreshold
        ) {
          return {
            method,
            rhThreshold,
            dpdWetThreshold,
            dpdDryThreshold,
            allowExplicitDpdFallbackToRh90: Boolean(parsed.allowExplicitDpdFallbackToRh90),
          };
        }
      }
    } catch {
      // Ignore malformed localStorage
    }
    return { ...DEFAULT_LEAF_WETNESS_CONFIG };
  });

  useEffect(() => {
    try {
      localStorage.setItem('lwdConfig', JSON.stringify(lwdConfig));
    } catch {
      // Ignore storage quota errors
    }
  }, [lwdConfig]);

  const isDpdRangeInvalid =
    lwdConfig.method === 'dpd_rain' &&
    (!Number.isFinite(lwdConfig.dpdWetThreshold) ||
      !Number.isFinite(lwdConfig.dpdDryThreshold) ||
      lwdConfig.dpdWetThreshold < 0 ||
      lwdConfig.dpdWetThreshold >= lwdConfig.dpdDryThreshold);

  const isRhThresholdInvalid =
    !Number.isFinite(lwdConfig.rhThreshold) ||
    lwdConfig.rhThreshold < 50 ||
    lwdConfig.rhThreshold > 100;

  const handleResetLwdDefaults = () => {
    setLwdConfig({ ...DEFAULT_LEAF_WETNESS_CONFIG });
  };

  // TOMCAST settings state (Stage 3)
  const [tomcastConfig, setTomcastConfig] = useState<TomcastConfig>(() => {
    try {
      const saved = localStorage.getItem('tomcastConfig');
      if (saved) {
        const parsed = JSON.parse(saved);
        const strategy: TomcastStrategyPreset =
          parsed.strategy === 'standard' ||
          parsed.strategy === 'less_intensive' ||
          parsed.strategy === 'custom'
            ? parsed.strategy
            : 'intensive';
        const first = Number(parsed.firstApplicationThreshold);
        const sub = Number(parsed.subsequentApplicationThreshold);
        const dayBoundary = parsed.dayBoundary === 'cornell_11am' ? 'cornell_11am' : 'midnight';
        return {
          strategy,
          firstApplicationThreshold: Number.isFinite(first) && first >= 1 && first <= 200 ? first : 35,
          subsequentApplicationThreshold: Number.isFinite(sub) && sub >= 1 && sub <= 200 ? sub : 15,
          dayBoundary,
          cropPlantingDate: typeof parsed.cropPlantingDate === 'string' ? parsed.cropPlantingDate : '',
          lastTomcastApplicationDate:
            typeof parsed.lastTomcastApplicationDate === 'string'
              ? parsed.lastTomcastApplicationDate
              : '',
          initialAccumulatedDSV: null,
        };
      }
    } catch {
      // Ignore malformed localStorage
    }
    return {
      ...DEFAULT_TOMCAST_CONFIG,
      cropPlantingDate: '',
      lastTomcastApplicationDate: '',
    };
  });
  const [initialDsvInput, setInitialDsvInput] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(
        'tomcastConfig',
        JSON.stringify({
          strategy: tomcastConfig.strategy,
          firstApplicationThreshold: tomcastConfig.firstApplicationThreshold,
          subsequentApplicationThreshold: tomcastConfig.subsequentApplicationThreshold,
          dayBoundary: tomcastConfig.dayBoundary,
          cropPlantingDate: tomcastConfig.cropPlantingDate ?? '',
          lastTomcastApplicationDate: tomcastConfig.lastTomcastApplicationDate ?? '',
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [tomcastConfig]);

  const [blitecastConfig, setBlitecastConfig] = useState<BlitecastConfig>(() => {
    try {
      const saved = localStorage.getItem('blitecastConfig');
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          vegetationStartDate:
            typeof parsed.vegetationStartDate === 'string' ? parsed.vegetationStartDate : '',
          confirmedLateBlightNearby: Boolean(parsed.confirmedLateBlightNearby),
        };
      }
    } catch {
      // Ignore malformed localStorage
    }
    return {
      vegetationStartDate: '',
      confirmedLateBlightNearby: false,
    };
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        'blitecastConfig',
        JSON.stringify({
          vegetationStartDate: blitecastConfig.vegetationStartDate ?? '',
          confirmedLateBlightNearby: Boolean(blitecastConfig.confirmedLateBlightNearby),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [blitecastConfig]);

  const [cultivationContext, setCultivationContext] = useState<CultivationContext>(() => {
    try {
      const saved = localStorage.getItem('cultivationContext');
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          cultivationType: parsed.cultivationType === 'greenhouse' ? 'greenhouse' : 'open_field',
          cropStage:
            parsed.cropStage === 'flowering' || parsed.cropStage === 'fruiting'
              ? parsed.cropStage
              : 'vegetative',
          overheadIrrigation: Boolean(parsed.overheadIrrigation),
          damagedTissuesPresent: Boolean(parsed.damagedTissuesPresent),
        };
      }
    } catch {
      // Ignore malformed localStorage
    }
    return {
      cultivationType: 'open_field',
      cropStage: 'vegetative',
      overheadIrrigation: false,
      damagedTissuesPresent: false,
    };
  });

  useEffect(() => {
    try {
      localStorage.setItem('cultivationContext', JSON.stringify(cultivationContext));
    } catch {
      // Ignore storage quota errors
    }
  }, [cultivationContext]);

  const [bacterialSpotConfig, setBacterialSpotConfig] = useState<BacterialSpotConfig>(() => {
    try {
      const saved = localStorage.getItem('bacterialSpotConfig');
      if (saved) {
        const parsed = JSON.parse(saved);
        const thresh = Number(parsed.threshold);
        return {
          threshold: (BACTERIAL_SPOT_THRESHOLD_PRESETS as readonly number[]).includes(thresh)
            ? (thresh as BacterialSpotThresholdPreset)
            : DEFAULT_BACTERIAL_SPOT_CONFIG.threshold,
          vegetationStartDate:
            typeof parsed.vegetationStartDate === 'string' ? parsed.vegetationStartDate : '',
          lastConfirmedApplicationDate:
            typeof parsed.lastConfirmedApplicationDate === 'string'
              ? parsed.lastConfirmedApplicationDate
              : '',
        };
      }
    } catch {
      // Ignore malformed localStorage
    }
    return {
      threshold: DEFAULT_BACTERIAL_SPOT_CONFIG.threshold,
      vegetationStartDate: '',
      lastConfirmedApplicationDate: '',
    };
  });

  useEffect(() => {
    try {
      localStorage.setItem('bacterialSpotConfig', JSON.stringify(bacterialSpotConfig));
    } catch {
      // Ignore storage quota errors
    }
  }, [bacterialSpotConfig]);

  const [heuristicThresholds, setHeuristicThresholds] = useState<HeuristicThresholdsConfig>({
    bacterialSpeck48hHours: DEFAULT_BACTERIAL_SPECK_THRESHOLD_48H,
    botrytis48hHours: DEFAULT_BOTRYTIS_THRESHOLD_48H,
    leafMold48hHours: DEFAULT_LEAF_MOLD_THRESHOLD_48H,
    powderyMildew48hHours: DEFAULT_POWDERY_MILDEW_THRESHOLD_48H,
  });
  const [isHeuristicConfigOpen, setIsHeuristicConfigOpen] = useState(false);

  // Stage 6: Fungicide Application Journal & Residual Protection Config (with legacy lastApplicationDate migration)
  const [legacyMigratedNotice, setLegacyMigratedNotice] = useState(false);
  const [fungicideJournal, setFungicideJournal] = useState<FungicideApplicationEntry[]>(() => {
    let savedEntries: FungicideApplicationEntry[] = [];
    try {
      const saved = localStorage.getItem('fungicideJournal');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          savedEntries = parsed;
        }
      }
    } catch {
      // Ignore malformed localStorage
    }
    try {
      const legacyDate = localStorage.getItem('lastApplicationDate');
      if (legacyDate) {
        const res = migrateLegacyLastApplicationDate(legacyDate, ALL_DISEASES, savedEntries);
        if (res.migrated) {
          setLegacyMigratedNotice(true);
          localStorage.removeItem('lastApplicationDate');
          return res.journal;
        }
      }
    } catch {
      // Ignore storage access errors
    }
    return savedEntries;
  });

  useEffect(() => {
    if (externalJournal) {
      setFungicideJournal(externalJournal);
    }
  }, [externalJournal]);

  const scopedFungicideJournal = sharedContext
    ? filterJournalForFieldAndSeason(
        fungicideJournal,
        sharedContext.fieldId,
        sharedContext.seasonId,
        { includeLegacyUnscoped: false }
      )
    : initialProfile?.id
    ? filterJournalForFieldAndSeason(fungicideJournal, initialProfile.id, undefined, {
        includeLegacyUnscoped: true,
      })
    : fungicideJournal;

  const handleJournalChange = (nextScoped: FungicideApplicationEntry[]) => {
    const scopeFieldId = sharedContext?.fieldId ?? initialProfile?.id;
    const scopeSeasonId = sharedContext?.seasonId;

    let mergedNext: FungicideApplicationEntry[];
    if (scopeFieldId) {
      const stamped = nextScoped.map((entry) => ({
        ...entry,
        fieldId: entry.fieldId ?? scopeFieldId,
        seasonId: entry.seasonId ?? scopeSeasonId,
        entrySource: entry.entrySource ?? 'manual',
      }));
      const scopedIds = new Set(scopedFungicideJournal.map((e) => e.id));
      const untouchedOthers = fungicideJournal.filter((entry) => !scopedIds.has(entry.id));
      mergedNext = [...untouchedOthers, ...stamped];
    } else {
      mergedNext = nextScoped;
    }

    setFungicideJournal(mergedNext);
    if (onExternalJournalChange) {
      onExternalJournalChange(mergedNext);
    }
  };

  useEffect(() => {
    if (onExternalJournalChange) return;
    try {
      const manualOnly = fungicideJournal.filter((e) => e.entrySource !== 'crop_protection');
      localStorage.setItem('fungicideJournal', JSON.stringify(manualOnly));
    } catch {
      // Ignore storage quota errors
    }
  }, [fungicideJournal, onExternalJournalChange]);

  // Sync coordinates and crop context when an existing SavedFieldProfile is opened in Expert mode
  useEffect(() => {
    if (!initialProfile || sharedContext) return;
    setLatInput(
      typeof initialProfile.lat === 'number' && Number.isFinite(initialProfile.lat)
        ? initialProfile.lat.toFixed(6)
        : ''
    );
    setLonInput(
      typeof initialProfile.lon === 'number' && Number.isFinite(initialProfile.lon)
        ? initialProfile.lon.toFixed(6)
        : ''
    );
    setCultivationContext((prev) => ({
      ...prev,
      cultivationType: initialProfile.cultivationType,
      cropStage: initialProfile.cropStage ?? prev.cropStage,
      overheadIrrigation: Boolean(initialProfile.overheadIrrigation),
      damagedTissuesPresent: Boolean(initialProfile.damagedTissuesPresent),
    }));
    if (initialProfile.selectedDiseases && initialProfile.selectedDiseases.length > 0) {
      setSelectedDiseases([...initialProfile.selectedDiseases]);
    }
    if (initialProfile.plantingDate) {
      setTomcastConfig((prev) => ({ ...prev, cropPlantingDate: initialProfile.plantingDate }));
      setBlitecastConfig((prev) => ({ ...prev, vegetationStartDate: initialProfile.plantingDate }));
      setBacterialSpotConfig((prev) => ({ ...prev, vegetationStartDate: initialProfile.plantingDate }));
    }
  }, [initialProfile?.id, sharedContext]);

  // Auto-fill from Harvest Consulting shared FieldPassport + FieldSeason + DiseaseForecastConfig
  // NEVER fabricates missing coordinates or planting dates!
  useEffect(() => {
    if (!sharedContext) return;
    setLatInput(
      typeof sharedContext.lat === 'number' && Number.isFinite(sharedContext.lat)
        ? sharedContext.lat.toFixed(6)
        : ''
    );
    setLonInput(
      typeof sharedContext.lon === 'number' && Number.isFinite(sharedContext.lon)
        ? sharedContext.lon.toFixed(6)
        : ''
    );
    setForecastDays(sharedContext.forecastDays);
    if (sharedContext.selectedDiseases.length > 0) {
      setSelectedDiseases([...sharedContext.selectedDiseases]);
    }
    setCultivationContext((prev) => ({
      ...prev,
      cultivationType: sharedContext.cultivationType,
      cropStage: sharedContext.mappedCropStage ?? prev.cropStage,
      overheadIrrigation:
        typeof sharedContext.riskFactors?.overheadIrrigationOverride === 'boolean'
          ? sharedContext.riskFactors.overheadIrrigationOverride
          : Boolean(sharedContext.inferredOverheadIrrigation),
      damagedTissuesPresent: Boolean(sharedContext.riskFactors?.damagedTissuesPresent),
    }));
    setTomcastConfig((prev) => ({
      ...prev,
      strategy: sharedContext.modelSettings?.tomcastStrategy ?? prev.strategy,
      firstApplicationThreshold:
        sharedContext.modelSettings?.tomcastFirstThreshold ?? prev.firstApplicationThreshold,
      subsequentApplicationThreshold:
        sharedContext.modelSettings?.tomcastSubsequentThreshold ??
        prev.subsequentApplicationThreshold,
      dayBoundary: sharedContext.modelSettings?.tomcastDayBoundary ?? prev.dayBoundary,
      cropPlantingDate: sharedContext.plantingDate ?? '',
    }));
    setBlitecastConfig((prev) => ({
      ...prev,
      vegetationStartDate: sharedContext.plantingDate ?? '',
      confirmedLateBlightNearby: Boolean(
        sharedContext.modelSettings?.confirmedLateBlightNearby ?? prev.confirmedLateBlightNearby
      ),
    }));
    setBacterialSpotConfig((prev) => ({
      ...prev,
      threshold: sharedContext.modelSettings?.bacterialSpotThreshold ?? prev.threshold,
      vegetationStartDate: sharedContext.plantingDate ?? '',
    }));
    if (sharedContext.modelSettings) {
      setLwdConfig((prev) => ({
        ...prev,
        method:
          sharedContext.modelSettings?.leafWetnessMethod === 'dpd_rain'
            ? 'dpd_rain'
            : sharedContext.modelSettings?.leafWetnessMethod === 'rh90'
            ? 'rh90'
            : prev.method,
        rhThreshold: sharedContext.modelSettings?.rhThreshold ?? prev.rhThreshold,
        dpdWetThreshold: sharedContext.modelSettings?.dpdWetThreshold ?? prev.dpdWetThreshold,
        dpdDryThreshold: sharedContext.modelSettings?.dpdDryThreshold ?? prev.dpdDryThreshold,
      }));
    }
  }, [sharedContext?.fieldId, sharedContext?.seasonId]);

  const [fungicideProtectionConfig, setFungicideProtectionConfig] =
    useState<FungicideProtectionConfig>(() => {
      try {
        const saved = localStorage.getItem('fungicideProtectionConfig');
        if (saved) {
          const parsed = JSON.parse(saved);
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
        // Ignore malformed localStorage
      }
      return { ...DEFAULT_FUNGICIDE_PROTECTION_CONFIG };
    });

  useEffect(() => {
    try {
      localStorage.setItem(
        'fungicideProtectionConfig',
        JSON.stringify(fungicideProtectionConfig)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [fungicideProtectionConfig]);

  const hasTomcastSelected = selectedDiseases.some(isTomcastDisease);
  const hasLateBlightSelected = selectedDiseases.includes('Phytophthora infestans');
  const hasBacterialSpotSelected = selectedDiseases.includes('Xanthomonas campestris');
  const hasHeuristicDiseaseSelected =
    selectedDiseases.includes('Pseudomonas syringae pv. tomato') ||
    selectedDiseases.includes('Botrytis cinerea') ||
    selectedDiseases.includes('Passalora fulva') ||
    selectedDiseases.includes('Leveillula taurica');

  const isTomcastThresholdsInvalid =
    hasTomcastSelected &&
    (!Number.isFinite(tomcastConfig.firstApplicationThreshold) ||
      tomcastConfig.firstApplicationThreshold < 1 ||
      tomcastConfig.firstApplicationThreshold > 200 ||
      !Number.isFinite(tomcastConfig.subsequentApplicationThreshold) ||
      tomcastConfig.subsequentApplicationThreshold < 1 ||
      tomcastConfig.subsequentApplicationThreshold > 200);

  const parsedInitialDsv = initialDsvInput.trim() === '' ? null : Number(initialDsvInput);
  const isInitialDsvInvalid =
    hasTomcastSelected &&
    parsedInitialDsv !== null &&
    (!Number.isFinite(parsedInitialDsv) || parsedInitialDsv < 0 || parsedInitialDsv > 500);

  const handleTomcastStrategyChange = (strategy: TomcastStrategyPreset) => {
    if (strategy === 'custom') {
      setTomcastConfig((prev) => ({ ...prev, strategy }));
      return;
    }
    const preset = TOMCAST_STRATEGY_PRESETS[strategy];
    setTomcastConfig((prev) => ({
      ...prev,
      strategy,
      firstApplicationThreshold: preset.first,
      subsequentApplicationThreshold: preset.subsequent,
    }));
  };

  const diseaseDropdownRef = useRef<HTMLDivElement>(null);
  const lastAppDateRef = useRef<HTMLDivElement>(null);
  const plantingDateRef = useRef<HTMLDivElement>(null);
  const harvestDateRef = useRef<HTMLDivElement>(null);
  const cropPlantingDateRef = useRef<HTMLDivElement>(null);
  const lastTomcastAppDateRef = useRef<HTMLDivElement>(null);
  const blitecastVegStartRef = useRef<HTMLDivElement>(null);
  const bspotVegStartRef = useRef<HTMLDivElement>(null);
  const bspotLastAppRef = useRef<HTMLDivElement>(null);

  useOnClickOutside(lastAppDateRef, () => {
    if (activePicker === 'lastApplicationDate') setActivePicker(null);
  });
  useOnClickOutside(plantingDateRef, () => {
    if (activePicker === 'plantingDate') setActivePicker(null);
  });
  useOnClickOutside(harvestDateRef, () => {
    if (activePicker === 'harvestDate') setActivePicker(null);
  });
  useOnClickOutside(cropPlantingDateRef, () => {
    if (activePicker === 'cropPlantingDate') setActivePicker(null);
  });
  useOnClickOutside(lastTomcastAppDateRef, () => {
    if (activePicker === 'lastTomcastApplicationDate') setActivePicker(null);
  });
  useOnClickOutside(blitecastVegStartRef, () => {
    if (activePicker === 'blitecastVegetationStartDate') setActivePicker(null);
  });
  useOnClickOutside(bspotVegStartRef, () => {
    if (activePicker === 'bspotVegetationStartDate') setActivePicker(null);
  });
  useOnClickOutside(bspotLastAppRef, () => {
    if (activePicker === 'bspotLastConfirmedApplicationDate') setActivePicker(null);
  });

  // Explicit manual / geolocation coordinates state (no fabricated defaults when absent)
  const [latInput, setLatInput] = useState<string>(() => {
    try {
      return localStorage.getItem('savedLat') || '';
    } catch {
      return '';
    }
  });
  const [lonInput, setLonInput] = useState<string>(() => {
    try {
      return localStorage.getItem('savedLon') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    const today = new Date();
    setLastApplicationDate(''); // Reset on mode change
    if (mode === 'forecast') {
        const defaultForecastDays = 14;
        setForecastDays(defaultForecastDays);
        setPlantingDate(format(today, 'yyyy-MM-dd'));
        setHarvestDate(format(addDays(today, defaultForecastDays), 'yyyy-MM-dd'));
    } else { // 'archive'
        setPlantingDate(format(addDays(today, -14), 'yyyy-MM-dd'));
        setHarvestDate(format(today, 'yyyy-MM-dd'));
    }
  }, [mode]);

  useEffect(() => {
      if (mode === 'forecast') {
          const today = new Date();
          setPlantingDate(format(today, 'yyyy-MM-dd'));
          setHarvestDate(format(addDays(today, forecastDays), 'yyyy-MM-dd'));
      }
  }, [forecastDays, mode]);

  const handleDiseaseToggle = (disease: string) => {
    setSelectedDiseases(prev =>
      prev.includes(disease)
        ? prev.filter(d => d !== disease)
        : [...prev, disease]
    );
  };
  
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (diseaseDropdownRef.current && !diseaseDropdownRef.current.contains(event.target as Node)) {
        setIsDiseaseDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleCoordinatesChange = (nextLat: string, nextLon: string) => {
    setLatInput(nextLat);
    setLonInput(nextLon);
    setError('');
    const parsed = parseCoordinatePair(nextLat, nextLon);
    if (parsed.valid && parsed.lat !== null && parsed.lon !== null) {
      try {
        localStorage.setItem('savedLat', String(parsed.lat));
        localStorage.setItem('savedLon', String(parsed.lon));
      } catch {
        // ignore storage quota
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = parseCoordinatePair(latInput, lonInput);

    if (!parsed.valid || parsed.lat === null || parsed.lon === null || !plantingDate || !harvestDate) {
      setError(t('errorFillFields'));
      return;
    }

    const parsedLat = parsed.lat;
    const parsedLon = parsed.lon;

    const startDate = parseISO(plantingDate);
    const endDate = parseISO(harvestDate);

    if (startDate >= endDate) {
        setError(t('errorDateOrder'));
        return;
    }

    if (mode === 'forecast' && lastApplicationDate) {
        const lastAppDate = parseISO(lastApplicationDate);
        if (lastAppDate >= startDate) {
            setError(t('errorLastApplicationDate'));
            return;
        }
    }

    if (differenceInDays(endDate, startDate) > 365) {
      setError(t('errorDateRangeTooLarge'));
      return;
    }

    if (selectedDiseases.length === 0) {
        setError(t('errorSelectDisease'));
        return;
    }

    if (isRhThresholdInvalid) {
        setError(t('errorInvalidRhThreshold'));
        return;
    }

    if (isDpdRangeInvalid) {
        setError(t('errorInvalidDpdThresholds'));
        return;
    }

    if (isTomcastThresholdsInvalid) {
        setError(t('errorInvalidTomcastThresholds'));
        return;
    }

    if (isInitialDsvInvalid) {
        setError(t('errorInvalidInitialDsv'));
        return;
    }

    const validDays: 5 | 7 | 10 | 14 =
      forecastDays === 5 || forecastDays === 7 || forecastDays === 10 || forecastDays === 14
        ? forecastDays
        : 7;

    onGenerate(
      {
        fieldId: sharedContext?.fieldId ?? initialProfile?.id,
        lat: parsedLat,
        lon: parsedLon,
        plantingDate,
        harvestDate,
        selectedDiseases,
        mode,
        lastApplicationDate: mode === 'forecast' && lastApplicationDate ? lastApplicationDate : undefined,
        leafWetnessConfig: lwdConfig,
        tomcastConfig: hasTomcastSelected
          ? {
              ...tomcastConfig,
              cropPlantingDate: tomcastConfig.cropPlantingDate || undefined,
              lastTomcastApplicationDate: tomcastConfig.lastTomcastApplicationDate || undefined,
              initialAccumulatedDSV: parsedInitialDsv,
            }
          : undefined,
        blitecastConfig: hasLateBlightSelected
          ? {
              vegetationStartDate: blitecastConfig.vegetationStartDate || undefined,
              confirmedLateBlightNearby: Boolean(blitecastConfig.confirmedLateBlightNearby),
            }
          : undefined,
        cultivationContext,
        bacterialSpotConfig: hasBacterialSpotSelected
          ? {
              threshold: bacterialSpotConfig.threshold,
              vegetationStartDate: bacterialSpotConfig.vegetationStartDate || undefined,
              lastConfirmedApplicationDate:
                bacterialSpotConfig.lastConfirmedApplicationDate || undefined,
            }
          : undefined,
        heuristicThresholds: hasHeuristicDiseaseSelected ? heuristicThresholds : undefined,
        fungicideJournal: scopedFungicideJournal,
        fungicideProtectionConfig,
      },
      {
        forecastDays: validDays,
        modelSettings: {
          leafWetnessMethod: lwdConfig.method,
          rhThreshold: lwdConfig.rhThreshold,
          dpdWetThreshold: lwdConfig.dpdWetThreshold,
          dpdDryThreshold: lwdConfig.dpdDryThreshold,
          tomcastStrategy: tomcastConfig.strategy,
          tomcastFirstThreshold: tomcastConfig.firstApplicationThreshold,
          tomcastSubsequentThreshold: tomcastConfig.subsequentApplicationThreshold,
          tomcastDayBoundary: tomcastConfig.dayBoundary,
          bacterialSpotThreshold: bacterialSpotConfig.threshold,
          confirmedLateBlightNearby: Boolean(blitecastConfig.confirmedLateBlightNearby),
        },
      }
    );
  };

    const handleSelectAllDiseases = () => setSelectedDiseases(ALL_DISEASES);
    const handleDeselectAllDiseases = () => setSelectedDiseases([]);

    const FormSection: React.FC<{ number: number, title: string, children: React.ReactNode, actions?: React.ReactNode }> = ({ number, title, children, actions }) => (
      <div className="space-y-4 border-t border-slate-200/80 pt-6 first:border-t-0 first:pt-0">
          <div className="flex flex-wrap justify-between items-center gap-2">
              <label className="flex items-center gap-3 text-lg font-bold text-slate-800">
                  <span className="flex items-center justify-center w-7 h-7 bg-emerald-600 text-white rounded-full text-sm font-bold flex-shrink-0">{number}</span>
                  {title}
              </label>
              {actions}
          </div>
          <div className="pl-10 space-y-4">
            {children}
          </div>
      </div>
    );

  return (
    <div className="bg-white/80 backdrop-blur-xl p-6 sm:p-8 rounded-2xl shadow-xl border border-white/30 space-y-6">
      {sharedContext && sharedContextLabel && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
          <div className="space-y-0.5">
            <p className="font-bold">{sharedContextLabel}</p>
            <p className="text-emerald-800">{t('sharedSettingsSaveNote')}</p>
          </div>
          {onBackToShared && (
            <button
              type="button"
              onClick={onBackToShared}
              className="font-bold text-emerald-700 hover:text-emerald-950 underline whitespace-nowrap"
            >
              {t('sharedBackToSharedWorkspace')}
            </button>
          )}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-8">
        <FormSection number={1} title={t('locationLabel')}>
          <CoordinateInputPanel
            latValue={latInput}
            lonValue={lonInput}
            onChange={handleCoordinatesChange}
            idPrefix="expert"
          />
        </FormSection>
        
        <FormSection number={2} title={t('periodLabel')}>
            <div className="flex space-x-2 rounded-full bg-slate-200/70 p-1">
                <button
                    type="button"
                    onClick={() => setMode('forecast')}
                    className={`w-full py-2 text-sm font-semibold rounded-full transition-all duration-300 ${mode === 'forecast' ? 'bg-emerald-600 text-white shadow-md' : 'text-slate-600 hover:bg-white/50'}`}
                >
                    {t('forecastButton')}
                </button>
                <button
                    type="button"
                    onClick={() => setMode('archive')}
                    className={`w-full py-2 text-sm font-semibold rounded-full transition-all duration-300 ${mode === 'archive' ? 'bg-emerald-600 text-white shadow-md' : 'text-slate-600 hover:bg-white/50'}`}
                >
                    {t('archiveButton')}
                </button>
            </div>
        
            {mode === 'forecast' ? (
                <div className="space-y-6">
                    <div>
                        <label className="block text-sm font-medium text-slate-700 text-center mb-2">{t('forecastDurationLabel')}</label>
                        <div className="flex justify-center space-x-2 rounded-full bg-slate-200/70 p-1">
                            {[5, 7, 10, 14].map(days => (
                                <button
                                    key={days}
                                    type="button"
                                    onClick={() => setForecastDays(days)}
                                    className={`w-full py-2 text-sm font-semibold rounded-full transition-all duration-300 ${forecastDays === days ? 'bg-emerald-600 text-white shadow-md' : 'text-slate-600 hover:bg-white/50'}`}
                                >
                                    {days}
                                </button>
                            ))}
                        </div>
                        <p className="text-center text-sm text-slate-600 mt-2">
                            {t('resultsPeriod', { 
                                start: format(parseISO(plantingDate), "dd.MM.yyyy"),
                                end: format(parseISO(harvestDate), "dd.MM.yyyy")
                            })}
                        </p>
                    </div>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div ref={plantingDateRef} className="relative">
                        <label htmlFor="plantingDate" className="block text-sm font-medium text-slate-700 mb-1">{t('periodStartLabel')}</label>
                        <div className="relative">
                            <input
                                type="text"
                                id="plantingDate"
                                readOnly
                                value={plantingDate ? format(parseISO(plantingDate), 'dd.MM.yyyy') : ''}
                                onClick={() => setActivePicker(activePicker === 'plantingDate' ? null : 'plantingDate')}
                                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition shadow-sm cursor-pointer"
                            />
                            <CalendarIcon className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
                        </div>
                         {activePicker === 'plantingDate' && (
                            <CalendarDatePicker
                                selectedDate={plantingDate}
                                onDateChange={(date) => {
                                    setPlantingDate(date);
                                    setActivePicker(null);
                                }}
                                maxDate={harvestDate}
                            />
                        )}
                    </div>
                    <div ref={harvestDateRef} className="relative">
                        <label htmlFor="harvestDate" className="block text-sm font-medium text-slate-700 mb-1">{t('periodEndLabel')}</label>
                        <div className="relative">
                            <input
                                type="text"
                                id="harvestDate"
                                readOnly
                                value={harvestDate ? format(parseISO(harvestDate), 'dd.MM.yyyy') : ''}
                                onClick={() => setActivePicker(activePicker === 'harvestDate' ? null : 'harvestDate')}
                                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition shadow-sm cursor-pointer"
                            />
                            <CalendarIcon className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
                        </div>
                        {activePicker === 'harvestDate' && (
                            <CalendarDatePicker
                                selectedDate={harvestDate}
                                onDateChange={(date) => {
                                    setHarvestDate(date);
                                    setActivePicker(null);
                                }}
                                minDate={plantingDate}
                            />
                        )}
                    </div>
                    {onOpenValidation && (
                      <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-emerald-50/80 border border-emerald-200 text-xs text-emerald-900">
                        <span>{t('valArchiveFullSeasonPrompt')}</span>
                        <button
                          type="button"
                          onClick={onOpenValidation}
                          className="font-bold text-emerald-700 hover:text-emerald-900 underline whitespace-nowrap"
                        >
                          {t('valArchiveFullSeasonLink')}
                        </button>
                      </div>
                    )}
                </div>
            )}

            {/* Fungicide Application Journal & Residual Protection Mode (available in both Forecast and Archive modes) */}
            <FungicideJournalPanel
              journal={scopedFungicideJournal}
              onChangeJournal={handleJournalChange}
              config={fungicideProtectionConfig}
              onChangeConfig={setFungicideProtectionConfig}
              selectedDiseases={selectedDiseases}
              allDiseases={ALL_DISEASES}
              diseaseKeyMap={diseaseKeyMap}
              defaultDate={plantingDate}
              migratedNotice={legacyMigratedNotice}
              cropProtectionSync={cropProtectionSync}
              potentialDuplicates={potentialDuplicates}
              onConfirmDuplicateMatch={onConfirmDuplicateMatch}
              onDismissDuplicate={onDismissDuplicate}
            />
        </FormSection>

        <FormSection number={3} title={t('diseaseSelectionLabel')}>
            <div className="relative" ref={diseaseDropdownRef}>
                <button
                    type="button"
                    onClick={() => setIsDiseaseDropdownOpen(prev => !prev)}
                    className="w-full flex items-center justify-between px-4 py-3 bg-white text-slate-700 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition shadow-sm text-left"
                    aria-haspopup="listbox"
                    aria-expanded={isDiseaseDropdownOpen}
                >
                    <span className="font-medium">
                        {t('diseasesSelected', { count: selectedDiseases.length })}
                    </span>
                    <ChevronDownIcon className={`w-5 h-5 text-slate-500 transition-transform duration-200 ${isDiseaseDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                {isDiseaseDropdownOpen && (
                    <div className="absolute top-full mt-2 w-full bg-white border border-slate-200 rounded-lg shadow-lg z-20">
                        <div className="flex justify-between p-2 border-b border-slate-200">
                            <button type="button" onClick={handleSelectAllDiseases} className="text-sm font-semibold text-emerald-600 hover:underline">{t('selectAll')}</button>
                            <button type="button" onClick={handleDeselectAllDiseases} className="text-sm font-semibold text-red-600 hover:underline">{t('deselectAll')}</button>
                        </div>
                        <div className="p-2 space-y-1 max-h-60 overflow-y-auto">
                            {ALL_DISEASES.map(disease => (
                                <label
                                    key={disease}
                                    className="flex items-center justify-between w-full px-3 py-2 text-sm text-slate-700 rounded-md hover:bg-slate-100 cursor-pointer transition-colors"
                                >
                                    <span className="flex items-center">
                                      <input
                                          type="checkbox"
                                          checked={selectedDiseases.includes(disease)}
                                          onChange={() => handleDiseaseToggle(disease)}
                                          className="h-4 w-4 text-emerald-600 focus:ring-emerald-500 border-slate-300 rounded"
                                      />
                                      <span className="ml-3 font-medium">{t(diseaseKeyMap[disease])}</span>
                                    </span>
                                    {isTomcastDisease(disease) && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                        TOMCAST
                                      </span>
                                    )}
                                </label>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {/* Cultivation Environment & Crop Context (Open Field vs Greenhouse, Crop Stage, Irrigation, Tissue Damage) */}
            <div className="mt-4 p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3.5">
              <div>
                <h4 className="text-sm font-bold text-slate-800">
                  {t('cultivationSettingsTitle')}
                </h4>
                <p className="text-xs text-slate-500">{t('cultivationSettingsSubtitle')}</p>
              </div>

              {/* Open Field vs Greenhouse */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('cultivationTypeLabel')}
                </label>
                <div className="flex rounded-lg bg-slate-200/70 p-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setCultivationContext((prev) => ({ ...prev, cultivationType: 'open_field' }))
                    }
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition ${
                      cultivationContext.cultivationType === 'open_field'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-700 hover:bg-white/60'
                    }`}
                  >
                    {t('cultivationOpenField')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCultivationContext((prev) => ({ ...prev, cultivationType: 'greenhouse' }))
                    }
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition ${
                      cultivationContext.cultivationType === 'greenhouse'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-700 hover:bg-white/60'
                    }`}
                  >
                    {t('cultivationGreenhouse')}
                  </button>
                </div>
                {cultivationContext.cultivationType === 'greenhouse' && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2 mt-2">
                    {t('cultivationGreenhouseWarning')}
                  </p>
                )}
              </div>

              {/* Crop Growth Stage */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('cropStageLabel')}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['vegetative', 'flowering', 'fruiting'] as CropGrowthStage[]).map((stage) => (
                    <button
                      key={stage}
                      type="button"
                      onClick={() =>
                        setCultivationContext((prev) => ({ ...prev, cropStage: stage }))
                      }
                      className={`py-1.5 px-2 text-xs font-semibold rounded-lg border transition ${
                        cultivationContext.cropStage === stage
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {t(`cropStage_${stage}`)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Risk Modifiers: Overhead Irrigation & Damaged Tissues */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex items-start gap-2 p-2 rounded-lg bg-white border border-slate-200 cursor-pointer text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={cultivationContext.overheadIrrigation}
                    onChange={(e) =>
                      setCultivationContext((prev) => ({
                        ...prev,
                        overheadIrrigation: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-4 w-4 text-emerald-600 focus:ring-emerald-500 border-slate-300 rounded"
                  />
                  <span>{t('cultivationOverheadIrrigationLabel')}</span>
                </label>
                <label className="flex items-start gap-2 p-2 rounded-lg bg-white border border-slate-200 cursor-pointer text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={cultivationContext.damagedTissuesPresent}
                    onChange={(e) =>
                      setCultivationContext((prev) => ({
                        ...prev,
                        damagedTissuesPresent: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-4 w-4 text-emerald-600 focus:ring-emerald-500 border-slate-300 rounded"
                  />
                  <span>{t('cultivationDamagedTissuesLabel')}</span>
                </label>
              </div>
            </div>

            {/* BLITECAST Settings Panel (shown when Phytophthora infestans is selected) */}
            {hasLateBlightSelected && (
              <div className="mt-4 p-4 bg-rose-50/50 rounded-xl border border-rose-200/80 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-rose-900">
                      {t('blitecastSettingsTitle')}
                    </h4>
                    <p className="text-xs text-slate-600">{t('blitecastSettingsSubtitle')}</p>
                  </div>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800">
                    18 SV / 10 Hyre
                  </span>
                </div>

                <div ref={blitecastVegStartRef} className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1">
                      <label
                        htmlFor="blitecastVegetationStartDate"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        {t('blitecastVegStartLabel')}
                      </label>
                      <div title={t('blitecastVegStartTooltip')}>
                        <InfoIcon className="w-3.5 h-3.5 text-slate-400 cursor-help" />
                      </div>
                    </div>
                    {blitecastConfig.vegetationStartDate && (
                      <button
                        type="button"
                        onClick={() =>
                          setBlitecastConfig((prev) => ({ ...prev, vegetationStartDate: '' }))
                        }
                        className="text-[11px] text-slate-500 hover:text-red-600 underline"
                      >
                        {t('tomcastClearDate')}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      id="blitecastVegetationStartDate"
                      readOnly
                      value={
                        blitecastConfig.vegetationStartDate
                          ? format(parseISO(blitecastConfig.vegetationStartDate), 'dd.MM.yyyy')
                          : ''
                      }
                      onClick={() =>
                        setActivePicker(
                          activePicker === 'blitecastVegetationStartDate'
                            ? null
                            : 'blitecastVegetationStartDate'
                        )
                      }
                      placeholder={t('selectDatePlaceholder')!}
                      className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500 focus:border-rose-500 cursor-pointer"
                    />
                    <CalendarIcon className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  </div>
                  {activePicker === 'blitecastVegetationStartDate' && (
                    <CalendarDatePicker
                      selectedDate={blitecastConfig.vegetationStartDate || ''}
                      onDateChange={(date) => {
                        setBlitecastConfig((prev) => ({ ...prev, vegetationStartDate: date }));
                        setActivePicker(null);
                      }}
                      maxDate={harvestDate}
                    />
                  )}
                  <p className="text-[11px] text-slate-500 mt-1">
                    {t('blitecastVegStartHelper')}
                  </p>
                </div>

                <label
                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition ${
                    blitecastConfig.confirmedLateBlightNearby
                      ? 'bg-red-50 border-red-400 text-red-900'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(blitecastConfig.confirmedLateBlightNearby)}
                    onChange={(e) =>
                      setBlitecastConfig((prev) => ({
                        ...prev,
                        confirmedLateBlightNearby: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-4 w-4 text-red-600 focus:ring-red-500 border-slate-300 rounded"
                  />
                  <div>
                    <span className="text-xs font-bold block">
                      {t('blitecastConfirmedNearbyLabel')}
                    </span>
                    <span className="text-[11px] opacity-85 block mt-0.5">
                      {t('blitecastConfirmedNearbyDesc')}
                    </span>
                  </div>
                </label>
              </div>
            )}

            {/* TOMCAST Settings Panel (shown when Alternaria, Septoria, or Colletotrichum is selected) */}
            {hasTomcastSelected && (
              <div className="mt-4 p-4 bg-emerald-50/50 rounded-xl border border-emerald-200/80 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-emerald-900">
                      {t('tomcastSettingsTitle')}
                    </h4>
                    <p className="text-xs text-slate-600">{t('tomcastSettingsSubtitle')}</p>
                  </div>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                    {tomcastConfig.firstApplicationThreshold}/{tomcastConfig.subsequentApplicationThreshold} DSV
                  </span>
                </div>

                {/* Dates: Crop Planting Date & Last Actual TOMCAST Treatment Date */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div ref={cropPlantingDateRef} className="relative">
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="cropPlantingDate"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        {t('tomcastCropPlantingDateLabel')}
                      </label>
                      {tomcastConfig.cropPlantingDate && (
                        <button
                          type="button"
                          onClick={() =>
                            setTomcastConfig((prev) => ({ ...prev, cropPlantingDate: '' }))
                          }
                          className="text-[11px] text-slate-500 hover:text-red-600 underline"
                        >
                          {t('tomcastClearDate')}
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        id="cropPlantingDate"
                        readOnly
                        value={
                          tomcastConfig.cropPlantingDate
                            ? format(parseISO(tomcastConfig.cropPlantingDate), 'dd.MM.yyyy')
                            : ''
                        }
                        onClick={() =>
                          setActivePicker(
                            activePicker === 'cropPlantingDate' ? null : 'cropPlantingDate'
                          )
                        }
                        placeholder={t('selectDatePlaceholder')!}
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 cursor-pointer"
                      />
                      <CalendarIcon className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    </div>
                    {activePicker === 'cropPlantingDate' && (
                      <CalendarDatePicker
                        selectedDate={tomcastConfig.cropPlantingDate || ''}
                        onDateChange={(date) => {
                          setTomcastConfig((prev) => ({ ...prev, cropPlantingDate: date }));
                          setActivePicker(null);
                        }}
                        maxDate={harvestDate}
                      />
                    )}
                  </div>

                  <div ref={lastTomcastAppDateRef} className="relative">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-1">
                        <label
                          htmlFor="lastTomcastApplicationDate"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          {t('tomcastLastActualAppLabel')}
                        </label>
                        <div title={t('tomcastLastActualAppTooltip')}>
                          <InfoIcon className="w-3.5 h-3.5 text-slate-400 cursor-help" />
                        </div>
                      </div>
                      {tomcastConfig.lastTomcastApplicationDate && (
                        <button
                          type="button"
                          onClick={() =>
                            setTomcastConfig((prev) => ({
                              ...prev,
                              lastTomcastApplicationDate: '',
                            }))
                          }
                          className="text-[11px] text-slate-500 hover:text-red-600 underline"
                        >
                          {t('tomcastClearDate')}
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        id="lastTomcastApplicationDate"
                        readOnly
                        value={
                          tomcastConfig.lastTomcastApplicationDate
                            ? format(
                                parseISO(tomcastConfig.lastTomcastApplicationDate),
                                'dd.MM.yyyy'
                              )
                            : ''
                        }
                        onClick={() =>
                          setActivePicker(
                            activePicker === 'lastTomcastApplicationDate'
                              ? null
                              : 'lastTomcastApplicationDate'
                          )
                        }
                        placeholder={t('selectDatePlaceholder')!}
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 cursor-pointer"
                      />
                      <CalendarIcon className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    </div>
                    {activePicker === 'lastTomcastApplicationDate' && (
                      <CalendarDatePicker
                        selectedDate={tomcastConfig.lastTomcastApplicationDate || ''}
                        onDateChange={(date) => {
                          setTomcastConfig((prev) => ({
                            ...prev,
                            lastTomcastApplicationDate: date,
                          }));
                          setActivePicker(null);
                        }}
                        maxDate={harvestDate}
                      />
                    )}
                  </div>
                </div>

                {/* Protection Strategy Selector */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t('tomcastStrategyLabel')}
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'intensive', label: t('tomcastStrategyIntensive'), tag: '35 / 15' },
                        { id: 'standard', label: t('tomcastStrategyStandard'), tag: '35 / 20' },
                        { id: 'less_intensive', label: t('tomcastStrategyLessIntensive'), tag: '35 / 25' },
                        { id: 'custom', label: t('tomcastStrategyCustom'), tag: 'Manual' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleTomcastStrategyChange(item.id)}
                        className={`p-2 rounded-lg border text-left transition ${
                          tomcastConfig.strategy === item.id
                            ? 'border-emerald-600 bg-white ring-1 ring-emerald-600 shadow-sm'
                            : 'border-slate-200 bg-white/70 hover:bg-white'
                        }`}
                      >
                        <p className="text-xs font-bold text-slate-800">{item.label}</p>
                        <p className="text-[11px] text-emerald-700 font-semibold">{item.tag}</p>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Custom Threshold Inputs */}
                {tomcastConfig.strategy === 'custom' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white p-3 rounded-lg border border-slate-200">
                    <div>
                      <label
                        htmlFor="tomcast-first-threshold"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        {t('tomcastFirstThresholdLabel')}
                      </label>
                      <input
                        id="tomcast-first-threshold"
                        type="number"
                        min={1}
                        max={200}
                        step={1}
                        value={tomcastConfig.firstApplicationThreshold}
                        onChange={(e) =>
                          setTomcastConfig((prev) => ({
                            ...prev,
                            firstApplicationThreshold:
                              e.target.value === '' ? Number.NaN : Number(e.target.value),
                          }))
                        }
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="tomcast-subsequent-threshold"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        {t('tomcastSubsequentThresholdLabel')}
                      </label>
                      <input
                        id="tomcast-subsequent-threshold"
                        type="number"
                        min={1}
                        max={200}
                        step={1}
                        value={tomcastConfig.subsequentApplicationThreshold}
                        onChange={(e) =>
                          setTomcastConfig((prev) => ({
                            ...prev,
                            subsequentApplicationThreshold:
                              e.target.value === '' ? Number.NaN : Number(e.target.value),
                          }))
                        }
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                )}

                {/* Initial Accumulated DSV & Daily Boundary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="tomcast-initial-dsv"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      {t('tomcastInitialDsvLabel')}
                    </label>
                    <input
                      id="tomcast-initial-dsv"
                      type="number"
                      min={0}
                      max={500}
                      step={1}
                      placeholder={t('tomcastInitialDsvPlaceholder')!}
                      value={initialDsvInput}
                      onChange={(e) => setInitialDsvInput(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('tomcastDayBoundaryLabel')}
                    </label>
                    <div className="flex rounded-lg bg-slate-200/70 p-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setTomcastConfig((prev) => ({ ...prev, dayBoundary: 'midnight' }))
                        }
                        className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition ${
                          tomcastConfig.dayBoundary === 'midnight'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-slate-700 hover:bg-white/60'
                        }`}
                      >
                        {t('tomcastBoundaryMidnight')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setTomcastConfig((prev) => ({ ...prev, dayBoundary: 'cornell_11am' }))
                        }
                        className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition ${
                          tomcastConfig.dayBoundary === 'cornell_11am'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-slate-700 hover:bg-white/60'
                        }`}
                      >
                        {t('tomcastBoundaryCornell')}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Bacterial Spot (Xanthomonas spp. — Marcuzzo 2009) Settings Panel */}
            {hasBacterialSpotSelected && (
              <div className="mt-4 p-4 bg-blue-50/50 rounded-xl border border-blue-200/80 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-blue-900">
                      {t('bspotSettingsTitle')}
                    </h4>
                    <p className="text-xs text-slate-600">{t('bspotSettingsSubtitle')}</p>
                  </div>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300">
                    {t('scientificTierValidated')} • {bacterialSpotConfig.threshold.toFixed(2)} SE
                  </span>
                </div>

                {/* Accumulation Threshold Selector */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t('bspotThresholdLabel')}
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {BACTERIAL_SPOT_THRESHOLD_PRESETS.map((preset) => {
                      const presetKey = `bspotThresholdPreset_${String(preset).replace('.', '_')}`;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            setBacterialSpotConfig((prev) => ({ ...prev, threshold: preset }))
                          }
                          className={`p-2 rounded-lg border text-left transition ${
                            bacterialSpotConfig.threshold === preset
                              ? 'border-blue-600 bg-white ring-1 ring-blue-600 shadow-sm'
                              : 'border-slate-200 bg-white/70 hover:bg-white'
                          }`}
                        >
                          <p className="text-xs font-bold text-slate-900">{preset.toFixed(2)} SE</p>
                          <p className="text-[11px] text-slate-600">{t(presetKey)}</p>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5">{t('bspotThresholdHelper')}</p>
                </div>

                {/* Dates: Vegetation Start & Last Confirmed Protective Application */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div ref={bspotVegStartRef} className="relative">
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="bspotVegetationStartDate"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        {t('bspotVegStartLabel')}
                      </label>
                      {bacterialSpotConfig.vegetationStartDate && (
                        <button
                          type="button"
                          onClick={() =>
                            setBacterialSpotConfig((prev) => ({
                              ...prev,
                              vegetationStartDate: '',
                            }))
                          }
                          className="text-[11px] text-slate-500 hover:text-red-600 underline"
                        >
                          {t('tomcastClearDate')}
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        id="bspotVegetationStartDate"
                        readOnly
                        value={
                          bacterialSpotConfig.vegetationStartDate
                            ? format(parseISO(bacterialSpotConfig.vegetationStartDate), 'dd.MM.yyyy')
                            : ''
                        }
                        onClick={() =>
                          setActivePicker(
                            activePicker === 'bspotVegetationStartDate'
                              ? null
                              : 'bspotVegetationStartDate'
                          )
                        }
                        placeholder={t('selectDatePlaceholder')!}
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 cursor-pointer"
                      />
                      <CalendarIcon className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    </div>
                    {activePicker === 'bspotVegetationStartDate' && (
                      <CalendarDatePicker
                        selectedDate={bacterialSpotConfig.vegetationStartDate || ''}
                        onDateChange={(date) => {
                          setBacterialSpotConfig((prev) => ({
                            ...prev,
                            vegetationStartDate: date,
                          }));
                          setActivePicker(null);
                        }}
                        maxDate={harvestDate}
                      />
                    )}
                  </div>

                  <div ref={bspotLastAppRef} className="relative">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-1">
                        <label
                          htmlFor="bspotLastConfirmedApplicationDate"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          {t('bspotLastAppLabel')}
                        </label>
                        <div title={t('bspotLastAppTooltip')}>
                          <InfoIcon className="w-3.5 h-3.5 text-slate-400 cursor-help" />
                        </div>
                      </div>
                      {bacterialSpotConfig.lastConfirmedApplicationDate && (
                        <button
                          type="button"
                          onClick={() =>
                            setBacterialSpotConfig((prev) => ({
                              ...prev,
                              lastConfirmedApplicationDate: '',
                            }))
                          }
                          className="text-[11px] text-slate-500 hover:text-red-600 underline"
                        >
                          {t('tomcastClearDate')}
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        id="bspotLastConfirmedApplicationDate"
                        readOnly
                        value={
                          bacterialSpotConfig.lastConfirmedApplicationDate
                            ? format(
                                parseISO(bacterialSpotConfig.lastConfirmedApplicationDate),
                                'dd.MM.yyyy'
                              )
                            : ''
                        }
                        onClick={() =>
                          setActivePicker(
                            activePicker === 'bspotLastConfirmedApplicationDate'
                              ? null
                              : 'bspotLastConfirmedApplicationDate'
                          )
                        }
                        placeholder={t('selectDatePlaceholder')!}
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 cursor-pointer"
                      />
                      <CalendarIcon className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    </div>
                    {activePicker === 'bspotLastConfirmedApplicationDate' && (
                      <CalendarDatePicker
                        selectedDate={bacterialSpotConfig.lastConfirmedApplicationDate || ''}
                        onDateChange={(date) => {
                          setBacterialSpotConfig((prev) => ({
                            ...prev,
                            lastConfirmedApplicationDate: date,
                          }));
                          setActivePicker(null);
                        }}
                        maxDate={harvestDate}
                      />
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Collapsible Heuristic Model Alert Thresholds */}
            {hasHeuristicDiseaseSelected && (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setIsHeuristicConfigOpen((prev) => !prev)}
                  className="w-full flex items-center justify-between px-4 py-2.5 text-left hover:bg-slate-100/80 transition"
                  aria-expanded={isHeuristicConfigOpen}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      {t('heuristicSettingsToggle')}
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                      {t('scientificTierHeuristic')}
                    </span>
                  </div>
                  <ChevronDownIcon
                    className={`w-4 h-4 text-slate-500 transition-transform ${
                      isHeuristicConfigOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isHeuristicConfigOpen && (
                  <div className="p-4 border-t border-slate-200 space-y-3 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 flex-1">
                        {t('heuristicSettingsDisclaimer')}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setHeuristicThresholds({
                            bacterialSpeck48hHours: DEFAULT_BACTERIAL_SPECK_THRESHOLD_48H,
                            botrytis48hHours: DEFAULT_BOTRYTIS_THRESHOLD_48H,
                            leafMold48hHours: DEFAULT_LEAF_MOLD_THRESHOLD_48H,
                            powderyMildew48hHours: DEFAULT_POWDERY_MILDEW_THRESHOLD_48H,
                          })
                        }
                        className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 underline"
                      >
                        {t('heuristicResetDefaults')}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label
                          htmlFor="heur-speck-48h"
                          className="block font-semibold text-slate-700 mb-1"
                        >
                          {t('heuristicSpeckThresholdLabel')}
                        </label>
                        <input
                          id="heur-speck-48h"
                          type="number"
                          min={2}
                          max={48}
                          value={heuristicThresholds.bacterialSpeck48hHours ?? DEFAULT_BACTERIAL_SPECK_THRESHOLD_48H}
                          onChange={(e) =>
                            setHeuristicThresholds((prev) => ({
                              ...prev,
                              bacterialSpeck48hHours: Math.max(2, Math.min(48, Number(e.target.value) || DEFAULT_BACTERIAL_SPECK_THRESHOLD_48H)),
                            }))
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="heur-botrytis-48h"
                          className="block font-semibold text-slate-700 mb-1"
                        >
                          {t('heuristicBotrytisThresholdLabel')}
                        </label>
                        <input
                          id="heur-botrytis-48h"
                          type="number"
                          min={2}
                          max={48}
                          value={heuristicThresholds.botrytis48hHours ?? DEFAULT_BOTRYTIS_THRESHOLD_48H}
                          onChange={(e) =>
                            setHeuristicThresholds((prev) => ({
                              ...prev,
                              botrytis48hHours: Math.max(2, Math.min(48, Number(e.target.value) || DEFAULT_BOTRYTIS_THRESHOLD_48H)),
                            }))
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="heur-leafmold-48h"
                          className="block font-semibold text-slate-700 mb-1"
                        >
                          {t('heuristicLeafMoldThresholdLabel')}
                        </label>
                        <input
                          id="heur-leafmold-48h"
                          type="number"
                          min={2}
                          max={48}
                          value={heuristicThresholds.leafMold48hHours ?? DEFAULT_LEAF_MOLD_THRESHOLD_48H}
                          onChange={(e) =>
                            setHeuristicThresholds((prev) => ({
                              ...prev,
                              leafMold48hHours: Math.max(2, Math.min(48, Number(e.target.value) || DEFAULT_LEAF_MOLD_THRESHOLD_48H)),
                            }))
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="heur-pmildew-48h"
                          className="block font-semibold text-slate-700 mb-1"
                        >
                          {t('heuristicPowderyMildewThresholdLabel')}
                        </label>
                        <input
                          id="heur-pmildew-48h"
                          type="number"
                          min={2}
                          max={48}
                          value={heuristicThresholds.powderyMildew48hHours ?? DEFAULT_POWDERY_MILDEW_THRESHOLD_48H}
                          onChange={(e) =>
                            setHeuristicThresholds((prev) => ({
                              ...prev,
                              powderyMildew48hHours: Math.max(2, Math.min(48, Number(e.target.value) || DEFAULT_POWDERY_MILDEW_THRESHOLD_48H)),
                            }))
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
        </FormSection>

        {/* Advanced Settings: Leaf Wetness Duration (LWD) Model */}
        <div className="border-t border-slate-200/80 pt-5">
          <button
            type="button"
            onClick={() => setIsAdvancedOpen((prev) => !prev)}
            className="w-full flex items-center justify-between text-left px-3 py-2 rounded-lg bg-slate-100/80 hover:bg-slate-200/70 transition-colors"
            aria-expanded={isAdvancedOpen}
          >
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-700">
                {t('lwdAdvancedSettingsTitle')}
              </span>
              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                {lwdConfig.method === 'dpd_rain' ? 'DPD + Rain' : `RH${lwdConfig.rhThreshold}`}
              </span>
            </div>
            <ChevronDownIcon
              className={`w-4 h-4 text-slate-500 transition-transform duration-200 ${
                isAdvancedOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {isAdvancedOpen && (
            <div className="mt-4 p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-800">{t('lwdModelSectionTitle')}</h4>
                <button
                  type="button"
                  onClick={handleResetLwdDefaults}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 underline"
                >
                  {t('lwdResetDefaults')}
                </button>
              </div>

              {/* Method Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setLwdConfig((prev) => ({ ...prev, method: 'rh90' }))}
                  className={`p-3 rounded-lg border text-left transition ${
                    lwdConfig.method === 'rh90'
                      ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-800">{t('lwdMethodRh90Title')}</span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                      {t('lwdDefaultBadge')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{t('lwdMethodRh90Desc')}</p>
                </button>

                <button
                  type="button"
                  onClick={() => setLwdConfig((prev) => ({ ...prev, method: 'dpd_rain' }))}
                  className={`p-3 rounded-lg border text-left transition ${
                    lwdConfig.method === 'dpd_rain'
                      ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-800">{t('lwdMethodDpdRainTitle')}</span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      {t('lwdExperimentalBadge')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{t('lwdMethodDpdRainDesc')}</p>
                </button>
              </div>

              {/* Calibration Controls */}
              {lwdConfig.method === 'rh90' ? (
                <div className="bg-white p-3 rounded-lg border border-slate-200">
                  <label
                    htmlFor="lwd-rh-threshold"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('lwdRhThresholdLabel')}
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      id="lwd-rh-threshold"
                      type="number"
                      min={50}
                      max={100}
                      step={1}
                      value={lwdConfig.rhThreshold}
                      onChange={(e) =>
                        setLwdConfig((prev) => ({
                          ...prev,
                          rhThreshold: e.target.value === '' ? Number.NaN : Number(e.target.value),
                        }))
                      }
                      className="w-24 px-3 py-1.5 text-sm border border-slate-300 rounded-md focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                    />
                    <span className="text-xs text-slate-500">% (50–100%)</span>
                  </div>
                  {isRhThresholdInvalid && (
                    <p className="text-xs text-red-600 font-medium mt-1">
                      {t('errorInvalidRhThreshold')}
                    </p>
                  )}
                </div>
              ) : (
                <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-3">
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2">
                    {t('lwdExperimentalNote')}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="lwd-dpd-wet"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        {t('lwdDpdWetThresholdLabel')}
                      </label>
                      <input
                        id="lwd-dpd-wet"
                        type="number"
                        min={0}
                        max={10}
                        step={0.1}
                        value={lwdConfig.dpdWetThreshold}
                        onChange={(e) =>
                          setLwdConfig((prev) => ({
                            ...prev,
                            dpdWetThreshold:
                              e.target.value === '' ? Number.NaN : Number(e.target.value),
                          }))
                        }
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="lwd-dpd-dry"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        {t('lwdDpdDryThresholdLabel')}
                      </label>
                      <input
                        id="lwd-dpd-dry"
                        type="number"
                        min={0.1}
                        max={15}
                        step={0.1}
                        value={lwdConfig.dpdDryThreshold}
                        onChange={(e) =>
                          setLwdConfig((prev) => ({
                            ...prev,
                            dpdDryThreshold:
                              e.target.value === '' ? Number.NaN : Number(e.target.value),
                          }))
                        }
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                      />
                    </div>
                  </div>
                  {isDpdRangeInvalid && (
                    <p className="text-xs text-red-600 font-medium">
                      {t('errorInvalidDpdThresholds')}
                    </p>
                  )}
                  <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={Boolean(lwdConfig.allowExplicitDpdFallbackToRh90)}
                      onChange={(e) =>
                        setLwdConfig((prev) => ({
                          ...prev,
                          allowExplicitDpdFallbackToRh90: e.target.checked,
                        }))
                      }
                      className="mt-0.5 h-4 w-4 text-emerald-600 focus:ring-emerald-500 border-slate-300 rounded"
                    />
                    <span>{t('lwdExplicitFallbackLabel')}</span>
                  </label>
                </div>
              )}

              {/* Method C architectural readiness note */}
              <p className="text-[11px] text-slate-500">
                {t('lwdMethodSensorDesc')}
              </p>
            </div>
          )}
        </div>

        {error && <p className="text-red-600 text-sm font-semibold text-center">{error}</p>}
        <button
          type="submit"
          disabled={isLoading}
          className="w-full flex items-center justify-center gap-3 bg-gradient-to-r from-emerald-500 to-green-600 text-white font-bold text-lg py-3 px-4 rounded-lg hover:shadow-xl focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 disabled:bg-slate-400 disabled:from-slate-400 disabled:to-slate-500 disabled:cursor-not-allowed transition-all duration-300 transform hover:-translate-y-1"
        >
          <SparklesIcon className="w-6 h-6"/>
          {isLoading ? t('submitLoading') : (mode === 'forecast' ? t('submitForecast') : t('submitArchive'))}
        </button>
      </form>
    </div>
  );
};