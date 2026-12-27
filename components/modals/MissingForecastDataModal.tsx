import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import type { CropGrowthStage, SharedFieldPassport, SharedFieldSeason } from '../../types';
import {
  hasValidCoordinates,
  mapSharedCropStageToGrowthStage,
  parseCoordinatePair,
} from '../../services/harvestSharedDbService';
import { CoordinateInputPanel } from '../CoordinateInputPanel';
import { CloseIcon } from '../Icons';

interface MissingForecastDataModalProps {
  isOpen: boolean;
  field: SharedFieldPassport | null;
  season: SharedFieldSeason | null;
  isSaving: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onConfirm: (payload: {
    lat: number;
    lon: number;
    saveCoordsToPassport: boolean;
    plantingDate?: string;
    cropStage?: CropGrowthStage;
    saveSeasonDetails: boolean;
  }) => void;
}

export const MissingForecastDataModal: React.FC<MissingForecastDataModalProps> = ({
  isOpen,
  field,
  season,
  isSaving,
  errorMessage,
  onClose,
  onConfirm,
}) => {
  const { t } = useTranslation();
  const [latStr, setLatStr] = useState('');
  const [lonStr, setLonStr] = useState('');
  const [saveCoordsToPassport, setSaveCoordsToPassport] = useState(true);
  const [plantingDate, setPlantingDate] = useState('');
  const [cropStage, setCropStage] = useState<CropGrowthStage | ''>('');
  const [saveSeasonDetails, setSaveSeasonDetails] = useState(true);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!isOpen || !field || !season) return;
    setLatStr(hasValidCoordinates(field) ? String(field.latitude) : '');
    setLonStr(hasValidCoordinates(field) ? String(field.longitude) : '');
    setSaveCoordsToPassport(true);
    setPlantingDate(season.plantingDate ?? '');
    setCropStage(mapSharedCropStageToGrowthStage(season.cropStage) ?? '');
    setSaveSeasonDetails(true);
    setLocalError('');
  }, [isOpen, field, season]);

  if (!isOpen || !field || !season) return null;

  const missingCoords = !hasValidCoordinates(field);
  const missingPlanting = !season.plantingDate;
  const missingStage = !mapSharedCropStageToGrowthStage(season.cropStage);
  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    const parsed = parseCoordinatePair(latStr, lonStr);
    if (!parsed.valid || parsed.lat === null || parsed.lon === null) {
      setLocalError(t('errorInvalidCoordinates'));
      return;
    }

    onConfirm({
      lat: parsed.lat,
      lon: parsed.lon,
      saveCoordsToPassport: missingCoords ? saveCoordsToPassport : false,
      plantingDate: plantingDate.trim() || undefined,
      cropStage: cropStage || undefined,
      saveSeasonDetails: Boolean((missingPlanting && plantingDate.trim()) || (missingStage && cropStage)) && saveSeasonDetails,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              {t('sharedMissingModalTitle')}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {field.fieldName} · {season.year} ({season.cropType})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label={t('closeButton')}
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          <p className="text-xs sm:text-sm text-slate-600">{t('sharedMissingModalSubtitle')}</p>

          {/* Coordinates Input (Required for Weather & Disease Forecast) */}
          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
            {missingCoords && (
              <p className="text-xs font-semibold text-amber-950">
                {t('sharedMissingCoordsRequired')}
              </p>
            )}
            <CoordinateInputPanel
              latValue={latStr}
              lonValue={lonStr}
              onChange={(nextLat, nextLon) => {
                setLatStr(nextLat);
                setLonStr(nextLon);
                setLocalError('');
              }}
              idPrefix="missing-modal"
            />
            {missingCoords && (
              <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveCoordsToPassport}
                  onChange={(e) => setSaveCoordsToPassport(e.target.checked)}
                  className="mt-0.5 h-4 w-4 text-emerald-600 rounded border-slate-300"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  {t('sharedMissingSaveCoordsToPassport')}
                </span>
              </label>
            )}
          </div>

          {/* Optional Missing Season Details (never pre-fabricated) */}
          {(missingPlanting || missingStage) && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
              <p className="text-xs font-bold text-slate-700">
                {t('sharedMissingOptionalSection')}
              </p>

              {missingPlanting && (
                <div>
                  <label
                    htmlFor="missing-planting-date"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {t('wizardTransplantingDateLabel')}
                  </label>
                  <input
                    id="missing-planting-date"
                    type="date"
                    max={todayStr}
                    value={plantingDate}
                    onChange={(e) => setPlantingDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums"
                  />
                </div>
              )}

              {missingStage && (
                <div>
                  <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t('wizardGrowthStageQuestion')}
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(['vegetative', 'flowering', 'fruiting'] as CropGrowthStage[]).map((stage) => (
                      <button
                        key={stage}
                        type="button"
                        onClick={() =>
                          setCropStage((prev) => (prev === stage ? '' : stage))
                        }
                        className={`py-2 px-2 rounded-xl border text-xs font-semibold transition-colors ${
                          cropStage === stage
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {t(`cropStage_${stage}`)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveSeasonDetails}
                  onChange={(e) => setSaveSeasonDetails(e.target.checked)}
                  className="mt-0.5 h-4 w-4 text-emerald-600 rounded border-slate-300"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  {t('sharedMissingSaveSeasonDetails')}
                </span>
              </label>
            </div>
          )}

          {(localError || errorMessage) && (
            <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
              {localError || errorMessage}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors"
            >
              {t('sharedMissingCancelBtn')}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white text-sm font-bold transition-colors shadow-xs"
            >
              {isSaving ? t('sharedMissingSavingBtn') : t('sharedMissingContinueBtn')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
