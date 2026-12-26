import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ExtendedDiseaseKey,
  FieldObservation,
  FungicideApplicationEntry,
  HistoricalSeasonAnalysisResult,
} from '../types';
import { SCIENTIFIC_MODEL_DEFAULTS } from '../services/historicalValidationEngine';

const DISEASE_I18N_MAP: Record<ExtendedDiseaseKey, string> = {
  'Phytophthora infestans': 'diseaseLateBlight',
  'Alternaria solani': 'diseaseAlternaria',
  'Septoria lycopersici': 'diseaseSeptoria',
  'Colletotrichum spp.': 'diseaseAnthracnose',
  'Xanthomonas campestris': 'diseaseBacteriosis',
  'Pseudomonas syringae pv. tomato': 'diseaseBacterialSpeck',
  'Botrytis cinerea': 'diseaseGrayMold',
  'Passalora fulva': 'diseaseLeafMold',
  'Leveillula taurica': 'diseasePowderyMildew',
};

interface UnifiedSeasonTimelineChartProps {
  result: HistoricalSeasonAnalysisResult;
  selectedDisease: ExtendedDiseaseKey;
  onSelectDisease: (disease: ExtendedDiseaseKey) => void;
}

export const UnifiedSeasonTimelineChart: React.FC<UnifiedSeasonTimelineChartProps> = ({
  result,
  selectedDisease,
  onSelectDisease,
}) => {
  const { t } = useTranslation();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const timeline = result.displayTimeline;
  const evaluation = result.modelEvaluations.find((m) => m.disease === selectedDisease);

  const seriesMeta = useMemo(() => {
    if (selectedDisease === 'Phytophthora infestans') {
      return {
        dailyLabel: t('valChartDailySV'),
        cumLabel: t('valChartCumulativeSV'),
        thresholdValue: SCIENTIFIC_MODEL_DEFAULTS.blitecastWallinThresholdSV,
        thresholdLabel: '18 SV',
        getDaily: (d: (typeof timeline)[number]) => d.blitecastDailySV ?? 0,
        getCum: (d: (typeof timeline)[number]) => d.blitecastCumulativeSV ?? 0,
        isAlert: (d: (typeof timeline)[number]) =>
          d.blitecastFirstSignalActive || (d.blitecastMatrixLevel !== null && d.blitecastMatrixLevel >= 1),
      };
    }
    if (
      selectedDisease === 'Alternaria solani' ||
      selectedDisease === 'Septoria lycopersici' ||
      selectedDisease === 'Colletotrichum spp.'
    ) {
      const thresh = result.tomcast?.activeThreshold ?? SCIENTIFIC_MODEL_DEFAULTS.tomcastFirstThreshold;
      return {
        dailyLabel: t('valChartDailyDSV'),
        cumLabel: t('valChartCumulativeDSV'),
        thresholdValue: thresh,
        thresholdLabel: `${thresh} DSV`,
        getDaily: (d: (typeof timeline)[number]) => d.tomcastDailyDSV ?? 0,
        getCum: (d: (typeof timeline)[number]) => d.tomcastSeasonDSV ?? d.tomcastCumulativeDSV ?? 0,
        isAlert: (d: (typeof timeline)[number]) => d.tomcastThresholdReached,
      };
    }
    if (selectedDisease === 'Xanthomonas campestris') {
      const thresh =
        result.otherDiseaseModels?.bacterialSpot?.activeThreshold ??
        SCIENTIFIC_MODEL_DEFAULTS.bacterialSpotThresholdSE;
      return {
        dailyLabel: t('valChartDailySE'),
        cumLabel: t('valChartCumulativeSE'),
        thresholdValue: thresh,
        thresholdLabel: `${thresh} SE`,
        getDaily: (d: (typeof timeline)[number]) => d.bacterialSpotDailySE ?? 0,
        getCum: (d: (typeof timeline)[number]) => d.bacterialSpotCumulativeSE ?? 0,
        isAlert: (d: (typeof timeline)[number]) => d.bacterialSpotThresholdReached,
      };
    }
    if (selectedDisease === 'Pseudomonas syringae pv. tomato') {
      const thresh =
        result.otherDiseaseModels?.bacterialSpeck?.warningThreshold48h ??
        SCIENTIFIC_MODEL_DEFAULTS.bacterialSpeck48hHours;
      return {
        dailyLabel: t('valChart48hFavorable'),
        cumLabel: t('valChart48hFavorable'),
        thresholdValue: thresh,
        thresholdLabel: `${thresh}h`,
        getDaily: (d: (typeof timeline)[number]) => d.bacterialSpeck48hHours ?? 0,
        getCum: (d: (typeof timeline)[number]) => d.bacterialSpeck48hHours ?? 0,
        isAlert: (d: (typeof timeline)[number]) => d.bacterialSpeckAlert,
      };
    }
    if (selectedDisease === 'Botrytis cinerea') {
      const thresh =
        result.otherDiseaseModels?.botrytis?.warningThreshold48h ??
        SCIENTIFIC_MODEL_DEFAULTS.botrytis48hHours;
      return {
        dailyLabel: t('valChart48hFavorable'),
        cumLabel: t('valChart48hFavorable'),
        thresholdValue: thresh,
        thresholdLabel: `${thresh}h`,
        getDaily: (d: (typeof timeline)[number]) => d.botrytis48hHours ?? 0,
        getCum: (d: (typeof timeline)[number]) => d.botrytis48hHours ?? 0,
        isAlert: (d: (typeof timeline)[number]) => d.botrytisAlert,
      };
    }
    if (selectedDisease === 'Passalora fulva') {
      const thresh =
        result.otherDiseaseModels?.leafMold?.warningThreshold48h ??
        SCIENTIFIC_MODEL_DEFAULTS.leafMold48hHours;
      return {
        dailyLabel: t('valChart48hFavorable'),
        cumLabel: t('valChart48hFavorable'),
        thresholdValue: thresh,
        thresholdLabel: `${thresh}h`,
        getDaily: (d: (typeof timeline)[number]) => d.leafMold48hHours ?? 0,
        getCum: (d: (typeof timeline)[number]) => d.leafMold48hHours ?? 0,
        isAlert: (d: (typeof timeline)[number]) => d.leafMoldAlert,
      };
    }
    const thresh =
      result.otherDiseaseModels?.powderyMildew?.warningThreshold48h ??
      SCIENTIFIC_MODEL_DEFAULTS.powderyMildew48hHours;
    return {
      dailyLabel: t('valChart48hFavorable'),
      cumLabel: t('valChart48hFavorable'),
      thresholdValue: thresh,
      thresholdLabel: `${thresh}h`,
      getDaily: (d: (typeof timeline)[number]) => d.powderyMildew48hHours ?? 0,
      getCum: (d: (typeof timeline)[number]) => d.powderyMildew48hHours ?? 0,
      isAlert: (d: (typeof timeline)[number]) => d.powderyMildewAlert,
    };
  }, [selectedDisease, result, t]);

  if (timeline.length === 0) {
    return (
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-500">
        {t('valChartNoData')}
      </div>
    );
  }

  const width = 860;
  const height = 280;
  const padLeft = 48;
  const padRight = 24;
  const padTop = 26;
  const riskTrackHeight = 135;
  const rainTrackTop = padTop + riskTrackHeight + 16;
  const rainTrackHeight = 36;
  const protTrackTop = rainTrackTop + rainTrackHeight + 12;
  const protTrackHeight = 20;
  const plotW = width - padLeft - padRight;
  const n = timeline.length;
  const xFor = (i: number) =>
    n <= 1 ? padLeft + plotW / 2 : padLeft + (i / (n - 1)) * plotW;

  const cumValues = timeline.map(seriesMeta.getCum);
  const dailyValues = timeline.map(seriesMeta.getDaily);
  const maxCum = Math.max(seriesMeta.thresholdValue * 1.2, ...cumValues, 1);
  const maxDaily = Math.max(...dailyValues, 1);
  const maxRain = Math.max(
    10,
    ...timeline.map((d) => (d.precipitationMm !== null ? d.precipitationMm : 0))
  );

  const yCum = (v: number) =>
    padTop + riskTrackHeight - (Math.max(0, v) / maxCum) * riskTrackHeight;
  const yDailyBarH = (v: number) => (Math.max(0, v) / maxDaily) * (riskTrackHeight * 0.45);
  const yThresh = yCum(seriesMeta.thresholdValue);

  const cumPath = timeline
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yCum(seriesMeta.getCum(d)).toFixed(1)}`)
    .join(' ');

  const sprayMap = new Map<string, FungicideApplicationEntry>([
    ...result.executedSprays.map((s) => [s.id, s] as const),
    ...result.plannedSprays.map((s) => [s.id, s] as const),
  ]);

  const obsByDate = new Map<string, FieldObservation[]>();
  for (const o of result.seasonObservations) {
    if (o.disease !== selectedDisease) continue;
    const arr = obsByDate.get(o.date) ?? [];
    arr.push(o);
    obsByDate.set(o.date, arr);
  }

  const hovered = hoveredIdx !== null ? timeline[hoveredIdx] : null;
  const barWidth = Math.max(2, Math.min(10, plotW / Math.max(n, 1) - 1));

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-800">{t('valUnifiedTimelineTitle')}</h4>
          <p className="text-xs text-slate-500">
            {result.displayStartDate} — {result.displayEndDate} ({t('valSeasonPreservedNote')})
          </p>
        </div>
        <select
          value={selectedDisease}
          onChange={(e) => onSelectDisease(e.target.value as ExtendedDiseaseKey)}
          className="text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-700"
        >
          {result.config.selectedDiseases.map((d) => (
            <option key={d} value={d}>
              {t(DISEASE_I18N_MAP[d] || d)}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[640px] h-auto select-none">
          {/* Background grid */}
          <rect
            x={padLeft}
            y={padTop}
            width={plotW}
            height={riskTrackHeight}
            fill="#f8fafc"
            rx={6}
          />

          {/* Incomplete weather shading */}
          {timeline.map((d, i) =>
            d.isWeatherIncomplete ? (
              <rect
                key={`inc-${d.localDate}`}
                x={xFor(i) - barWidth / 2}
                y={padTop}
                width={barWidth}
                height={riskTrackHeight}
                fill="#fef3c7"
                opacity={0.7}
              />
            ) : null
          )}

          {/* Daily index bars */}
          {timeline.map((d, i) => {
            const val = seriesMeta.getDaily(d);
            if (val <= 0) return null;
            const h = yDailyBarH(val);
            return (
              <rect
                key={`daily-${d.localDate}`}
                x={xFor(i) - barWidth / 2}
                y={padTop + riskTrackHeight - h}
                width={barWidth}
                height={h}
                fill={seriesMeta.isAlert(d) ? '#fca5a5' : '#cbd5e1'}
                opacity={0.75}
              />
            );
          })}

          {/* Threshold horizontal line */}
          <line
            x1={padLeft}
            x2={padLeft + plotW}
            y1={yThresh}
            y2={yThresh}
            stroke="#dc2626"
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />
          <text
            x={padLeft + plotW - 4}
            y={Math.max(padTop + 11, yThresh - 4)}
            textAnchor="end"
            fontSize={10}
            fontWeight={600}
            fill="#dc2626"
          >
            {t('valChartThreshold')}: {seriesMeta.thresholdLabel}
          </text>

          {/* Cumulative index line */}
          <path d={cumPath} fill="none" stroke="#0f766e" strokeWidth={2.2} />

          {/* First confirmed detection vertical marker */}
          {evaluation?.dateFirstConfirmedDetection &&
            timeline.some((d) => d.localDate === evaluation.dateFirstConfirmedDetection) && (() => {
              const idx = timeline.findIndex(
                (d) => d.localDate === evaluation.dateFirstConfirmedDetection
              );
              const x = xFor(idx);
              return (
                <g key="first-det">
                  <line
                    x1={x}
                    x2={x}
                    y1={padTop}
                    y2={protTrackTop + protTrackHeight}
                    stroke="#be123c"
                    strokeWidth={1.6}
                    strokeDasharray="3 2"
                  />
                  <text x={x + 3} y={padTop + 11} fontSize={9.5} fontWeight={700} fill="#be123c">
                    {t('valChartFirstDetection')}
                  </text>
                </g>
              );
            })()}

          {/* Rain track */}
          <rect
            x={padLeft}
            y={rainTrackTop}
            width={plotW}
            height={rainTrackHeight}
            fill="#f0f9ff"
            rx={4}
          />
          {timeline.map((d, i) => {
            const r = d.precipitationMm ?? 0;
            if (r <= 0) return null;
            const h = Math.max(2, (r / maxRain) * (rainTrackHeight - 4));
            return (
              <rect
                key={`rain-${d.localDate}`}
                x={xFor(i) - barWidth / 2}
                y={rainTrackTop + rainTrackHeight - h}
                width={barWidth}
                height={h}
                fill="#0284c7"
                opacity={0.75}
              />
            );
          })}
          <text x={padLeft - 6} y={rainTrackTop + 12} textAnchor="end" fontSize={9} fill="#0369a1">
            mm
          </text>

          {/* Protection & Spray strip */}
          <rect
            x={padLeft}
            y={protTrackTop}
            width={plotW}
            height={protTrackHeight}
            fill="#f1f5f9"
            rx={4}
          />
          {timeline.map((d, i) => {
            const isProtected = d.protectedDiseases.includes(selectedDisease);
            const hasExecSpray = d.executedSprayIds.some((id) =>
              sprayMap.get(id)?.targetDiseases.includes(selectedDisease)
            );
            const hasPlanSpray = d.plannedSprayIds.some((id) =>
              sprayMap.get(id)?.targetDiseases.includes(selectedDisease)
            );
            const x = xFor(i);
            return (
              <g key={`prot-${d.localDate}`}>
                {isProtected && (
                  <rect
                    x={x - barWidth / 2}
                    y={protTrackTop + 3}
                    width={Math.max(barWidth, 3)}
                    height={protTrackHeight - 6}
                    fill="#10b981"
                    opacity={0.45}
                  />
                )}
                {hasExecSpray && (
                  <polygon
                    points={`${x},${protTrackTop + 1} ${x - 4},${protTrackTop + 10} ${x + 4},${protTrackTop + 10}`}
                    fill="#047857"
                  />
                )}
                {hasPlanSpray && (
                  <circle
                    cx={x}
                    cy={protTrackTop + protTrackHeight / 2}
                    r={4}
                    fill="#ffffff"
                    stroke="#6366f1"
                    strokeWidth={1.5}
                    strokeDasharray="2 1"
                  />
                )}
              </g>
            );
          })}

          {/* Field observation markers on risk track */}
          {timeline.map((d, i) => {
            const dayObs = obsByDate.get(d.localDate);
            if (!dayObs || dayObs.length === 0) return null;
            const hasConfirmed = dayObs.some((o) => o.diagnosisStatus === 'confirmed');
            const hasSuspected = dayObs.some((o) => o.diagnosisStatus === 'suspected');
            const fill = hasConfirmed ? '#dc2626' : hasSuspected ? '#d97706' : '#16a34a';
            const cx = xFor(i);
            const cy = yCum(seriesMeta.getCum(d));
            return (
              <circle
                key={`obs-${d.localDate}`}
                cx={cx}
                cy={cy}
                r={5}
                fill={fill}
                stroke="#ffffff"
                strokeWidth={1.5}
              />
            );
          })}

          {/* Y axis labels */}
          <text x={padLeft - 6} y={padTop + 10} textAnchor="end" fontSize={9.5} fill="#64748b">
            {Number(maxCum.toFixed(2))}
          </text>
          <text
            x={padLeft - 6}
            y={padTop + riskTrackHeight}
            textAnchor="end"
            fontSize={9.5}
            fill="#64748b"
          >
            0
          </text>

          {/* X axis labels */}
          {[0, Math.floor((n - 1) / 3), Math.floor(((n - 1) * 2) / 3), n - 1]
            .filter((v, idx, arr) => v >= 0 && arr.indexOf(v) === idx)
            .map((i) => (
              <text
                key={`xl-${i}`}
                x={xFor(i)}
                y={height - 6}
                textAnchor="middle"
                fontSize={9.5}
                fill="#64748b"
              >
                {timeline[i].localDate.slice(5)}
              </text>
            ))}

          {/* Hover capture columns */}
          {timeline.map((d, i) => (
            <rect
              key={`hit-${d.localDate}`}
              x={xFor(i) - Math.max(4, plotW / Math.max(n, 1) / 2)}
              y={padTop}
              width={Math.max(8, plotW / Math.max(n, 1))}
              height={protTrackTop + protTrackHeight - padTop}
              fill="transparent"
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
            />
          ))}
        </svg>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-teal-700 inline-block" /> {seriesMeta.cumLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-2 bg-slate-300 inline-block rounded-xs" /> {seriesMeta.dailyLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-0.5 border-t-2 border-dashed border-red-600 inline-block" />{' '}
          {t('valChartThreshold')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-2 bg-emerald-500/60 inline-block rounded-xs" />{' '}
          {t('valLegendExecutedProtection')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full border border-dashed border-indigo-500 inline-block" />{' '}
          {t('valLegendPlannedSpray')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" />{' '}
          {t('valObsStatusConfirmed')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />{' '}
          {t('valObsStatusSuspected')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-green-600 inline-block" />{' '}
          {t('valObsStatusNoSymptoms')}
        </span>
      </div>

      {/* Hover detail bar */}
      {hovered && (
        <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap gap-x-4 gap-y-1 text-slate-700">
          <span className="font-bold">{hovered.localDate}</span>
          <span>
            {seriesMeta.cumLabel}: <strong>{Number(seriesMeta.getCum(hovered).toFixed(3))}</strong>
          </span>
          <span>
            {seriesMeta.dailyLabel}:{' '}
            <strong>{Number(seriesMeta.getDaily(hovered).toFixed(3))}</strong>
          </span>
          <span>
            {t('dailySummaryPrecip')}: <strong>{hovered.precipitationMm ?? '—'} mm</strong>
          </span>
          <span>
            {t('valLegendExecutedProtection')}:{' '}
            <strong>
              {hovered.protectedDiseases.includes(selectedDisease) ? t('valYes') : t('valNo')}
            </strong>
          </span>
          {hovered.plannedSprayIds.length > 0 && (
            <span className="text-indigo-700 font-medium">{t('valPlannedNotExecutedNote')}</span>
          )}
        </div>
      )}
    </div>
  );
};

interface IncidenceSeverityChartProps {
  observations: FieldObservation[];
  selectedDisease: ExtendedDiseaseKey;
}

/**
 * Strictly separates Disease Incidence (%) and Disease Severity on two independent tracks.
 * Plots ONLY actual observation dates (NEVER fills unrecorded days as 0%).
 */
export const IncidenceSeverityChart: React.FC<IncidenceSeverityChartProps> = ({
  observations,
  selectedDisease,
}) => {
  const { t } = useTranslation();

  const filtered = useMemo(
    () =>
      observations
        .filter((o) => o.disease === selectedDisease)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [observations, selectedDisease]
  );

  if (filtered.length === 0) {
    return (
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
        {t('valIncidenceChartEmpty')}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
      <div>
        <h4 className="text-sm font-bold text-slate-800">{t('valIncidenceSeverityTitle')}</h4>
        <p className="text-xs text-slate-500">{t('valIncidenceSeveritySubtitle')}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Panel 1: Disease Incidence (%) */}
        <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/60">
          <p className="text-xs font-semibold text-rose-800 mb-2">
            {t('valDiseaseIncidenceLabel')} (%)
          </p>
          <div className="space-y-1.5">
            {filtered.map((obs) => {
              const val = obs.diseaseIncidencePercent;
              return (
                <div key={`inc-${obs.id}`} className="flex items-center gap-2 text-xs">
                  <span className="w-20 font-mono text-slate-600 flex-shrink-0">{obs.date}</span>
                  <div className="flex-1 bg-slate-200 rounded-full h-3 overflow-hidden">
                    {val !== null ? (
                      <div
                        className="h-full bg-rose-500 rounded-full"
                        style={{ width: `${Math.min(100, Math.max(0, val))}%` }}
                      />
                    ) : null}
                  </div>
                  <span className="w-16 text-right font-semibold text-slate-700">
                    {val !== null ? `${val}%` : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Panel 2: Disease Severity (strictly separate!) */}
        <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/60">
          <p className="text-xs font-semibold text-amber-800 mb-2">{t('valDiseaseSeverityLabel')}</p>
          <div className="space-y-1.5">
            {filtered.map((obs) => {
              const val = obs.severityScore;
              const maxVal = obs.severityScale === 'scale_0_5' ? 5 : 100;
              const pct = val !== null ? Math.min(100, (val / maxVal) * 100) : 0;
              return (
                <div key={`sev-${obs.id}`} className="flex items-center gap-2 text-xs">
                  <span className="w-20 font-mono text-slate-600 flex-shrink-0">{obs.date}</span>
                  <div className="flex-1 bg-slate-200 rounded-full h-3 overflow-hidden">
                    {val !== null ? (
                      <div
                        className="h-full bg-amber-500 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    ) : null}
                  </div>
                  <span className="w-16 text-right font-semibold text-slate-700">
                    {val !== null
                      ? obs.severityScale === 'scale_0_5'
                        ? `${val}/5`
                        : `${val}%`
                      : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
