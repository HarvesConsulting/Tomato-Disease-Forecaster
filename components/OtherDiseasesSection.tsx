import React from 'react';
import { useTranslation } from 'react-i18next';
import type {
  BacterialSpeckForecastResult,
  BacterialSpotForecastResult,
  BotrytisForecastResult,
  DiseaseProtectionEvaluation,
  FungicideProtectionSummary,
  HeuristicRiskLevel,
  LeafMoldForecastResult,
  OtherDiseasesForecastBundle,
  PowderyMildewForecastResult,
  ScientificModelTier,
} from '../types';
import { formatCalendarDateDDMMYYYY } from '../services/timezoneUtils';
import { ProtectionStatusBlock } from './ProtectionStatusBlock';

interface OtherDiseasesSectionProps {
  models: OtherDiseasesForecastBundle;
  fungicideProtection?: FungicideProtectionSummary | null;
}

export function getScientificTierBadge(tier: ScientificModelTier): {
  className: string;
  labelKey: string;
} {
  switch (tier) {
    case 'validated_model':
      return {
        className: 'bg-emerald-100 text-emerald-900 border-emerald-300',
        labelKey: 'scientificTierValidated',
      };
    case 'adapted_model':
      return {
        className: 'bg-amber-100 text-amber-900 border-amber-300',
        labelKey: 'scientificTierAdapted',
      };
    case 'heuristic_model':
    default:
      return {
        className: 'bg-slate-100 text-slate-800 border-slate-300',
        labelKey: 'scientificTierHeuristic',
      };
  }
}

function getHeuristicLevelBadge(level: HeuristicRiskLevel): {
  className: string;
  labelKey: string;
} {
  switch (level) {
    case 'elevated':
      return {
        className: 'bg-red-100 text-red-900 border-red-300',
        labelKey: 'otherModelLevelElevated',
      };
    case 'moderate':
      return {
        className: 'bg-amber-100 text-amber-900 border-amber-300',
        labelKey: 'otherModelLevelModerate',
      };
    case 'low':
    default:
      return {
        className: 'bg-emerald-100 text-emerald-900 border-emerald-300',
        labelKey: 'otherModelLevelLow',
      };
  }
}

const DiseaseModelCardFrame: React.FC<{
  title: string;
  subtitle: string;
  tier: ScientificModelTier;
  statusLabel: string;
  statusBadgeClass: string;
  currentMetric: React.ReactNode;
  forecastChange: React.ReactNode;
  details: React.ReactNode;
  reasons: string[];
  sources: string[];
  reliabilityPercent: number;
  warnings: string[];
  cultivationType: 'open_field' | 'greenhouse';
  usesIndoorSensorData: boolean;
  protection?: DiseaseProtectionEvaluation | null;
}> = ({
  title,
  subtitle,
  tier,
  statusLabel,
  statusBadgeClass,
  currentMetric,
  forecastChange,
  details,
  reasons,
  sources,
  reliabilityPercent,
  warnings,
  cultivationType,
  usesIndoorSensorData,
  protection,
}) => {
  const { t } = useTranslation();
  const tierMeta = getScientificTierBadge(tier);

  return (
    <article className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col justify-between">
      <div>
        {/* Card Header: Model Name + Scientific Validity Tier + Status */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-base font-bold text-slate-900">{title}</h4>
            <p className="text-xs text-slate-500">{subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${tierMeta.className}`}
            >
              {t(tierMeta.labelKey)}
            </span>
            <span
              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${statusBadgeClass}`}
            >
              {statusLabel}
            </span>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {/* Current Metric & Forecast Change */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {t('otherCardCurrentMetric')}
              </p>
              <div className="mt-1">{currentMetric}</div>
            </div>
            <div className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-200/70">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                {t('otherCardForecastChange')}
              </p>
              <div className="mt-1">{forecastChange}</div>
            </div>
          </div>

          {/* Model-Specific Indicators */}
          {details}

          {/* Reasons for Warning / Status */}
          <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200 text-xs text-slate-700 space-y-1">
            <p className="font-bold text-slate-800">{t('otherCardReasonsLabel')}:</p>
            <ul className="list-disc list-inside space-y-0.5">
              {reasons.map((code) => (
                <li key={code}>{t(code)}</li>
              ))}
            </ul>
          </div>

          {/* Meteorological Data Reliability & Warnings */}
          <div className="p-3 rounded-xl bg-amber-50/50 border border-amber-200/80 text-xs text-slate-700 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-800">
                {t('otherCardReliabilityLabel')}: {reliabilityPercent.toFixed(1)}%
              </span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                {cultivationType === 'greenhouse'
                  ? usesIndoorSensorData
                    ? t('otherEnvGreenhouseSensors')
                    : t('otherEnvGreenhouseOutdoor')
                  : t('otherEnvOpenField')}
              </span>
            </div>
            {warnings.length > 0 && (
              <ul className="list-disc list-inside text-amber-900 space-y-0.5">
                {warnings.map((w) => (
                  <li key={w}>{t(w)}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Residual Fungicide Protection Status Block */}
          {protection && <ProtectionStatusBlock evaluation={protection} compact />}
        </div>
      </div>

      {/* Scientific Source Footer */}
      <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500">
        <strong className="text-slate-700">{t('otherCardSourcesLabel')}:</strong>{' '}
        {sources.join(' • ')}
      </div>
    </article>
  );
};

const BacterialSpotCard: React.FC<{
  data: BacterialSpotForecastResult;
  protection?: DiseaseProtectionEvaluation | null;
}> = ({ data, protection }) => {
  const { t } = useTranslation();
  const progressPct = Math.min(100, Math.round((data.projectedCycleSE / data.activeThreshold) * 100));

  return (
    <DiseaseModelCardFrame
      title={t('bspotCardTitle')}
      subtitle={t('bspotCardSubtitle')}
      tier={data.scientificTier}
      statusLabel={
        data.thresholdReached
          ? t('bspotStatusReached')
          : data.projectedCycleSE >= data.activeThreshold * 0.7
            ? t('bspotStatusApproaching')
            : t('bspotStatusBelow')
      }
      statusBadgeClass={
        data.thresholdReached
          ? 'bg-red-100 text-red-900 border-red-300'
          : data.projectedCycleSE >= data.activeThreshold * 0.7
            ? 'bg-amber-100 text-amber-900 border-amber-300'
            : 'bg-emerald-100 text-emerald-900 border-emerald-300'
      }
      currentMetric={
        <div>
          <p className="text-xl font-extrabold text-slate-900">
            {data.historicalCycleSE.toFixed(4)}{' '}
            <span className="text-xs font-semibold text-slate-500">
              / {data.activeThreshold.toFixed(2)} SE
            </span>
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {t('bspotSeasonTotalLabel')}: <strong>{data.seasonAccumulatedSE.toFixed(4)} SE</strong>
          </p>
        </div>
      }
      forecastChange={
        <div>
          <p className="text-xl font-extrabold text-indigo-900">
            {data.projectedCycleSE.toFixed(4)} SE{' '}
            <span className="text-xs font-semibold text-indigo-700">
              (+{data.forecastAddedSE.toFixed(4)})
            </span>
          </p>
          <p className="text-[11px] text-slate-600 mt-0.5">
            {data.thresholdCrossingDate
              ? t('bspotCrossingDateValue', {
                  date: formatCalendarDateDDMMYYYY(data.thresholdCrossingDate),
                })
              : t('bspotThresholdNotReached')}
          </p>
        </div>
      }
      details={
        <div className="space-y-2">
          <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${
                data.thresholdReached
                  ? 'bg-red-600'
                  : progressPct >= 70
                    ? 'bg-amber-500'
                    : 'bg-blue-600'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500">{t('bspotNotProbabilityNote')}</p>
        </div>
      }
      reasons={data.reasonCodes}
      sources={data.scientificSources}
      reliabilityPercent={data.qualitySummary.dataCompletenessPercent}
      warnings={data.qualitySummary.warnings}
      cultivationType={data.cultivationType}
      usesIndoorSensorData={data.usesIndoorSensorData}
      protection={protection}
    />
  );
};

const BacterialSpeckCard: React.FC<{
  data: BacterialSpeckForecastResult;
  protection?: DiseaseProtectionEvaluation | null;
}> = ({ data, protection }) => {
  const { t } = useTranslation();
  const levelMeta = getHeuristicLevelBadge(data.projectedLevel);

  return (
    <DiseaseModelCardFrame
      title={t('bspeckCardTitle')}
      subtitle={t('bspeckCardSubtitle')}
      tier={data.scientificTier}
      statusLabel={t(levelMeta.labelKey)}
      statusBadgeClass={levelMeta.className}
      currentMetric={
        <p className="text-lg font-extrabold text-slate-900">
          {data.currentFavorable24h} / {data.currentFavorable48h} / {data.currentFavorable72h}{' '}
          <span className="text-xs font-semibold text-slate-500">
            {t('hoursShort')} (24/48/72{t('hoursShort')})
          </span>
        </p>
      }
      forecastChange={
        <div>
          <p className="text-lg font-extrabold text-indigo-900">
            {data.projectedPeakFavorable24h} / {data.projectedPeakFavorable48h} /{' '}
            {data.projectedPeakFavorable72h}{' '}
            <span className="text-xs font-semibold text-indigo-700">{t('otherPeakLabel')}</span>
          </p>
          <p className="text-[11px] text-slate-600 mt-0.5">
            {t('otherHeuristicThresholdNote', { hours: data.warningThreshold48h })}
          </p>
        </div>
      }
      details={
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">{t('bspeckOptimal1824Label')}</span>
            <strong className="text-slate-900">
              {data.optimalHours48h} {t('hoursShort')}
            </strong>
          </div>
          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">{t('bspeckRainSplashLabel')}</span>
            <strong className="text-slate-900">
              {data.rainSplashHours72h} {t('hoursShort')}
            </strong>
          </div>
          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">{t('otherContinuousWetLabel')}</span>
            <strong className="text-slate-900">
              {data.maxContinuousWetHours} {t('hoursShort')}
            </strong>
          </div>
        </div>
      }
      reasons={data.reasonCodes}
      sources={data.scientificSources}
      reliabilityPercent={data.qualitySummary.dataCompletenessPercent}
      warnings={data.qualitySummary.warnings}
      cultivationType={data.cultivationType}
      usesIndoorSensorData={data.usesIndoorSensorData}
      protection={protection}
    />
  );
};

const BotrytisCard: React.FC<{
  data: BotrytisForecastResult;
  protection?: DiseaseProtectionEvaluation | null;
}> = ({ data, protection }) => {
  const { t } = useTranslation();
  const levelMeta = getHeuristicLevelBadge(data.projectedLevel);

  return (
    <DiseaseModelCardFrame
      title={t('botrytisCardTitle')}
      subtitle={t('botrytisCardSubtitle')}
      tier={data.scientificTier}
      statusLabel={t(levelMeta.labelKey)}
      statusBadgeClass={levelMeta.className}
      currentMetric={
        <p className="text-lg font-extrabold text-slate-900">
          {data.currentWet18to24_24h} / {data.currentWet18to24_48h}{' '}
          <span className="text-xs font-semibold text-slate-500">
            {t('hoursShort')} (24/48{t('hoursShort')}, 18–24°C)
          </span>
        </p>
      }
      forecastChange={
        <div>
          <p className="text-lg font-extrabold text-indigo-900">
            {data.projectedPeakWet18to24_24h} / {data.projectedPeakWet18to24_48h}{' '}
            <span className="text-xs font-semibold text-indigo-700">{t('otherPeakLabel')}</span>
          </p>
          <p className="text-[11px] text-slate-600 mt-0.5">
            {t('otherHeuristicThresholdNote', { hours: data.warningThreshold48h })}
          </p>
        </div>
      }
      details={
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">{t('otherContinuousWetLabel')}</span>
            <strong className="text-slate-900">
              {data.maxContinuousWetHours} {t('hoursShort')}
            </strong>
          </div>
          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">{t('botrytisCondensationLabel')}</span>
            <strong className="text-slate-900">
              {data.condensationHours48h} {t('hoursShort')}
            </strong>
          </div>
          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">{t('botrytisHostStageLabel')}</span>
            <strong className="text-slate-900">{t(`cropStage_${data.cropStage}`)}</strong>
          </div>
        </div>
      }
      reasons={data.reasonCodes}
      sources={data.scientificSources}
      reliabilityPercent={data.qualitySummary.dataCompletenessPercent}
      warnings={data.qualitySummary.warnings}
      cultivationType={data.cultivationType}
      usesIndoorSensorData={data.usesIndoorSensorData}
      protection={protection}
    />
  );
};

const LeafMoldCard: React.FC<{
  data: LeafMoldForecastResult;
  protection?: DiseaseProtectionEvaluation | null;
}> = ({ data, protection }) => {
  const { t } = useTranslation();
  const levelMeta = getHeuristicLevelBadge(data.projectedLevel);

  return (
    <DiseaseModelCardFrame
      title={t('leafMoldCardTitle')}
      subtitle={t('leafMoldCardSubtitle')}
      tier={data.scientificTier}
      statusLabel={t(levelMeta.labelKey)}
      statusBadgeClass={levelMeta.className}
      currentMetric={
        <p className="text-lg font-extrabold text-slate-900">
          {data.currentFavorable24h} / {data.currentFavorable48h} / {data.currentFavorable72h}{' '}
          <span className="text-xs font-semibold text-slate-500">
            {t('hoursShort')} (RH≥85%, 20–25°C)
          </span>
        </p>
      }
      forecastChange={
        <div>
          <p className="text-lg font-extrabold text-indigo-900">
            {data.projectedPeakFavorable24h} / {data.projectedPeakFavorable48h} /{' '}
            {data.projectedPeakFavorable72h}{' '}
            <span className="text-xs font-semibold text-indigo-700">{t('otherPeakLabel')}</span>
          </p>
          <p className="text-[11px] text-slate-600 mt-0.5">
            {t('otherHeuristicThresholdNote', { hours: data.warningThreshold48h })}
          </p>
        </div>
      }
      details={
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">{t('leafMoldRh85TotalLabel')}</span>
            <strong className="text-slate-900">
              {data.currentRh85Hours24h} / {data.currentRh85Hours48h} / {data.currentRh85Hours72h}{' '}
              {t('hoursShort')}
            </strong>
          </div>
          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">{t('leafMoldContinuousRh85Label')}</span>
            <strong className="text-slate-900">
              {data.maxContinuousHighRhHours} {t('hoursShort')}
            </strong>
          </div>
        </div>
      }
      reasons={data.reasonCodes}
      sources={data.scientificSources}
      reliabilityPercent={data.qualitySummary.dataCompletenessPercent}
      warnings={data.qualitySummary.warnings}
      cultivationType={data.cultivationType}
      usesIndoorSensorData={data.usesIndoorSensorData}
      protection={protection}
    />
  );
};

const PowderyMildewCard: React.FC<{
  data: PowderyMildewForecastResult;
  protection?: DiseaseProtectionEvaluation | null;
}> = ({ data, protection }) => {
  const { t } = useTranslation();
  const levelMeta = getHeuristicLevelBadge(data.projectedLevel);

  return (
    <DiseaseModelCardFrame
      title={t('pmildewCardTitle')}
      subtitle={t('pmildewCardSubtitle')}
      tier={data.scientificTier}
      statusLabel={t(levelMeta.labelKey)}
      statusBadgeClass={levelMeta.className}
      currentMetric={
        <p className="text-lg font-extrabold text-slate-900">
          {data.currentFavorable24h} / {data.currentFavorable48h} / {data.currentFavorable72h}{' '}
          <span className="text-xs font-semibold text-slate-500">
            {t('hoursShort')} (24/48/72{t('hoursShort')})
          </span>
        </p>
      }
      forecastChange={
        <div>
          <p className="text-lg font-extrabold text-indigo-900">
            {data.projectedPeakFavorable24h} / {data.projectedPeakFavorable48h} /{' '}
            {data.projectedPeakFavorable72h}{' '}
            <span className="text-xs font-semibold text-indigo-700">{t('otherPeakLabel')}</span>
          </p>
          <p className="text-[11px] text-slate-600 mt-0.5">
            {t('otherHeuristicThresholdNote', { hours: data.warningThreshold48h })}
          </p>
        </div>
      }
      details={
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">{t('pmildewMeanTempRhLabel')}</span>
            <strong className="text-slate-900">
              {data.meanWindowTempC !== null ? `${data.meanWindowTempC.toFixed(1)}°C` : '—'} /{' '}
              {data.meanWindowRh !== null ? `${data.meanWindowRh.toFixed(0)}%` : '—'}
            </strong>
          </div>
          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">{t('pmildewContinuousFavLabel')}</span>
            <strong className="text-slate-900">
              {data.maxContinuousFavorableHours} {t('hoursShort')}
            </strong>
          </div>
          <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">{t('botrytisHostStageLabel')}</span>
            <strong className="text-slate-900">{t(`cropStage_${data.cropStage}`)}</strong>
          </div>
        </div>
      }
      reasons={data.reasonCodes}
      sources={data.scientificSources}
      reliabilityPercent={data.qualitySummary.dataCompletenessPercent}
      warnings={data.qualitySummary.warnings}
      cultivationType={data.cultivationType}
      usesIndoorSensorData={data.usesIndoorSensorData}
      protection={protection}
    />
  );
};

export const OtherDiseasesSection: React.FC<OtherDiseasesSectionProps> = ({
  models,
  fungicideProtection,
}) => {
  const { t } = useTranslation();

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-xl font-bold text-slate-800">{t('otherModelsSectionTitle')}</h3>
          <p className="text-xs text-slate-500">{t('otherModelsSectionSubtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 font-semibold">
            {t('scientificTierValidated')}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-semibold">
            {t('scientificTierAdapted')}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-300 font-semibold">
            {t('scientificTierHeuristic')}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {models.bacterialSpot && (
          <BacterialSpotCard
            data={models.bacterialSpot}
            protection={fungicideProtection?.byDisease['Xanthomonas campestris']}
          />
        )}
        {models.bacterialSpeck && (
          <BacterialSpeckCard
            data={models.bacterialSpeck}
            protection={fungicideProtection?.byDisease['Pseudomonas syringae pv. tomato']}
          />
        )}
        {models.botrytis && (
          <BotrytisCard
            data={models.botrytis}
            protection={fungicideProtection?.byDisease['Botrytis cinerea']}
          />
        )}
        {models.leafMold && (
          <LeafMoldCard
            data={models.leafMold}
            protection={fungicideProtection?.byDisease['Passalora fulva']}
          />
        )}
        {models.powderyMildew && (
          <PowderyMildewCard
            data={models.powderyMildew}
            protection={fungicideProtection?.byDisease['Leveillula taurica']}
          />
        )}
      </div>
    </section>
  );
};
