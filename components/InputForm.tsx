import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { PredictionInput } from '../types';
import { format, addDays, parseISO, differenceInDays } from 'date-fns';
import { SparklesIcon, CheckIcon } from './Icons';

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
  
  // Refs for imperative map handling - to avoid re-renders
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const coordsDisplayRef = useRef<HTMLDivElement>(null);

  // Ref to hold the most current coordinates without causing a re-render
  const coordsRef = useRef({
    lat: localStorage.getItem('savedLat') || '40.3063',
    lon: localStorage.getItem('savedLon') || '48.7474'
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
            zoom: 7,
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
  
  const FormSection: React.FC<{ title: string, children: React.ReactNode }> = ({ title, children }) => (
    <div className="space-y-3">
        <label className="block text-base font-semibold text-slate-700">
            {title}
        </label>
        {children}
    </div>
  );

  return (
    <div className="bg-white/80 backdrop-blur-xl p-8 rounded-2xl shadow-xl border border-white/30">
      <h2 className="text-3xl font-bold mb-8 text-center text-emerald-800">{t('formTitle')}</h2>
      <form onSubmit={handleSubmit} className="space-y-8">
        <FormSection title={t('locationLabel')}>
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
        
        <FormSection title={t('periodLabel')}>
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
        </FormSection>

        {mode === 'forecast' ? (
            <div className="space-y-6">
                <div className="space-y-3">
                    <label htmlFor="lastApplicationDate" className="block text-sm font-medium text-slate-700">{t('lastApplicationDateLabel')}</label>
                    <input
                        type="date"
                        id="lastApplicationDate"
                        value={lastApplicationDate}
                        onChange={(e) => setLastApplicationDate(e.target.value)}
                        className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition shadow-sm"
                    />
                </div>
                <div className="space-y-3">
                    <label className="block text-sm font-medium text-slate-700 text-center">{t('forecastDurationLabel')}</label>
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
                    <p className="text-center text-sm text-slate-600">
                        {t('resultsPeriod', { 
                            start: format(parseISO(plantingDate), "dd.MM.yyyy"),
                            end: format(parseISO(harvestDate), "dd.MM.yyyy")
                        })}
                    </p>
                </div>
            </div>
        ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                    <label htmlFor="plantingDate" className="block text-sm font-medium text-slate-700 mb-1">{t('periodStartLabel')}</label>
                    <input
                    type="date"
                    id="plantingDate"
                    value={plantingDate}
                    onChange={(e) => setPlantingDate(e.target.value)}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition shadow-sm"
                    />
                </div>
                <div>
                    <label htmlFor="harvestDate" className="block text-sm font-medium text-slate-700 mb-1">{t('periodEndLabel')}</label>
                    <input
                    type="date"
                    id="harvestDate"
                    value={harvestDate}
                    onChange={(e) => setHarvestDate(e.target.value)}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition shadow-sm"
                    />
                </div>
            </div>
        )}

        <FormSection title={t('diseaseSelectionLabel')}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {ALL_DISEASES.map(disease => (
                    <div key={disease}>
                        <input
                            type="checkbox"
                            id={`disease-${disease}`}
                            checked={selectedDiseases.includes(disease)}
                            onChange={() => handleDiseaseToggle(disease)}
                            className="sr-only peer"
                        />
                        <label
                            htmlFor={`disease-${disease}`}
                            className="flex items-center justify-center w-full px-3 py-3 text-center rounded-lg border-2 cursor-pointer transition-all duration-200 transform
                            bg-white text-slate-700 border-slate-200 
                            hover:border-emerald-400 hover:text-emerald-700 hover:shadow-md hover:-translate-y-0.5
                            peer-checked:bg-emerald-600 peer-checked:text-white peer-checked:border-emerald-600 peer-checked:shadow-lg
                            peer-focus:ring-2 peer-focus:ring-offset-2 peer-focus:ring-emerald-500
                            active:scale-95"
                        >
                            <span className="text-sm font-medium">{t(diseaseKeyMap[disease])}</span>
                            <CheckIcon className="w-4 h-4 ml-2 opacity-0 peer-checked:opacity-100 transition-opacity" />
                        </label>
                    </div>
                ))}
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