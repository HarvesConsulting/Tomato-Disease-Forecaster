import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { format, parseISO } from 'date-fns';
import type {
  CropProtectionSyncWarning,
  ExtendedDiseaseKey,
  FungicideApplicationEntry,
  FungicideApplicationStatus,
  FungicideEvaluationMode,
  FungicideMobility,
  FungicideProtectionConfig,
  PotentialManualImportDuplicate,
} from '../types';
import { formatCalendarDateDDMMYYYY } from '../services/timezoneUtils';
import { CROP_PROTECTION_APP_URL } from '../firebase';
import { ChevronDownIcon, RestartIcon } from './Icons';

export interface CropProtectionJournalSyncProps {
  isEnabled: boolean;
  isSyncing: boolean;
  lastSyncedAtIso: string | null;
  syncError: string | null;
  executedCount: number;
  plannedCount: number;
  warnings: CropProtectionSyncWarning[];
  onSyncNow: () => void;
}

interface FungicideJournalPanelProps {
  journal: FungicideApplicationEntry[];
  onChangeJournal: (entries: FungicideApplicationEntry[]) => void;
  config: FungicideProtectionConfig;
  onChangeConfig: (config: FungicideProtectionConfig) => void;
  selectedDiseases: string[];
  allDiseases: string[];
  diseaseKeyMap: Record<string, string>;
  defaultDate: string;
  migratedNotice?: boolean;
  cropProtectionSync?: CropProtectionJournalSyncProps;
  potentialDuplicates?: PotentialManualImportDuplicate[];
  onConfirmDuplicateMatch?: (manualEntryId: string, importedEntryId: string) => void;
  onDismissDuplicate?: (pairKey: string) => void;
}

const MOBILITY_OPTIONS: FungicideMobility[] = [
  'unknown',
  'contact',
  'translaminar',
  'systemic_acropetal',
  'systemic_ambimobile',
  'mixed',
];

function parseOptionalPositiveNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseOptionalNonNegativeNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export const FungicideJournalPanel: React.FC<FungicideJournalPanelProps> = ({
  journal,
  onChangeJournal,
  config,
  onChangeConfig,
  selectedDiseases,
  allDiseases,
  diseaseKeyMap,
  defaultDate,
  migratedNotice,
  cropProtectionSync,
  potentialDuplicates,
  onConfirmDuplicateMatch,
  onDismissDuplicate,
}) => {
  const { t } = useTranslation();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSymptomsOpen, setIsSymptomsOpen] = useState(false);

  // Draft form state — NEVER pre-filled with fabricated label parameters
  const [draftDate, setDraftDate] = useState(defaultDate);
  const [draftTime, setDraftTime] = useState('');
  const [draftProduct, setDraftProduct] = useState('');
  const [draftActiveIngredients, setDraftActiveIngredients] = useState('');
  const [draftTargets, setDraftTargets] = useState<ExtendedDiseaseKey[]>([]);
  const [draftMobility, setDraftMobility] = useState<FungicideMobility>('unknown');
  const [draftProtectionDays, setDraftProtectionDays] = useState('');
  const [draftRainfastnessHours, setDraftRainfastnessHours] = useState('');
  const [draftMinIntervalDays, setDraftMinIntervalDays] = useState('');
  const [draftPhiDays, setDraftPhiDays] = useState('');
  const [draftMaxApps, setDraftMaxApps] = useState('');
  const [draftFracGroups, setDraftFracGroups] = useState('');
  const [draftStatus, setDraftStatus] = useState<FungicideApplicationStatus>('executed');
  const [draftHalfLife, setDraftHalfLife] = useState('');
  const [draftR50, setDraftR50] = useState('');
  const [draftLaiAtApp, setDraftLaiAtApp] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [formError, setFormError] = useState('');

  const resetDraft = () => {
    setEditingId(null);
    setDraftDate(defaultDate);
    setDraftTime('');
    setDraftProduct('');
    setDraftActiveIngredients('');
    setDraftTargets([]);
    setDraftMobility('unknown');
    setDraftProtectionDays('');
    setDraftRainfastnessHours('');
    setDraftMinIntervalDays('');
    setDraftPhiDays('');
    setDraftMaxApps('');
    setDraftFracGroups('');
    setDraftStatus('executed');
    setDraftHalfLife('');
    setDraftR50('');
    setDraftLaiAtApp('');
    setDraftNotes('');
    setFormError('');
  };

  const openNewForm = () => {
    resetDraft();
    setIsAddOpen(true);
  };

  const openEditForm = (entry: FungicideApplicationEntry) => {
    if (entry.entrySource === 'crop_protection') return;
    setEditingId(entry.id);
    setDraftDate(entry.applicationDate);
    setDraftTime(entry.applicationTime ?? '');
    setDraftProduct(entry.productName);
    setDraftActiveIngredients(entry.activeIngredients.join(', '));
    setDraftTargets([...entry.targetDiseases]);
    setDraftMobility(entry.mobility);
    setDraftProtectionDays(
      entry.expectedProtectionDays !== null ? String(entry.expectedProtectionDays) : ''
    );
    setDraftRainfastnessHours(
      entry.rainfastnessHours !== null ? String(entry.rainfastnessHours) : ''
    );
    setDraftMinIntervalDays(
      entry.minRetreatmentIntervalDays !== null ? String(entry.minRetreatmentIntervalDays) : ''
    );
    setDraftPhiDays(
      entry.preHarvestIntervalDays !== null ? String(entry.preHarvestIntervalDays) : ''
    );
    setDraftMaxApps(
      entry.maxApplicationsPerSeason !== null && entry.maxApplicationsPerSeason !== undefined
        ? String(entry.maxApplicationsPerSeason)
        : ''
    );
    setDraftFracGroups(entry.fracGroups.join(', '));
    setDraftStatus(entry.status);
    setDraftHalfLife(
      entry.experimentalHalfLifeDays !== null && entry.experimentalHalfLifeDays !== undefined
        ? String(entry.experimentalHalfLifeDays)
        : ''
    );
    setDraftR50(
      entry.experimentalR50Mm !== null && entry.experimentalR50Mm !== undefined
        ? String(entry.experimentalR50Mm)
        : ''
    );
    setDraftLaiAtApp(
      entry.laiAtApplication !== null && entry.laiAtApplication !== undefined
        ? String(entry.laiAtApplication)
        : ''
    );
    setDraftNotes(entry.notes ?? '');
    setFormError('');
    setIsAddOpen(true);
  };

  const toggleDraftTarget = (disease: ExtendedDiseaseKey) => {
    setDraftTargets((prev) =>
      prev.includes(disease) ? prev.filter((d) => d !== disease) : [...prev, disease]
    );
  };

  const handleSaveEntry = () => {
    if (!draftDate || !/^\d{4}-\d{2}-\d{2}$/.test(draftDate)) {
      setFormError(t('journalErrorDateRequired'));
      return;
    }
    if (draftTargets.length === 0) {
      setFormError(t('journalErrorTargetRequired'));
      return;
    }

    const entry: FungicideApplicationEntry = {
      id: editingId ?? `fung-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      applicationDate: draftDate,
      applicationTime: draftTime.trim() || null,
      productName: draftProduct.trim(),
      activeIngredients: draftActiveIngredients
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      targetDiseases: draftTargets,
      mobility: draftMobility,
      expectedProtectionDays: parseOptionalPositiveNumber(draftProtectionDays),
      rainfastnessHours: parseOptionalNonNegativeNumber(draftRainfastnessHours),
      minRetreatmentIntervalDays: parseOptionalPositiveNumber(draftMinIntervalDays),
      preHarvestIntervalDays: parseOptionalNonNegativeNumber(draftPhiDays),
      maxApplicationsPerSeason: parseOptionalPositiveNumber(draftMaxApps),
      fracGroups: draftFracGroups
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      status: draftStatus,
      parameterSource: 'manual_label',
      entrySource: 'manual',
      notes: draftNotes.trim() || undefined,
      experimentalHalfLifeDays: parseOptionalPositiveNumber(draftHalfLife),
      experimentalR50Mm: parseOptionalPositiveNumber(draftR50),
      laiAtApplication: parseOptionalPositiveNumber(draftLaiAtApp),
    };

    if (editingId) {
      onChangeJournal(journal.map((e) => (e.id === editingId ? entry : e)));
    } else {
      onChangeJournal([...journal, entry]);
    }
    resetDraft();
    setIsAddOpen(false);
  };

  const handleDeleteEntry = (id: string) => {
    const target = journal.find((e) => e.id === id);
    if (target?.entrySource === 'crop_protection') return;
    onChangeJournal(journal.filter((e) => e.id !== id));
    if (editingId === id) {
      resetDraft();
      setIsAddOpen(false);
    }
  };

  const handleToggleStatus = (id: string) => {
    const target = journal.find((e) => e.id === id);
    if (target?.entrySource === 'crop_protection') return;
    onChangeJournal(
      journal.map((e) =>
        e.id === id ? { ...e, status: e.status === 'executed' ? 'planned' : 'executed' } : e
      )
    );
  };

  const setEvaluationMode = (evaluationMode: FungicideEvaluationMode) => {
    onChangeConfig({ ...config, evaluationMode });
  };

  const toggleConfirmedSymptom = (disease: ExtendedDiseaseKey) => {
    const current = Boolean(config.confirmedDiseaseSymptoms?.[disease]);
    onChangeConfig({
      ...config,
      confirmedDiseaseSymptoms: {
        ...(config.confirmedDiseaseSymptoms ?? {}),
        [disease]: !current,
      },
    });
  };

  const sortedJournal = [...journal].sort((a, b) =>
    b.applicationDate.localeCompare(a.applicationDate)
  );

  // Separate Crop Protection future planned treatments so they are clearly distinguished
  // from executed treatments and manual journal entries
  const primaryJournalEntries = sortedJournal.filter(
    (entry) => !(entry.entrySource === 'crop_protection' && entry.status === 'planned')
  );
  const cropProtectionPlannedEntries = sortedJournal.filter(
    (entry) => entry.entrySource === 'crop_protection' && entry.status === 'planned'
  );

  const formatSyncTime = (iso: string | null): string => {
    if (!iso) return '';
    try {
      return format(parseISO(iso), 'dd.MM.yyyy HH:mm');
    } catch {
      return iso.slice(0, 16).replace('T', ' ');
    }
  };

  const formatWarningText = (w: CropProtectionSyncWarning): string =>
    t(`cpWarn_${w.code}`, {
      num: w.treatmentNumber ?? '—',
      product: w.productName || '—',
      date: w.actualDate ? formatCalendarDateDDMMYYYY(w.actualDate) : '—',
      detail: w.detail || '—',
    });

  return (
    <div className="p-4 bg-teal-50/40 rounded-xl border border-teal-200/80 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-teal-950">{t('journalPanelTitle')}</h4>
          <p className="text-xs text-slate-600">{t('journalPanelSubtitle')}</p>
        </div>
        <button
          type="button"
          onClick={openNewForm}
          className="text-xs font-bold px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white transition shadow-sm"
        >
          + {t('journalAddButton')}
        </button>
      </div>

      {/* Crop Protection Read-Only Sync Strip */}
      {cropProtectionSync?.isEnabled && (
        <div className="p-3.5 rounded-xl bg-white border border-emerald-200/90 shadow-2xs space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-emerald-950">{t('cpSyncPanelTitle')}</p>
              <p className="text-[11px] text-slate-600">{t('cpSyncPanelSubtitle')}</p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-slate-500">
                <span>
                  {cropProtectionSync.lastSyncedAtIso
                    ? t('cpSyncLastUpdated', {
                        time: formatSyncTime(cropProtectionSync.lastSyncedAtIso),
                      })
                    : t('cpSyncNeverUpdated')}
                </span>
                <span>•</span>
                <span className="font-semibold text-emerald-800">
                  {t('cpSyncStatusSummary', {
                    executed: cropProtectionSync.executedCount,
                    planned: cropProtectionSync.plannedCount,
                  })}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={cropProtectionSync.isSyncing}
                onClick={cropProtectionSync.onSyncNow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white text-xs font-bold transition-colors"
              >
                <RestartIcon
                  className={`w-3.5 h-3.5 ${cropProtectionSync.isSyncing ? 'animate-spin' : ''}`}
                />
                {cropProtectionSync.isSyncing ? t('cpSyncingButton') : t('cpSyncButton')}
              </button>
              <a
                href={CROP_PROTECTION_APP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
              >
                {t('cpSyncEditInCropProtection')} ↗
              </a>
            </div>
          </div>

          {cropProtectionSync.syncError && (
            <p className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {t('cpSyncErrorPrefix')}: {cropProtectionSync.syncError}
            </p>
          )}

          {cropProtectionSync.warnings.length > 0 && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 space-y-1">
              <p className="text-[11px] font-bold text-amber-950">
                {t('cpWarningsTitle', { count: cropProtectionSync.warnings.length })}
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-900">
                {cropProtectionSync.warnings.map((w, idx) => (
                  <li key={`${w.code}-${w.operationalPlanId}-${w.operationalId ?? idx}-${idx}`}>
                    {formatWarningText(w)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Manual vs Imported Potential Duplicates Confirmation */}
      {potentialDuplicates && potentialDuplicates.length > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50/90 border border-amber-300 space-y-2.5">
          <div>
            <p className="text-xs font-bold text-amber-950">
              {t('cpDupTitle', { count: potentialDuplicates.length })}
            </p>
            <p className="text-[11px] text-amber-900 mt-0.5">{t('cpDupDesc')}</p>
          </div>
          <div className="space-y-2">
            {potentialDuplicates.map((dup) => (
              <div
                key={dup.pairKey}
                className="p-2.5 rounded-lg bg-white border border-amber-200 flex flex-col gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="text-slate-800">
                      <span className="font-semibold text-slate-600">{t('cpSourceManual')}:</span>{' '}
                      {formatCalendarDateDDMMYYYY(dup.manualEntry.applicationDate)} ·{' '}
                      <strong>{dup.manualEntry.productName || '—'}</strong>
                    </p>
                    <p className="text-emerald-900">
                      <span className="font-semibold text-emerald-700">
                        {t('cpSourceCropProtection')}:
                      </span>{' '}
                      {formatCalendarDateDDMMYYYY(dup.importedEntry.applicationDate)} ·{' '}
                      <strong>{dup.importedEntry.productName || '—'}</strong>
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                    {t(`cpDupReason_${dup.matchReason}`)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onConfirmDuplicateMatch && (
                    <button
                      type="button"
                      onClick={() =>
                        onConfirmDuplicateMatch(dup.manualEntry.id, dup.importedEntry.id)
                      }
                      className="px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold transition-colors"
                    >
                      {t('cpDupConfirmMatchBtn')}
                    </button>
                  )}
                  {onDismissDuplicate && (
                    <button
                      type="button"
                      onClick={() => onDismissDuplicate(dup.pairKey)}
                      className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold transition-colors"
                    >
                      {t('cpDupKeepBothBtn')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Migrated legacy date notice */}
      {migratedNotice && (
        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {t('journalMigratedLegacyNotice')}
        </p>
      )}

      {/* Harvest Consulting note (only shown when sync bar is not active) */}
      {!cropProtectionSync?.isEnabled && (
        <p className="text-[11px] text-slate-600 bg-white/80 border border-slate-200 rounded-lg px-3 py-2">
          {t('journalHarvestConsultingNote')}
        </p>
      )}

      {/* Evaluation Mode Toggle: Basic vs Experimental */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            {t('protectionModeLabel')}
          </label>
          <div className="flex rounded-lg bg-slate-200/70 p-0.5">
            <button
              type="button"
              onClick={() => setEvaluationMode('basic')}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition ${
                config.evaluationMode === 'basic'
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white/60'
              }`}
            >
              {t('protectionModeBasic')}
            </button>
            <button
              type="button"
              onClick={() => setEvaluationMode('experimental')}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition ${
                config.evaluationMode === 'experimental'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white/60'
              }`}
            >
              {t('protectionModeExperimental')}
            </button>
          </div>
          {config.evaluationMode === 'experimental' && (
            <p className="text-[11px] text-amber-900 mt-1">{t('protectionExperimentalNote')}</p>
          )}
        </div>

        {/* Optional Current LAI Input */}
        <div>
          <label
            htmlFor="protection-current-lai"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            {t('protectionCurrentLaiLabel')}
          </label>
          <input
            id="protection-current-lai"
            type="number"
            min={0.1}
            max={12}
            step={0.1}
            placeholder={t('protectionOptionalPlaceholder')!}
            value={config.currentLai ?? ''}
            onChange={(e) =>
              onChangeConfig({
                ...config,
                currentLai: parseOptionalPositiveNumber(e.target.value),
              })
            }
            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
          />
          <p className="text-[11px] text-slate-500 mt-0.5">{t('protectionCurrentLaiHelper')}</p>
        </div>
      </div>

      {/* Add / Edit Entry Form */}
      {isAddOpen && (
        <div className="p-4 bg-white rounded-xl border border-teal-300 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h5 className="text-xs font-bold text-teal-900 uppercase tracking-wide">
              {editingId ? t('journalEditEntryTitle') : t('journalNewEntryTitle')}
            </h5>
            <button
              type="button"
              onClick={() => {
                resetDraft();
                setIsAddOpen(false);
              }}
              className="text-xs text-slate-500 hover:text-slate-800 underline"
            >
              {t('journalCancelButton')}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t('journalFieldDate')} *
              </label>
              <input
                type="date"
                value={draftDate}
                onChange={(e) => setDraftDate(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t('journalFieldTime')}
              </label>
              <input
                type="time"
                value={draftTime}
                onChange={(e) => setDraftTime(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t('journalFieldStatus')}
              </label>
              <select
                value={draftStatus}
                onChange={(e) => setDraftStatus(e.target.value as FungicideApplicationStatus)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
              >
                <option value="executed">{t('journalStatusExecuted')}</option>
                <option value="planned">{t('journalStatusPlanned')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t('journalFieldProductName')}
              </label>
              <input
                type="text"
                value={draftProduct}
                onChange={(e) => setDraftProduct(e.target.value)}
                placeholder={t('journalProductPlaceholder')!}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t('journalFieldActiveIngredients')}
              </label>
              <input
                type="text"
                value={draftActiveIngredients}
                onChange={(e) => setDraftActiveIngredients(e.target.value)}
                placeholder={t('journalAiPlaceholder')!}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
          </div>

          {/* Target Diseases Multi-Select */}
          <div className="text-xs">
            <label className="block font-semibold text-slate-700 mb-1.5">
              {t('journalFieldTargetDiseases')} *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200 max-h-40 overflow-y-auto">
              {allDiseases.map((d) => {
                const key = d as ExtendedDiseaseKey;
                const checked = draftTargets.includes(key);
                return (
                  <label key={d} className="flex items-center gap-2 cursor-pointer text-slate-700">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleDraftTarget(key)}
                      className="h-3.5 w-3.5 text-teal-600 rounded border-slate-300"
                    />
                    <span className="truncate">{t(diseaseKeyMap[d] || d)}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Label Parameters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t('journalFieldMobility')}
              </label>
              <select
                value={draftMobility}
                onChange={(e) => setDraftMobility(e.target.value as FungicideMobility)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
              >
                {MOBILITY_OPTIONS.map((mob) => (
                  <option key={mob} value={mob}>
                    {t(`fungicideMobility_${mob}`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t('journalFieldProtectionDays')}
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={draftProtectionDays}
                onChange={(e) => setDraftProtectionDays(e.target.value)}
                placeholder={t('protectionOptionalPlaceholder')!}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t('journalFieldRainfastnessHours')}
              </label>
              <input
                type="number"
                min={0}
                max={48}
                step={0.5}
                value={draftRainfastnessHours}
                onChange={(e) => setDraftRainfastnessHours(e.target.value)}
                placeholder={t('protectionOptionalPlaceholder')!}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t('journalFieldMinIntervalDays')}
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={draftMinIntervalDays}
                onChange={(e) => setDraftMinIntervalDays(e.target.value)}
                placeholder={t('protectionOptionalPlaceholder')!}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t('journalFieldPhiDays')}
              </label>
              <input
                type="number"
                min={0}
                max={90}
                value={draftPhiDays}
                onChange={(e) => setDraftPhiDays(e.target.value)}
                placeholder={t('protectionOptionalPlaceholder')!}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t('journalFieldFracGroups')}
              </label>
              <input
                type="text"
                value={draftFracGroups}
                onChange={(e) => setDraftFracGroups(e.target.value)}
                placeholder="M03, 11, 4..."
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t('journalFieldMaxApps')}
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={draftMaxApps}
                onChange={(e) => setDraftMaxApps(e.target.value)}
                placeholder={t('protectionOptionalPlaceholder')!}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
          </div>

          {/* Optional Experimental PI Parameters */}
          {config.evaluationMode === 'experimental' && (
            <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 space-y-2 text-xs">
              <p className="font-bold text-amber-900">{t('journalExperimentalParamsTitle')}</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {t('journalFieldHalfLife')}
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    max={60}
                    step={0.5}
                    value={draftHalfLife}
                    onChange={(e) => setDraftHalfLife(e.target.value)}
                    placeholder={t('protectionOptionalPlaceholder')!}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {t('journalFieldR50')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    step={1}
                    value={draftR50}
                    onChange={(e) => setDraftR50(e.target.value)}
                    placeholder={t('protectionOptionalPlaceholder')!}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {t('journalFieldLaiAtApp')}
                  </label>
                  <input
                    type="number"
                    min={0.1}
                    max={12}
                    step={0.1}
                    value={draftLaiAtApp}
                    onChange={(e) => setDraftLaiAtApp(e.target.value)}
                    placeholder={t('protectionOptionalPlaceholder')!}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
                  />
                </div>
              </div>
            </div>
          )}

          {formError && <p className="text-xs font-semibold text-red-600">{formError}</p>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={handleSaveEntry}
              className="px-4 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition"
            >
              {t('journalSaveButton')}
            </button>
          </div>
        </div>
      )}

      {/* Existing Journal Entries List (Executed & Manual) */}
      {primaryJournalEntries.length === 0 ? (
        <p className="text-xs text-slate-500 italic">{t('journalEmptyState')}</p>
      ) : (
        <div className="space-y-2">
          {primaryJournalEntries.map((entry) => {
            const isImported = entry.entrySource === 'crop_protection';
            return (
              <div
                key={entry.id}
                className={`p-3 rounded-lg bg-white border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                  isImported ? 'border-emerald-200' : 'border-slate-200'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-900">
                      {formatCalendarDateDDMMYYYY(entry.applicationDate)}
                      {entry.applicationTime ? ` ${entry.applicationTime}` : ''}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        isImported
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {isImported ? t('cpSourceCropProtection') : t('cpSourceManual')}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        entry.status === 'executed'
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                          : 'bg-indigo-100 text-indigo-900 border-indigo-300'
                      }`}
                    >
                      {entry.sourceOperationalStatus === 'executed_modified'
                        ? t('cpStatusExecutedModified')
                        : entry.status === 'executed'
                        ? t('journalStatusExecuted')
                        : t('journalStatusPlanned')}
                    </span>
                    {entry.tankMixSize && entry.tankMixSize > 1 && (
                      <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-semibold">
                        {t('cpTankMixBadge', { count: entry.tankMixSize })}
                      </span>
                    )}
                    {entry.isInterimTreatment && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                        {t('cpInterimBadge')}
                      </span>
                    )}
                    {entry.productName && (
                      <span className="font-semibold text-teal-900">{entry.productName}</span>
                    )}
                    {entry.applicationRate && (
                      <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 text-[10px] font-medium">
                        {t('cpRateLabel')}: {entry.applicationRate}
                      </span>
                    )}
                    {entry.fracGroups.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px]">
                        FRAC: {entry.fracGroups.join(', ')}
                      </span>
                    )}
                  </div>
                  {entry.activeIngredients.length > 0 && (
                    <p className="text-[11px] text-slate-500">
                      {entry.activeIngredients.join(' + ')}
                    </p>
                  )}
                  <p className="text-slate-600">
                    {entry.targetDiseases.length > 0
                      ? entry.targetDiseases.map((d) => t(diseaseKeyMap[d] || d)).join(' • ')
                      : t('protectionDurationUnknownShort')}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {t(`fungicideMobility_${entry.mobility}`)}
                    {entry.expectedProtectionDays !== null
                      ? ` • ${entry.expectedProtectionDays} ${t('blitecastDaysUnit')}`
                      : ` • ${t('protectionDurationUnknownShort')}`}
                    {entry.rainfastnessHours !== null
                      ? ` • ${t('journalRainfastShort')}: ${entry.rainfastnessHours}${t('hoursShort')}`
                      : ''}
                    {entry.minRetreatmentIntervalDays !== null
                      ? ` • ${t('cpMinIntervalShort')}: ${entry.minRetreatmentIntervalDays} ${t('blitecastDaysUnit')}`
                      : ''}
                    {entry.preHarvestIntervalDays !== null
                      ? ` • ${t('cpPhiShort')}: ${entry.preHarvestIntervalDays} ${t('blitecastDaysUnit')}`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isImported ? (
                    <a
                      href={CROP_PROTECTION_APP_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={t('cpSyncImportedReadOnlyHint')!}
                      className="px-2.5 py-1 rounded border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-800 whitespace-nowrap"
                    >
                      {t('cpSyncEditInCropProtection')} ↗
                    </a>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(entry.id)}
                        className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                      >
                        {entry.status === 'executed'
                          ? t('journalMarkPlanned')
                          : t('journalMarkExecuted')}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditForm(entry)}
                        className="px-2 py-1 rounded border border-teal-300 hover:bg-teal-50 text-[11px] font-semibold text-teal-800"
                      >
                        {t('journalEditButton')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteEntry(entry.id)}
                        className="px-2 py-1 rounded border border-red-200 hover:bg-red-50 text-[11px] font-semibold text-red-700"
                      >
                        {t('journalDeleteButton')}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Separate Future Planned Treatments from Crop Protection (Reference Only — Does Not Affect Current Protection) */}
      {cropProtectionPlannedEntries.length > 0 && (
        <div className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-200/80 space-y-2">
          <div>
            <h5 className="text-xs font-bold text-indigo-950">
              {t('cpFuturePlanSectionTitle', { count: cropProtectionPlannedEntries.length })}
            </h5>
            <p className="text-[11px] text-indigo-800">{t('cpFuturePlanDisclaimer')}</p>
          </div>
          <div className="space-y-1.5">
            {cropProtectionPlannedEntries.map((entry) => (
              <div
                key={entry.id}
                className="p-2.5 rounded-lg bg-white/90 border border-indigo-100 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-900">
                      {formatCalendarDateDDMMYYYY(entry.applicationDate)}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                      {t('cpSourceCropProtection')}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-900 border border-indigo-200">
                      {entry.sourceOperationalStatus === 'planned_modified'
                        ? t('cpStatusPlannedModified')
                        : t('journalStatusPlanned')}
                    </span>
                    {entry.productName && (
                      <span className="font-semibold text-slate-900">{entry.productName}</span>
                    )}
                    {entry.applicationRate && (
                      <span className="text-[10px] text-slate-600">({entry.applicationRate})</span>
                    )}
                  </div>
                  {entry.targetDiseases.length > 0 && (
                    <p className="text-[11px] text-slate-500">
                      {entry.targetDiseases.map((d) => t(diseaseKeyMap[d] || d)).join(' • ')}
                    </p>
                  )}
                </div>
                <a
                  href={CROP_PROTECTION_APP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-semibold text-indigo-700 hover:underline whitespace-nowrap"
                >
                  {t('cpSyncEditInCropProtection')} ↗
                </a>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Confirmed Field Symptoms Collapsible Panel */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setIsSymptomsOpen((prev) => !prev)}
          className="w-full flex items-center justify-between px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"
          aria-expanded={isSymptomsOpen}
        >
          <span>{t('protectionConfirmedSymptomsToggle')}</span>
          <ChevronDownIcon
            className={`w-4 h-4 text-slate-500 transition-transform ${
              isSymptomsOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
        {isSymptomsOpen && (
          <div className="p-3 border-t border-slate-200 space-y-2 text-xs">
            <p className="text-[11px] text-red-800 bg-red-50 border border-red-200 rounded px-2.5 py-1.5">
              {t('protectionConfirmedSymptomsDesc')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {selectedDiseases.map((d) => {
                const key = d as ExtendedDiseaseKey;
                const checked = Boolean(config.confirmedDiseaseSymptoms?.[key]);
                return (
                  <label key={d} className="flex items-center gap-2 cursor-pointer text-slate-700">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleConfirmedSymptom(key)}
                      className="h-3.5 w-3.5 text-red-600 rounded border-slate-300"
                    />
                    <span className="truncate">{t(diseaseKeyMap[d] || d)}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
