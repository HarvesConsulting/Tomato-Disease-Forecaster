import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { PredictionInput } from '../types';
import { format, addDays, parseISO } from 'date-fns';
import { SparklesIcon } from './Icons';

// TypeScript declaration for the Leaflet global variable
declare const L: any;

interface InputFormProps {
  onGenerate: (inputs: PredictionInput) => void;
  isLoading: boolean;
}

const ALL_DISEASES = ['Фітофтороз', 'Сіра гниль', 'Альтернаріоз', 'Бактеріоз'];
const diseaseKeyMap: Record<string, string> = {
    'Фітофтороз': 'diseaseLateBlight',
    'Сіра гниль': 'diseaseGrayMold',
    'Альтернаріоз': 'diseaseAlternaria',
    'Бактеріоз': 'diseaseBacteriosis',
};


export const InputForm: React.FC<InputFormProps> = ({ onGenerate, isLoading }) => {
  const { t } = useTranslation();
  const [lat, setLat] = useState(() => localStorage.getItem('savedLat') || '50.4501'); // Load saved lat or default
  const [lon, setLon] = useState(() => localStorage.getItem('savedLon') || '30.5234'); // Load saved lon or default
  const [mode, setMode] = useState<'forecast' | 'archive'>('forecast');
  
  const today = new Date();
  const [plantingDate, setPlantingDate] = useState(format(today, 'yyyy-MM-dd'));
  const [harvestDate, setHarvestDate] = useState(format(addDays(today, 14), 'yyyy-MM-dd'));
  const [selectedDiseases, setSelectedDiseases] = useState<string[]>(ALL_DISEASES);
  const [error, setError] = useState('');

  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  
  useEffect(() => {
    const today = new Date();
    if (mode === 'forecast') {
        setPlantingDate(format(today, 'yyyy-MM-dd'));
        setHarvestDate(format(addDays(today, 14), 'yyyy-MM-dd'));
    } else { // 'archive'
        // Default to the last 14 days for archive view
        setPlantingDate(format(addDays(today, -14), 'yyyy-MM-dd'));
        setHarvestDate(format(today, 'yyyy-MM-dd'));
    }
  }, [mode]);

  const handleDiseaseToggle = (disease: string) => {
    setSelectedDiseases(prev =>
      prev.includes(disease)
        ? prev.filter(d => d !== disease)
        : [...prev, disease]
    );
  };

  // Effect for map initialization, runs once on mount
  useEffect(() => {
    if (mapContainerRef.current && !mapRef.current) {
      const initialLat = parseFloat(lat);
      const initialLon = parseFloat(lon);

      const map = L.map(mapContainerRef.current).setView([initialLat, initialLon], 7);
      mapRef.current = map;
      
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }).addTo(map);

      // Create a draggable marker
      const marker = L.marker([initialLat, initialLon], { draggable: true }).addTo(map);
      markerRef.current = marker;

      // Update coordinates on map click
      map.on('click', (e: any) => {
        const { lat, lng } = e.latlng;
        setLat(lat.toFixed(6));
        setLon(lng.toFixed(6));
      });

      // Update coordinates when marker dragging ends
      marker.on('dragend', (e: any) => {
        const { lat, lng } = e.target.getLatLng();
        setLat(lat.toFixed(6));
        setLon(lng.toFixed(6));
      });
    }
    
    // Cleanup function to remove map on component unmount
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []); // Empty dependency array ensures this runs only once

  // Effect to sync marker position with lat/lon state changes
  useEffect(() => {
    if (mapRef.current && markerRef.current) {
      const newLatLng = L.latLng(parseFloat(lat), parseFloat(lon));
      // Check if marker is already at the correct position to avoid unnecessary updates
      if (!markerRef.current.getLatLng().equals(newLatLng)) {
        markerRef.current.setLatLng(newLatLng);
        mapRef.current.panTo(newLatLng);
      }
    }
  }, [lat, lon]);

  // Effect to save coordinates to localStorage
  useEffect(() => {
    localStorage.setItem('savedLat', lat);
    localStorage.setItem('savedLon', lon);
  }, [lat, lon]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!lat || !lon || !plantingDate || !harvestDate) {
      setError(t('errorFillFields'));
      return;
    }
    if (new Date(plantingDate) >= new Date(harvestDate)) {
        setError(t('errorDateOrder'));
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
      selectedDiseases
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
          <div ref={mapContainerRef} className="h-64 w-full rounded-lg z-0 shadow-inner bg-slate-200" />
          <div className="mt-2 text-sm text-slate-600 text-center">
            {t('mapCoordinates', { lat: parseFloat(lat).toFixed(4), lon: parseFloat(lon).toFixed(4) })}
          </div>
        </FormSection>
        
        <FormSection title={t('periodLabel')}>
            <div className="flex space-x-2 rounded-full bg-slate-200/70 p-1">
                <button
                    type="button"
                    onClick={() => setMode('forecast')}
                    className={`w-full py-2 text-sm font-semibold rounded-full transition-all duration-300 ${mode === 'forecast' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:bg-white/50'}`}
                >
                    {t('forecastButton')}
                </button>
                <button
                    type="button"
                    onClick={() => setMode('archive')}
                    className={`w-full py-2 text-sm font-semibold rounded-full transition-all duration-300 ${mode === 'archive' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:bg-white/50'}`}
                >
                    {t('archiveButton')}
                </button>
            </div>
        </FormSection>

        {mode === 'forecast' ? (
            <div className="text-center p-3 bg-emerald-50 rounded-lg border border-emerald-200">
                <p className="text-sm text-slate-700">{t('forecastPeriod')}</p>
                <p className="font-semibold text-emerald-800">
                    {format(parseISO(plantingDate), 'dd.MM.yyyy')} - {format(parseISO(harvestDate), 'dd.MM.yyyy')}
                </p>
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
            <div className="grid grid-cols-2 gap-x-6 gap-y-3">
                {ALL_DISEASES.map(disease => (
                    <label key={disease} className="flex items-center space-x-3 cursor-pointer p-2 rounded-lg hover:bg-emerald-50/50 transition-colors">
                        <input
                            type="checkbox"
                            checked={selectedDiseases.includes(disease)}
                            onChange={() => handleDiseaseToggle(disease)}
                            className="h-5 w-5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span className="text-sm font-medium text-slate-800">{t(diseaseKeyMap[disease])}</span>
                    </label>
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