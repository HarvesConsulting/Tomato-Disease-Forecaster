import React from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiseaseProtectionEvaluation,
  ProtectionBasicStatus,
  ProtectionInfectionRiskLevel,
} from '../types';
import { formatCalendarDateDDMMYYYY } from '../services/timezoneUtils';

interface ProtectionStatusBlockProps {
  evaluation: DiseaseProtectionEvaluation;
  compact?: boolean;
}

function getBasicStatusStyle(status: ProtectionBasicStatus): {
  className: string;
  labelKey: string;
} {
  switch (status) {
    case 'active':
      return {
        className: 'bg-emerald-100 text-emerald-900 border-emerald-300',
        labelKey: 'protectionStatusActive',
      };
    case 'approaching_end':
      return {
        className: 'bg-amber-100 text-amber-900 border-amber-300',
        labelKey: 'protectionStatusApproachingEnd',
      };
    case 'expired':
      return {
        className: 'bg-red-100 text-red-900 border-red-300',
        labelKey: 'protectionStatusExpired',
      };
    case 'unknown_duration':
      return {
        className: 'bg-yellow-100 text-yellow-900 border-yellow-300',
        labelKey: 'protectionStatusUnknownDuration',
      };
    case 'no_application':
    default:
      return {
        className: 'bg-slate-100 text-slate-700 border-slate-300',
        labelKey: 'protectionStatusNoApplication',
      };
  }
}

function getRiskLevelBadge(level: ProtectionInfectionRiskLevel): {
  className: string;
  labelKey: string;
} {
  switch (level) {
    case 'high':
      return {
        className: 'bg-red-100 text-red-900 border-red-300',
        labelKey: 'protectionRiskHigh',
      };
    case 'moderate':
      return {
        className: 'bg-amber-100 text-amber-900 border-amber-300',
        labelKey: 'protectionRiskModerate',
      };
    case 'low':
      return {
        className: 'bg-emerald-100 text-emerald-900 border-emerald-300',
        labelKey: 'protectionRiskLow',
      };
    case 'unknown':
    default:
      return {
        className: 'bg-slate-100 text-slate-700 border-slate-300',
        labelKey: 'protectionRiskUnknown',
      };
  }
}

function getRecommendationBoxClass(
  severity: DiseaseProtectionEvaluation['recommendation']['severity']
): string {
  switch (severity) {
    case 'critical':
      return 'bg-red-50 border-red-400 text-red-950';
    case 'warning':
      return 'bg-orange-50 border-orange-300 text-orange-950';
    case 'caution':
      return 'bg-amber-50 border-amber-300 text-amber-950';
    case 'info':
    default:
      return 'bg-slate-50 border-slate-200 text-slate-800';
  }
}

/**
 * Dual-track SVG chart separating:
 * - Top track: Actual meteorological infection risk (NEVER lowered by fungicide) + observed/forecast divider
 * - Bottom track: Expected actual protection band (executed sprays) & planned forecast scenario band
 */
const RiskVsProtectionTimelineChart: React.FC<{
  evaluation: DiseaseProtectionEvaluation;
}> = ({ evaluation }) => {
  const { t } = useTranslation();
  const points = evaluation.dailyTimeline;
  if (!points || points.length === 0) return null;

  const width = 560;
  const height = 116;
  const padL = 32;
  const padR = 12;
  const padT = 16;
  const riskH = 48;
  const bandY = padT + riskH + 10;
  const bandH = 12;
  const plannedBandY = bandY + bandH + 4;
  const innerW = width - padL - padR;

  const stepW = points.length > 0 ? innerW / points.length : innerW;
  const firstForecastIdx = points.findIndex((p) => p.dataSource === 'forecast');

  return (
    <div className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-bold text-slate-800">{t('protectionChartTitle')}</span>
        <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
            {t('protectionChartLegendRisk')}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
            {t('protectionChartLegendActual')}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-indigo-400 inline-block" />
            {t('protectionChartLegendPlanned')}
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block"
        role="img"
        aria-label={t('protectionChartTitle')}
      >
        {/* Background shading for forecast zone */}
        {firstForecastIdx >= 0 && (
          <rect
            x={padL + firstForecastIdx * stepW}
            y={padT}
            width={(points.length - firstForecastIdx) * stepW}
            height={riskH}
            fill="#eef2ff"
            opacity={0.7}
          />
        )}

        {/* Horizontal grid lines for risk track */}
        <line x1={padL} y1={padT} x2={width - padR} y2={padT} stroke="#e2e8f0" strokeWidth={1} />
        <line
          x1={padL}
          y1={padT + riskH}
          x2={width - padR}
          y2={padT + riskH}
          stroke="#cbd5e1"
          strokeWidth={1}
        />

        {/* Y labels */}
        <text x={padL - 4} y={padT + 8} textAnchor="end" fontSize={8} fill="#64748b">
          {t('protectionChartRiskShort')}
        </text>
        <text x={padL - 4} y={bandY + 9} textAnchor="end" fontSize={8} fill="#047857">
          {t('protectionChartActualShort')}
        </text>
        <text x={padL - 4} y={plannedBandY + 9} textAnchor="end" fontSize={8} fill="#4338ca">
          {t('protectionChartPlanShort')}
        </text>

        {points.map((pt, i) => {
          const x = padL + i * stepW;
          const barW = Math.max(3, stepW - 3);
          const barX = x + (stepW - barW) / 2;
          const riskVal = pt.infectionRiskIndex ?? 0;
          const barH = pt.infectionRiskIndex === null ? 4 : Math.max(3, (riskVal / 100) * riskH);
          const riskFill =
            pt.infectionRiskLevel === 'high'
              ? '#e11d48'
              : pt.infectionRiskLevel === 'moderate'
                ? '#f59e0b'
                : pt.infectionRiskLevel === 'low'
                  ? '#94a3b8'
                  : '#cbd5e1';

          const actualFill =
            pt.actualProtectionStatus === 'active'
              ? '#10b981'
              : pt.actualProtectionStatus === 'approaching_end'
                ? '#f59e0b'
                : pt.actualProtectionStatus === 'unknown_duration'
                  ? '#eab308'
                  : '#e2e8f0';

          const plannedFill =
            pt.plannedScenarioProtectionStatus === 'active'
              ? '#6366f1'
              : pt.plannedScenarioProtectionStatus === 'approaching_end'
                ? '#a5b4fc'
                : '#f1f5f9';

          const showDateLabel =
            points.length <= 10 || i === 0 || i === points.length - 1 || i % Math.ceil(points.length / 6) === 0;

          return (
            <g key={pt.localDate}>
              {/* Meteorological Infection Risk Bar (strictly untouched by fungicide) */}
              <rect
                x={barX}
                y={padT + riskH - barH}
                width={barW}
                height={barH}
                rx={1.5}
                fill={riskFill}
                opacity={pt.dataSource === 'forecast' ? 0.72 : 0.95}
              />

              {/* Actual Executed Protection Strip */}
              <rect
                x={x + 0.5}
                y={bandY}
                width={Math.max(2, stepW - 1)}
                height={bandH}
                rx={1.5}
                fill={actualFill}
              />

              {/* Planned Forecast Scenario Strip */}
              <rect
                x={x + 0.5}
                y={plannedBandY}
                width={Math.max(2, stepW - 1)}
                height={bandH - 2}
                rx={1.5}
                fill={plannedFill}
              />

              {/* Executed spray marker */}
              {pt.executedApplicationOnDay && (
                <circle
                  cx={x + stepW / 2}
                  cy={bandY + bandH / 2}
                  r={3.5}
                  fill="#064e3b"
                  stroke="#ffffff"
                  strokeWidth={1}
                />
              )}

              {/* Planned spray marker */}
              {pt.plannedApplicationOnDay && (
                <circle
                  cx={x + stepW / 2}
                  cy={plannedBandY + (bandH - 2) / 2}
                  r={3.5}
                  fill="#312e81"
                  stroke="#ffffff"
                  strokeWidth={1}
                />
              )}

              {showDateLabel && (
                <text
                  x={x + stepW / 2}
                  y={height - 2}
                  textAnchor="middle"
                  fontSize={8}
                  fill="#64748b"
                >
                  {pt.localDate.slice(5)}
                </text>
              )}
            </g>
          );
        })}

        {/* Observed / Forecast vertical boundary line */}
        {firstForecastIdx > 0 && (
          <g>
            <line
              x1={padL + firstForecastIdx * stepW}
              y1={padT - 4}
              x2={padL + firstForecastIdx * stepW}
              y2={plannedBandY + bandH}
              stroke="#4f46e5"
              strokeWidth={1.2}
              strokeDasharray="3 2"
            />
            <text
              x={padL + firstForecastIdx * stepW + 3}
              y={padT - 4}
              fontSize={8}
              fontWeight="bold"
              fill="#4338ca"
            >
              {t('weatherForecastBadge')} →
            </text>
          </g>
        )}
      </svg>
    </div>
  );
};

export const ProtectionStatusBlock: React.FC<ProtectionStatusBlockProps> = ({
  evaluation,
  compact = false,
}) => {
  const { t } = useTranslation();
  const statusMeta = getBasicStatusStyle(evaluation.basicStatus);
  const riskMeta = getRiskLevelBadge(evaluation.infectionRiskLevel);
  const lastExec = evaluation.lastExecutedApplication;
  const rain = evaluation.rainAnalysis;
  const solar = evaluation.solarAnalysis;
  const exp = evaluation.experimentalIndex;

  return (
    <div className="p-3.5 rounded-xl bg-teal-50/40 border border-teal-200/80 space-y-3 text-xs">
      {/* Header Row: Title + Separate Badges for Protection Status vs Independent Infection Risk */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-teal-950 text-xs uppercase tracking-wide">
          {t('protectionBlockTitle')}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${riskMeta.className}`}
          >
            {t('protectionInfectionRiskLabel')}: {t(riskMeta.labelKey)}
          </span>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusMeta.className}`}
          >
            {t(statusMeta.labelKey)}
          </span>
        </div>
      </div>

      {/* Confirmed Disease Symptoms Critical Banner */}
      {evaluation.recommendation.confirmedSymptomsPresent && (
        <div className="p-2.5 rounded-lg bg-red-100 border border-red-400 text-red-950 font-semibold">
          {t('PROTECTION_WARN_CONFIRMED_SYMPTOMS')}
        </div>
      )}

      {/* Core Metrics Grid */}
      <div className={`grid grid-cols-2 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-4'} gap-2`}>
        {/* Last Executed Application */}
        <div className="p-2 rounded-lg bg-white border border-slate-200">
          <span className="text-[10px] text-slate-500 block">{t('protectionLastSprayLabel')}</span>
          {lastExec ? (
            <>
              <strong className="text-slate-900 block truncate">
                {lastExec.productName || t('protectionUnnamedProduct')}
              </strong>
              <span className="text-[10px] text-slate-600">
                {formatCalendarDateDDMMYYYY(lastExec.applicationDate)}
                {lastExec.applicationTime ? ` ${lastExec.applicationTime}` : ''}
              </span>
            </>
          ) : (
            <strong className="text-slate-600">{t('protectionNoneLabel')}</strong>
          )}
        </div>

        {/* Days Since Application */}
        <div className="p-2 rounded-lg bg-white border border-slate-200">
          <span className="text-[10px] text-slate-500 block">{t('protectionDaysSinceLabel')}</span>
          <strong className="text-slate-900">
            {evaluation.daysSinceApplication !== null
              ? `${evaluation.daysSinceApplication} ${t('blitecastDaysUnit')}`
              : '—'}
          </strong>
          {lastExec && lastExec.fracGroups.length > 0 && (
            <span className="block text-[10px] text-slate-500 font-mono">
              FRAC: {lastExec.fracGroups.join(', ')}
            </span>
          )}
        </div>

        {/* Remaining Protective Period & End Date */}
        <div className="p-2 rounded-lg bg-white border border-slate-200">
          <span className="text-[10px] text-slate-500 block">{t('protectionRemainingLabel')}</span>
          <strong className="text-slate-900">
            {evaluation.remainingProtectionDays !== null
              ? `${evaluation.remainingProtectionDays} ${t('blitecastDaysUnit')}`
              : t('protectionDurationUnknownShort')}
          </strong>
          {evaluation.expectedProtectionEndDate && (
            <span className="block text-[10px] text-slate-600">
              {t('protectionEndDateLabel')}:{' '}
              {formatCalendarDateDDMMYYYY(evaluation.expectedProtectionEndDate)}
            </span>
          )}
        </div>

        {/* Post-Application Rainfall & Solar */}
        <div className="p-2 rounded-lg bg-white border border-slate-200">
          <span className="text-[10px] text-slate-500 block">{t('protectionRainAfterLabel')}</span>
          {rain ? (
            <>
              <strong className="text-slate-900">
                {rain.observedRainMm.toFixed(1)} mm{' '}
                {rain.forecastRainMm > 0 && (
                  <span className="text-[10px] font-semibold text-indigo-700">
                    (+{rain.forecastRainMm.toFixed(1)} {t('tomcastProjectedShort')})
                  </span>
                )}
              </strong>
              <span className="block text-[10px] text-slate-500">
                {t('protectionRainEventsShort', {
                  count: rain.rainEventCount,
                  max: rain.maxHourlyIntensityMmPerHr.toFixed(1),
                })}
              </span>
            </>
          ) : (
            <strong className="text-slate-600">—</strong>
          )}
        </div>
      </div>

      {/* Rainfastness Split & Solar Radiation Details (when executed spray exists) */}
      {lastExec && (rain || solar) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 bg-white/80 px-2.5 py-1.5 rounded-lg border border-slate-200">
          {rain && rain.rainBeforeRainfastnessMm !== null && (
            <span>
              <strong>{t('protectionRainBeforeFastLabel')}:</strong>{' '}
              <span
                className={
                  rain.rainStartedBeforeRainfastness ? 'text-red-700 font-bold' : 'text-slate-800'
                }
              >
                {rain.rainBeforeRainfastnessMm.toFixed(1)} mm
              </span>{' '}
              | <strong>{t('protectionRainAfterFastLabel')}:</strong>{' '}
              {rain.rainAfterRainfastnessMm?.toFixed(1)} mm
            </span>
          )}
          {solar && solar.validRadiationHours > 0 && (
            <span>
              <strong>{t('protectionSolarAccumLabel')}:</strong>{' '}
              {solar.observedSolarMjPerM2.toFixed(1)} MJ/m²
              {solar.forecastSolarMjPerM2 > 0
                ? ` (+${solar.forecastSolarMjPerM2.toFixed(1)} ${t('tomcastProjectedShort')})`
                : ''}
            </span>
          )}
        </div>
      )}

      {/* Experimental PI Block (ONLY when experimental mode is active) */}
      {exp && (
        <div className="p-2.5 rounded-lg bg-amber-50/80 border border-amber-300 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-amber-950">{t('protectionExperimentalPiTitle')}</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200 text-amber-950">
              {t('lwdExperimentalBadge')}
            </span>
          </div>
          {exp.canComputeFullPI && exp.pi !== null ? (
            <div className="flex flex-wrap items-center gap-3 text-amber-950">
              <strong className="text-base">PI = {exp.pi.toFixed(1)} / 100</strong>
              <span className="font-mono text-[11px]">
                Kt={exp.kt?.toFixed(3)} • Kr={exp.kr?.toFixed(3)} • Kg={exp.kg?.toFixed(3)}
              </span>
            </div>
          ) : (
            <p className="text-[11px] text-amber-900">
              {t('protectionPiUnavailableNote', {
                params: exp.missingParameters.map((p) => t(`protectionParam_${p}`)).join(', '),
              })}
            </p>
          )}
        </div>
      )}

      {/* Action Recommendation Block */}
      <div
        className={`p-2.5 rounded-lg border space-y-1 ${getRecommendationBoxClass(
          evaluation.recommendation.severity
        )}`}
      >
        <p className="font-bold">
          {t('protectionRecommendationLabel')}:{' '}
          {t(`protectionAction_${evaluation.recommendation.actionCode}`)}
        </p>
        <ul className="list-disc list-inside text-[11px] space-y-0.5">
          {evaluation.recommendation.reasonCodes.map((code) => (
            <li key={code}>{t(code)}</li>
          ))}
          {evaluation.recommendation.constraintWarningCodes.map((code) => (
            <li key={code} className="font-semibold">
              {t(code)}
            </li>
          ))}
        </ul>
      </div>

      {/* Risk vs Protection Dual-Track Chart */}
      <RiskVsProtectionTimelineChart evaluation={evaluation} />

      {/* Warnings & Parameter Source / Reliability Footer */}
      <div className="space-y-1 text-[11px] text-slate-600">
        {evaluation.warningCodes.length > 0 && (
          <ul className="list-disc list-inside text-amber-900 space-y-0.5">
            {evaluation.warningCodes.map((w) => (
              <li key={w}>{t(w)}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-teal-200/70 text-[10px] text-slate-500">
          <span>
            <strong>{t('protectionParamSourceLabel')}:</strong>{' '}
            {t(`protectionSource_${evaluation.parameterReliability.source}`)} (
            {t(`protectionCompleteness_${evaluation.parameterReliability.completenessLabel}`)})
          </span>
          {evaluation.nextPlannedApplication && (
            <span className="text-indigo-700 font-semibold">
              {t('protectionNextPlannedLabel', {
                date: formatCalendarDateDDMMYYYY(evaluation.nextPlannedApplication.applicationDate),
              })}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
