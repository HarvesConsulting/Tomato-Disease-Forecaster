import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { format, parseISO } from 'date-fns';
import type {
  DiseaseForecastConfigDoc,
  ProtectionInfectionRiskLevel,
  SharedFarmProfile,
  SharedFieldPassport,
  SharedFieldSeason,
} from '../types';
import {
  autoFillForecastContextFromShared,
  buildDiseaseForecastConfigId,
  hasValidCoordinates,
  isTomatoCropType,
} from '../services/harvestSharedDbService';
import { CROP_PROTECTION_APP_URL } from '../firebase';
import { formatCalendarDateDDMMYYYY } from '../services/timezoneUtils';
import { RestartIcon } from './Icons';

interface SharedFieldsWorkspaceProps {
  userDisplayName: string;
  userEmail: string;
  farms: SharedFarmProfile[];
  fields: SharedFieldPassport[];
  seasons: SharedFieldSeason[];
  configs: DiseaseForecastConfigDoc[];
  selectedFarmId: string;
  selectedSeasonByField: Record<string, string>;
  isLoadingData: boolean;
  isForecastLoading: boolean;
  dbError: string | null;
  localFieldsCount: number;
  isDemoMode?: boolean;
  isSigningIn?: boolean;
  syncedExecutedCountByFieldSeason?: Record<string, number>;
  onSelectFarm: (farmId: string) => void;
  onSelectSeasonForField: (fieldId: string, seasonId: string) => void;
  onRunForecast: (field: SharedFieldPassport, season: SharedFieldSeason) => void;
  onConfigureForecast: (field: SharedFieldPassport, season: SharedFieldSeason) => void;
  onLogTreatment: (field: SharedFieldPassport, season?: SharedFieldSeason) => void;
  onOpenFieldJournal?: (field: SharedFieldPassport, season?: SharedFieldSeason) => void;
  onOpenMigrationModal: () => void;
  onStartOneTimeForecast: () => void;
  onOpenDetailedJournal: () => void;
  onSignInWithGoogle?: () => void;
  onSwitchAccount: () => void;
  onSignOut: () => void;
}

function getRiskVisuals(
  level: ProtectionInfectionRiskLevel | undefined,
  t: (key: string) => string
): { label: string; textClass: string; surfaceClass: string; borderClass: string } {
  if (level === 'high') {
    return {
      label: t('simpleResStatusHigh'),
      textClass: 'text-red-800',
      surfaceClass: 'bg-red-50',
      borderClass: 'border-red-200',
    };
  }
  if (level === 'moderate') {
    return {
      label: t('simpleResStatusModerate'),
      textClass: 'text-amber-900',
      surfaceClass: 'bg-amber-50',
      borderClass: 'border-amber-200',
    };
  }
  if (level === 'low') {
    return {
      label: t('simpleResStatusLow'),
      textClass: 'text-emerald-800',
      surfaceClass: 'bg-emerald-50',
      borderClass: 'border-emerald-200',
    };
  }
  return {
    label: t('simpleResStatusUnknown'),
    textClass: 'text-slate-700',
    surfaceClass: 'bg-slate-100',
    borderClass: 'border-slate-200',
  };
}

function formatUpdatedTimestamp(iso: string): string {
  try {
    return format(parseISO(iso), 'dd.MM.yyyy HH:mm');
  } catch {
    return iso.slice(0, 10);
  }
}

export const SharedFieldsWorkspace: React.FC<SharedFieldsWorkspaceProps> = ({
  userDisplayName,
  userEmail,
  farms,
  fields,
  seasons,
  configs,
  selectedFarmId,
  selectedSeasonByField,
  isLoadingData,
  isForecastLoading,
  dbError,
  localFieldsCount,
  isDemoMode = false,
  isSigningIn = false,
  syncedExecutedCountByFieldSeason,
  onSelectFarm,
  onSelectSeasonForField,
  onRunForecast,
  onConfigureForecast,
  onLogTreatment,
  onOpenFieldJournal,
  onOpenMigrationModal,
  onStartOneTimeForecast,
  onOpenDetailedJournal,
  onSignInWithGoogle,
  onSwitchAccount,
  onSignOut,
}) => {
  const { t } = useTranslation();

  const configById = useMemo(() => {
    const map = new Map<string, DiseaseForecastConfigDoc>();
    for (const c of configs) {
      map.set(c.configId, c);
    }
    return map;
  }, [configs]);

  const seasonsByField = useMemo(() => {
    const map = new Map<string, SharedFieldSeason[]>();
    for (const s of seasons) {
      const list = map.get(s.fieldId) ?? [];
      list.push(s);
      map.set(s.fieldId, list);
    }
    return map;
  }, [seasons]);

  const visibleFields = useMemo(() => {
    if (!selectedFarmId || selectedFarmId === '__all__') return fields;
    return fields.filter((f) => f.farmId === selectedFarmId);
  }, [fields, selectedFarmId]);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header & Account Sync Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-emerald-700">
            {isDemoMode
              ? `${t('demoBannerLabel')} · ${userDisplayName || 'Harvest Demo Agro'}`
              : `${t('sharedAuthConnectedLabel')} · ${userDisplayName || userEmail}`}
          </p>
          <h2 className="mt-0.5 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            {t('sharedWorkspaceTitle')}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isDemoMode ? t('demoWorkspaceSubtitle') : t('sharedWorkspaceSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onStartOneTimeForecast}
            className="px-4 py-2.5 min-h-[42px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
          >
            {t('sharedOneTimeForecastBtn')}
          </button>
          <button
            type="button"
            onClick={onOpenDetailedJournal}
            className="px-4 py-2.5 min-h-[42px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
          >
            {t('savedFieldOpenJournalBtn')}
          </button>
          {isDemoMode && onSignInWithGoogle ? (
            <button
              type="button"
              disabled={isSigningIn}
              onClick={onSignInWithGoogle}
              className="inline-flex items-center justify-center px-4 py-2.5 min-h-[42px] rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white text-xs sm:text-sm font-bold transition-colors shadow-xs whitespace-nowrap"
            >
              {isSigningIn ? t('sharedAuthSigningIn') : t('demoBannerSignInBtn')}
            </button>
          ) : (
            <a
              href={CROP_PROTECTION_APP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center px-4 py-2.5 min-h-[42px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold transition-colors shadow-xs whitespace-nowrap"
            >
              + {t('sharedAddFieldInCropProtection')}
            </a>
          )}
        </div>
      </div>

      {/* Local Fields Migration Notice (non-destructive) */}
      {localFieldsCount > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-amber-950">
              {t('sharedMigrationBannerTitle', { count: localFieldsCount })}
            </h3>
            <p className="text-xs text-amber-900 leading-relaxed">
              {t('sharedMigrationBannerBody')}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenMigrationModal}
            className="px-4 py-2.5 min-h-[42px] rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0"
          >
            {t('sharedMigrationOpenBtn')}
          </button>
        </div>
      )}

      {/* Database Error Notice */}
      {dbError && (
        <div className="p-4 sm:p-5 rounded-2xl bg-red-50 border border-red-200 space-y-2">
          <h3 className="text-sm font-bold text-red-900">{t('sharedDbErrorTitle')}</h3>
          <p className="text-xs text-red-800">{t('sharedDbPermissionHint')}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={onSwitchAccount}
              className="px-3.5 py-2 rounded-lg bg-white border border-red-300 text-xs font-semibold text-red-900 hover:bg-red-100 transition-colors"
            >
              {t('sharedAuthSwitchAccount')}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              {t('sharedAuthSignOut')}
            </button>
          </div>
        </div>
      )}

      {/* Farm Selector Bar */}
      {farms.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 flex-1 min-w-0">
            <label
              htmlFor="shared-farm-select"
              className="text-xs font-bold text-slate-600 whitespace-nowrap"
            >
              {t('sharedFarmSelectLabel')}
            </label>
            <select
              id="shared-farm-select"
              value={selectedFarmId}
              onChange={(e) => onSelectFarm(e.target.value)}
              className="w-full sm:max-w-sm px-3.5 py-2.5 text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {farms.length > 1 && (
                <option value="__all__">{t('sharedAllFarmsOption')}</option>
              )}
              {farms.map((farm) => (
                <option key={farm.id} value={farm.id}>
                  {farm.farmName}
                  {farm.region ? ` — ${farm.region}` : ''}
                </option>
              ))}
            </select>
          </div>

          <p className="text-xs text-slate-500 tabular-nums">
            {visibleFields.length} {t('savedFieldsTitle').toLowerCase()}
          </p>
        </div>
      )}

      {/* Loading / Empty / Field Grid */}
      {isLoadingData ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-600">
          {t('sharedLoadingData')}
        </div>
      ) : farms.length === 0 && fields.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center space-y-4">
          <h3 className="text-lg font-bold text-slate-900">{t('sharedEmptyFarmsTitle')}</h3>
          <p className="text-sm text-slate-600 max-w-xl mx-auto leading-relaxed">
            {t('sharedEmptyFarmsBody')}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <a
              href={CROP_PROTECTION_APP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-3 min-h-[46px] inline-flex items-center rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm transition-colors shadow-xs"
            >
              + {t('sharedAddFieldInCropProtection')}
            </a>
            <button
              type="button"
              onClick={onStartOneTimeForecast}
              className="px-5 py-3 min-h-[46px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm transition-colors"
            >
              {t('sharedOneTimeForecastBtn')}
            </button>
          </div>
        </div>
      ) : visibleFields.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center space-y-4">
          <h3 className="text-lg font-bold text-slate-900">{t('sharedEmptyFieldsTitle')}</h3>
          <p className="text-sm text-slate-600 max-w-lg mx-auto">{t('sharedEmptyFieldsBody')}</p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <a
              href={CROP_PROTECTION_APP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-2.5 min-h-[44px] inline-flex items-center rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm transition-colors"
            >
              + {t('sharedAddFieldInCropProtection')}
            </a>
            <button
              type="button"
              onClick={onStartOneTimeForecast}
              className="px-5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm transition-colors"
            >
              {t('sharedOneTimeForecastBtn')}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {visibleFields.map((field) => {
            const fieldSeasons = seasonsByField.get(field.id) ?? [];
            const chosenSeasonId =
              selectedSeasonByField[field.id] &&
              fieldSeasons.some((s) => s.seasonId === selectedSeasonByField[field.id])
                ? selectedSeasonByField[field.id]
                : (fieldSeasons.find((s) => isTomatoCropType(s.cropType)) ?? fieldSeasons[0])
                    ?.seasonId ?? '';

            const activeSeason =
              fieldSeasons.find((s) => s.seasonId === chosenSeasonId) ?? null;

            const activeConfig = activeSeason
              ? configById.get(buildDiseaseForecastConfigId(field.id, activeSeason.seasonId)) ?? null
              : null;

            const autoFilled = activeSeason
              ? autoFillForecastContextFromShared(field, activeSeason, activeConfig)
              : null;

            const coordsReady = hasValidCoordinates(field);
            const isTomato = activeSeason ? isTomatoCropType(activeSeason.cropType) : false;
            const summary = activeConfig?.lastForecastSummary ?? null;
            const riskVisual = summary ? getRiskVisuals(summary.overallRiskLevel, t) : null;
            const syncedExecutedCount =
              activeSeason && isTomato
                ? syncedExecutedCountByFieldSeason?.[`${field.id}::${activeSeason.seasonId}`] ?? 0
                : 0;
            const cultivationLabel =
              field.cultivationType === 'greenhouse'
                ? t('wizardGreenhouseTitle')
                : t('wizardOpenFieldTitle');

            return (
              <article
                key={field.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col justify-between gap-5 transition-colors hover:border-slate-300"
              >
                <div className="space-y-4">
                  {/* Field Title & Unboxed Passport Metadata */}
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-lg font-bold text-slate-900 truncate">
                        {field.fieldName}
                      </h3>
                      {field.areaHa > 0 && (
                        <span className="text-xs font-semibold text-slate-500 tabular-nums shrink-0">
                          {field.areaHa} ha
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                      <span>{cultivationLabel}</span>
                      <span aria-hidden="true">·</span>
                      {coordsReady ? (
                        <span className="font-mono">
                          {field.latitude!.toFixed(4)}, {field.longitude!.toFixed(4)}
                        </span>
                      ) : (
                        <span className="font-semibold text-amber-800">
                          {t('coordsNotSpecified')}
                        </span>
                      )}
                      {field.region && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{field.region}</span>
                        </>
                      )}
                    </p>
                  </div>

                  {/* Season Selector */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor={`season-select-${field.id}`}
                      className="block text-xs font-semibold text-slate-700"
                    >
                      {t('sharedFieldSeasonLabel')}
                    </label>
                    {fieldSeasons.length === 0 ? (
                      <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                        {t('sharedNoSeasonsForField')}
                      </p>
                    ) : (
                      <select
                        id={`season-select-${field.id}`}
                        value={chosenSeasonId}
                        onChange={(e) => onSelectSeasonForField(field.id, e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        {fieldSeasons.map((s) => (
                          <option key={s.seasonId} value={s.seasonId}>
                            {s.year} · {s.cropType}
                            {s.hybridName ? ` (${s.hybridName})` : ''}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Tomato-only eligibility or Missing Coordinates Notice */}
                  {activeSeason && !isTomato && (
                    <div className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-700">
                      <p className="font-bold text-slate-800">{t('sharedNonTomatoBadge')}</p>
                      <p className="mt-0.5 text-slate-600">{t('sharedTomatoOnlyNotice')}</p>
                    </div>
                  )}

                  {activeSeason && isTomato && !coordsReady && (
                    <div className="px-3.5 py-2.5 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900">
                      <p className="font-bold">{t('sharedMissingCoordsBadge')}</p>
                      <p className="mt-0.5">{t('coordsRequiredBeforeForecast')}</p>
                    </div>
                  )}

                  {/* Risk State Strip (when forecast already exists for this field + season) */}
                  {activeSeason && isTomato && riskVisual && summary && (
                    <div
                      className={`px-4 py-3 rounded-xl border ${riskVisual.surfaceClass} ${riskVisual.borderClass} flex flex-wrap items-center justify-between gap-2`}
                    >
                      <span className={`text-sm font-bold ${riskVisual.textClass}`}>
                        {riskVisual.label}
                      </span>
                      <span className="text-xs text-slate-600 tabular-nums">
                        {summary.treatmentsRecommendedCount > 0 && summary.nextSprayDate
                          ? t('simpleResRecommendedDate', { date: summary.nextSprayDate })
                          : t('simpleResNeedNone')}
                      </span>
                    </div>
                  )}

                  {/* Crop Protection Synced Actual Treatments Strip */}
                  {activeSeason && isTomato && syncedExecutedCount > 0 && (
                    <div className="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-emerald-900 tabular-nums">
                        {t('cpWorkspaceSyncedBadge', { count: syncedExecutedCount })}
                      </span>
                      {onOpenFieldJournal && (
                        <button
                          type="button"
                          onClick={() => onOpenFieldJournal(field, activeSeason)}
                          className="font-bold text-emerald-800 hover:text-emerald-950 underline whitespace-nowrap"
                        >
                          {t('cpWorkspaceJournalBtn')}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Auto-filled Field & Season Facts (honest: never fabricated) */}
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 pt-1 text-xs">
                    <div>
                      <dt className="text-slate-500">{t('savedFieldPlantingDate')}</dt>
                      <dd className="mt-0.5 font-semibold text-slate-800 tabular-nums">
                        {autoFilled?.plantingDate
                          ? formatCalendarDateDDMMYYYY(autoFilled.plantingDate)
                          : t('sharedNotSpecified')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">{t('sharedFieldCropStageLabel')}</dt>
                      <dd className="mt-0.5 font-semibold text-slate-800 truncate">
                        {autoFilled?.rawCropStage || t('sharedNotSpecified')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">{t('sharedFieldIrrigationLabel')}</dt>
                      <dd className="mt-0.5 font-semibold text-slate-800 truncate">
                        {field.irrigationType || t('sharedNotSpecified')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">
                        {summary ? t('savedFieldLastUpdated') : t('sharedFieldTimezoneLabel')}
                      </dt>
                      <dd className="mt-0.5 font-semibold text-slate-800 truncate tabular-nums">
                        {summary
                          ? formatUpdatedTimestamp(summary.updatedAtIso)
                          : field.timezone}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Action Buttons */}
                <div className="pt-4 border-t border-slate-100 space-y-2.5">
                  <button
                    type="button"
                    disabled={isForecastLoading || !activeSeason || !isTomato}
                    onClick={() => {
                      if (activeSeason && isTomato) {
                        onRunForecast(field, activeSeason);
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[46px] rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:text-slate-500 text-white font-bold text-sm transition-colors shadow-xs"
                  >
                    <RestartIcon className="w-4 h-4 shrink-0" />
                    <span>
                      {!coordsReady && activeSeason && isTomato
                        ? t('sharedEditCoordsBtn')
                        : summary
                        ? t('sharedRefreshForecastBtn')
                        : t('sharedCreateForecastBtn')}
                    </span>
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={!activeSeason || !isTomato}
                      onClick={() => onLogTreatment(field, activeSeason ?? undefined)}
                      className="px-3 py-2.5 min-h-[42px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap"
                    >
                      {t('savedFieldLogTreatmentBtn')}
                    </button>
                    <button
                      type="button"
                      disabled={!activeSeason || !isTomato}
                      onClick={() => {
                        if (activeSeason && isTomato) {
                          onConfigureForecast(field, activeSeason);
                        }
                      }}
                      className="px-3 py-2.5 min-h-[42px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap"
                    >
                      {t('sharedConfigureForecastBtn')}
                    </button>
                  </div>

                  {onOpenFieldJournal && activeSeason && isTomato && (
                    <button
                      type="button"
                      onClick={() => onOpenFieldJournal(field, activeSeason)}
                      className="w-full px-3 py-2 min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors"
                    >
                      {t('cpWorkspaceJournalBtn')}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
