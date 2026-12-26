import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DailyData,
  HourlyData,
  LeafWetnessReason,
  LeafWetnessState,
  WeatherMetadata,
  WeatherWarning,
  WetPeriod,
} from '../../types';
import {
  formatCalendarDateDDMMYYYY,
  formatTimestampInTimezone,
  formatUtcOffset,
} from '../../services/timezoneUtils';
import { compareLeafWetnessMethods } from '../../services/leafWetnessEngine';
import { ArrowLeftIcon } from '../Icons';

interface WeatherPageProps {
  onBack: () => void;
  hourlyData: HourlyData[];
  dailyData?: DailyData[];
  contextDailyData?: DailyData[];
  wetPeriods?: WetPeriod[];
  weatherMeta?: WeatherMetadata;
}

const FavorableCell: React.FC<{
  status: 'yes' | 'no' | 'insufficient';
  color: 'red' | 'purple' | 'green' | 'blue';
}> = ({ status, color }) => {
  const { t } = useTranslation();
  const baseClass = 'px-3 py-2 whitespace-nowrap text-sm text-center font-semibold';

  if (status === 'insufficient') {
    return (
      <td className={`${baseClass} bg-amber-50 text-amber-800 text-xs`}>
        {t('insufficientData')}
      </td>
    );
  }

  if (status === 'no') {
    return <td className={`${baseClass} text-slate-400`}>{t('favorableNo')}</td>;
  }

  let colorClass = '';
  switch (color) {
    case 'red':
      colorClass = 'bg-red-100 text-red-800';
      break;
    case 'purple':
      colorClass = 'bg-purple-100 text-purple-800';
      break;
    case 'green':
      colorClass = 'bg-emerald-100 text-emerald-800';
      break;
    case 'blue':
      colorClass = 'bg-blue-100 text-blue-800';
      break;
  }

  return <td className={`${baseClass} ${colorClass}`}>{t('favorableYes')}</td>;
};

function formatNum(val: number | null | undefined, digits: number): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toFixed(digits);
}

export function formatWeatherWarning(
  warning: WeatherWarning,
  t: (key: string, opts?: Record<string, string | number>) => string
): string {
  const start = warning.periodStart ? formatCalendarDateDDMMYYYY(warning.periodStart) : '';
  const end = warning.periodEnd ? formatCalendarDateDDMMYYYY(warning.periodEnd) : '';
  const params = {
    start,
    end,
    count: warning.count ?? 0,
  };

  switch (warning.code) {
    case 'ARCHIVE_SOURCE_UNAVAILABLE':
      return t('warningArchiveUnavailable', params);
    case 'FORECAST_SOURCE_UNAVAILABLE':
      return t('warningForecastUnavailable', params);
    case 'ARCHIVE_DELAY_GAP':
      return t('warningArchiveDelayGap', params);
    case 'MISSING_HOURS':
      return t('warningMissingHours', params);
    case 'INCOMPLETE_DATA':
      return t('warningIncompleteData', params);
    case 'PRECIPITATION_MISMATCH':
      return t('warningPrecipMismatch', params);
    case 'ARCHIVE_FUTURE_CLAMPED':
      return t('warningArchiveFutureClamped', params);
    default:
      return warning.details || '';
  }
}

function getLeafReasonKey(reason: LeafWetnessReason): string {
  switch (reason) {
    case 'rain':
      return 'lwdReasonRain';
    case 'probable_dew':
      return 'lwdReasonProbableDew';
    case 'retained_wetness':
      return 'lwdReasonRetainedWetness';
    case 'high_humidity':
      return 'lwdReasonHighHumidity';
    case 'dry':
      return 'lwdReasonDry';
    default:
      return 'lwdReasonUnknown';
  }
}

function getLeafStateBadgeClass(state: LeafWetnessState): string {
  switch (state) {
    case 'wet':
      return 'bg-blue-100 text-blue-800 border border-blue-200';
    case 'dry':
      return 'bg-slate-100 text-slate-600 border border-slate-200';
    default:
      return 'bg-amber-100 text-amber-900 border border-amber-200';
  }
}

function getLeafBarColorClass(state: LeafWetnessState): string {
  switch (state) {
    case 'wet':
      return 'bg-blue-500 text-white';
    case 'dry':
      return 'bg-slate-200 text-slate-600';
    default:
      return 'bg-amber-300 text-amber-950';
  }
}

export const WeatherPage: React.FC<WeatherPageProps> = ({
  onBack,
  hourlyData,
  dailyData = [],
  contextDailyData = [],
  wetPeriods = [],
  weatherMeta,
}) => {
  const { t } = useTranslation();
  const [showExtended, setShowExtended] = useState(false);
  const [showContext, setShowContext] = useState(false);
  const [showComparison, setShowComparison] = useState(false);
  const [showWetPeriods, setShowWetPeriods] = useState(false);

  const hasContextHours = useMemo(
    () => hourlyData.some((h) => h.isContextPeriod),
    [hourlyData]
  );

  const dailyByDate = useMemo(() => {
    const map = new Map<string, DailyData>();
    for (const d of [...contextDailyData, ...dailyData]) {
      if (d.localDate) map.set(d.localDate, d);
    }
    return map;
  }, [dailyData, contextDailyData]);

  const activeHours = useMemo(() => {
    const filtered = showContext
      ? hourlyData
      : hourlyData.filter((h) => !h.isContextPeriod);
    return filtered.length > 0 ? filtered : hourlyData;
  }, [hourlyData, showContext]);

  const groupedData = useMemo(() => {
    const groups: Record<string, HourlyData[]> = {};
    for (const hour of activeHours) {
      const dateKey =
        hour.localDate ||
        `${hour.date.getFullYear()}-${String(hour.date.getMonth() + 1).padStart(2, '0')}-${String(hour.date.getDate()).padStart(2, '0')}`;
      if (!groups[dateKey]) {
        groups[dateKey] = [];
      }
      groups[dateKey].push(hour);
    }
    return groups;
  }, [activeHours]);

  // Compute live side-by-side comparison of RH90 vs DPD + Rain on full hourly series,
  // then filter daily comparison rows to the currently visible dates
  const comparison = useMemo(() => {
    if (!showComparison || hourlyData.length === 0) return null;
    const tz = weatherMeta?.timezone || 'UTC';
    const cfg = weatherMeta?.leafWetnessConfig;
    const fullComp = compareLeafWetnessMethods(
      hourlyData,
      tz,
      { rhThreshold: cfg?.rhThreshold ?? 90 },
      {
        dpdWetThreshold: cfg?.dpdWetThreshold ?? 1.8,
        dpdDryThreshold: cfg?.dpdDryThreshold ?? 2.2,
        allowExplicitDpdFallbackToRh90: cfg?.allowExplicitDpdFallbackToRh90 ?? false,
      }
    );
    const visibleDates = new Set(Object.keys(groupedData));
    const visibleDaily = fullComp.dailyComparison.filter((row) => visibleDates.has(row.localDate));
    const totalRh90Wet = visibleDaily.reduce((s, r) => s + r.rh90WetHours, 0);
    const totalDpdWet = visibleDaily.reduce((s, r) => s + r.dpdWetHours, 0);
    const totalRh90Unknown = visibleDaily.reduce((s, r) => s + r.rh90UnknownHours, 0);
    const totalDpdUnknown = visibleDaily.reduce((s, r) => s + r.dpdUnknownHours, 0);

    return {
      ...fullComp,
      visibleDaily,
      totalRh90Wet,
      totalDpdWet,
      totalRh90Unknown,
      totalDpdUnknown,
    };
  }, [showComparison, hourlyData, groupedData, weatherMeta]);

  const visibleWetPeriods = useMemo(() => {
    const visibleDates = new Set(Object.keys(groupedData));
    return wetPeriods.filter(
      (p) => visibleDates.has(p.startLocalDate) || visibleDates.has(p.endLocalDate)
    );
  }, [wetPeriods, groupedData]);

  const sourceLabel = useMemo(() => {
    if (!weatherMeta || weatherMeta.sourcesUsed.length === 0) return '—';
    const hasArchive = weatherMeta.sourcesUsed.includes('archive');
    const hasForecast = weatherMeta.sourcesUsed.includes('forecast');
    if (hasArchive && hasForecast) return t('weatherSourceCombined');
    if (hasArchive) return t('weatherSourceArchive');
    return t('weatherSourceForecast');
  }, [weatherMeta, t]);

  const lwdConfigLabel = useMemo(() => {
    const cfg = weatherMeta?.leafWetnessConfig;
    if (!cfg) return 'RH90 (≥90%)';
    if (cfg.method === 'dpd_rain') {
      return `DPD + Rain (≤${cfg.dpdWetThreshold}°C / ≥${cfg.dpdDryThreshold}°C)`;
    }
    if (cfg.method === 'sensor') {
      return t('lwdMethodSensorTitle');
    }
    return `RH90 (≥${cfg.rhThreshold}%)`;
  }, [weatherMeta, t]);

  const completenessBadgeClass = (pct: number) => {
    if (pct >= 95) return 'text-emerald-700 bg-emerald-100';
    if (pct >= 80) return 'text-amber-800 bg-amber-100';
    return 'text-red-800 bg-red-100';
  };

  return (
    <div className="bg-white/80 backdrop-blur-xl p-4 sm:p-6 md:p-8 rounded-2xl shadow-xl border border-white/30">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="flex items-center gap-2 text-sm font-semibold bg-slate-200 hover:bg-slate-300 text-slate-800 px-4 py-2 rounded-full transition shadow-sm"
          >
            <ArrowLeftIcon className="w-4 h-4" /> {t('backToResults')}
          </button>
          <h2 className="text-xl font-bold text-slate-800">{t('weatherModalTitle')}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowComparison((prev) => !prev)}
            className={`text-xs sm:text-sm font-semibold px-3 py-1.5 rounded-full border transition ${
              showComparison
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-blue-800 border-blue-300 hover:bg-blue-50'
            }`}
          >
            {t('lwdCompareToggle')}
          </button>
          {visibleWetPeriods.length > 0 && (
            <button
              type="button"
              onClick={() => setShowWetPeriods((prev) => !prev)}
              className={`text-xs sm:text-sm font-semibold px-3 py-1.5 rounded-full border transition ${
                showWetPeriods
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-indigo-800 border-indigo-300 hover:bg-indigo-50'
              }`}
            >
              {t('lwdWetPeriodsButton', { count: visibleWetPeriods.length })}
            </button>
          )}
          {hasContextHours && (
            <button
              type="button"
              onClick={() => setShowContext((prev) => !prev)}
              className={`text-xs sm:text-sm font-semibold px-3 py-1.5 rounded-full border transition ${
                showContext
                  ? 'bg-slate-700 text-white border-slate-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {showContext ? t('weatherHideContext') : t('weatherShowContext')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowExtended((prev) => !prev)}
            className={`text-xs sm:text-sm font-semibold px-3 py-1.5 rounded-full border transition ${
              showExtended
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50'
            }`}
          >
            {showExtended ? t('weatherBasicView') : t('weatherExtendedView')}
          </button>
        </div>
      </div>

      {/* Weather Metadata Summary */}
      {weatherMeta && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <p className="text-xs font-medium text-slate-500">{t('weatherMetaTimezone')}</p>
            <p className="text-sm font-bold text-slate-800 mt-0.5">
              {weatherMeta.timezone} ({formatUtcOffset(weatherMeta.utcOffsetSeconds)})
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <p className="text-xs font-medium text-slate-500">{t('weatherMetaSource')}</p>
            <p className="text-sm font-bold text-slate-800 mt-0.5">{sourceLabel}</p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <p className="text-xs font-medium text-slate-500">{t('weatherMetaLastUpdated')}</p>
            <p className="text-sm font-bold text-slate-800 mt-0.5">
              {formatTimestampInTimezone(weatherMeta.fetchedAtUtc, weatherMeta.timezone)}
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <p className="text-xs font-medium text-slate-500">{t('weatherMetaCompleteness')}</p>
            <div className="mt-0.5 flex items-center gap-2">
              <span
                className={`inline-block text-sm font-bold px-2 py-0.5 rounded-full ${completenessBadgeClass(
                  weatherMeta.qualitySummary.completenessPercent
                )}`}
              >
                {weatherMeta.qualitySummary.completenessPercent.toFixed(1)}%
              </span>
              <span className="text-xs text-slate-500">
                ({weatherMeta.qualitySummary.totalValidCoreHours}/
                {weatherMeta.qualitySummary.totalExpectedHours}h)
              </span>
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <p className="text-xs font-medium text-slate-500">{t('lwdActiveModelLabel')}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              <p className="text-sm font-bold text-slate-800">{lwdConfigLabel}</p>
              {weatherMeta.leafWetnessConfig?.method === 'dpd_rain' && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                  {t('lwdExperimentalBadge')}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Warnings Banner */}
      {weatherMeta && weatherMeta.warnings.length > 0 && (
        <div className="mb-6 p-4 bg-amber-50 border-l-4 border-amber-500 text-amber-900 rounded-r-lg text-sm space-y-1">
          {weatherMeta.warnings.map((w, idx) => (
            <p key={`${w.code}-${idx}`}>{formatWeatherWarning(w, t)}</p>
          ))}
        </div>
      )}

      {/* RH90 vs DPD + Rain Model Comparison Panel */}
      {comparison && (
        <div className="mb-6 p-4 bg-blue-50/70 border border-blue-200 rounded-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-800">{t('lwdComparisonTitle')}</h3>
              <p className="text-xs text-slate-600">{t('lwdComparisonSubtitle')}</p>
            </div>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-white border border-blue-200 text-blue-800">
              {t('lwdAgreementLabel')}: {comparison.hourlyAgreementPercent.toFixed(1)}%
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div className="bg-white p-3 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500 font-medium">RH90 ({t('lwdTotalWetHoursLabel')})</p>
              <p className="text-xl font-bold text-blue-700">{comparison.totalRh90Wet} h</p>
              {comparison.totalRh90Unknown > 0 && (
                <p className="text-xs text-amber-700">
                  {t('insufficientData')}: {comparison.totalRh90Unknown} h
                </p>
              )}
            </div>
            <div className="bg-white p-3 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500 font-medium">
                DPD + Rain ({t('lwdTotalWetHoursLabel')})
              </p>
              <p className="text-xl font-bold text-indigo-700">{comparison.totalDpdWet} h</p>
              {comparison.totalDpdUnknown > 0 && (
                <p className="text-xs text-amber-700">
                  {t('insufficientData')}: {comparison.totalDpdUnknown} h
                </p>
              )}
            </div>
            <div className="bg-white p-3 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500 font-medium">{t('lwdDeltaHoursLabel')}</p>
              <p className="text-xl font-bold text-slate-800">
                {comparison.totalDpdWet - comparison.totalRh90Wet > 0 ? '+' : ''}
                {comparison.totalDpdWet - comparison.totalRh90Wet} h
              </p>
            </div>
          </div>

          <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-xs sm:text-sm">
              <thead className="bg-slate-100">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">{t('tableColDate')}</th>
                  <th className="px-3 py-2 text-center font-semibold text-blue-700">RH90 (h)</th>
                  <th className="px-3 py-2 text-center font-semibold text-blue-700">RH90 {t('lwdMeanWetTempShort')}</th>
                  <th className="px-3 py-2 text-center font-semibold text-indigo-700">DPD+Rain (h)</th>
                  <th className="px-3 py-2 text-center font-semibold text-indigo-700">DPD+Rain {t('lwdMeanWetTempShort')}</th>
                  <th className="px-3 py-2 text-center font-semibold text-slate-600">{t('lwdDeltaCol')}</th>
                  <th className="px-3 py-2 text-center font-semibold text-slate-600">RH≥90% (h)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {comparison.visibleDaily.map((row) => (
                  <tr key={row.localDate} className="odd:bg-white even:bg-slate-50/50">
                    <td className="px-3 py-2 font-medium text-slate-800">
                      {formatCalendarDateDDMMYYYY(row.localDate)}
                    </td>
                    <td className="px-3 py-2 text-center font-semibold text-blue-700">
                      {row.rh90WetHours}
                    </td>
                    <td className="px-3 py-2 text-center text-slate-600">
                      {row.rh90MeanWetTemp !== null ? `${row.rh90MeanWetTemp.toFixed(1)}°C` : '—'}
                    </td>
                    <td className="px-3 py-2 text-center font-semibold text-indigo-700">
                      {row.dpdWetHours}
                    </td>
                    <td className="px-3 py-2 text-center text-slate-600">
                      {row.dpdMeanWetTemp !== null ? `${row.dpdMeanWetTemp.toFixed(1)}°C` : '—'}
                    </td>
                    <td className="px-3 py-2 text-center font-semibold text-slate-700">
                      {row.wetHoursDelta > 0 ? `+${row.wetHoursDelta}` : row.wetHoursDelta}
                    </td>
                    <td className="px-3 py-2 text-center text-slate-500">{row.rh90PlusHours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Continuous Cross-Midnight Wet Periods Panel */}
      {showWetPeriods && visibleWetPeriods.length > 0 && (
        <div className="mb-6 p-4 bg-indigo-50/60 border border-indigo-200 rounded-xl space-y-3">
          <h3 className="text-base font-bold text-slate-800">{t('lwdWetPeriodsTitle')}</h3>
          <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-xs sm:text-sm">
              <thead className="bg-slate-100">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">#</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">{t('lwdPeriodStartCol')}</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">{t('lwdPeriodEndCol')}</th>
                  <th className="px-3 py-2 text-center font-semibold text-slate-600">{t('lwdDurationCol')}</th>
                  <th className="px-3 py-2 text-center font-semibold text-slate-600">{t('lwdMeanWetTempShort')}</th>
                  <th className="px-3 py-2 text-center font-semibold text-slate-600">{t('tableColPrecip')}</th>
                  <th className="px-3 py-2 text-center font-semibold text-slate-600">{t('dailySummaryCompleteness')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleWetPeriods.map((period) => (
                  <tr key={period.id} className="odd:bg-white even:bg-slate-50/50">
                    <td className="px-3 py-2 font-medium text-slate-700">
                      {period.id}
                      {period.crossesMidnight && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-semibold">
                          {t('lwdCrossesMidnightBadge')}
                        </span>
                      )}
                      {(period.isTruncatedStart || period.isTruncatedEnd) && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                          {t('lwdTruncatedBadge')}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-slate-700">
                      {formatCalendarDateDDMMYYYY(period.startLocalDate)} {period.startLocalTime}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-slate-700">
                      {formatCalendarDateDDMMYYYY(period.endLocalDate)} {period.endLocalTime}
                    </td>
                    <td className="px-3 py-2 text-center font-bold text-blue-700">
                      {period.durationHours}h
                    </td>
                    <td className="px-3 py-2 text-center text-slate-700">
                      {period.meanTemperature !== null
                        ? `${period.meanTemperature.toFixed(1)}°C (${formatNum(period.minTemperature, 1)}–${formatNum(period.maxTemperature, 1)})`
                        : '—'}
                    </td>
                    <td className="px-3 py-2 text-center text-slate-700">
                      {formatNum(period.precipitationSum, 1)}
                    </td>
                    <td className="px-3 py-2 text-center text-slate-700">
                      {period.dataCompleteness.toFixed(0)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Leaf Wetness Color Bar Legend */}
      <div className="mb-5 flex flex-wrap items-center gap-4 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
        <span className="font-semibold text-slate-700">{t('lwdColorBarLegend')}:</span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3.5 h-3.5 rounded bg-blue-500" />
          {t('lwdStateWet')}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3.5 h-3.5 rounded bg-slate-200 border border-slate-300" />
          {t('lwdStateDry')}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3.5 h-3.5 rounded bg-amber-300" />
          {t('insufficientData')}
        </span>
      </div>

      <div className="space-y-6">
        {Object.keys(groupedData).map((dateKey) => {
          const dayHours = groupedData[dateKey];
          const dayAgg = dailyByDate.get(dateKey);
          const isContextDay = dayAgg?.isContextDay ?? dayHours[0]?.isContextPeriod;

          return (
            <div key={dateKey} className="space-y-2">
              <div className="bg-slate-200 p-2.5 rounded-lg text-slate-700 sticky top-[70px] z-10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-semibold">
                    {formatCalendarDateDDMMYYYY(dateKey)}
                  </h3>
                  {isContextDay && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-600 text-white">
                      {t('weatherContextBadge')}
                    </span>
                  )}
                  {dayAgg && dayAgg.expectedHours !== 24 && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                      {t('dailySummaryDstHours', { hours: dayAgg.expectedHours })}
                    </span>
                  )}
                </div>

                {dayAgg && (
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                    <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-semibold">
                      {t('lwdDailyWetHours')}: {dayAgg.totalWetHours}h
                      {dayAgg.maxConsecutiveWetHours > 0
                        ? ` (${t('lwdDailyMaxStreak', { hours: dayAgg.maxConsecutiveWetHours })})`
                        : ''}
                    </span>
                    <span>
                      {t('lwdDailyMeanWetTemp')}:{' '}
                      <strong>
                        {dayAgg.meanWetTemperature !== null
                          ? `${dayAgg.meanWetTemperature.toFixed(1)}°C`
                          : '—'}
                      </strong>
                    </span>
                    <span>
                      {t('dailySummaryTemp')}:{' '}
                      <strong>
                        {formatNum(dayAgg.minTemp, 1)} / {formatNum(dayAgg.maxTemp, 1)}°C
                      </strong>
                    </span>
                    <span>
                      {t('dailySummaryPrecip')}:{' '}
                      <strong>{formatNum(dayAgg.precipitationSum, 1)} mm</strong>
                    </span>
                    <span>
                      {t('dailySummaryRh90')}: <strong>{dayAgg.rh90Hours}h</strong>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-semibold ${completenessBadgeClass(
                        dayAgg.dataCompleteness ?? dayAgg.completenessPercent
                      )}`}
                    >
                      {t('dailySummaryCompleteness')}:{' '}
                      {(dayAgg.dataCompleteness ?? dayAgg.completenessPercent).toFixed(0)}%
                    </span>
                  </div>
                )}
              </div>

              {/* Hourly Leaf Wetness Color Scale */}
              <div className="bg-white border border-slate-200 rounded-lg p-2 shadow-sm">
                <div className="flex gap-0.5 overflow-x-auto">
                  {dayHours.map((hour, idx) => {
                    const state = hour.leafWetnessState ?? 'unknown';
                    const reasonLabel = t(getLeafReasonKey(hour.leafWetnessReason ?? 'unknown'));
                    const tooltipText = [
                      `${hour.localTimeLabel || `${String(hour.hour).padStart(2, '0')}:00`}`,
                      `${state === 'wet' ? t('lwdStateWet') : state === 'dry' ? t('lwdStateDry') : t('insufficientData')} (${reasonLabel})`,
                      `T: ${formatNum(hour.temperature, 1)}°C`,
                      `Td: ${formatNum(hour.dewPoint, 1)}°C`,
                      `DPD: ${formatNum(hour.dewPointDepression, 1)}°C`,
                      `RH: ${formatNum(hour.humidity, 0)}%`,
                      `P: ${formatNum(hour.precipitation, 1)}mm`,
                      hour.consecutiveWetHours > 0 ? `LWD: ${hour.consecutiveWetHours}h` : '',
                    ]
                      .filter(Boolean)
                      .join(' | ');

                    return (
                      <div
                        key={hour.timestampUtc ?? idx}
                        title={tooltipText}
                        className={`flex-1 min-w-[24px] h-7 rounded-sm flex items-center justify-center text-[10px] font-semibold select-none ${getLeafBarColorClass(
                          state
                        )}`}
                      >
                        {String(hour.localHour ?? hour.hour).padStart(2, '0')}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="overflow-x-auto border rounded-lg bg-white shadow-sm">
                <table className="min-w-full divide-y divide-slate-200">
                  <thead className="bg-slate-100">
                    <tr>
                      <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">
                        {t('tableColHour')}
                      </th>
                      <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">
                        {t('tableColTemp')}
                      </th>
                      <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">
                        {t('tableColDewPoint')}
                      </th>
                      <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">
                        {t('tableColDpd')}
                      </th>
                      <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">
                        {t('tableColHumidity')}
                      </th>
                      <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">
                        {t('tableColPrecip')}
                      </th>
                      <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">
                        {t('tableColLeafState')}
                      </th>
                      <th scope="col" className="px-3 py-3 text-center text-xs font-semibold text-slate-600 uppercase">
                        {t('tableColWetDuration')}
                      </th>
                      {showExtended && (
                        <>
                          <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">
                            {t('tableColWind')}
                          </th>
                          <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">
                            {t('tableColWindGusts')}
                          </th>
                          <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">
                            {t('tableColSolarRadiation')}
                          </th>
                          <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">
                            {t('tableColVpd')}
                          </th>
                          <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">
                            {t('tableColSource')}
                          </th>
                        </>
                      )}
                      <th scope="col" className="px-3 py-3 text-center text-xs font-semibold text-red-600 uppercase">
                        {t('diseaseLateBlight')}
                      </th>
                      <th scope="col" className="px-3 py-3 text-center text-xs font-semibold text-purple-600 uppercase">
                        {t('diseaseGrayMold')}
                      </th>
                      <th scope="col" className="px-3 py-3 text-center text-xs font-semibold text-emerald-600 uppercase">
                        {t('diseaseAlternaria')}
                      </th>
                      <th scope="col" className="px-3 py-3 text-center text-xs font-semibold text-blue-600 uppercase">
                        {t('diseaseBacteriosis')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-slate-200">
                    {dayHours.map((hour, index) => {
                      const state = hour.leafWetnessState ?? 'unknown';
                      const canEvaluateDisease =
                        hour.temperature !== null && state !== 'unknown';
                      const isWet = canEvaluateDisease && state === 'wet';
                      const temp = hour.temperature;

                      const lateBlightStatus: 'yes' | 'no' | 'insufficient' = !canEvaluateDisease
                        ? 'insufficient'
                        : isWet && temp! >= 13 && temp! <= 26
                          ? 'yes'
                          : 'no';
                      const grayMoldStatus: 'yes' | 'no' | 'insufficient' = !canEvaluateDisease
                        ? 'insufficient'
                        : isWet && temp! >= 15 && temp! <= 28
                          ? 'yes'
                          : 'no';
                      const alternariaStatus: 'yes' | 'no' | 'insufficient' = !canEvaluateDisease
                        ? 'insufficient'
                        : isWet && temp! >= 15 && temp! <= 30
                          ? 'yes'
                          : 'no';
                      const bacteriosisStatus: 'yes' | 'no' | 'insufficient' = !canEvaluateDisease
                        ? 'insufficient'
                        : isWet && temp! >= 20 && temp! <= 32
                          ? 'yes'
                          : 'no';

                      const stateText =
                        state === 'wet'
                          ? t('lwdStateWet')
                          : state === 'dry'
                            ? t('lwdStateDry')
                            : t('insufficientData');
                      const reasonText = t(getLeafReasonKey(hour.leafWetnessReason ?? 'unknown'));

                      return (
                        <tr
                          key={hour.timestampUtc ?? index}
                          className="odd:bg-white even:bg-slate-50/50 hover:bg-blue-50/50 transition-colors"
                        >
                          <td className="px-3 py-2 whitespace-nowrap text-sm font-medium text-slate-800">
                            {hour.localTimeLabel || `${String(hour.hour).padStart(2, '0')}:00`}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-sm text-slate-600">
                            {formatNum(hour.temperature, 1)}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-sm text-slate-600">
                            {formatNum(hour.dewPoint, 1)}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-sm text-slate-600">
                            {formatNum(hour.dewPointDepression, 1)}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-sm text-slate-600">
                            {formatNum(hour.humidity, 0)}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-sm text-slate-600">
                            {formatNum(hour.precipitation, 1)}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-xs">
                            <span
                              title={reasonText}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${getLeafStateBadgeClass(
                                state
                              )}`}
                            >
                              <span>{stateText}</span>
                              {state === 'wet' && (
                                <span className="font-normal opacity-80">({reasonText})</span>
                              )}
                            </span>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-sm text-center font-semibold text-blue-700">
                            {hour.consecutiveWetHours > 0 ? `${hour.consecutiveWetHours}h` : '—'}
                          </td>
                          {showExtended && (
                            <>
                              <td className="px-3 py-2 whitespace-nowrap text-sm text-slate-600">
                                {formatNum(hour.windspeed, 1)}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap text-sm text-slate-600">
                                {formatNum(hour.windGusts, 1)}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap text-sm text-slate-600">
                                {formatNum(hour.shortwaveRadiation, 0)}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap text-sm text-slate-600">
                                {formatNum(hour.vapourPressureDeficit, 2)}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap text-xs text-slate-500">
                                {hour.source === 'archive'
                                  ? t('archiveButton')
                                  : t('forecastButton')}
                              </td>
                            </>
                          )}
                          <FavorableCell status={lateBlightStatus} color="red" />
                          <FavorableCell status={grayMoldStatus} color="purple" />
                          <FavorableCell status={alternariaStatus} color="green" />
                          <FavorableCell status={bacteriosisStatus} color="blue" />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};