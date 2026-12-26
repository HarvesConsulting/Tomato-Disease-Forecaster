import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ExtendedDiseaseKey,
  FungicideApplicationEntry,
  FungicideApplicationStatus,
  FungicideEvaluationMode,
  FungicideMobility,
  FungicideProtectionConfig,
} from '../types';
import { formatCalendarDateDDMMYYYY } from '../services/timezoneUtils';
import { ChevronDownIcon } from './Icons';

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
    onChangeJournal(journal.filter((e) => e.id !== id));
    if (editingId === id) {
      resetDraft();
      setIsAddOpen(false);
    }
  };

  const handleToggleStatus = (id: string) => {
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

      {/* Migrated legacy date notice */}
      {migratedNotice && (
        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {t('journalMigratedLegacyNotice')}
        </p>
      )}

      {/* Harvest Consulting future integration note */}
      <p className="text-[11px] text-slate-600 bg-white/80 border border-slate-200 rounded-lg px-3 py-2">
        {t('journalHarvestConsultingNote')}
      </p>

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

      {/* Existing Journal Entries List */}
      {sortedJournal.length === 0 ? (
        <p className="text-xs text-slate-500 italic">{t('journalEmptyState')}</p>
      ) : (
        <div className="space-y-2">
          {sortedJournal.map((entry) => (
            <div
              key={entry.id}
              className="p-3 rounded-lg bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-slate-900">
                    {formatCalendarDateDDMMYYYY(entry.applicationDate)}
                    {entry.applicationTime ? ` ${entry.applicationTime}` : ''}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      entry.status === 'executed'
                        ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                        : 'bg-indigo-100 text-indigo-900 border-indigo-300'
                    }`}
                  >
                    {entry.status === 'executed'
                      ? t('journalStatusExecuted')
                      : t('journalStatusPlanned')}
                  </span>
                  {entry.productName && (
                    <span className="font-semibold text-teal-900">{entry.productName}</span>
                  )}
                  {entry.fracGroups.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px]">
                      FRAC: {entry.fracGroups.join(', ')}
                    </span>
                  )}
                </div>
                <p className="text-slate-600">
                  {entry.targetDiseases.map((d) => t(diseaseKeyMap[d] || d)).join(' • ')}
                </p>
                <p className="text-[11px] text-slate-500">
                  {t(`fungicideMobility_${entry.mobility}`)}
                  {entry.expectedProtectionDays !== null
                    ? ` • ${entry.expectedProtectionDays} ${t('blitecastDaysUnit')}`
                    : ` • ${t('protectionDurationUnknownShort')}`}
                  {entry.rainfastnessHours !== null
                    ? ` • ${t('journalRainfastShort')}: ${entry.rainfastnessHours}${t('hoursShort')}`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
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
              </div>
            </div>
          ))}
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
