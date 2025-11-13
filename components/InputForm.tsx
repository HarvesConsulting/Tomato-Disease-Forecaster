import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { PredictionInput } from '../types';
import { format, addDays, parseISO, differenceInDays } from 'date-fns';
import { SparklesIcon, ChevronDownIcon, CrosshairIcon, InfoIcon, CalendarIcon } from './Icons';
import { CalendarDatePicker } from './CalendarDatePicker';

// TypeScript declaration for the Leaflet global variable
declare const L: any;

interface InputFormProps {
  onGenerate: (inputs: PredictionInput) => void;
  isLoading: boolean;
}

const ALL_DISEASES = [
    'Phytophthora infestans', 
    'Botrytis cinerea', 
    'Alternaria solani', 
    'Xanthomonas campestris'
];
const diseaseKeyMap: Record<string, string> = {
    'Phytophthora infestans': 'diseaseLateBlight',
    'Botrytis cinerea': 'diseaseGrayMold',
    'Alternaria solani': 'diseaseAlternaria',
    'Xanthomonas campestris': 'diseaseBacteriosis',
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


export const InputForm: React.FC<InputFormProps> = ({ onGenerate, isLoading }) => {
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

  
  // Refs for imperative map handling - to avoid re-renders
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const coordsDisplayRef = useRef<HTMLDivElement>(null);
  const diseaseDropdownRef = useRef<HTMLDivElement>(null);
  const lastAppDateRef = useRef<HTMLDivElement>(null);
  const plantingDateRef = useRef<HTMLDivElement>(null);
  const harvestDateRef = useRef<HTMLDivElement>(null);

  useOnClickOutside(lastAppDateRef, () => {
    if (activePicker === 'lastApplicationDate') setActivePicker(null);
  });
  useOnClickOutside(plantingDateRef, () => {
    if (activePicker === 'plantingDate') setActivePicker(null);
  });
  useOnClickOutside(harvestDateRef, () => {
    if (activePicker === 'harvestDate') setActivePicker(null);
  });

  // Ref to hold the most current coordinates without causing a re-render
  const coordsRef = useRef({
    lat: localStorage.getItem('savedLat') || '46.75',
    lon: localStorage.getItem('savedLon') || '33.36'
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

  // Effect to initialize map if container exists and doesn't have a map
  useLayoutEffect(() => {
    // Guard against running if the container isn't in the DOM or if it already has a map.
    if (mapContainerRef.current && !(mapContainerRef.current as any)._leaflet_id) {
        const initialCoords = {
            lat: parseFloat(coordsRef.current.lat),
            lon: parseFloat(coordsRef.current.lon)
        };
        
        const map = L.map(mapContainerRef.current, {
            center: [initialCoords.lat, initialCoords.lon],
            zoom: 10,
            attributionControl: false,
        });
        mapRef.current = map;

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);
        L.control.attribution({position: 'bottomleft'}).addTo(map);

        const marker = L.marker([initialCoords.lat, initialCoords.lon], { draggable: true }).addTo(map);
        markerRef.current = marker;
        
        setTimeout(() => {
          if (mapRef.current) {
            mapRef.current.invalidateSize();
          }
        }, 100);

        const updateCoordinates = (e: any) => {
            const isClick = !!e.latlng;
            const latlng = e.latlng || e.target.getLatLng();
            const newLat = latlng.lat.toFixed(6);
            const newLon = latlng.lng.toFixed(6);
            
            coordsRef.current = { lat: newLat, lon: newLon };
            
            localStorage.setItem('savedLat', newLat);
            localStorage.setItem('savedLon', newLon);
            
            if (coordsDisplayRef.current) {
                // This `t` is from the current render, so it's not stale.
                coordsDisplayRef.current.textContent = t('mapCoordinates', { lat: latlng.lat.toFixed(4), lon: latlng.lng.toFixed(4) });
            }
            
            if (isClick) {
                markerRef.current.setLatLng(latlng);
            }
        };

        map.on('click', updateCoordinates);
        marker.on('dragend', updateCoordinates);
    }
  }); // Runs after every render to ensure map is always initialized on the current container

  // Effect to clean up the map instance when the component unmounts
  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []); // Empty array ensures this runs only on unmount


  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    // Use the coordinates from the ref for submission, as it's the most up-to-date.
    const { lat, lon } = coordsRef.current;

    if (!lat || !lon || !plantingDate || !harvestDate) {
      setError(t('errorFillFields'));
      return;
    }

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

    onGenerate({
      lat: parseFloat(lat),
      lon: parseFloat(lon),
      plantingDate,
      harvestDate,
      selectedDiseases,
      mode,
      lastApplicationDate: mode === 'forecast' && lastApplicationDate ? lastApplicationDate : undefined
    });
  };
  
    const handleUseMyLocation = () => {
        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    setError('');
                    const { latitude, longitude } = position.coords;
                    const newLat = latitude.toFixed(6);
                    const newLon = longitude.toFixed(6);

                    coordsRef.current = { lat: newLat, lon: newLon };
                    localStorage.setItem('savedLat', newLat);
                    localStorage.setItem('savedLon', newLon);

                    if (mapRef.current) {
                        const latLng = [latitude, longitude];
                        mapRef.current.setView(latLng, 13);
                        if (markerRef.current) {
                            markerRef.current.setLatLng(latLng);
                        }
                    }

                    if (coordsDisplayRef.current) {
                       coordsDisplayRef.current.textContent = t('mapCoordinates', { lat: latitude.toFixed(4), lon: longitude.toFixed(4) });
                    }
                },
                () => {
                    setError(t('geolocationError'));
                }
            );
        }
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
    <div className="bg-white/80 backdrop-blur-xl p-8 rounded-2xl shadow-xl border border-white/30">
      <h2 className="text-3xl font-bold mb-8 text-center text-emerald-800">{t('formTitle')}</h2>
      <form onSubmit={handleSubmit} className="space-y-8">
        <FormSection 
            number={1} 
            title={t('locationLabel')}
            actions={
                <button type="button" onClick={handleUseMyLocation} className="flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-900 bg-emerald-100 hover:bg-emerald-200 px-3 py-1 rounded-full transition-colors whitespace-nowrap">
                    <CrosshairIcon className="w-4 h-4" />
                    {t('useMyLocation')}
                </button>
            }
        >
          <div
            ref={mapContainerRef}
            className="h-64 w-full rounded-lg z-0 shadow-inner bg-slate-200"
          />
          <div 
            ref={coordsDisplayRef}
            className="mt-2 text-sm text-slate-600 text-center"
          >
            {t('mapCoordinates', { lat: parseFloat(coordsRef.current.lat).toFixed(4), lon: parseFloat(coordsRef.current.lon).toFixed(4) })}
          </div>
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
                    <div ref={lastAppDateRef} className="relative">
                        <div className="flex items-center gap-2 mb-2">
                          <label htmlFor="lastApplicationDate" className="block text-sm font-medium text-slate-700">{t('lastApplicationDateLabel')}</label>
                          <div title={t('lastApplicationDateTooltip')}>
                              <InfoIcon className="w-4 h-4 text-slate-400 cursor-help" />
                          </div>
                        </div>
                        <div className="relative">
                            <input
                                type="text"
                                id="lastApplicationDate"
                                readOnly
                                value={lastApplicationDate ? format(parseISO(lastApplicationDate), 'dd.MM.yyyy') : ''}
                                onClick={() => setActivePicker(activePicker === 'lastApplicationDate' ? null : 'lastApplicationDate')}
                                placeholder={t('selectDatePlaceholder')!}
                                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition shadow-sm cursor-pointer"
                            />
                            <CalendarIcon className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" />
                        </div>
                         {activePicker === 'lastApplicationDate' && (
                            <CalendarDatePicker
                                selectedDate={lastApplicationDate}
                                onDateChange={(date) => {
                                    setLastApplicationDate(date);
                                    setActivePicker(null);
                                }}
                                maxDate={plantingDate}
                            />
                        )}
                    </div>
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
                </div>
            )}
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
                        <div className="p-2 space-y-1 max-h-48 overflow-y-auto">
                            {ALL_DISEASES.map(disease => (
                                <label
                                    key={disease}
                                    className="flex items-center w-full px-3 py-2 text-sm text-slate-700 rounded-md hover:bg-slate-100 cursor-pointer transition-colors"
                                >
                                    <input
                                        type="checkbox"
                                        checked={selectedDiseases.includes(disease)}
                                        onChange={() => handleDiseaseToggle(disease)}
                                        className="h-4 w-4 text-emerald-600 focus:ring-emerald-500 border-slate-300 rounded"
                                    />
                                    <span className="ml-3 font-medium">{t(diseaseKeyMap[disease])}</span>
                                </label>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </FormSection>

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