import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiseaseForecastConfigDoc,
  SavedFieldProfile,
  SharedFarmProfile,
  SharedFieldPassport,
  SharedFieldSeason,
} from '../../types';
import {
  buildDiseaseForecastConfigId,
  hasValidCoordinates,
  importLocalFieldToSharedDb,
  isTomatoCropType,
  linkLocalFieldToExistingShared,
} from '../../services/harvestSharedDbService';
import { CloseIcon } from '../Icons';

interface LocalFieldsMigrationModalProps {
  isOpen: boolean;
  uid: string;
  localFields: SavedFieldProfile[];
  farms: SharedFarmProfile[];
  sharedFields: SharedFieldPassport[];
  sharedSeasons: SharedFieldSeason[];
  configs: DiseaseForecastConfigDoc[];
  onClose: () => void;
  onRemoveLocalField: (localFieldId: string) => void;
}

interface RowState {
  mode: 'link' | 'import';
  targetFarmId: string;
  targetFieldId: string;
  targetSeasonId: string;
  areaHa: string;
  country: string;
  seasonYear: string;
  copyMissingCoords: boolean;
  isBusy: boolean;
  error: string | null;
  migratedResult: { fieldId: string; seasonId: string; configId: string } | null;
}

export const LocalFieldsMigrationModal: React.FC<LocalFieldsMigrationModalProps> = ({
  isOpen,
  uid,
  localFields,
  farms,
  sharedFields,
  sharedSeasons,
  configs,
  onClose,
  onRemoveLocalField,
}) => {
  const { t } = useTranslation();
  const [rows, setRows] = useState<Record<string, RowState>>({});

  const tomatoSeasonsByField = useMemo(() => {
    const map = new Map<string, SharedFieldSeason[]>();
    for (const s of sharedSeasons) {
      if (!isTomatoCropType(s.cropType)) continue;
      const list = map.get(s.fieldId) ?? [];
      list.push(s);
      map.set(s.fieldId, list);
    }
    return map;
  }, [sharedSeasons]);

  const configById = useMemo(() => {
    const map = new Map<string, DiseaseForecastConfigDoc>();
    for (const c of configs) map.set(c.configId, c);
    return map;
  }, [configs]);

  if (!isOpen) return null;

  const defaultFarmId = farms[0]?.id ?? '';
  const currentYear = String(new Date().getFullYear());

  const getRow = (local: SavedFieldProfile): RowState => {
    if (rows[local.id]) return rows[local.id];
    const derivedYear =
      local.plantingDate && /^\d{4}/.test(local.plantingDate)
        ? local.plantingDate.slice(0, 4)
        : currentYear;
    return {
      mode: sharedFields.length > 0 ? 'link' : 'import',
      targetFarmId: defaultFarmId,
      targetFieldId: '', // NEVER auto-select or auto-merge by field name!
      targetSeasonId: '',
      areaHa: '1',
      country: 'Україна',
      seasonYear: derivedYear,
      copyMissingCoords: true,
      isBusy: false,
      error: null,
      migratedResult: null,
    };
  };

  const patchRow = (local: SavedFieldProfile, patch: Partial<RowState>) => {
    setRows((prev) => ({
      ...prev,
      [local.id]: { ...getRow(local), ...patch },
    }));
  };

  const handleLink = async (local: SavedFieldProfile) => {
    const state = getRow(local);
    const targetField = sharedFields.find((f) => f.id === state.targetFieldId);
    const fieldTomatoSeasons = targetField
      ? tomatoSeasonsByField.get(targetField.id) ?? []
      : [];
    const targetSeason = fieldTomatoSeasons.find((s) => s.seasonId === state.targetSeasonId);

    if (!targetField || !targetSeason) {
      patchRow(local, { error: t('sharedMigrationNoTomatoSeasonsForLink') });
      return;
    }

    patchRow(local, { isBusy: true, error: null });
    try {
      const existingConfig =
        configById.get(buildDiseaseForecastConfigId(targetField.id, targetSeason.seasonId)) ?? null;
      const result = await linkLocalFieldToExistingShared(uid, {
        localProfile: local,
        targetField,
        targetSeason,
        existingConfig,
        copyMissingCoordinates: state.copyMissingCoords,
      });
      patchRow(local, { isBusy: false, migratedResult: result, error: null });
    } catch (error) {
      patchRow(local, {
        isBusy: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const handleImport = async (local: SavedFieldProfile) => {
    const state = getRow(local);
    const farmId = state.targetFarmId || defaultFarmId;
    if (!farmId) {
      patchRow(local, { error: t('sharedMigrationNoFarmsForImport') });
      return;
    }
    const areaNum = Number(state.areaHa.replace(',', '.'));
    const yearNum = Number(state.seasonYear);
    if (!Number.isFinite(areaNum) || areaNum <= 0) {
      patchRow(local, { error: t('errorFillFields') });
      return;
    }

    patchRow(local, { isBusy: true, error: null });
    try {
      const result = await importLocalFieldToSharedDb(uid, {
        localProfile: local,
        farmId,
        areaHa: areaNum,
        country: state.country,
        seasonYear: Number.isFinite(yearNum) ? yearNum : new Date().getFullYear(),
      });
      patchRow(local, { isBusy: false, migratedResult: result, error: null });
    } catch (error) {
      patchRow(local, {
        isBusy: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              {t('sharedMigrationModalTitle')}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">{t('sharedMigrationModalSubtitle')}</p>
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

        <div className="p-5 overflow-y-auto space-y-4">
          {localFields.length === 0 ? (
            <p className="text-sm text-slate-600 text-center py-6">
              {t('savedFieldsEmptyTitle')}
            </p>
          ) : (
            localFields.map((local) => {
              const state = getRow(local);
              const selectedTargetField = sharedFields.find((f) => f.id === state.targetFieldId);
              const targetTomatoSeasons = selectedTargetField
                ? tomatoSeasonsByField.get(selectedTargetField.id) ?? []
                : [];
              const localHasCoords = hasValidCoordinates({
                latitude: local.lat,
                longitude: local.lon,
              });

              return (
                <div
                  key={local.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">{local.name}</h4>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {local.cultivationType === 'greenhouse'
                          ? t('wizardGreenhouseTitle')
                          : t('wizardOpenFieldTitle')}
                        {' · '}
                        {localHasCoords
                          ? `${local.lat!.toFixed(4)}, ${local.lon!.toFixed(4)}`
                          : t('coordsNotSpecified')}
                        {local.plantingDate ? ` · ${local.plantingDate}` : ''}
                      </p>
                    </div>

                    {!state.migratedResult && (
                      <div className="inline-flex rounded-lg bg-slate-200/80 p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => patchRow(local, { mode: 'link', error: null })}
                          className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                            state.mode === 'link'
                              ? 'bg-white text-emerald-800 shadow-xs'
                              : 'text-slate-600'
                          }`}
                        >
                          {t('sharedMigrationActionLink')}
                        </button>
                        <button
                          type="button"
                          onClick={() => patchRow(local, { mode: 'import', error: null })}
                          className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                            state.mode === 'import'
                              ? 'bg-white text-emerald-800 shadow-xs'
                              : 'text-slate-600'
                          }`}
                        >
                          {t('sharedMigrationActionImport')}
                        </button>
                      </div>
                    )}
                  </div>

                  {state.migratedResult ? (
                    <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5">
                      <p className="text-xs font-bold text-emerald-900">
                        {t('sharedMigrationSuccessNote', {
                          fieldId: state.migratedResult.fieldId,
                          seasonId: state.migratedResult.seasonId,
                        })}
                      </p>
                      <p className="text-xs text-emerald-800">
                        {t('sharedMigrationKeepLocalNote')}
                      </p>
                      <button
                        type="button"
                        onClick={() => onRemoveLocalField(local.id)}
                        className="px-3.5 py-2 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-100 text-xs font-bold text-emerald-900 transition-colors"
                      >
                        {t('sharedMigrationRemoveLocalBtn')}
                      </button>
                    </div>
                  ) : state.mode === 'link' ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {t('sharedMigrationTargetField')}
                          </label>
                          <select
                            value={state.targetFieldId}
                            onChange={(e) => {
                              const nextFieldId = e.target.value;
                              const firstSeason =
                                (tomatoSeasonsByField.get(nextFieldId) ?? [])[0]?.seasonId ?? '';
                              patchRow(local, {
                                targetFieldId: nextFieldId,
                                targetSeasonId: firstSeason,
                                error: null,
                              });
                            }}
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          >
                            <option value="">—</option>
                            {sharedFields.map((sf) => (
                              <option key={sf.id} value={sf.id}>
                                {sf.fieldName} ({sf.areaHa} ha)
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {t('sharedMigrationTargetSeason')}
                          </label>
                          <select
                            value={state.targetSeasonId}
                            onChange={(e) =>
                              patchRow(local, { targetSeasonId: e.target.value, error: null })
                            }
                            disabled={targetTomatoSeasons.length === 0}
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                          >
                            {targetTomatoSeasons.length === 0 ? (
                              <option value="">—</option>
                            ) : (
                              targetTomatoSeasons.map((s) => (
                                <option key={s.seasonId} value={s.seasonId}>
                                  {s.year} · {s.cropType}
                                  {s.hybridName ? ` (${s.hybridName})` : ''}
                                </option>
                              ))
                            )}
                          </select>
                        </div>
                      </div>

                      {selectedTargetField &&
                        !hasValidCoordinates(selectedTargetField) &&
                        localHasCoords && (
                          <label className="flex items-start gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={state.copyMissingCoords}
                              onChange={(e) =>
                                patchRow(local, { copyMissingCoords: e.target.checked })
                              }
                              className="mt-0.5 h-4 w-4 text-emerald-600 rounded border-slate-300"
                            />
                            <span className="text-xs text-slate-700">
                              {t('sharedMigrationCopyCoords')}
                            </span>
                          </label>
                        )}

                      <button
                        type="button"
                        disabled={state.isBusy || !state.targetFieldId || !state.targetSeasonId}
                        onClick={() => handleLink(local)}
                        className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white text-xs font-bold transition-colors"
                      >
                        {state.isBusy
                          ? t('sharedMigrationProcessing')
                          : t('sharedMigrationExecuteLinkBtn')}
                      </button>
                    </div>
                  ) : farms.length === 0 ? (
                    <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      {t('sharedMigrationNoFarmsForImport')}
                    </p>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {t('sharedMigrationTargetFarm')}
                          </label>
                          <select
                            value={state.targetFarmId || defaultFarmId}
                            onChange={(e) =>
                              patchRow(local, { targetFarmId: e.target.value, error: null })
                            }
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          >
                            {farms.map((farm) => (
                              <option key={farm.id} value={farm.id}>
                                {farm.farmName}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {t('sharedMigrationAreaHa')}
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={state.areaHa}
                            onChange={(e) => patchRow(local, { areaHa: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg tabular-nums"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {t('sharedMigrationCountry')}
                          </label>
                          <input
                            type="text"
                            value={state.country}
                            onChange={(e) => patchRow(local, { country: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {t('sharedMigrationYear')}
                          </label>
                          <input
                            type="number"
                            min={2000}
                            max={2100}
                            value={state.seasonYear}
                            onChange={(e) => patchRow(local, { seasonYear: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg tabular-nums"
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={state.isBusy}
                        onClick={() => handleImport(local)}
                        className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white text-xs font-bold transition-colors"
                      >
                        {state.isBusy
                          ? t('sharedMigrationProcessing')
                          : t('sharedMigrationExecuteImportBtn')}
                      </button>
                    </div>
                  )}

                  {state.error && (
                    <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {state.error}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
