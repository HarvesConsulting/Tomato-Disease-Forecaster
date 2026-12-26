import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { format, subDays } from 'date-fns';
import type { CropGrowthStage, ExtendedDiseaseKey, StandardTreatmentAnswer } from '../types';
import {
  ALL_EXTENDED_DISEASES,
  getRecommendedDiseasesForCultivation,
  type StandardWizardData,
} from '../services/savedFieldsStore';
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CrosshairIcon,
} from './Icons';

declare const L: any;

export const FRIENDLY_DISEASE_KEY_MAP: Record<ExtendedDiseaseKey, string> = {
  'Phytophthora infestans': 'friendlyDiseaseLateBlight',
  'Botrytis cinerea': 'friendlyDiseaseGrayMold',
  'Alternaria solani': 'friendlyDiseaseAlternaria',
  'Septoria lycopersici': 'friendlyDiseaseSeptoria',
  'Colletotrichum spp.': 'friendlyDiseaseAnthracnose',
  'Xanthomonas campestris': 'friendlyDiseaseBacteriosis',
  'Pseudomonas syringae pv. tomato': 'friendlyDiseaseBacterialSpeck',
  'Passalora fulva': 'friendlyDiseaseLeafMold',
  'Leveillula taurica': 'friendlyDiseasePowderyMildew',
};

interface StandardWizardProps {
  initialData: StandardWizardData;
  isEditingProfile?: boolean;
  hasSavedFields?: boolean;
  journalCount: number;
  isLoading: boolean;
  onSubmit: (data: StandardWizardData, saveProfile: boolean) => void;
  onOpenDetailedJournal: () => void;
  onBackToFields?: () => void;
}

export const StandardWizard: React.FC<StandardWizardProps> = ({
  initialData,
  isEditingProfile = false,
  hasSavedFields = false,
  journalCount,
  isLoading,
  onSubmit,
  onOpenDetailedJournal,
  onBackToFields,
}) => {
  const { t } = useTranslation();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [data, setData] = useState<StandardWizardData>(initialData);
  const [saveProfile, setSaveProfile] = useState<boolean>(true);
  const [isExtraCropOpen, setIsExtraCropOpen] = useState<boolean>(
    Boolean(
      initialData.hybrid ||
        initialData.overheadIrrigation ||
        initialData.damagedTissuesPresent ||
        initialData.cropStage !== 'vegetative'
    )
  );
  const [isDiseaseCustomizerOpen, setIsDiseaseCustomizerOpen] = useState<boolean>(false);
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [stepError, setStepError] = useState<string>('');

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);

  // Keep synced when switching which field is being edited
  useEffect(() => {
    setData(initialData);
    setStep(1);
    setStepError('');
  }, [initialData]);

  // Initialize Leaflet map whenever Step 1 is active
  useEffect(() => {
    if (step !== 1) return;
    const container = mapContainerRef.current;
    if (!container || typeof L === 'undefined') return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
      markerRef.current = null;
    }

    const map = L.map(container, {
      center: [data.lat, data.lon],
      zoom: 10,
      attributionControl: false,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);
    L.control.attribution({ position: 'bottomleft' }).addTo(map);

    const marker = L.marker([data.lat, data.lon], { draggable: true }).addTo(map);
    markerRef.current = marker;

    const timer = setTimeout(() => {
      if (mapRef.current) mapRef.current.invalidateSize();
    }, 120);

    const handleCoordsChange = (e: any) => {
      const latlng = e.latlng || e.target.getLatLng();
      const newLat = Number(latlng.lat.toFixed(6));
      const newLon = Number(latlng.lng.toFixed(6));
      if (e.latlng && markerRef.current) {
        markerRef.current.setLatLng(latlng);
      }
      try {
        localStorage.setItem('savedLat', String(newLat));
        localStorage.setItem('savedLon', String(newLon));
      } catch {
        // ignore storage quota
      }
      setData((prev) => ({ ...prev, lat: newLat, lon: newLon }));
    };

    map.on('click', handleCoordsChange);
    marker.on('dragend', handleCoordsChange);

    return () => {
      clearTimeout(timer);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }
    };
  }, [step]);

  // Keep map pin synced if coordinates change via geolocation button
  const updateMapView = (lat: number, lon: number) => {
    if (mapRef.current) {
      mapRef.current.setView([lat, lon], 13);
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lon]);
      }
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setStepError(t('geolocationError'));
      return;
    }
    setIsLocating(true);
    setStepError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const newLat = Number(pos.coords.latitude.toFixed(6));
        const newLon = Number(pos.coords.longitude.toFixed(6));
        try {
          localStorage.setItem('savedLat', String(newLat));
          localStorage.setItem('savedLon', String(newLon));
        } catch {
          // ignore
        }
        setData((prev) => ({ ...prev, lat: newLat, lon: newLon }));
        updateMapView(newLat, newLon);
      },
      () => {
        setIsLocating(false);
        setStepError(t('geolocationError'));
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  const handleCultivationChange = (cultivationType: 'open_field' | 'greenhouse') => {
    setData((prev) => ({
      ...prev,
      cultivationType,
      selectedDiseases: prev.customDiseasesSelected
        ? prev.selectedDiseases
        : getRecommendedDiseasesForCultivation(cultivationType),
    }));
  };

  const handleToggleDisease = (disease: ExtendedDiseaseKey) => {
    setData((prev) => {
      const exists = prev.selectedDiseases.includes(disease);
      const next = exists
        ? prev.selectedDiseases.filter((d) => d !== disease)
        : [...prev.selectedDiseases, disease];
      return {
        ...prev,
        selectedDiseases: next,
        customDiseasesSelected: true,
      };
    });
  };

  const handleResetAutoDiseases = () => {
    setData((prev) => ({
      ...prev,
      selectedDiseases: getRecommendedDiseasesForCultivation(prev.cultivationType),
      customDiseasesSelected: false,
    }));
  };

  const handleToggleQuickTarget = (disease: ExtendedDiseaseKey) => {
    setData((prev) => {
      const current = prev.quickTreatment.targetDiseases ?? [];
      const next = current.includes(disease)
        ? current.filter((d) => d !== disease)
        : [...current, disease];
      return {
        ...prev,
        quickTreatment: { ...prev.quickTreatment, targetDiseases: next },
      };
    });
  };

  const goToNext = () => {
    setStepError('');
    if (step === 1) {
      if (
        !Number.isFinite(data.lat) ||
        !Number.isFinite(data.lon) ||
        data.lat < -90 ||
        data.lat > 90 ||
        data.lon < -180 ||
        data.lon > 180
      ) {
        setStepError(t('errorInvalidCoordinates'));
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      setStep(3);
      return;
    }
    if (step === 3) {
      setStep(4);
    }
  };

  const handleGenerateClick = (e: React.FormEvent) => {
    e.preventDefault();
    setStepError('');
    if (data.selectedDiseases.length === 0) {
      setStepError(t('errorSelectDisease'));
      return;
    }
    onSubmit(data, saveProfile);
  };

  const stepsMeta = [
    { num: 1 as const, label: t('wizardStep1Short') },
    { num: 2 as const, label: t('wizardStep2Short') },
    { num: 3 as const, label: t('wizardStep3Short') },
    { num: 4 as const, label: t('wizardStep4Short') },
  ];

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  return (
    <div className="max-w-2xl mx-auto">
      {/* Top context bar when returning to saved fields */}
      {(hasSavedFields || isEditingProfile) && onBackToFields && (
        <div className="mb-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackToFields}
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-emerald-800 transition-colors py-1.5"
          >
            <ArrowLeftIcon className="w-4 h-4" />
            <span>{t('wizardBackToFields')}</span>
          </button>
          {isEditingProfile && data.fieldName && (
            <span className="text-xs font-medium text-slate-500 truncate max-w-[200px]">
              {t('wizardEditingField', { name: data.fieldName })}
            </span>
          )}
        </div>
      )}

      {/* Main Single-Elevation Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        {/* 4-Step Progress Indicator */}
        <div className="px-5 sm:px-8 pt-6 pb-5 border-b border-slate-100 bg-slate-50/60">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-emerald-700 tabular-nums">
              {t('wizardStepIndicator', { current: step, total: 4 })}
            </span>
            <span className="text-xs text-slate-500">
              {stepsMeta[step - 1].label}
            </span>
          </div>
          <nav aria-label="Wizard progress" className="grid grid-cols-4 gap-2">
            {stepsMeta.map((item) => {
              const isActive = step === item.num;
              const isCompleted = step > item.num;
              return (
                <button
                  key={item.num}
                  type="button"
                  onClick={() => {
                    setStepError('');
                    setStep(item.num);
                  }}
                  className="group text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-md"
                >
                  <div
                    className={`h-1.5 rounded-full transition-colors duration-200 ${
                      isActive
                        ? 'bg-emerald-600'
                        : isCompleted
                        ? 'bg-emerald-400'
                        : 'bg-slate-200 group-hover:bg-slate-300'
                    }`}
                  />
                  <div className="mt-2 flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-bold shrink-0 tabular-nums ${
                        isActive
                          ? 'bg-emerald-600 text-white'
                          : isCompleted
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200/80 text-slate-500'
                      }`}
                    >
                      {isCompleted ? <CheckIcon className="w-3 h-3" /> : item.num}
                    </span>
                    <span
                      className={`text-xs font-semibold truncate ${
                        isActive
                          ? 'text-slate-900'
                          : isCompleted
                          ? 'text-emerald-800'
                          : 'text-slate-500'
                      }`}
                    >
                      {item.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Step Body */}
        <form onSubmit={handleGenerateClick} className="p-5 sm:p-8 space-y-6">
          {/* ================= STEP 1: FIELD ================= */}
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  {t('wizardStep1Title')}
                </h2>
                <p className="mt-1 text-sm text-slate-600">{t('wizardStep1Subtitle')}</p>
              </div>

              {/* Map & Geolocation */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-slate-500">{t('wizardMapHint')}</span>
                  <button
                    type="button"
                    onClick={handleUseMyLocation}
                    disabled={isLocating}
                    className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                  >
                    <CrosshairIcon className="w-4 h-4 shrink-0" />
                    <span>{isLocating ? t('wizardGeoLocating') : t('wizardGeoBtn')}</span>
                  </button>
                </div>

                <div
                  ref={mapContainerRef}
                  className="h-60 sm:h-72 w-full rounded-xl border border-slate-200 bg-slate-100 z-0 overflow-hidden"
                />

                <p className="text-xs text-slate-500 text-center font-mono tabular-nums">
                  {t('mapCoordinates', {
                    lat: data.lat.toFixed(4),
                    lon: data.lon.toFixed(4),
                  })}
                </p>
              </div>

              {/* Cultivation Type */}
              <div className="space-y-2.5">
                <label className="block text-sm font-semibold text-slate-800">
                  {t('wizardCultivationQuestion')}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleCultivationChange('open_field')}
                    className={`p-4 rounded-xl border text-left transition-all min-h-[76px] ${
                      data.cultivationType === 'open_field'
                        ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 text-sm sm:text-base">
                        {t('wizardOpenFieldTitle')}
                      </span>
                      <span
                        className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                          data.cultivationType === 'open_field'
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-300'
                        }`}
                      >
                        {data.cultivationType === 'open_field' && <CheckIcon className="w-3 h-3" />}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{t('wizardOpenFieldDesc')}</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCultivationChange('greenhouse')}
                    className={`p-4 rounded-xl border text-left transition-all min-h-[76px] ${
                      data.cultivationType === 'greenhouse'
                        ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 text-sm sm:text-base">
                        {t('wizardGreenhouseTitle')}
                      </span>
                      <span
                        className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                          data.cultivationType === 'greenhouse'
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-300'
                        }`}
                      >
                        {data.cultivationType === 'greenhouse' && <CheckIcon className="w-3 h-3" />}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{t('wizardGreenhouseDesc')}</p>
                  </button>
                </div>

                {data.cultivationType === 'greenhouse' && (
                  <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                    {t('wizardGreenhouseShortNote')}
                  </p>
                )}
              </div>

              {/* Optional Field Name */}
              <div>
                <label
                  htmlFor="wizard-field-name"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  {t('savedFieldNameLabel')}
                </label>
                <input
                  id="wizard-field-name"
                  type="text"
                  value={data.fieldName}
                  onChange={(e) => setData((prev) => ({ ...prev, fieldName: e.target.value }))}
                  placeholder={t('savedFieldNamePlaceholder')!}
                  className="w-full px-4 py-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                />
              </div>
            </div>
          )}

          {/* ================= STEP 2: CROP ================= */}
          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  {t('wizardStep2Title')}
                </h2>
                <p className="mt-1 text-sm text-slate-600">{t('wizardStep2Subtitle')}</p>
              </div>

              {/* Transplanting Date */}
              <div className="space-y-3">
                <label
                  htmlFor="wizard-crop-planting-date"
                  className="block text-sm font-semibold text-slate-800"
                >
                  {t('wizardTransplantingDateLabel')}
                </label>
                <input
                  id="wizard-crop-planting-date"
                  type="date"
                  max={todayStr}
                  value={data.cropPlantingDate}
                  onChange={(e) =>
                    setData((prev) => ({ ...prev, cropPlantingDate: e.target.value }))
                  }
                  className="w-full px-4 py-3 text-base bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 tabular-nums"
                />

                {/* Quick date helpers */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setData((prev) => ({ ...prev, cropPlantingDate: todayStr }))}
                    className="px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors"
                  >
                    {t('wizardQuickDateToday')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setData((prev) => ({
                        ...prev,
                        cropPlantingDate: format(subDays(new Date(), 14), 'yyyy-MM-dd'),
                      }))
                    }
                    className="px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors"
                  >
                    {t('wizardQuickDate2Weeks')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setData((prev) => ({
                        ...prev,
                        cropPlantingDate: format(subDays(new Date(), 30), 'yyyy-MM-dd'),
                      }))
                    }
                    className="px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors"
                  >
                    {t('wizardQuickDate1Month')}
                  </button>
                  {data.cropPlantingDate && (
                    <button
                      type="button"
                      onClick={() => setData((prev) => ({ ...prev, cropPlantingDate: '' }))}
                      className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-slate-500 hover:text-red-600 transition-colors"
                    >
                      {t('wizardClearDate')}
                    </button>
                  )}
                </div>
              </div>

              {/* Optional Additional Crop Details */}
              <div className="border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setIsExtraCropOpen((prev) => !prev)}
                  className="w-full flex items-center justify-between py-2 text-sm font-semibold text-slate-700 hover:text-emerald-800 transition-colors"
                  aria-expanded={isExtraCropOpen}
                >
                  <span>{t('wizardExtraDetailsToggle')}</span>
                  <ChevronDownIcon
                    className={`w-5 h-5 text-slate-400 transition-transform ${
                      isExtraCropOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isExtraCropOpen && (
                  <div className="mt-4 space-y-5">
                    <div>
                      <label
                        htmlFor="wizard-hybrid"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        {t('wizardHybridLabel')}
                      </label>
                      <input
                        id="wizard-hybrid"
                        type="text"
                        value={data.hybrid}
                        onChange={(e) => setData((prev) => ({ ...prev, hybrid: e.target.value }))}
                        placeholder={t('wizardHybridPlaceholder')!}
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-2">
                        {t('wizardGrowthStageQuestion')}
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(['vegetative', 'flowering', 'fruiting'] as CropGrowthStage[]).map(
                          (stage) => (
                            <button
                              key={stage}
                              type="button"
                              onClick={() => setData((prev) => ({ ...prev, cropStage: stage }))}
                              className={`py-2.5 px-2 min-h-[44px] text-xs sm:text-sm font-semibold rounded-xl border transition-colors ${
                                data.cropStage === stage
                                  ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {t(`cropStage_${stage}`)}
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <span className="block text-xs font-semibold text-slate-700">
                        {t('wizardExtraConditionsLabel')}
                      </span>
                      <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={data.overheadIrrigation}
                          onChange={(e) =>
                            setData((prev) => ({
                              ...prev,
                              overheadIrrigation: e.target.checked,
                            }))
                          }
                          className="mt-0.5 h-4 w-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500"
                        />
                        <span className="text-sm text-slate-700">
                          {t('wizardOverheadIrrigationSimple')}
                        </span>
                      </label>
                      <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={data.damagedTissuesPresent}
                          onChange={(e) =>
                            setData((prev) => ({
                              ...prev,
                              damagedTissuesPresent: e.target.checked,
                            }))
                          }
                          className="mt-0.5 h-4 w-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500"
                        />
                        <span className="text-sm text-slate-700">
                          {t('wizardDamagedTissuesSimple')}
                        </span>
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= STEP 3: PLANT PROTECTION ================= */}
          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  {t('wizardStep3Title')}
                </h2>
                <p className="mt-1 text-sm text-slate-600">{t('wizardStep3Subtitle')}</p>
              </div>

              <div className="space-y-3">
                {(
                  [
                    {
                      value: 'none' as StandardTreatmentAnswer,
                      title: t('wizardTreatOptNoneTitle'),
                      desc: t('wizardTreatOptNoneDesc'),
                    },
                    {
                      value: 'treated' as StandardTreatmentAnswer,
                      title: t('wizardTreatOptYesTitle'),
                      desc: t('wizardTreatOptYesDesc'),
                    },
                    {
                      value: 'unknown' as StandardTreatmentAnswer,
                      title: t('wizardTreatOptUnknownTitle'),
                      desc: t('wizardTreatOptUnknownDesc'),
                    },
                  ] as const
                ).map((option) => {
                  const selected = data.treatmentAnswer === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() =>
                        setData((prev) => ({
                          ...prev,
                          treatmentAnswer: option.value,
                          quickTreatment:
                            option.value === 'treated' && !prev.quickTreatment.date
                              ? {
                                  ...prev.quickTreatment,
                                  date: format(subDays(new Date(), 5), 'yyyy-MM-dd'),
                                }
                              : prev.quickTreatment,
                        }))
                      }
                      className={`w-full p-4 rounded-xl border text-left transition-all min-h-[68px] ${
                        selected
                          ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-bold text-slate-900 text-sm sm:text-base">
                          {option.title}
                        </span>
                        <span
                          className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                            selected
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-300'
                          }`}
                        >
                          {selected && <CheckIcon className="w-3 h-3" />}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{option.desc}</p>
                    </button>
                  );
                })}
              </div>

              {/* Follow-up inputs when user sprayed */}
              {data.treatmentAnswer === 'treated' && (
                <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="wizard-treat-date"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        {t('wizardTreatDateLabel')}
                      </label>
                      <input
                        id="wizard-treat-date"
                        type="date"
                        max={todayStr}
                        value={data.quickTreatment.date}
                        onChange={(e) =>
                          setData((prev) => ({
                            ...prev,
                            quickTreatment: { ...prev.quickTreatment, date: e.target.value },
                          }))
                        }
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="wizard-treat-product"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        {t('wizardTreatProductLabel')}
                      </label>
                      <input
                        id="wizard-treat-product"
                        type="text"
                        value={data.quickTreatment.productName}
                        onChange={(e) =>
                          setData((prev) => ({
                            ...prev,
                            quickTreatment: {
                              ...prev.quickTreatment,
                              productName: e.target.value,
                            },
                          }))
                        }
                        placeholder={t('wizardTreatProductPlaceholder')!}
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  {/* Optional target diseases selection (never fabricated if left blank) */}
                  <div>
                    <span className="block text-xs font-semibold text-slate-700 mb-2">
                      {t('wizardTreatTargetsOptional')}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {data.selectedDiseases.map((disease) => {
                        const checked = (data.quickTreatment.targetDiseases ?? []).includes(
                          disease
                        );
                        return (
                          <label
                            key={disease}
                            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 cursor-pointer text-xs text-slate-700"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleQuickTarget(disease)}
                              className="h-3.5 w-3.5 text-emerald-600 rounded border-slate-300"
                            />
                            <span className="truncate">
                              {t(FRIENDLY_DISEASE_KEY_MAP[disease])}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    {t('wizardTreatNoFabricationNote')}
                  </p>
                </div>
              )}

              {/* Separate access to Detailed Fungicide Journal (non-blocking) */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <button
                  type="button"
                  onClick={onOpenDetailedJournal}
                  className="text-xs sm:text-sm font-semibold text-emerald-700 hover:text-emerald-900 underline underline-offset-2"
                >
                  {t('wizardOpenDetailedJournal', { count: journalCount })}
                </button>
              </div>
            </div>
          )}

          {/* ================= STEP 4: FORECAST ================= */}
          {step === 4 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  {t('wizardStep4Title')}
                </h2>
                <p className="mt-1 text-sm text-slate-600">{t('wizardStep4Subtitle')}</p>
              </div>

              {/* Period: 5, 7, 10, 14 days (default 7) */}
              <div className="space-y-2.5">
                <label className="block text-sm font-semibold text-slate-800">
                  {t('wizardPeriodQuestion')}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {([5, 7, 10, 14] as const).map((days) => {
                    const active = data.forecastDays === days;
                    return (
                      <button
                        key={days}
                        type="button"
                        onClick={() => setData((prev) => ({ ...prev, forecastDays: days }))}
                        className={`py-3.5 px-3 min-h-[52px] rounded-xl border text-sm sm:text-base font-bold transition-all tabular-nums ${
                          active
                            ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                            : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
                        }`}
                      >
                        {t('wizardDaysOption', { days })}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Automatic disease list with optional manual override */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {t('wizardAutoModelsLabel')}
                    </p>
                    <p className="text-xs text-slate-600">
                      {data.customDiseasesSelected
                        ? t('wizardCustomModelsActive', { count: data.selectedDiseases.length })
                        : data.cultivationType === 'greenhouse'
                        ? t('wizardAutoModelsGreenhouse', { count: data.selectedDiseases.length })
                        : t('wizardAutoModelsOpenField', { count: data.selectedDiseases.length })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsDiseaseCustomizerOpen((prev) => !prev)}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 underline underline-offset-2 whitespace-nowrap"
                  >
                    {isDiseaseCustomizerOpen
                      ? t('wizardHideDiseasesBtn')
                      : t('wizardCustomizeDiseasesBtn')}
                  </button>
                </div>

                {/* Clean unboxed list of active diseases */}
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {data.selectedDiseases
                    .map((d) => t(FRIENDLY_DISEASE_KEY_MAP[d]))
                    .join(' · ')}
                </p>

                {isDiseaseCustomizerOpen && (
                  <div className="pt-3 border-t border-slate-200 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ALL_EXTENDED_DISEASES.map((disease) => {
                        const checked = data.selectedDiseases.includes(disease);
                        return (
                          <label
                            key={disease}
                            className="flex items-center gap-2.5 p-2.5 rounded-lg bg-white border border-slate-200 cursor-pointer text-sm text-slate-800 hover:border-emerald-300"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleDisease(disease)}
                              className="h-4 w-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500"
                            />
                            <span className="truncate">
                              {t(FRIENDLY_DISEASE_KEY_MAP[disease])}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                    {data.customDiseasesSelected && (
                      <button
                        type="button"
                        onClick={handleResetAutoDiseases}
                        className="text-xs font-semibold text-slate-600 hover:text-emerald-700 underline"
                      >
                        {t('wizardResetAutoDiseases')}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Save Field Profile Option */}
              <div className="space-y-3">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveProfile}
                    onChange={(e) => setSaveProfile(e.target.checked)}
                    className="mt-0.5 h-4 w-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500"
                  />
                  <span className="text-sm font-medium text-slate-800">
                    {t('savedFieldSaveToggleLabel')}
                  </span>
                </label>

                {saveProfile && !data.fieldName.trim() && (
                  <input
                    type="text"
                    value={data.fieldName}
                    onChange={(e) => setData((prev) => ({ ...prev, fieldName: e.target.value }))}
                    placeholder={t('savedFieldNamePlaceholder')!}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                )}
              </div>

              <p className="text-xs text-slate-500">{t('wizardStandardDefaultsNote')}</p>
            </div>
          )}

          {stepError && (
            <p className="text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
              {stepError}
            </p>
          )}

          {/* Footer Navigation Controls */}
          <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setStepError('');
                  setStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4) : 1));
                }}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[48px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm sm:text-base transition-colors whitespace-nowrap"
              >
                <ArrowLeftIcon className="w-4 h-4" />
                <span>{t('wizardBack')}</span>
              </button>
            ) : (
              <div />
            )}

            {step < 4 ? (
              <button
                type="button"
                onClick={goToNext}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[48px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm sm:text-base transition-colors shadow-sm whitespace-nowrap ml-auto"
              >
                <span>{t('wizardNext')}</span>
                <ChevronRightIcon className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={isLoading}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-8 py-3.5 min-h-[52px] rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white font-bold text-base transition-colors shadow-sm whitespace-nowrap"
              >
                <span>{isLoading ? t('submitLoading') : t('wizardSaveAndForecast')}</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
