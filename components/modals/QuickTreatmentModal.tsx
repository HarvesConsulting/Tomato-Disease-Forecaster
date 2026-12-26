import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import type { ExtendedDiseaseKey } from '../../types';
import { ALL_EXTENDED_DISEASES } from '../../services/savedFieldsStore';
import { FRIENDLY_DISEASE_KEY_MAP } from '../StandardWizard';
import { CloseIcon } from '../Icons';

interface QuickTreatmentModalProps {
  isOpen: boolean;
  fieldName?: string;
  selectedDiseases?: ExtendedDiseaseKey[];
  onClose: () => void;
  onSave: (
    payload: { date: string; productName: string; targetDiseases: ExtendedDiseaseKey[] },
    shouldRefreshForecast: boolean
  ) => void;
  onOpenFullJournal: () => void;
}

export const QuickTreatmentModal: React.FC<QuickTreatmentModalProps> = ({
  isOpen,
  fieldName,
  selectedDiseases,
  onClose,
  onSave,
  onOpenFullJournal,
}) => {
  const { t } = useTranslation();
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [date, setDate] = useState(todayStr);
  const [productName, setProductName] = useState('');
  const [targetDiseases, setTargetDiseases] = useState<ExtendedDiseaseKey[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setDate(format(new Date(), 'yyyy-MM-dd'));
      setProductName('');
      setTargetDiseases([]);
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const diseaseList =
    selectedDiseases && selectedDiseases.length > 0
      ? selectedDiseases
      : ALL_EXTENDED_DISEASES;

  const toggleTarget = (disease: ExtendedDiseaseKey) => {
    setTargetDiseases((prev) =>
      prev.includes(disease) ? prev.filter((d) => d !== disease) : [...prev, disease]
    );
  };

  const handleSubmit = (shouldRefresh: boolean) => {
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError(t('quickTreatDateRequired'));
      return;
    }
    setError('');
    onSave(
      {
        date,
        productName: productName.trim(),
        targetDiseases,
      },
      shouldRefresh
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-treat-modal-title"
    >
      <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h3 id="quick-treat-modal-title" className="text-lg font-bold text-slate-900">
              {t('quickTreatModalTitle')}
            </h3>
            {fieldName && (
              <p className="text-xs text-slate-500">
                {t('quickTreatModalSubtitle', { name: fieldName })}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
            aria-label={t('closeButton')}
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div>
            <label
              htmlFor="quick-treat-date"
              className="block text-sm font-semibold text-slate-800 mb-1.5"
            >
              {t('wizardTreatDateLabel')} *
            </label>
            <input
              id="quick-treat-date"
              type="date"
              max={todayStr}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="quick-treat-product"
              className="block text-sm font-semibold text-slate-800 mb-1.5"
            >
              {t('wizardTreatProductLabel')}
            </label>
            <input
              id="quick-treat-product"
              type="text"
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder={t('wizardTreatProductPlaceholder')!}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-2">
              {t('wizardTreatTargetsOptional')}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {diseaseList.map((disease) => (
                <label
                  key={disease}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer text-xs text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={targetDiseases.includes(disease)}
                    onChange={() => toggleTarget(disease)}
                    className="h-3.5 w-3.5 text-emerald-600 rounded border-slate-300"
                  />
                  <span className="truncate">{t(FRIENDLY_DISEASE_KEY_MAP[disease])}</span>
                </label>
              ))}
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
            {t('wizardTreatNoFabricationNote')}
          </p>

          {error && <p className="text-xs font-semibold text-red-700">{error}</p>}

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullJournal();
            }}
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 underline underline-offset-2"
          >
            {t('quickTreatOpenFullJournal')}
          </button>
        </div>

        <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => handleSubmit(false)}
            className="px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm transition-colors"
          >
            {t('quickTreatSaveBtn')}
          </button>
          <button
            type="button"
            onClick={() => handleSubmit(true)}
            className="px-5 py-2.5 min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm transition-colors shadow-sm"
          >
            {t('quickTreatSaveAndRefreshBtn')}
          </button>
        </div>
      </div>
    </div>
  );
};
