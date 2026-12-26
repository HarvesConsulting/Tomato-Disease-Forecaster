import React, { useMemo, useState, useRef, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  HourlyData,
  PredictionResult,
  TomcastAccumulatedDay,
  TomcastForecastResult,
  TomcastThresholdStatus,
} from '../types';
import { calculateTomcastForecast } from '../services/tomcastEngine';
import { formatCalendarDateDDMMYYYY } from '../services/timezoneUtils';
import { InfoIcon, ChartIcon } from './Icons';
import { ProtectionStatusBlock } from './ProtectionStatusBlock';

interface TomcastSectionProps {
  tomcast: TomcastForecastResult;
  hourlyData: HourlyData[];
  result: PredictionResult;
}

const diseaseKeyMap: Record<string, string> = {
  'Alternaria solani': 'diseaseAlternaria',
  'Septoria lycopersici': 'diseaseSeptoria',
  'Colletotrichum spp.': 'diseaseAnthracnose',
};

function getStatusBadgeStyle(status: TomcastThresholdStatus): string {
  switch (status) {
    case 'reached':
      return 'bg-red-100 text-red-800 border-red-300';
    case 'approaching':
      return 'bg-orange-100 text-orange-800 border-orange-300';
    case 'accumulating':
      return 'bg-amber-100 text-amber-800 border-amber-300';
    case 'incomplete':
    case 'unknown_baseline':
      return 'bg-yellow-100 text-yellow-900 border-yellow-300';
    case 'far':
    default:
      return 'bg-emerald-100 text-emerald-800 border-emerald-300';
  }
}

function getProgressBarColor(status: TomcastThresholdStatus): string {
  switch (status) {
    case 'reached':
      return 'bg-red-600';
    case 'approaching':
      return 'bg-orange-500';
    case 'accumulating':
      return 'bg-amber-500';
    case 'incomplete':
    case 'unknown_baseline':
      return 'bg-yellow-500';
    case 'far':
    default:
      return 'bg-emerald-500';
  }
}

function getStatusTranslationKey(status: TomcastThresholdStatus): string {
  switch (status) {
    case 'reached':
      return 'tomcastStatusReached';
    case 'approaching':
      return 'tomcastStatusApproaching';
    case 'accumulating':
      return 'tomcastStatusAccumulating';
    case 'incomplete':
      return 'tomcastStatusIncomplete';
    case 'unknown_baseline':
      return 'tomcastStatusUnknownBaseline';
    case 'far':
    default:
      return 'tomcastStatusFar';
  }
}

export const TomcastSection: React.FC<TomcastSectionProps> = ({
  tomcast,
  hourlyData,
  result,
}) => {
  const { t } = useTranslation();
  const [showFullHistoryInTable, setShowFullHistoryInTable] = useState(false);
  const [conditionalDate, setConditionalDate] = useState<string>('');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(640);

  useLayoutEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;
    const updateWidth = () => {
      if (el.offsetWidth > 0) setChartWidth(el.offsetWidth);
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Optional conditional scenario — strictly separated from actual accumulation
  const conditionalProjection = useMemo(() => {
    if (!conditionalDate) return null;
    const res = calculateTomcastForecast({
      hourly: hourlyData,
      selectedDiseases: result.inputs.selectedDiseases,
      requestedStartDate:
        result.weatherMeta?.requestedPeriod.startDate ?? result.inputs.plantingDate,
      requestedEndDate:
        result.weatherMeta?.requestedPeriod.endDate ?? result.inputs.harvestDate,
      fieldTimeZone: tomcast.fieldTimeZone,
      fieldToday: result.weatherMeta?.fieldToday ?? result.inputs.plantingDate,
      mode: result.inputs.mode,
      config: tomcast.config,
      conditionalAssumedApplicationDate: conditionalDate,
    });
    return res.conditionalScenario;
  }, [conditionalDate, hourlyData, result, tomcast]);

  const chartSeries: TomcastAccumulatedDay[] = useMemo(() => {
    // Show full cycle accumulation on chart when available, capped to last 45 days for clarity
    const base = tomcast.dailySeries.length > 0 ? tomcast.dailySeries : tomcast.displaySeries;
    return base.length > 45 ? base.slice(base.length - 45) : base;
  }, [tomcast.dailySeries, tomcast.displaySeries]);

  const tableRows = useMemo(() => {
    return showFullHistoryInTable ? tomcast.dailySeries : tomcast.displaySeries;
  }, [showFullHistoryInTable, tomcast.dailySeries, tomcast.displaySeries]);

  const forecastDateOptions = useMemo(() => {
    return tomcast.displaySeries
      .filter((d) => d.isForecast)
      .map((d) => d.periodDate);
  }, [tomcast.displaySeries]);

  const hasForecastSeparation = result.inputs.mode === 'forecast';
  const latestDay = tomcast.displaySeries[tomcast.displaySeries.length - 1];
  const latestDailyDsvDisplay = latestDay
    ? latestDay.dsv !== null
      ? `${latestDay.dsv} DSV`
      : latestDay.outsideModelRange
        ? t('tomcastOutsideModelRange')
        : t('insufficientData')
    : '—';

  const crossingLabel = useMemo(() => {
    const c = tomcast.thresholdCrossing;
    if (c.alreadyReachedBeforeForecast) {
      return c.crossingDate
        ? `${t('tomcastStatusReached')} (${formatCalendarDateDDMMYYYY(c.crossingDate)})`
        : t('tomcastStatusReached');
    }
    if (c.reachedInWindow && c.crossingDate) {
      return formatCalendarDateDDMMYYYY(c.crossingDate);
    }
    return t('tomcastBeyondHorizon');
  }, [tomcast.thresholdCrossing, t]);

  // SVG Chart geometry
  const chartHeight = 250;
  const margin = { top: 20, right: 24, bottom: 38, left: 46 };
  const innerWidth = Math.max(200, chartWidth - margin.left - margin.right);
  const innerHeight = chartHeight - margin.top - margin.bottom;

  const maxY = useMemo(() => {
    const maxActual = chartSeries.reduce(
      (m, d) => Math.max(m, d.cycleAccumulatedDSV),
      tomcast.activeThreshold
    );
    const maxCond = conditionalProjection
      ? conditionalProjection.dailySeries.reduce((m, d) => Math.max(m, d.cycleAccumulatedDSV), 0)
      : 0;
    return Math.ceil((Math.max(maxActual, maxCond, tomcast.activeThreshold) + 5) / 5) * 5;
  }, [chartSeries, conditionalProjection, tomcast.activeThreshold]);

  const xPos = (index: number) =>
    chartSeries.length <= 1 ? innerWidth / 2 : (index / (chartSeries.length - 1)) * innerWidth;
  const yPos = (val: number) => innerHeight - (val / Math.max(1, maxY)) * innerHeight;

  const { historicalPath, forecastPath } = useMemo(() => {
    const histPts: string[] = [];
    const fcPts: string[] = [];
    let lastHistCoord: string | null = null;

    chartSeries.forEach((d, idx) => {
      const coord = `${xPos(idx).toFixed(1)},${yPos(d.cycleAccumulatedDSV).toFixed(1)}`;
      if (!d.isForecast) {
        histPts.push(coord);
        lastHistCoord = coord;
      } else {
        if (fcPts.length === 0 && lastHistCoord) {
          fcPts.push(lastHistCoord);
        }
        fcPts.push(coord);
      }
    });

    return {
      historicalPath: histPts.length >= 2 ? `M${histPts.join(' L')}` : '',
      forecastPath: fcPts.length >= 2 ? `M${fcPts.join(' L')}` : '',
    };
  }, [chartSeries, innerWidth, innerHeight, maxY]);

  const conditionalPath = useMemo(() => {
    if (!conditionalProjection) return '';
    const mapByDate = new Map<string, number>(
      conditionalProjection.dailySeries.map((d) => [d.periodDate, d.cycleAccumulatedDSV])
    );
    const pts: string[] = [];
    chartSeries.forEach((d, idx) => {
      const val = mapByDate.get(d.periodDate);
      if (val !== undefined) {
        pts.push(`${xPos(idx).toFixed(1)},${yPos(val).toFixed(1)}`);
      }
    });
    return pts.length >= 2 ? `M${pts.join(' L')}` : '';
  }, [conditionalProjection, chartSeries, innerWidth, innerHeight, maxY]);

  const yTicks = useMemo(() => {
    const step = maxY <= 25 ? 5 : maxY <= 60 ? 10 : 15;
    const arr: number[] = [];
    for (let v = 0; v <= maxY; v += step) arr.push(v);
    return arr;
  }, [maxY]);

  const xTickIndices = useMemo(() => {
    if (chartSeries.length === 0) return [];
    const step = chartSeries.length <= 10 ? 1 : Math.ceil(chartSeries.length / 8);
    const arr: number[] = [];
    for (let i = 0; i < chartSeries.length; i += step) arr.push(i);
    if (arr[arr.length - 1] !== chartSeries.length - 1) arr.push(chartSeries.length - 1);
    return arr;
  }, [chartSeries.length]);

  const activeProgressDisplay = hasForecastSeparation
    ? tomcast.historicalThresholdProgress
    : tomcast.projectedThresholdProgress;
  const activeBarWidth = Math.min(100, Math.max(0, activeProgressDisplay));
  const activeStatus = hasForecastSeparation ? tomcast.currentStatus : tomcast.projectedStatus;

  const provenanceLabel = (d: TomcastAccumulatedDay) => {
    if (d.provenance === 'confirmed_sensor') return t('tomcastProvenanceSensor');
    if (d.isForecast) return t('weatherForecastBadge');
    return t('tomcastProvenanceHistorical');
  };

  const dailyRowStatusLabel = (d: TomcastAccumulatedDay) => {
    if (d.isApplicationDayUncertain) return t('tomcastAppDayUncertainBadge');
    if (d.outsideModelRange) return t('tomcastOutsideModelRange');
    if (d.status === 'incomplete' || d.status === 'unknown') return t('insufficientData');
    return t(getStatusTranslationKey(d.thresholdStatus));
  };

  return (
    <section className="bg-slate-50/90 border border-slate-200 rounded-xl p-4 sm:p-6 space-y-6">
      {/* Header & Covered Diseases */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ChartIcon className="w-5 h-5 text-emerald-700" />
            <h3 className="text-xl font-bold text-slate-800">{t('tomcastSectionTitle')}</h3>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full border bg-emerald-100 text-emerald-900 border-emerald-300">
              {t('scientificTierValidated')}
            </span>
            <span
              className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${getStatusBadgeStyle(
                tomcast.projectedStatus
              )}`}
            >
              {t(getStatusTranslationKey(tomcast.projectedStatus))}
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            {t('tomcastCoveredDiseasesLabel')}:{' '}
            <strong className="text-slate-800">
              {tomcast.selectedTomcastDiseases
                .map((d) => t(diseaseKeyMap[d] || d))
                .join(' • ')}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200">
            {t('tomcastDayBoundaryShort')}:{' '}
            <strong>
              {tomcast.dayBoundary === 'cornell_11am'
                ? t('tomcastBoundaryCornell')
                : t('tomcastBoundaryMidnight')}
            </strong>
          </span>
          <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200">
            LWD:{' '}
            <strong>
              {tomcast.wetnessMethod === 'dpd_rain'
                ? 'DPD + Rain'
                : tomcast.wetnessMethod === 'sensor'
                  ? t('lwdMethodSensorTitle')
                  : 'RH90'}
            </strong>
          </span>
          <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200">
            {t('dailySummaryCompleteness')}:{' '}
            <strong>{tomcast.qualitySummary.dataCompletenessPercent.toFixed(1)}%</strong>
          </span>
        </div>
      </div>

      {/* Warnings: Unknown baseline / Incomplete accumulation / Application day uncertainty / Outside model range */}
      {(tomcast.baselineUnknown ||
        tomcast.qualitySummary.hasIncompleteAccumulation ||
        tomcast.applicationDayUncertaintyDate ||
        tomcast.qualitySummary.outsideModelRangeDays > 0) && (
        <div className="space-y-2">
          {tomcast.baselineUnknown && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-start gap-2">
              <InfoIcon className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-700" />
              <span>{t('tomcastUnknownBaselineWarning')}</span>
            </div>
          )}
          {tomcast.qualitySummary.hasIncompleteAccumulation && !tomcast.baselineUnknown && (
            <div className="p-3 rounded-lg bg-yellow-50 border border-yellow-300 text-yellow-900 text-xs flex items-start gap-2">
              <InfoIcon className="w-4 h-4 flex-shrink-0 mt-0.5 text-yellow-700" />
              <span>
                {t('tomcastIncompleteAccumulationWarning', {
                  count:
                    tomcast.qualitySummary.incompleteDays +
                    tomcast.qualitySummary.outsideModelRangeDays,
                })}
              </span>
            </div>
          )}
          {tomcast.applicationDayUncertaintyDate && (
            <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 text-xs">
              {t('tomcastApplicationDayConventionNote', {
                date: formatCalendarDateDDMMYYYY(tomcast.applicationDayUncertaintyDate),
              })}
            </div>
          )}
        </div>
      )}

      {/* Key Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Historical / Accumulated DSV */}
        <div className="bg-white p-4 rounded-lg border border-slate-200">
          <p className="text-xs font-medium text-slate-500">
            {hasForecastSeparation
              ? t('tomcastHistoricalAccumulatedLabel')
              : t('tomcastAccumulatedDsvLabel')}
          </p>
          <p className="text-2xl font-bold text-slate-800 mt-1">
            {tomcast.historicalAccumulatedDSV}{' '}
            <span className="text-sm font-semibold text-slate-500">DSV</span>
          </p>
          {hasForecastSeparation && (
            <p className="text-xs text-indigo-700 mt-1 font-medium">
              {t('tomcastForecastAddedLabel')}: +{tomcast.forecastAddedDSV} →{' '}
              <strong>{tomcast.projectedTotalCycleDSV} DSV</strong>
            </p>
          )}
          <p className="text-[11px] text-slate-500 mt-1">
            {t('tomcastSeasonTotalLabel')}: {tomcast.seasonAccumulatedDSV} DSV
          </p>
        </div>

        {/* Threshold & Remaining */}
        <div className="bg-white p-4 rounded-lg border border-slate-200">
          <p className="text-xs font-medium text-slate-500">{t('tomcastThresholdLabel')}</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1">
            {tomcast.activeThreshold}{' '}
            <span className="text-sm font-semibold text-slate-500">DSV</span>
          </p>
          <p className="text-xs text-slate-600 mt-1">
            {t('tomcastRemainingLabel')}:{' '}
            <strong>
              {hasForecastSeparation
                ? `${tomcast.remainingFromHistorical} DSV (${t('tomcastProjectedShort')}: ${tomcast.remainingFromProjected})`
                : `${tomcast.remainingFromProjected} DSV`}
            </strong>
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {t('tomcastLatestDailyDsvLabel')}: {latestDailyDsvDisplay}
          </p>
        </div>

        {/* Expected Crossing Date */}
        <div className="bg-white p-4 rounded-lg border border-slate-200">
          <p className="text-xs font-medium text-slate-500">{t('tomcastCrossingDateLabel')}</p>
          <p
            className={`text-lg font-bold mt-1 ${
              tomcast.thresholdCrossing.reachedInWindow ? 'text-red-700' : 'text-slate-800'
            }`}
          >
            {crossingLabel}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {tomcast.config.lastTomcastApplicationDate
              ? `${t('tomcastLastActualAppLabel')}: ${formatCalendarDateDDMMYYYY(
                  tomcast.config.lastTomcastApplicationDate
                )}`
              : tomcast.config.cropPlantingDate
                ? `${t('tomcastCropPlantingDateLabel')}: ${formatCalendarDateDDMMYYYY(
                    tomcast.config.cropPlantingDate
                  )}`
                : `${t('tomcastLastActualAppLabel')}: —`}
          </p>
        </div>

        {/* Data Quality & Provenance */}
        <div className="bg-white p-4 rounded-lg border border-slate-200">
          <p className="text-xs font-medium text-slate-500">{t('tomcastDataQualityLabel')}</p>
          <p className="text-lg font-bold text-slate-800 mt-1">
            {tomcast.qualitySummary.completeDays}/{tomcast.qualitySummary.totalDays}{' '}
            <span className="text-xs font-medium text-slate-500">{t('tomcastCompleteDaysShort')}</span>
          </p>
          <p className="text-[11px] text-slate-600 mt-1">
            {t('tomcastProvenanceHistorical')}: {tomcast.qualitySummary.provenanceBreakdown.historicalDays} •{' '}
            {t('weatherForecastBadge')}: {tomcast.qualitySummary.provenanceBreakdown.forecastDays}
            {tomcast.qualitySummary.provenanceBreakdown.sensorDays > 0 &&
              ` • ${t('tomcastProvenanceSensor')}: ${tomcast.qualitySummary.provenanceBreakdown.sensorDays}`}
          </p>
          {tomcast.qualitySummary.outsideModelRangeDays > 0 && (
            <p className="text-[11px] text-amber-700 font-medium mt-0.5">
              {t('tomcastOutsideModelRange')}: {tomcast.qualitySummary.outsideModelRangeDays}
            </p>
          )}
        </div>
      </div>

      {/* Threshold Progress Bar (Real % shown even > 100%, bar clamped to 100%) */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-700">
            {hasForecastSeparation
              ? t('tomcastProgressCurrentLabel')
              : t('tomcastProgressLabel')}
            :{' '}
            <strong className="text-slate-900">{activeProgressDisplay.toFixed(1)}%</strong>
            {hasForecastSeparation && (
              <span className="ml-2 text-indigo-700">
                ({t('tomcastProjectedShort')}: {tomcast.projectedThresholdProgress.toFixed(1)}%)
              </span>
            )}
          </span>
          <span className="text-[11px] text-slate-500">{t('tomcastProgressDisclaimer')}</span>
        </div>
        <div className="w-full h-3 bg-slate-200 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-500 ${getProgressBarColor(activeStatus)}`}
            style={{ width: `${activeBarWidth}%` }}
          />
        </div>
      </div>

      {/* DSV Accumulation Chart with Threshold Line & Historical vs Forecast styling */}
      {chartSeries.length > 0 && (
        <div className="bg-white p-4 rounded-lg border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-800">{t('tomcastChartTitle')}</h4>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 bg-emerald-600 inline-block" />
                {t('tomcastProvenanceHistorical')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 border-t-2 border-dashed border-indigo-600 inline-block" />
                {t('weatherForecastBadge')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 border-t-2 border-dashed border-red-500 inline-block" />
                {t('tomcastThresholdLabel')} ({tomcast.activeThreshold} DSV)
              </span>
              {conditionalProjection && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-0.5 border-t-2 border-dotted border-amber-600 inline-block" />
                  {t('tomcastConditionalLegend')}
                </span>
              )}
            </div>
          </div>

          <div ref={chartContainerRef} className="relative w-full">
            <svg width={chartWidth} height={chartHeight} className="overflow-visible">
              <g transform={`translate(${margin.left}, ${margin.top})`}>
                {/* Horizontal gridlines */}
                {yTicks.map((tick) => (
                  <g key={tick} transform={`translate(0, ${yPos(tick)})`}>
                    <line x2={innerWidth} className="stroke-slate-200" />
                    <text
                      x={-8}
                      dy="0.32em"
                      textAnchor="end"
                      className="text-[11px] fill-slate-500"
                    >
                      {tick}
                    </text>
                  </g>
                ))}

                {/* Threshold horizontal reference line */}
                <g transform={`translate(0, ${yPos(tomcast.activeThreshold)})`}>
                  <line
                    x2={innerWidth}
                    stroke="#DC2626"
                    strokeWidth={1.75}
                    strokeDasharray="6 4"
                  />
                  <text
                    x={innerWidth - 4}
                    y={-5}
                    textAnchor="end"
                    className="text-[11px] font-bold fill-red-600"
                  >
                    {tomcast.activeThreshold} DSV
                  </text>
                </g>

                {/* Historical solid path */}
                {historicalPath && (
                  <path
                    d={historicalPath}
                    fill="none"
                    stroke="#059669"
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* Forecast dashed path */}
                {forecastPath && (
                  <path
                    d={forecastPath}
                    fill="none"
                    stroke="#4F46E5"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* Optional conditional scenario path (strictly separated) */}
                {conditionalPath && (
                  <path
                    d={conditionalPath}
                    fill="none"
                    stroke="#D97706"
                    strokeWidth={2}
                    strokeDasharray="2 3"
                  />
                )}

                {/* Data points */}
                {chartSeries.map((d, idx) => {
                  const cx = xPos(idx);
                  const cy = yPos(d.cycleAccumulatedDSV);
                  const isAbnormal = d.status !== 'ok';
                  return (
                    <circle
                      key={d.periodDate}
                      cx={cx}
                      cy={cy}
                      r={hoveredIdx === idx ? 5.5 : 3.5}
                      fill={
                        isAbnormal
                          ? '#F59E0B'
                          : d.isForecast
                            ? '#FFFFFF'
                            : '#059669'
                      }
                      stroke={
                        isAbnormal
                          ? '#B45309'
                          : d.isForecast
                            ? '#4F46E5'
                            : '#047857'
                      }
                      strokeWidth={2}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                    />
                  );
                })}

                {/* X-axis ticks */}
                {xTickIndices.map((idx) => (
                  <text
                    key={idx}
                    x={xPos(idx)}
                    y={innerHeight + 20}
                    textAnchor="middle"
                    className="text-[10px] fill-slate-500"
                  >
                    {formatCalendarDateDDMMYYYY(chartSeries[idx].periodDate).slice(0, 5)}
                  </text>
                ))}
              </g>
            </svg>

            {/* Hover Tooltip */}
            {hoveredIdx !== null && chartSeries[hoveredIdx] && (
              <div
                className="absolute top-2 p-2.5 bg-white/95 border border-slate-200 rounded-lg shadow-lg text-xs pointer-events-none z-10 min-w-[180px]"
                style={{
                  left:
                    xPos(hoveredIdx) + margin.left > chartWidth / 2
                      ? Math.max(8, xPos(hoveredIdx) + margin.left - 200)
                      : xPos(hoveredIdx) + margin.left + 12,
                }}
              >
                <p className="font-bold text-slate-800">
                  {formatCalendarDateDDMMYYYY(chartSeries[hoveredIdx].periodDate)} (
                  {provenanceLabel(chartSeries[hoveredIdx])})
                </p>
                <p className="text-slate-600 mt-0.5">
                  LWD: <strong>{chartSeries[hoveredIdx].wetHours}h</strong> | T:{' '}
                  <strong>
                    {chartSeries[hoveredIdx].meanWetTemperature !== null
                      ? `${chartSeries[hoveredIdx].meanWetTemperature.toFixed(1)}°C`
                      : '—'}
                  </strong>
                </p>
                <p className="text-slate-700">
                  {t('tomcastColDailyDsv')}:{' '}
                  <strong>
                    {chartSeries[hoveredIdx].dsv !== null
                      ? chartSeries[hoveredIdx].dsv
                      : chartSeries[hoveredIdx].outsideModelRange
                        ? t('tomcastOutsideModelRange')
                        : t('insufficientData')}
                  </strong>
                </p>
                <p className="text-emerald-700 font-semibold">
                  {t('tomcastColAccumulatedDsv')}: {chartSeries[hoveredIdx].cycleAccumulatedDSV} /{' '}
                  {chartSeries[hoveredIdx].activeThreshold} DSV (
                  {chartSeries[hoveredIdx].thresholdProgress.toFixed(1)}%)
                </p>
              </div>
            )}
          </div>

          {/* Conditional Future Application Scenario (strictly separate from actual accumulation) */}
          {hasForecastSeparation && forecastDateOptions.length > 0 && (
            <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="tomcast-conditional-date"
                  className="font-semibold text-slate-700"
                >
                  {t('tomcastConditionalLabel')}:
                </label>
                <select
                  id="tomcast-conditional-date"
                  value={conditionalDate}
                  onChange={(e) => setConditionalDate(e.target.value)}
                  className="px-2.5 py-1 border border-slate-300 rounded-md bg-white text-slate-700"
                >
                  <option value="">{t('tomcastConditionalNone')}</option>
                  {forecastDateOptions.map((d) => (
                    <option key={d} value={d}>
                      {formatCalendarDateDDMMYYYY(d)}
                    </option>
                  ))}
                </select>
              </div>
              {conditionalProjection && (
                <div className="text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                  <strong>{t('tomcastConditionalBadge')}:</strong>{' '}
                  {t('tomcastConditionalSummary', {
                    date: formatCalendarDateDDMMYYYY(
                      conditionalProjection.assumedApplicationDate
                    ),
                    dsv: conditionalProjection.projectedCycleDSV,
                    threshold: tomcast.config.subsequentApplicationThreshold,
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Daily TOMCAST Table */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50 border-b border-slate-200">
          <h4 className="text-sm font-bold text-slate-800">{t('tomcastTableTitle')}</h4>
          {tomcast.dailySeries.length > tomcast.displaySeries.length && (
            <button
              type="button"
              onClick={() => setShowFullHistoryInTable((prev) => !prev)}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 underline"
            >
              {showFullHistoryInTable
                ? t('weatherHideContext')
                : `${t('weatherShowContext')} (${tomcast.dailySeries.length})`}
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs sm:text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2 text-left font-semibold">{t('tableColDate')}</th>
                <th className="px-3 py-2 text-center font-semibold">{t('tomcastColLwd')}</th>
                <th className="px-3 py-2 text-center font-semibold">
                  {t('tomcastColMeanWetTemp')}
                </th>
                <th className="px-3 py-2 text-center font-semibold">{t('tomcastColDailyDsv')}</th>
                <th className="px-3 py-2 text-center font-semibold">
                  {t('tomcastColAccumulatedDsv')}
                </th>
                <th className="px-3 py-2 text-left font-semibold">{t('tomcastColStatus')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tableRows.map((d) => (
                <tr
                  key={d.periodDate}
                  className={
                    d.isApplicationDayUncertain
                      ? 'bg-blue-50/60'
                      : d.outsideModelRange || d.status !== 'ok'
                        ? 'bg-yellow-50/60'
                        : d.isForecast
                          ? 'bg-indigo-50/25'
                          : 'bg-white'
                  }
                >
                  <td className="px-3 py-2 whitespace-nowrap font-medium text-slate-800">
                    <span>{formatCalendarDateDDMMYYYY(d.periodDate)}</span>
                    <span
                      className={`ml-2 text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                        d.isForecast
                          ? 'bg-indigo-100 text-indigo-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {provenanceLabel(d)}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-center font-medium text-slate-700">
                    {d.wetHours}h
                    {d.unknownWetnessHours > 0 && (
                      <span className="ml-1 text-[10px] text-amber-700">
                        (?{d.unknownWetnessHours}h)
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-center text-slate-700">
                    {d.meanWetTemperature !== null ? (
                      <>
                        {d.meanWetTemperature.toFixed(1)} °C
                        {d.roundedWetTemperature !== null && (
                          <span className="text-[11px] text-slate-400 ml-1">
                            (≈{d.roundedWetTemperature}°)
                          </span>
                        )}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-3 py-2 text-center font-bold">
                    {d.dsv !== null ? (
                      <span
                        className={
                          d.dsv >= 3
                            ? 'text-red-700'
                            : d.dsv >= 2
                              ? 'text-amber-700'
                              : 'text-slate-800'
                        }
                      >
                        {d.dsv}
                      </span>
                    ) : d.outsideModelRange ? (
                      <span className="text-amber-700 text-xs font-semibold">
                        {t('tomcastOutsideModelRange')}
                      </span>
                    ) : (
                      <span className="text-yellow-800 text-xs font-semibold">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-center font-semibold text-slate-800">
                    {d.cycleAccumulatedDSV} / {d.activeThreshold}
                    {d.isIncompleteAccumulation && (
                      <span
                        className="ml-1 text-amber-600"
                        title={t('tomcastIncompleteAccumulationShort')}
                      >
                        *
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                        d.outsideModelRange || d.status !== 'ok'
                          ? 'bg-yellow-100 text-yellow-900 border-yellow-300'
                          : d.isApplicationDayUncertain
                            ? 'bg-blue-100 text-blue-800 border-blue-300'
                            : getStatusBadgeStyle(d.thresholdStatus)
                      }`}
                    >
                      {dailyRowStatusLabel(d)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Per-Disease Residual Fungicide Protection Status (evaluated independently for each TOMCAST disease) */}
      {result.fungicideProtection && (
        <div className="space-y-3">
          {tomcast.selectedTomcastDiseases.map((diseaseKey) => {
            const evalData = result.fungicideProtection?.byDisease[diseaseKey];
            if (!evalData) return null;
            return (
              <div key={diseaseKey} className="space-y-1">
                <p className="text-xs font-bold text-slate-700">
                  {t(diseaseKeyMap[diseaseKey] || diseaseKey)}
                </p>
                <ProtectionStatusBlock evaluation={evalData} />
              </div>
            );
          })}
        </div>
      )}

      {/* Explicit Scientific Scope Disclaimer */}
      <p className="text-[11px] text-slate-500 leading-relaxed">
        {t('tomcastScopeDisclaimer')}
      </p>
    </section>
  );
};
