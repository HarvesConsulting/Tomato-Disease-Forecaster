import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { format, parseISO } from 'date-fns';
import type { ProtectionInfectionRiskLevel, SavedFieldProfile } from '../types';
import { formatCalendarDateDDMMYYYY } from '../services/timezoneUtils';
import { RestartIcon } from './Icons';

interface SavedFieldsDashboardProps {
  fields: SavedFieldProfile[];
  isLoading: boolean;
  onRefreshForecast: (profile: SavedFieldProfile) => void;
  onLogTreatment: (profile: SavedFieldProfile) => void;
  onEditSettings: (profile: SavedFieldProfile) => void;
  onDeleteField: (fieldId: string) => void;
  onAddNewField: () => void;
  onOpenDetailedJournal: (profile?: SavedFieldProfile) => void;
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

export const SavedFieldsDashboard: React.FC<SavedFieldsDashboardProps> = ({
  fields,
  isLoading,
  onRefreshForecast,
  onLogTreatment,
  onEditSettings,
  onDeleteField,
  onAddNewField,
  onOpenDetailedJournal,
}) => {
  const { t } = useTranslation();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            {t('savedFieldsTitle')}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{t('savedFieldsSubtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenDetailedJournal()}
            className="px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors whitespace-nowrap"
          >
            {t('savedFieldOpenJournalBtn')}
          </button>
          <button
            type="button"
            onClick={onAddNewField}
            className="px-5 py-2.5 min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold transition-colors shadow-sm whitespace-nowrap"
          >
            + {t('savedFieldsAddNew')}
          </button>
        </div>
      </div>

      {/* Empty State */}
      {fields.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center space-y-4">
          <h3 className="text-lg font-bold text-slate-900">{t('savedFieldsEmptyTitle')}</h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">{t('savedFieldsEmptyBody')}</p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onAddNewField}
              className="px-6 py-3 min-h-[48px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm sm:text-base transition-colors shadow-sm"
            >
              + {t('savedFieldsAddNew')}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {fields.map((profile) => {
            const summary = profile.lastForecastSummary;
            const riskVisual = summary
              ? getRiskVisuals(summary.overallRiskLevel, t)
              : null;
            const cultivationLabel =
              profile.cultivationType === 'greenhouse'
                ? t('wizardGreenhouseTitle')
                : t('wizardOpenFieldTitle');
            const plantingLabel = profile.plantingDate
              ? formatCalendarDateDDMMYYYY(profile.plantingDate)
              : t('savedFieldNotSpecified');

            return (
              <article
                key={profile.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col justify-between gap-5 transition-colors hover:border-slate-300"
              >
                <div className="space-y-4">
                  {/* Title & Unboxed Metadata */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-lg font-bold text-slate-900 truncate">
                        {profile.name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                        <span>{cultivationLabel}</span>
                        <span aria-hidden="true">·</span>
                        {typeof profile.lat === 'number' && typeof profile.lon === 'number' ? (
                          <span className="font-mono">
                            {profile.lat.toFixed(4)}, {profile.lon.toFixed(4)}
                          </span>
                        ) : (
                          <span className="font-semibold text-amber-800">
                            {t('coordsNotSpecified')}
                          </span>
                        )}
                        {profile.hybrid && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{profile.hybrid}</span>
                          </>
                        )}
                      </p>
                    </div>
                    {confirmDeleteId === profile.id ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteField(profile.id);
                            setConfirmDeleteId(null);
                          }}
                          className="text-xs font-bold text-red-700 hover:text-red-900 px-2 py-1 rounded bg-red-50"
                        >
                          {t('savedFieldDeleteBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-700 px-2 py-1"
                        >
                          {t('wizardCancelEdit')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(profile.id)}
                        className="text-xs font-medium text-slate-400 hover:text-red-600 transition-colors shrink-0"
                        aria-label={t('savedFieldDeleteBtn')}
                      >
                        {t('savedFieldDeleteBtn')}
                      </button>
                    )}
                  </div>

                  {/* Risk State Strip */}
                  {riskVisual && summary ? (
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
                  ) : (
                    <div className="px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      {t('savedFieldNotUpdatedYet')}
                    </div>
                  )}

                  {/* Key Field Facts Grid */}
                  <dl className="grid grid-cols-2 gap-3 pt-1 text-xs">
                    <div>
                      <dt className="text-slate-500">{t('savedFieldPlantingDate')}</dt>
                      <dd className="mt-0.5 font-semibold text-slate-800 tabular-nums">
                        {plantingLabel}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">{t('savedFieldLastUpdated')}</dt>
                      <dd className="mt-0.5 font-semibold text-slate-800 tabular-nums">
                        {summary
                          ? formatUpdatedTimestamp(summary.updatedAtIso)
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Action Buttons: Refresh Forecast, Log Treatment, Settings */}
                <div className="pt-4 border-t border-slate-100 space-y-2.5">
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => {
                      if (typeof profile.lat !== 'number' || typeof profile.lon !== 'number') {
                        onEditSettings(profile);
                      } else {
                        onRefreshForecast(profile);
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[46px] rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white font-bold text-sm transition-colors shadow-sm"
                  >
                    <RestartIcon className="w-4 h-4 shrink-0" />
                    <span>
                      {typeof profile.lat !== 'number' || typeof profile.lon !== 'number'
                        ? t('sharedEditCoordsBtn')
                        : t('savedFieldRefreshBtn')}
                    </span>
                  </button>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => onLogTreatment(profile)}
                      className="px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap"
                    >
                      {t('savedFieldLogTreatmentBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditSettings(profile)}
                      className="px-3 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap"
                    >
                      {t('savedFieldSettingsBtn')}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
