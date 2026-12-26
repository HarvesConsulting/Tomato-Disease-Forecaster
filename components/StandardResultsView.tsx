import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { format, parseISO } from 'date-fns';
import type {
  DiseaseProtectionEvaluation,
  ExtendedDiseaseKey,
  PredictionResult,
  ProtectionInfectionRiskLevel,
  SprayTreatment,
  StandardTreatmentAnswer,
  UnifiedDiseaseRiskSummary,
} from '../types';
import { ResultsDisplay } from './ResultsDisplay';
import { FRIENDLY_DISEASE_KEY_MAP } from './StandardWizard';
import { formatCalendarDateDDMMYYYY } from '../services/timezoneUtils';
import { formatWeatherWarning } from './pages/WeatherPage';
import { ArrowLeftIcon, ChartIcon, ChevronDownIcon, RestartIcon, WeatherIcon } from './Icons';

interface StandardResultsViewProps {
  result: PredictionResult;
  fieldName?: string;
  treatmentAnswer?: StandardTreatmentAnswer;
  hasSavedFields?: boolean;
  onRestart: () => void;
  onRefreshForecast?: () => void;
  onLogTreatment: () => void;
  onBackToFields?: () => void;
  onNavigate: (view: 'weather' | 'summary' | 'riskGraph') => void;
  onCardSelect: (item: SprayTreatment, index: number) => void;
}

const RISK_SORT_PRIORITY: Record<ProtectionInfectionRiskLevel, number> = {
  high: 0,
  moderate: 1,
  unknown: 2,
  low: 3,
};

/**
 * Formats an array of suitable hour labels (e.g., ['05:00', '06:00', '07:00', '19:00', '20:00'])
 * into compact human-readable intervals like '05:00–08:00, 19:00–21:00'.
 */
export function formatSprayHourIntervals(hours: string[]): string {
  if (!hours || hours.length === 0) return '';
  const parsed = hours
    .map((h) => {
      const m = /^(\d{1,2}):(\d{2})$/.exec(h.trim());
      return m ? Number(m[1]) : null;
    })
    .filter((n): n is number => n !== null && Number.isFinite(n))
    .sort((a, b) => a - b);

  if (parsed.length === 0) return hours.join(', ');

  const unique = Array.from(new Set(parsed));
  const ranges: Array<[number, number]> = [];
  let start = unique[0];
  let prev = unique[0];

  for (let i = 1; i < unique.length; i++) {
    if (unique[i] === prev + 1) {
      prev = unique[i];
    } else {
      ranges.push([start, prev]);
      start = unique[i];
      prev = unique[i];
    }
  }
  ranges.push([start, prev]);

  const pad = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
  return ranges
    .map(([s, e]) => `${pad(s)}–${e + 1 === 24 ? '24:00' : pad(e + 1)}`)
    .join(', ');
}

function getRiskStatusStyle(
  level: ProtectionInfectionRiskLevel,
  t: (k: string) => string
): { label: string; badgeClass: string; dotColor: string } {
  switch (level) {
    case 'high':
      return {
        label: t('simpleResStatusHigh'),
        badgeClass: 'bg-red-50 text-red-800 border-red-200',
        dotColor: 'bg-red-600',
      };
    case 'moderate':
      return {
        label: t('simpleResStatusModerate'),
        badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
        dotColor: 'bg-amber-500',
      };
    case 'low':
      return {
        label: t('simpleResStatusLow'),
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        dotColor: 'bg-emerald-600',
      };
    default:
      return {
        label: t('simpleResStatusUnknown'),
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
        dotColor: 'bg-slate-400',
      };
  }
}

function formatProtectionLabel(
  prot: DiseaseProtectionEvaluation | undefined,
  treatmentAnswer: StandardTreatmentAnswer | undefined,
  hasGenericRecentUnverifiedSpray: boolean,
  t: (k: string, opts?: Record<string, any>) => string
): { text: string; toneClass: string } {
  if (prot) {
    if (prot.basicStatus === 'active') {
      return {
        text:
          prot.remainingProtectionDays !== null
            ? t('simpleResProtActive', { days: Math.ceil(prot.remainingProtectionDays) })
            : t('simpleResProtActiveNoDays'),
        toneClass: 'text-emerald-800 font-semibold',
      };
    }
    if (prot.basicStatus === 'approaching_end') {
      return {
        text: t('simpleResProtApproaching', {
          days: Math.max(1, Math.ceil(prot.remainingProtectionDays ?? 1)),
        }),
        toneClass: 'text-amber-800 font-semibold',
      };
    }
    if (prot.basicStatus === 'expired') {
      return {
        text: t('simpleResProtExpired'),
        toneClass: 'text-slate-700',
      };
    }
    if (prot.basicStatus === 'unknown_duration') {
      return {
        text: t('simpleResProtUnknown'),
        toneClass: 'text-slate-700 font-medium',
      };
    }
  }

  if (treatmentAnswer === 'unknown' || hasGenericRecentUnverifiedSpray) {
    return {
      text: t('simpleResProtUnknown'),
      toneClass: 'text-slate-700 font-medium',
    };
  }

  return {
    text: t('simpleResProtNoneShort'),
    toneClass: 'text-slate-600',
  };
}

function formatTreatmentNeedLabel(
  summary: UnifiedDiseaseRiskSummary,
  prot: DiseaseProtectionEvaluation | undefined,
  t: (k: string) => string
): { text: string; toneClass: string } {
  if (summary.infectionRiskLevel === 'unknown') {
    return { text: t('simpleResNeedCheckData'), toneClass: 'text-slate-700 font-semibold' };
  }
  if (prot?.recommendation.confirmedSymptomsPresent) {
    return { text: t('simpleResNeedSprayUrgent'), toneClass: 'text-red-800 font-bold' };
  }
  if (summary.suppressedByActiveProtection) {
    return { text: t('simpleResNeedProtected'), toneClass: 'text-emerald-800 font-semibold' };
  }
  if (summary.recommendedActionDates.length > 0) {
    return {
      text:
        summary.urgency === 'urgent'
          ? t('simpleResNeedSprayUrgent')
          : t('simpleResNeedSpray'),
      toneClass: summary.urgency === 'urgent' ? 'text-red-800 font-bold' : 'text-amber-900 font-bold',
    };
  }
  if (summary.infectionRiskLevel === 'moderate') {
    return { text: t('simpleResNeedMonitor'), toneClass: 'text-amber-800 font-semibold' };
  }
  return { text: t('simpleResNeedNone'), toneClass: 'text-slate-600' };
}

export const StandardResultsView: React.FC<StandardResultsViewProps> = ({
  result,
  fieldName,
  treatmentAnswer,
  hasSavedFields = false,
  onRestart,
  onRefreshForecast,
  onLogTreatment,
  onBackToFields,
  onNavigate,
  onCardSelect,
}) => {
  const { t } = useTranslation();
  const [showDetailedAnalysis, setShowDetailedAnalysis] = useState(false);

  // Detect any executed journal entry whose product parameters or target spectrum are unknown
  const latestUnverifiedSpray = useMemo(() => {
    const entries = result.inputs.fungicideJournal ?? [];
    const executedUnknown = entries
      .filter(
        (e) =>
          e.status === 'executed' &&
          (e.expectedProtectionDays === null || e.targetDiseases.length === 0)
      )
      .sort((a, b) => b.applicationDate.localeCompare(a.applicationDate));
    return executedUnknown[0] ?? null;
  }, [result.inputs.fungicideJournal]);

  const diseaseRows = useMemo(() => {
    const unified = result.unifiedDiseaseRisks ?? {};
    const list: UnifiedDiseaseRiskSummary[] = [];

    for (const d of result.inputs.selectedDiseases) {
      const key = d as ExtendedDiseaseKey;
      const item = unified[key];
      if (item) list.push(item);
    }

    return list.sort(
      (a, b) =>
        RISK_SORT_PRIORITY[a.infectionRiskLevel] - RISK_SORT_PRIORITY[b.infectionRiskLevel]
    );
  }, [result.unifiedDiseaseRisks, result.inputs.selectedDiseases]);

  // Overall answer to Question 2: Do you need to plan a treatment?
  const decisionVerdict = useMemo(() => {
    const treatmentsCount = result.integratedSystem.length;
    const anyProtectedHigh = diseaseRows.some(
      (r) => r.infectionRiskLevel === 'high' && r.suppressedByActiveProtection
    );
    const anyModerate = diseaseRows.some((r) => r.infectionRiskLevel === 'moderate');
    const allUnknown =
      diseaseRows.length > 0 && diseaseRows.every((r) => r.infectionRiskLevel === 'unknown');

    if (treatmentsCount > 0) {
      return {
        tone: 'alert' as const,
        title: t('simpleResVerdictSprayNeeded'),
        body: t('simpleResVerdictSprayDesc', { count: treatmentsCount }),
        boxClass: 'bg-red-50/80 border-red-200 text-red-950',
      };
    }
    if (anyProtectedHigh) {
      return {
        tone: 'protected' as const,
        title: t('simpleResVerdictProtected'),
        body: t('simpleResVerdictProtectedDesc'),
        boxClass: 'bg-emerald-50/80 border-emerald-200 text-emerald-950',
      };
    }
    if (allUnknown) {
      return {
        tone: 'unknown' as const,
        title: t('simpleResVerdictUnknown'),
        body: t('simpleResVerdictUnknownDesc'),
        boxClass: 'bg-slate-100 border-slate-200 text-slate-900',
      };
    }
    if (anyModerate) {
      return {
        tone: 'monitor' as const,
        title: t('simpleResVerdictMonitor'),
        body: t('simpleResVerdictMonitorDesc'),
        boxClass: 'bg-amber-50/80 border-amber-200 text-amber-950',
      };
    }
    return {
      tone: 'low' as const,
      title: t('simpleResVerdictLow'),
      body: t('simpleResVerdictLowDesc'),
      boxClass: 'bg-emerald-50/70 border-emerald-200 text-emerald-950',
    };
  }, [result.integratedSystem.length, diseaseRows, t]);

  // Answer to Question 3: Suitable spray windows (prioritizing recommended spray dates, then upcoming dates)
  const sprayWindowRows = useMemo(() => {
    const recommendedDatesSet = new Set(result.integratedSystem.map((item) => item.Дата));
    const orderedEntries: Array<{
      dateDisplay: string;
      isRecommended: boolean;
      hours: string[];
      formattedRange: string;
    }> = [];

    // First include all recommended treatment dates in chronological order
    for (const item of result.integratedSystem) {
      const hours = result.suitableHours[item.Дата] ?? [];
      if (!orderedEntries.some((e) => e.dateDisplay === item.Дата)) {
        orderedEntries.push({
          dateDisplay: item.Дата,
          isRecommended: true,
          hours,
          formattedRange: formatSprayHourIntervals(hours),
        });
      }
    }

    // Then add up to 5 upcoming forecast days that have suitable spray windows
    for (const day of result.diagnostics) {
      const dateDisplay = formatCalendarDateDDMMYYYY(day.localDate);
      if (recommendedDatesSet.has(dateDisplay)) continue;
      const hours = result.suitableHours[dateDisplay] ?? [];
      if (hours.length > 0 && orderedEntries.length < 5) {
        orderedEntries.push({
          dateDisplay,
          isRecommended: false,
          hours,
          formattedRange: formatSprayHourIntervals(hours),
        });
      }
    }

    return orderedEntries;
  }, [result.integratedSystem, result.diagnostics, result.suitableHours]);

  const periodLabel = t('resultsPeriod', {
    start: format(parseISO(result.inputs.plantingDate), 'dd.MM.yyyy'),
    end: format(parseISO(result.inputs.harvestDate), 'dd.MM.yyyy'),
  });

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {hasSavedFields && onBackToFields ? (
            <button
              type="button"
              onClick={onBackToFields}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[42px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <ArrowLeftIcon className="w-4 h-4" />
              <span>{t('simpleResAllFieldsBtn')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onRestart}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[42px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <ArrowLeftIcon className="w-4 h-4" />
              <span>{t('restartButton')}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRefreshForecast && (
            <button
              type="button"
              onClick={onRefreshForecast}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <RestartIcon className="w-4 h-4" />
              <span>{t('simpleResRefreshForecast')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogTreatment}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors shadow-sm whitespace-nowrap"
          >
            <span>{t('savedFieldLogTreatmentBtn')}</span>
          </button>
        </div>
      </div>

      {/* Main Executive Card — 3 Core Questions */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-8 space-y-8">
        {/* Summary Header */}
        <div className="border-b border-slate-100 pb-5">
          {fieldName && (
            <p className="text-xs font-semibold text-emerald-700 mb-1">
              {t('simpleResHeaderField', { name: fieldName })}
            </p>
          )}
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            {t('resultsTitle')}
          </h2>
          <p className="mt-1 text-sm text-slate-600 tabular-nums">
            {periodLabel}
            {result.weatherMeta?.timezone ? ` · ${result.weatherMeta.timezone}` : ''}
          </p>
        </div>

        {/* Weather warnings if any */}
        {result.weatherMeta && result.weatherMeta.warnings.length > 0 && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-sm space-y-1">
            {result.weatherMeta.warnings.map((w, idx) => (
              <p key={`${w.code}-${idx}`}>{formatWeatherWarning(w, t)}</p>
            ))}
          </div>
        )}

        {/* Recent unverified treatment transparency note */}
        {latestUnverifiedSpray && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs sm:text-sm leading-relaxed">
            {t('simpleResRecentUnverifiedTreatmentNote', {
              date: formatCalendarDateDDMMYYYY(latestUnverifiedSpray.applicationDate),
              product: latestUnverifiedSpray.productName
                ? ` (${latestUnverifiedSpray.productName})`
                : '',
            })}
          </div>
        )}

        {/* ================= QUESTION 2 (DECISION FIRST FOR ACTIONABILITY OR ORDERED 1-2-3) ================= */}
        {/* Following user spec strictly: Q1 -> Q2 -> Q3 */}

        {/* ================= QUESTION 1: WHICH DISEASES POSE A THREAT? ================= */}
        <section className="space-y-4">
          <h3 className="text-lg sm:text-xl font-bold text-slate-900">
            {t('simpleResQ1Title')}
          </h3>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {diseaseRows.map((row) => {
              const visual = getRiskStatusStyle(row.infectionRiskLevel, t);
              const prot = result.fungicideProtection?.byDisease[row.disease];
              const protectionInfo = formatProtectionLabel(
                prot,
                treatmentAnswer,
                Boolean(latestUnverifiedSpray),
                t
              );
              const needInfo = formatTreatmentNeedLabel(row, prot, t);
              const isHeuristic = row.scientificTier === 'heuristic_agrometeorological';

              return (
                <div
                  key={row.disease}
                  className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm sm:text-base">
                        {t(FRIENDLY_DISEASE_KEY_MAP[row.disease])}
                      </span>
                      {isHeuristic && (
                        <span className="text-[11px] font-medium text-slate-500">
                          · {t('simpleResPreliminaryTag')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        {t('simpleResProtectionLabel')}:{' '}
                        <span className={protectionInfo.toneClass}>{protectionInfo.text}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {t('simpleResActionNeedLabel')}:{' '}
                        <span className={needInfo.toneClass}>{needInfo.text}</span>
                      </span>
                    </div>
                  </div>

                  {/* Clear Risk Status Indicator (Color + Explicit Text, Never % Probability) */}
                  <div
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-bold shrink-0 self-start sm:self-center ${visual.badgeClass}`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${visual.dotColor}`} aria-hidden="true" />
                    <span>{visual.label}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-xs text-slate-500">{t('simpleResNoProbabilityNote')}</p>
        </section>

        {/* ================= QUESTION 2: DO YOU NEED TO PLAN A TREATMENT? ================= */}
        <section className="space-y-4">
          <h3 className="text-lg sm:text-xl font-bold text-slate-900">
            {t('simpleResQ2Title')}
          </h3>

          <div className={`p-5 rounded-xl border ${decisionVerdict.boxClass} space-y-3`}>
            <p className="text-base sm:text-lg font-bold">{decisionVerdict.title}</p>
            <p className="text-sm leading-relaxed opacity-90">{decisionVerdict.body}</p>

            {result.integratedSystem.length > 0 && (
              <div className="pt-2 space-y-2.5">
                {result.integratedSystem.map((item) => {
                  const friendlyDiseases = item.Хвороби.split(', ')
                    .map((d) => {
                      const trimmed = d.trim() as ExtendedDiseaseKey;
                      return FRIENDLY_DISEASE_KEY_MAP[trimmed]
                        ? t(FRIENDLY_DISEASE_KEY_MAP[trimmed])
                        : trimmed;
                    })
                    .join(', ');

                  return (
                    <div
                      key={`${item.Номер}-${item.Дата}`}
                      className="p-3.5 rounded-lg bg-white border border-slate-200 text-slate-800 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-sm text-slate-900 tabular-nums">
                          {t('simpleResRecommendedDate', { date: item.Дата })}
                        </span>
                        <span className="text-xs text-slate-600">
                          {t('simpleResTargetDiseasesShort', { diseases: friendlyDiseases })}
                        </span>
                      </div>

                      {item.requiresAgronomistConfirmation && (
                        <p className="text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                          {t('potentialMergeAgronomistConfirmation')}
                        </p>
                      )}

                      {item.suitableWindowAvailable === false && (
                        <p className="text-xs font-semibold text-red-800 bg-red-50 border border-red-200 rounded px-2.5 py-1.5">
                          {t('simpleResSprayWindowNoneOnDay')}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* ================= QUESTION 3: WHEN DO WEATHER CONDITIONS ALLOW SPRAYING? ================= */}
        <section className="space-y-4">
          <div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900">
              {t('simpleResQ3Title')}
            </h3>
            <p className="mt-1 text-sm text-slate-600">{t('simpleResSprayWindowsSubtitle')}</p>
          </div>

          {sprayWindowRows.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-600">
              {t('simpleResSprayWindowNonePeriod')}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {sprayWindowRows.map((entry) => (
                <div
                  key={entry.dateDisplay}
                  className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-bold text-slate-900 text-sm sm:text-base tabular-nums">
                      {entry.dateDisplay}
                    </span>
                    {entry.isRecommended && (
                      <span className="text-xs font-semibold text-emerald-700">
                        · {t('simpleResNeedSpray')}
                      </span>
                    )}
                  </div>
                  {entry.hours.length > 0 ? (
                    <span className="text-sm font-mono font-semibold text-emerald-800 tabular-nums">
                      {entry.formattedRange}
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-red-700">
                      {t('simpleResSprayWindowNoneOnDay')}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ================= DETAILED ANALYSIS DISCLOSURE ================= */}
        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowDetailedAnalysis((prev) => !prev)}
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 min-h-[48px] rounded-xl border border-emerald-700 bg-white hover:bg-emerald-50 text-emerald-800 font-bold text-sm sm:text-base transition-colors"
            aria-expanded={showDetailedAnalysis}
          >
            <span>
              {showDetailedAnalysis
                ? t('simpleResHideDetailedBtn')
                : t('simpleResDetailedAnalysisBtn')}
            </span>
            <ChevronDownIcon
              className={`w-5 h-5 transition-transform ${
                showDetailedAnalysis ? 'rotate-180' : ''
              }`}
            />
          </button>

          <div className="flex items-center justify-center sm:justify-end gap-2">
            <button
              type="button"
              onClick={() => onNavigate('weather')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-semibold transition-colors"
            >
              <WeatherIcon className="w-4 h-4" />
              <span>{t('weatherButton')}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('riskGraph')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-semibold transition-colors"
            >
              <ChartIcon className="w-4 h-4" />
              <span>{t('riskGraphButton')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Full Detailed Scientific Analysis (Indexes, Charts, Sources, Integrated Table) */}
      {showDetailedAnalysis && (
        <div className="pt-2">
          <ResultsDisplay
            result={result}
            onRestart={onRestart}
            onNavigate={onNavigate}
            onCardSelect={onCardSelect}
          />
        </div>
      )}
    </div>
  );
};
