import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  BlitecastDailyPoint,
  BlitecastForecastResult,
  BlitecastMatrixLevel,
  BlitecastRiskStatus,
  DiseaseProtectionEvaluation,
} from '../types';
import { formatCalendarDateDDMMYYYY } from '../services/timezoneUtils';
import { ProtectionStatusBlock } from './ProtectionStatusBlock';

interface BlitecastSectionProps {
  blitecast: BlitecastForecastResult;
  protection?: DiseaseProtectionEvaluation | null;
}

function getRiskStatusBadgeClass(status: BlitecastRiskStatus): string {
  switch (status) {
    case 'confirmed_disease_alert':
      return 'bg-red-700 text-white border-red-800';
    case 'high_pressure':
      return 'bg-red-100 text-red-900 border-red-300';
    case 'elevated_pressure':
      return 'bg-orange-100 text-orange-900 border-orange-300';
    case 'first_signal_reached':
    case 'warning':
      return 'bg-amber-100 text-amber-900 border-amber-300';
    case 'no_signal':
    case 'pre_threshold':
    default:
      return 'bg-emerald-100 text-emerald-900 border-emerald-300';
  }
}

function getRiskStatusLabelKey(status: BlitecastRiskStatus): string {
  switch (status) {
    case 'confirmed_disease_alert':
      return 'blitecastStatusConfirmedAlert';
    case 'high_pressure':
      return 'blitecastStatusHighPressure';
    case 'elevated_pressure':
      return 'blitecastStatusElevatedPressure';
    case 'warning':
      return 'blitecastStatusWarning';
    case 'first_signal_reached':
      return 'blitecastStatusFirstSignal';
    case 'no_signal':
      return 'blitecastStatusNoSignal';
    case 'pre_threshold':
    default:
      return 'blitecastStatusPreThreshold';
  }
}

function getMatrixLevelBadge(level: BlitecastMatrixLevel): string {
  switch (level) {
    case 2:
      return 'bg-red-100 text-red-800 border-red-300';
    case 1:
      return 'bg-orange-100 text-orange-800 border-orange-300';
    case 0:
      return 'bg-amber-100 text-amber-800 border-amber-300';
    case -1:
    default:
      return 'bg-slate-100 text-slate-700 border-slate-300';
  }
}

export const BlitecastSection: React.FC<BlitecastSectionProps> = ({
  blitecast,
  protection,
}) => {
  const { t } = useTranslation();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [showFullSeason, setShowFullSeason] = useState(false);
  const [activeTab, setActiveTab] = useState<'daily' | 'periods'>('daily');

  const chartSeries: BlitecastDailyPoint[] = useMemo(() => {
    if (showFullSeason) return blitecast.dailySeries;
    // Show recent context (up to 14 days prior) + display window so threshold crossing & trend are clear
    if (blitecast.dailySeries.length <= 35) return blitecast.dailySeries;
    return blitecast.dailySeries.slice(-35);
  }, [blitecast.dailySeries, showFullSeason]);

  const tableSeries = useMemo(() => {
    return showFullSeason ? blitecast.dailySeries : blitecast.displaySeries;
  }, [blitecast.dailySeries, blitecast.displaySeries, showFullSeason]);

  // SVG Chart Geometry
  const chartWidth = 760;
  const chartHeight = 250;
  const padLeft = 46;
  const padRight = 24;
  const padTop = 22;
  const padBottom = 42;
  const innerWidth = chartWidth - padLeft - padRight;
  const innerHeight = chartHeight - padTop - padBottom;

  const maxY = useMemo(() => {
    const maxCum = chartSeries.reduce((m, d) => Math.max(m, d.cumulativeSV), 0);
    const maxDaily = chartSeries.reduce((m, d) => Math.max(m, d.dailySV), 0);
    const top = Math.max(blitecast.wallinThresholdSV + 4, maxCum + 3, maxDaily + 3, 22);
    return Math.ceil(top / 5) * 5;
  }, [chartSeries, blitecast.wallinThresholdSV]);

  const xPos = (index: number): number => {
    if (chartSeries.length <= 1) return padLeft + innerWidth / 2;
    return padLeft + (index / (chartSeries.length - 1)) * innerWidth;
  };

  const yPos = (value: number): number => {
    const clamped = Math.max(0, Math.min(maxY, value));
    return padTop + innerHeight - (clamped / maxY) * innerHeight;
  };

  const barWidth = useMemo(() => {
    if (chartSeries.length <= 1) return 18;
    const spacing = innerWidth / chartSeries.length;
    return Math.max(4, Math.min(18, spacing * 0.52));
  }, [chartSeries.length, innerWidth]);

  const { historicalPath, forecastPath, forecastStartIdx } = useMemo(() => {
    const histPts: string[] = [];
    const fcPts: string[] = [];
    let lastHistCoord: string | null = null;
    let firstFcIdx: number | null = null;

    chartSeries.forEach((d, idx) => {
      const coord = `${xPos(idx).toFixed(1)},${yPos(d.cumulativeSV).toFixed(1)}`;
      if (!d.isForecast) {
        histPts.push(coord);
        lastHistCoord = coord;
      } else {
        if (firstFcIdx === null) firstFcIdx = idx;
        if (fcPts.length === 0 && lastHistCoord) {
          fcPts.push(lastHistCoord);
        }
        fcPts.push(coord);
      }
    });

    return {
      historicalPath: histPts.length >= 2 ? `M${histPts.join(' L')}` : '',
      forecastPath: fcPts.length >= 2 ? `M${fcPts.join(' L')}` : '',
      forecastStartIdx: firstFcIdx,
    };
  }, [chartSeries, innerWidth, innerHeight, maxY]);

  const yTicks = useMemo(() => {
    const step = maxY <= 25 ? 5 : maxY <= 50 ? 10 : 15;
    const arr: number[] = [];
    for (let v = 0; v <= maxY; v += step) arr.push(v);
    return arr;
  }, [maxY]);

  const xTickIndices = useMemo(() => {
    if (chartSeries.length === 0) return [];
    const step = chartSeries.length <= 10 ? 1 : Math.ceil(chartSeries.length / 8);
    const arr: number[] = [];
    for (let i = 0; i < chartSeries.length; i += step) arr.push(i);
    if (arr[arr.length - 1] !== chartSeries.length - 1) {
      arr.push(chartSeries.length - 1);
    }
    return arr;
  }, [chartSeries]);

  const hoveredDay = hoveredIdx !== null ? chartSeries[hoveredIdx] ?? null : null;

  const formatWarningText = (
    code: BlitecastForecastResult['qualitySummary']['warnings'][number]
  ): string => {
    switch (code) {
      case 'VEGETATION_START_MISSING':
        return t('blitecastWarnVegetationStartMissing');
      case 'INCOMPLETE_HISTORY_COVERAGE':
        return t('blitecastWarnIncompleteHistory', {
          earliest: blitecast.qualitySummary.earliestAvailableDate
            ? formatCalendarDateDDMMYYYY(blitecast.qualitySummary.earliestAvailableDate)
            : '—',
        });
      case 'MISSING_HOURLY_DATA':
        return t('blitecastWarnMissingHourly', {
          hours:
            blitecast.qualitySummary.totalMissingHours +
            blitecast.qualitySummary.unknownHumidityHours,
        });
      case 'INCOMPLETE_HYRE_WINDOW':
        return t('blitecastWarnIncompleteHyre', {
          days: blitecast.qualitySummary.incompleteHyreDaysCount,
        });
      case 'ONGOING_PRELIMINARY_PERIOD':
        return t('blitecastWarnOngoingPeriod');
    }
  };

  const renderExplanationText = (): string => {
    switch (blitecast.explanationCode) {
      case 'confirmed_nearby':
        return t('blitecastExplainConfirmedNearby');
      case 'high_pressure':
        return t('blitecastExplainHighPressure', {
          sv7: blitecast.projectedLast7DaysSV,
          hyre7: blitecast.projectedLast7DaysHyreDays,
        });
      case 'elevated_pressure':
        return t('blitecastExplainElevatedPressure', {
          sv7: blitecast.projectedLast7DaysSV,
          hyre7: blitecast.projectedLast7DaysHyreDays,
        });
      case 'post_alert_warning':
        return t('blitecastExplainPostAlertWarning', {
          sv7: blitecast.projectedLast7DaysSV,
          hyre7: blitecast.projectedLast7DaysHyreDays,
        });
      case 'post_alert_no_signal':
        return t('blitecastExplainPostAlertNoSignal', {
          sv7: blitecast.projectedLast7DaysSV,
          hyre7: blitecast.projectedLast7DaysHyreDays,
        });
      case 'first_signal_both':
        return t('blitecastExplainFirstSignalBoth', {
          sv: blitecast.projectedCumulativeSV,
          hyre: blitecast.projectedHyreFavorableDays,
        });
      case 'first_signal_hyre':
        return t('blitecastExplainFirstSignalHyre', {
          hyre: blitecast.projectedHyreFavorableDays,
        });
      case 'first_signal_wallin':
        return t('blitecastExplainFirstSignalWallin', {
          sv: blitecast.projectedCumulativeSV,
        });
      case 'pre_threshold_monitoring':
      default:
        return t('blitecastExplainPreThreshold', {
          sv: blitecast.projectedCumulativeSV,
          hyre: blitecast.projectedHyreFavorableDays,
        });
    }
  };

  const triggerLabel =
    blitecast.firstSignalTrigger === 'both'
      ? t('blitecastTriggerBoth')
      : blitecast.firstSignalTrigger === 'hyre_10_days'
        ? t('blitecastTriggerHyre')
        : blitecast.firstSignalTrigger === 'wallin_18_sv'
          ? t('blitecastTriggerWallin')
          : '—';

  const activeMatrix = blitecast.projectedMatrixResult ?? blitecast.currentMatrixResult;

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-md overflow-hidden">
      {/* Section Header */}
      <div className="bg-gradient-to-r from-rose-50 via-amber-50/70 to-emerald-50/60 px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg sm:text-xl font-bold text-slate-800">
              {t('blitecastSectionTitle')}
            </h3>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full border bg-amber-100 text-amber-900 border-amber-300">
              {t('scientificTierAdapted')}
            </span>
            <span
              className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${getRiskStatusBadgeClass(
                blitecast.projectedRiskStatus
              )}`}
            >
              {t(getRiskStatusLabelKey(blitecast.projectedRiskStatus))}
            </span>
            {activeMatrix && (
              <span
                className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${getMatrixLevelBadge(
                  activeMatrix.level
                )}`}
              >
                {t('blitecastMatrixLevelShort', { level: activeMatrix.level })}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 mt-1">
            {t('blitecastSectionSubtitle', {
              startDate: formatCalendarDateDDMMYYYY(blitecast.effectiveStartDate),
              tz: blitecast.fieldTimeZone,
            })}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold">
            Wallin: RH ≥ 90%
          </span>
          <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold">
            Hyre: 5d T / 10d Rain
          </span>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Emergency Banner: Confirmed Late Blight on Field or Nearby */}
        {blitecast.confirmedLateBlightNearby && (
          <div className="p-4 rounded-xl bg-red-600 text-white shadow-sm border border-red-700">
            <p className="font-bold text-sm sm:text-base">{t('blitecastConfirmedAlertTitle')}</p>
            <p className="text-xs sm:text-sm text-red-50 mt-1">
              {t('blitecastConfirmedAlertBody')}
            </p>
          </div>
        )}

        {/* Data Quality & Incomplete History Warnings */}
        {blitecast.qualitySummary.warnings.length > 0 && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs sm:text-sm space-y-1">
            <p className="font-bold text-amber-900">{t('blitecastDataReliabilityTitle')}</p>
            <ul className="list-disc list-inside space-y-0.5">
              {blitecast.qualitySummary.warnings.map((code) => (
                <li key={code}>{formatWarningText(code)}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Short Plain-Language Explanation */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800">
          <span className="font-bold text-slate-900">{t('blitecastExplanationLabel')}: </span>
          <span>{renderExplanationText()}</span>
        </div>

        {/* First Signal & 7–14 Day Symptom Window Callout */}
        {blitecast.firstSignalReached && blitecast.firstSignalDate && (
          <div className="p-4 rounded-xl bg-rose-50/80 border border-rose-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-sm text-rose-900">
                  {t('blitecastFirstSignalBannerTitle', {
                    date: formatCalendarDateDDMMYYYY(blitecast.firstSignalDate),
                  })}
                </span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white border border-rose-200 text-rose-800">
                  {triggerLabel}
                </span>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    blitecast.firstSignalIsForecast
                      ? 'bg-indigo-100 text-indigo-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {blitecast.firstSignalIsForecast
                    ? t('blitecastForecastDataBadge')
                    : t('blitecastObservedDataBadge')}
                </span>
              </div>
            </div>
            {blitecast.symptomWindowStartDate && blitecast.symptomWindowEndDate && (
              <p className="text-xs sm:text-sm text-rose-900">
                <strong>{t('blitecastSymptomWindowLabel')}:</strong>{' '}
                {formatCalendarDateDDMMYYYY(blitecast.symptomWindowStartDate)} –{' '}
                {formatCalendarDateDDMMYYYY(blitecast.symptomWindowEndDate)} (7–14{' '}
                {t('blitecastDaysUnit')}).{' '}
                <span className="font-semibold underline">
                  {t('blitecastSymptomNotWaitingTime')}
                </span>
              </p>
            )}
            {activeMatrix && activeMatrix.historicalSprayIntervalDays !== null && (
              <p className="text-xs text-slate-700 bg-white/80 rounded-lg p-2.5 border border-rose-200/70">
                {t('blitecastHistoricalIntervalDisclaimer', {
                  level: activeMatrix.level,
                  days: activeMatrix.historicalSprayIntervalDays,
                })}
              </p>
            )}
          </div>
        )}

        {/* KPI Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* 1. Accumulated Wallin SV & Progress to 18 SV */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                {t('blitecastKpiAccumulatedSv')}
              </p>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="text-2xl font-extrabold text-slate-900">
                  {blitecast.projectedCumulativeSV}
                </span>
                <span className="text-sm font-semibold text-slate-500">
                  / {blitecast.wallinThresholdSV} SV
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-600 flex flex-wrap gap-x-2">
                <span>
                  {t('blitecastObservedShort')}: <strong>{blitecast.historicalCumulativeSV}</strong>
                </span>
                {blitecast.forecastAddedSV > 0 && (
                  <span className="text-indigo-700">
                    {t('blitecastForecastShort')}:{' '}
                    <strong>+{blitecast.forecastAddedSV}</strong>
                  </span>
                )}
              </div>
            </div>
            <div className="mt-2.5">
              <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    blitecast.projectedCumulativeSV >= blitecast.wallinThresholdSV
                      ? 'bg-red-600'
                      : blitecast.projectedCumulativeSV >= 14
                        ? 'bg-amber-500'
                        : 'bg-emerald-600'
                  }`}
                  style={{ width: `${blitecast.wallinProgressBarPercent}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                {t('blitecastSvNotProbabilityNote')}
              </p>
            </div>
          </div>

          {/* 2. Hyre Favorable Days (Total + Consecutive Separate) */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                {t('blitecastKpiHyreDays')}
              </p>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="text-2xl font-extrabold text-slate-900">
                  {blitecast.projectedHyreFavorableDays}
                </span>
                <span className="text-sm font-semibold text-slate-500">
                  / {blitecast.hyreThresholdDays} {t('blitecastDaysUnit')}
                </span>
              </div>
            </div>
            <div className="mt-2 pt-2 border-t border-slate-200 text-xs text-slate-700 space-y-0.5">
              <div className="flex justify-between">
                <span>{t('blitecastHyreConsecutiveLabel')}:</span>
                <strong className="text-slate-900">
                  {blitecast.projectedConsecutiveHyreDays} {t('blitecastDaysUnit')}
                </strong>
              </div>
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>{t('blitecastHyreMaxStreakLabel')}:</span>
                <span>
                  {blitecast.maxConsecutiveHyreDays} {t('blitecastDaysUnit')}
                </span>
              </div>
            </div>
          </div>

          {/* 3. Rolling Last 7 Days (SV + Hyre + Matrix) */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                {t('blitecastKpiLast7Days')}
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-slate-900">
                  {blitecast.projectedLast7DaysSV} SV
                </span>
                <span className="text-xs font-semibold text-slate-600">
                  ({blitecast.projectedLast7DaysHyreDays}/7 Hyre)
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                {t('blitecastObservedShort')}: {blitecast.currentLast7DaysSV} SV,{' '}
                {blitecast.currentLast7DaysHyreDays} Hyre
              </p>
            </div>
            <div className="mt-2 pt-2 border-t border-slate-200 text-xs">
              {activeMatrix ? (
                <span className="font-semibold text-slate-800">
                  {t('blitecastMatrixLevelLabel')}:{' '}
                  <span
                    className={`inline-block px-1.5 py-0.5 rounded border text-[11px] font-bold ${getMatrixLevelBadge(
                      activeMatrix.level
                    )}`}
                  >
                    {activeMatrix.level}
                  </span>
                </span>
              ) : (
                <span className="text-slate-500">{t('blitecastMatrixInactivePreThreshold')}</span>
              )}
            </div>
          </div>

          {/* 4. Predicted Threshold Date & Last RH >= 90% Period */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                {t('blitecastKpiThresholdDate')}
              </p>
              <p className="mt-1 text-lg font-extrabold text-slate-900">
                {blitecast.firstSignalDate
                  ? formatCalendarDateDDMMYYYY(blitecast.firstSignalDate)
                  : t('blitecastThresholdNotReached')}
              </p>
            </div>
            <div className="mt-2 pt-2 border-t border-slate-200 text-xs text-slate-700 space-y-0.5">
              <p className="font-semibold text-slate-600">{t('blitecastKpiLastRhPeriod')}:</p>
              {blitecast.lastHumidityPeriod ? (
                <>
                  <div className="flex justify-between">
                    <span>{t('blitecastPeriodDurationLabel')}:</span>
                    <strong>
                      {blitecast.lastHumidityPeriod.durationHours} {t('hoursShort')}
                      {blitecast.lastHumidityPeriod.isPreliminary && (
                        <span className="ml-1 text-[10px] font-bold text-amber-700">
                          ({t('blitecastPreliminaryShort')})
                        </span>
                      )}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>{t('blitecastPeriodMeanTempLabel')}:</span>
                    <strong>
                      {blitecast.lastHumidityPeriod.roundedTemperature !== null
                        ? `${blitecast.lastHumidityPeriod.roundedTemperature.toFixed(1)} °C`
                        : '—'}
                    </strong>
                  </div>
                </>
              ) : (
                <p className="text-slate-500">{t('blitecastNoRhPeriod')}</p>
              )}
            </div>
          </div>
        </div>

        {/* SVG Chart: Daily SV Bars + Cumulative SV Curve + 18 SV Threshold */}
        {chartSeries.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h4 className="text-sm font-bold text-slate-800">{t('blitecastChartTitle')}</h4>
                <p className="text-xs text-slate-500">{t('blitecastChartSubtitle')}</p>
              </div>
              {blitecast.dailySeries.length > 35 && (
                <button
                  type="button"
                  onClick={() => setShowFullSeason((prev) => !prev)}
                  className="text-xs font-semibold px-3 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 transition"
                >
                  {showFullSeason ? t('blitecastShowRecentWindow') : t('blitecastShowFullSeason')}
                </button>
              )}
            </div>

            {/* Chart Legend */}
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 mb-2">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-emerald-600 inline-block" />
                {t('blitecastLegendDailyObserved')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-indigo-400/70 border border-indigo-600 border-dashed inline-block" />
                {t('blitecastLegendDailyForecast')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-5 h-0.5 bg-slate-900 inline-block" />
                {t('blitecastLegendCumObserved')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-5 border-t-2 border-dashed border-indigo-600 inline-block" />
                {t('blitecastLegendCumForecast')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-5 border-t-2 border-dashed border-red-600 inline-block" />
                {t('blitecastLegendThreshold18')}
              </span>
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                className="w-full min-w-[540px] h-auto select-none"
                role="img"
                aria-label={t('blitecastChartTitle')}
              >
                {/* Horizontal gridlines & Y ticks */}
                {yTicks.map((tick) => {
                  const y = yPos(tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={padLeft}
                        x2={chartWidth - padRight}
                        y1={y}
                        y2={y}
                        stroke="#e2e8f0"
                        strokeWidth={1}
                      />
                      <text
                        x={padLeft - 8}
                        y={y + 4}
                        textAnchor="end"
                        fontSize={10}
                        fill="#64748b"
                      >
                        {tick}
                      </text>
                    </g>
                  );
                })}

                {/* Forecast boundary vertical separator */}
                {forecastStartIdx !== null && forecastStartIdx > 0 && (
                  <g>
                    <rect
                      x={xPos(forecastStartIdx) - barWidth / 2}
                      y={padTop}
                      width={chartWidth - padRight - (xPos(forecastStartIdx) - barWidth / 2)}
                      height={innerHeight}
                      fill="#eef2ff"
                      opacity={0.45}
                    />
                    <line
                      x1={xPos(forecastStartIdx) - barWidth / 2}
                      x2={xPos(forecastStartIdx) - barWidth / 2}
                      y1={padTop}
                      y2={padTop + innerHeight}
                      stroke="#6366f1"
                      strokeDasharray="3 3"
                      strokeWidth={1.2}
                    />
                  </g>
                )}

                {/* Horizontal 18 SV Threshold Line */}
                <line
                  x1={padLeft}
                  x2={chartWidth - padRight}
                  y1={yPos(blitecast.wallinThresholdSV)}
                  y2={yPos(blitecast.wallinThresholdSV)}
                  stroke="#dc2626"
                  strokeWidth={1.75}
                  strokeDasharray="6 4"
                />
                <text
                  x={chartWidth - padRight - 2}
                  y={yPos(blitecast.wallinThresholdSV) - 5}
                  textAnchor="end"
                  fontSize={10}
                  fontWeight="bold"
                  fill="#dc2626"
                >
                  18 SV
                </text>

                {/* Daily SV Bars */}
                {chartSeries.map((d, idx) => {
                  const cx = xPos(idx);
                  const barTop = yPos(d.dailySV);
                  const barHeight = Math.max(0, padTop + innerHeight - barTop);
                  return (
                    <g key={`bar-${d.localDate}`}>
                      {d.dailySV > 0 && (
                        <rect
                          x={cx - barWidth / 2}
                          y={barTop}
                          width={barWidth}
                          height={barHeight}
                          rx={2}
                          fill={d.isForecast ? '#818cf8' : '#059669'}
                          fillOpacity={d.isForecast ? 0.55 : 0.7}
                          stroke={d.isForecast ? '#4f46e5' : '#047857'}
                          strokeWidth={d.isForecast ? 1 : 0.8}
                          strokeDasharray={d.isForecast ? '2 2' : undefined}
                        />
                      )}
                      {/* Invisible hover hit zone */}
                      <rect
                        x={cx - Math.max(barWidth, 12) / 2}
                        y={padTop}
                        width={Math.max(barWidth, 12)}
                        height={innerHeight}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                      />
                    </g>
                  );
                })}

                {/* Cumulative SV Paths (Observed Solid vs Forecast Dashed) */}
                {historicalPath && (
                  <path
                    d={historicalPath}
                    fill="none"
                    stroke="#0f172a"
                    strokeWidth={2.4}
                    strokeLinejoin="round"
                  />
                )}
                {forecastPath && (
                  <path
                    d={forecastPath}
                    fill="none"
                    stroke="#4f46e5"
                    strokeWidth={2.4}
                    strokeDasharray="6 4"
                    strokeLinejoin="round"
                  />
                )}

                {/* Data Points on Cumulative Curve */}
                {chartSeries.map((d, idx) => {
                  const cx = xPos(idx);
                  const cy = yPos(d.cumulativeSV);
                  const isThresholdDay = d.localDate === blitecast.firstSignalDate;
                  const isHovered = hoveredIdx === idx;
                  return (
                    <circle
                      key={`pt-${d.localDate}`}
                      cx={cx}
                      cy={cy}
                      r={isThresholdDay ? 5 : isHovered ? 4.5 : 2.6}
                      fill={
                        isThresholdDay
                          ? '#dc2626'
                          : d.isForecast
                            ? '#6366f1'
                            : '#0f172a'
                      }
                      stroke="#ffffff"
                      strokeWidth={1.2}
                      pointerEvents="none"
                    />
                  );
                })}

                {/* X-axis tick labels */}
                {xTickIndices.map((idx) => {
                  const d = chartSeries[idx];
                  const label = formatCalendarDateDDMMYYYY(d.localDate).slice(0, 5);
                  return (
                    <text
                      key={`xt-${d.localDate}`}
                      x={xPos(idx)}
                      y={chartHeight - 14}
                      textAnchor="middle"
                      fontSize={10}
                      fill="#64748b"
                    >
                      {label}
                    </text>
                  );
                })}
              </svg>
            </div>

            {/* Interactive Day Hover Strip */}
            <div className="mt-2 min-h-[28px] text-xs text-slate-700 bg-white rounded-lg border border-slate-200 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
              {hoveredDay ? (
                <>
                  <span className="font-bold text-slate-900">
                    {formatCalendarDateDDMMYYYY(hoveredDay.localDate)}{' '}
                    <span
                      className={`ml-1 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                        hoveredDay.isForecast
                          ? 'bg-indigo-100 text-indigo-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {hoveredDay.isForecast
                        ? t('blitecastForecastDataBadge')
                        : t('blitecastObservedDataBadge')}
                    </span>
                  </span>
                  <span>
                    {t('blitecastColDailySv')}: <strong>+{hoveredDay.dailySV}</strong>
                  </span>
                  <span>
                    {t('blitecastColCumSv')}: <strong>{hoveredDay.cumulativeSV} SV</strong>
                  </span>
                  <span>
                    Hyre:{' '}
                    <strong>
                      {hoveredDay.hyre.status === 'favorable'
                        ? t('blitecastHyreFavorableShort')
                        : hoveredDay.hyre.status === 'incomplete'
                          ? t('blitecastIncompleteShort')
                          : t('blitecastHyreUnfavorableShort')}
                    </strong>{' '}
                    ({hoveredDay.hyre.cumulativeFavorableDays}/10)
                  </span>
                  {hoveredDay.matrixResult && (
                    <span>
                      {t('blitecastMatrixLevelLabel')}:{' '}
                      <strong>{hoveredDay.matrixResult.level}</strong>
                    </span>
                  )}
                </>
              ) : (
                <span className="text-slate-500">{t('blitecastChartHoverHint')}</span>
              )}
            </div>
          </div>
        )}

        {/* Tabs: Daily Breakdown vs RH >= 90% Wallin Periods */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('daily')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition ${
                  activeTab === 'daily'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('blitecastTabDailyTable')} ({tableSeries.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('periods')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition ${
                  activeTab === 'periods'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('blitecastTabRhPeriods')} ({blitecast.wallinPeriods.length})
              </button>
            </div>
            {activeTab === 'daily' &&
              blitecast.dailySeries.length > blitecast.displaySeries.length && (
                <button
                  type="button"
                  onClick={() => setShowFullSeason((prev) => !prev)}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 underline"
                >
                  {showFullSeason
                    ? t('blitecastTableDisplayOnly')
                    : t('blitecastTableShowAllSeason', {
                        count: blitecast.dailySeries.length,
                      })}
                </button>
              )}
          </div>

          {activeTab === 'daily' ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">{t('tableColDate')}</th>
                    <th className="px-3 py-2 text-left font-semibold">{t('blitecastColSource')}</th>
                    <th className="px-3 py-2 text-right font-semibold">{t('blitecastColDailySv')}</th>
                    <th className="px-3 py-2 text-right font-semibold">{t('blitecastColCumSv')}</th>
                    <th className="px-3 py-2 text-right font-semibold">{t('blitecastColHyreMetrics')}</th>
                    <th className="px-3 py-2 text-center font-semibold">{t('blitecastColHyreStatus')}</th>
                    <th className="px-3 py-2 text-right font-semibold">{t('blitecastCol7dWindow')}</th>
                    <th className="px-3 py-2 text-center font-semibold">{t('blitecastColMatrix')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {tableSeries.map((day) => (
                    <tr
                      key={day.localDate}
                      className={
                        day.localDate === blitecast.firstSignalDate
                          ? 'bg-rose-50/80 font-semibold'
                          : day.isForecast
                            ? 'bg-indigo-50/20'
                            : ''
                      }
                    >
                      <td className="px-3 py-2 whitespace-nowrap text-slate-900">
                        {formatCalendarDateDDMMYYYY(day.localDate)}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            day.isForecast
                              ? 'bg-indigo-100 text-indigo-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {day.isForecast
                            ? t('blitecastForecastDataBadge')
                            : t('blitecastObservedDataBadge')}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap text-slate-800">
                        +{day.dailySV}
                        {day.hasPreliminaryPeriod && (
                          <span className="ml-1 text-[10px] text-amber-700 font-semibold">
                            *
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap font-bold text-slate-900">
                        {day.cumulativeSV}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap text-slate-600">
                        {day.hyre.fiveDayAvgTemp !== null
                          ? `${day.hyre.fiveDayAvgTemp.toFixed(1)}°C`
                          : '—'}{' '}
                        /{' '}
                        {day.hyre.tenDayRainfallMm !== null
                          ? `${day.hyre.tenDayRainfallMm.toFixed(1)} mm`
                          : '—'}{' '}
                        /{' '}
                        {day.hyre.dailyMinTemp !== null
                          ? `${day.hyre.dailyMinTemp.toFixed(1)}°C`
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-center whitespace-nowrap">
                        {day.hyre.status === 'favorable' ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold">
                            {t('blitecastHyreFavorableShort')} ({day.hyre.cumulativeFavorableDays})
                          </span>
                        ) : day.hyre.status === 'incomplete' ? (
                          <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                            {t('blitecastIncompleteShort')}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap text-slate-700">
                        {day.last7DaysSV} SV / {day.last7DaysHyreFavorableDays}d
                      </td>
                      <td className="px-3 py-2 text-center whitespace-nowrap">
                        {day.matrixResult ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded border font-bold ${getMatrixLevelBadge(
                              day.matrixResult.level
                            )}`}
                          >
                            {day.matrixResult.level}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              {blitecast.wallinPeriods.length === 0 ? (
                <p className="p-4 text-xs text-slate-500 text-center">
                  {t('blitecastNoRhPeriod')}
                </p>
              ) : (
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold">{t('blitecastPeriodColStart')}</th>
                      <th className="px-3 py-2 text-left font-semibold">{t('blitecastPeriodColEnd')}</th>
                      <th className="px-3 py-2 text-right font-semibold">{t('blitecastPeriodDurationLabel')}</th>
                      <th className="px-3 py-2 text-right font-semibold">{t('blitecastPeriodMeanTempLabel')}</th>
                      <th className="px-3 py-2 text-right font-semibold">SV</th>
                      <th className="px-3 py-2 text-left font-semibold">{t('blitecastPeriodColNotes')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {blitecast.wallinPeriods.slice(-25).reverse().map((p) => (
                      <tr key={p.id}>
                        <td className="px-3 py-2 whitespace-nowrap text-slate-800">
                          {formatCalendarDateDDMMYYYY(p.startLocalDate)} {p.startLocalTime}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-slate-800">
                          {formatCalendarDateDDMMYYYY(p.endLocalDate)} {p.endLocalTime}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">
                          {p.durationHours} {t('hoursShort')}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-700">
                          {p.roundedTemperature !== null ? `${p.roundedTemperature.toFixed(1)} °C` : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-slate-900">
                          {p.sv !== null ? p.sv : '—'}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap gap-1">
                            {p.crossesMidnight && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-semibold">
                                {t('blitecastFlagCrossMidnight')}
                              </span>
                            )}
                            {p.isPreliminary && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                                {t('blitecastPreliminaryShort')}
                              </span>
                            )}
                            {p.isForecast && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-semibold">
                                {t('blitecastForecastDataBadge')}
                              </span>
                            )}
                            {p.status === 'incomplete' && (
                              <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-semibold">
                                {t('blitecastIncompleteShort')}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>

        {/* Residual Fungicide Protection Status Block (strictly separate from BLITECAST infection risk) */}
        {protection && <ProtectionStatusBlock evaluation={protection} />}

        {/* Scientific Adaptation & No-Reset Footnote */}
        <p className="text-[11px] text-slate-500 border-t border-slate-200 pt-3 leading-relaxed">
          {t('blitecastAdaptationFootnote')}
        </p>
      </div>
    </section>
  );
};
