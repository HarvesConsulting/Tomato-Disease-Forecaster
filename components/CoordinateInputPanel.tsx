import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CrosshairIcon } from './Icons';
import { parseCoordinatePair } from '../services/harvestSharedDbService';

/**
 * Extension point for future map service integration without coupling to any paid map SDK.
 */
export interface CoordinateMapProviderProps {
  lat: number | null;
  lon: number | null;
  onSelectCoordinates: (lat: number, lon: number) => void;
}

interface CoordinateInputPanelProps {
  latValue: string;
  lonValue: string;
  onChange: (nextLat: string, nextLon: string) => void;
  allowEmpty?: boolean;
  disabled?: boolean;
  helperText?: string;
  /** Optional future map provider component slot (no Google Maps / paid map APIs bundled). */
  mapProviderSlot?: React.ComponentType<CoordinateMapProviderProps>;
  idPrefix?: string;
}

export const CoordinateInputPanel: React.FC<CoordinateInputPanelProps> = ({
  latValue,
  lonValue,
  onChange,
  allowEmpty = false,
  disabled = false,
  helperText,
  mapProviderSlot: MapProviderSlot,
  idPrefix = 'coords',
}) => {
  const { t } = useTranslation();
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string>('');

  const parsed = parseCoordinatePair(latValue, lonValue);

  const handleGeolocate = () => {
    setGeoError('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError(t('geolocationError'));
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const newLat = pos.coords.latitude.toFixed(6);
        const newLon = pos.coords.longitude.toFixed(6);
        onChange(newLat, newLon);
      },
      () => {
        setIsLocating(false);
        setGeoError(t('geolocationError'));
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-600">
          {helperText || t('coordsManualOrGeoHint')}
        </span>
        <div className="flex items-center gap-2">
          {allowEmpty && (latValue.trim() !== '' || lonValue.trim() !== '') && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setGeoError('');
                onChange('', '');
              }}
              className="px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:text-red-600 transition-colors"
            >
              {t('coordsClearBtn')}
            </button>
          )}
          <button
            type="button"
            disabled={disabled || isLocating}
            onClick={handleGeolocate}
            className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <CrosshairIcon className="w-4 h-4 shrink-0" />
            <span>{isLocating ? t('wizardGeoLocating') : t('wizardGeoBtn')}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label
            htmlFor={`${idPrefix}-lat`}
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            {t('coordsLatitudeLabel')}
          </label>
          <input
            id={`${idPrefix}-lat`}
            type="text"
            inputMode="decimal"
            disabled={disabled}
            value={latValue}
            onChange={(e) => {
              setGeoError('');
              onChange(e.target.value, lonValue);
            }}
            placeholder={t('coordsLatitudePlaceholder')!}
            className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
          />
        </div>
        <div>
          <label
            htmlFor={`${idPrefix}-lon`}
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            {t('coordsLongitudeLabel')}
          </label>
          <input
            id={`${idPrefix}-lon`}
            type="text"
            inputMode="decimal"
            disabled={disabled}
            value={lonValue}
            onChange={(e) => {
              setGeoError('');
              onChange(latValue, e.target.value);
            }}
            placeholder={t('coordsLongitudePlaceholder')!}
            className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
          />
        </div>
      </div>

      {MapProviderSlot && (
        <MapProviderSlot
          lat={parsed.lat}
          lon={parsed.lon}
          onSelectCoordinates={(lat, lon) => onChange(lat.toFixed(6), lon.toFixed(6))}
        />
      )}

      {!parsed.empty && !parsed.valid && (
        <p className="text-xs font-medium text-red-700">{t('errorInvalidCoordinates')}</p>
      )}
      {parsed.valid && parsed.lat !== null && parsed.lon !== null && (
        <p className="text-xs text-emerald-800 font-mono tabular-nums">
          {t('mapCoordinates', { lat: parsed.lat.toFixed(4), lon: parsed.lon.toFixed(4) })}
        </p>
      )}
      {geoError && <p className="text-xs font-medium text-red-700">{geoError}</p>}
    </div>
  );
};
