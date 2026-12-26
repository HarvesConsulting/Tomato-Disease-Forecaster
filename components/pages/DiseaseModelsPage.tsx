import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeftIcon } from '../Icons';
import type { ScientificModelTier } from '../../types';
import { getScientificTierBadge } from '../OtherDiseasesSection';

interface DiseaseModelsPageProps {
  onBack: () => void;
}

const ModelCard: React.FC<{
  title: string;
  tier: ScientificModelTier;
  children: React.ReactNode;
}> = ({ title, tier, children }) => {
  const { t } = useTranslation();
  const tierMeta = getScientificTierBadge(tier);

  return (
    <div className="bg-slate-50 p-6 rounded-lg border border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-xl font-bold text-emerald-700">{title}</h3>
        <span
          className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${tierMeta.className}`}
        >
          {t(tierMeta.labelKey)}
        </span>
      </div>
      <div className="space-y-2 text-slate-700 text-sm leading-relaxed">{children}</div>
    </div>
  );
};

const Condition: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <li className="flex justify-between items-start py-1 gap-4">
    <span className="font-semibold text-slate-600">{label}:</span>
    <span className="text-right font-medium">{value}</span>
  </li>
);

export const DiseaseModelsPage: React.FC<DiseaseModelsPageProps> = ({ onBack }) => {
  const { t } = useTranslation();

  return (
    <div className="bg-white/80 backdrop-blur-xl p-4 sm:p-6 md:p-8 rounded-2xl shadow-xl border border-white/30">
      <div className="flex items-center gap-4 mb-4">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm font-semibold bg-slate-200 hover:bg-slate-300 text-slate-800 px-4 py-2 rounded-full transition shadow-sm"
        >
          <ArrowLeftIcon className="w-4 h-4" /> {t('backButton')}
        </button>
        <h2 className="text-xl font-bold text-slate-800">{t('diseaseModelsTitle')}</h2>
      </div>

      {/* Scientific Validity Classification Legend */}
      <div className="mb-6 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-700">
        <p className="font-bold text-slate-800 text-sm">{t('modelTiersLegendTitle')}</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
            <span className="font-bold text-emerald-900 block">{t('scientificTierValidated')}</span>
            <p className="mt-0.5 text-emerald-950/80">{t('modelTierValidatedDesc')}</p>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
            <span className="font-bold text-amber-900 block">{t('scientificTierAdapted')}</span>
            <p className="mt-0.5 text-amber-950/80">{t('modelTierAdaptedDesc')}</p>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-100 border border-slate-300">
            <span className="font-bold text-slate-900 block">{t('scientificTierHeuristic')}</span>
            <p className="mt-0.5 text-slate-700">{t('modelTierHeuristicDesc')}</p>
          </div>
        </div>
      </div>

      <div className="space-y-6">
        {/* 1. BLITECAST (adapted_model) */}
        <ModelCard title={t('modelBlitecastTitle')} tier="adapted_model">
          <p>{t('modelBlitecastIntro')}</p>

          <h4 className="font-bold text-slate-800 pt-2">{t('modelBlitecastWallinTitle')}</h4>
          <p>{t('modelBlitecastWallinDesc')}</p>
          <div className="overflow-x-auto my-2">
            <table className="min-w-full bg-white border border-slate-200 rounded-md text-xs sm:text-sm">
              <thead className="bg-rose-50 text-rose-900">
                <tr>
                  <th className="px-3 py-2 text-left border-b border-slate-200 font-bold">
                    {t('modelTomcastMatrixTempCol')}
                  </th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">0 SV</th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">1 SV</th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">2 SV</th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">3 SV</th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">4 SV</th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">K</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="px-3 py-2 font-semibold text-slate-800">7.2–11.6 °C</td>
                  <td className="px-2 py-2 text-center">0–15 h</td>
                  <td className="px-2 py-2 text-center">16–18 h</td>
                  <td className="px-2 py-2 text-center">19–21 h</td>
                  <td className="px-2 py-2 text-center">22–24 h</td>
                  <td className="px-2 py-2 text-center">25–27 h</td>
                  <td className="px-2 py-2 text-center font-semibold">4</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-semibold text-slate-800">11.7–15.0 °C</td>
                  <td className="px-2 py-2 text-center">0–12 h</td>
                  <td className="px-2 py-2 text-center">13–15 h</td>
                  <td className="px-2 py-2 text-center">16–18 h</td>
                  <td className="px-2 py-2 text-center">19–21 h</td>
                  <td className="px-2 py-2 text-center">22–24 h</td>
                  <td className="px-2 py-2 text-center font-semibold">3</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-semibold text-slate-800">15.1–26.6 °C</td>
                  <td className="px-2 py-2 text-center">0–9 h</td>
                  <td className="px-2 py-2 text-center">10–12 h</td>
                  <td className="px-2 py-2 text-center">13–15 h</td>
                  <td className="px-2 py-2 text-center">16–18 h</td>
                  <td className="px-2 py-2 text-center">19–21 h</td>
                  <td className="px-2 py-2 text-center font-semibold">2</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs font-mono bg-white border border-slate-200 rounded px-3 py-1.5 text-slate-800">
            SV = max(0, floor((H − 1) / 3) − K)
          </p>

          <h4 className="font-bold text-slate-800 pt-2">{t('modelBlitecastHyreTitle')}</h4>
          <ul className="bg-white p-3 rounded-md my-2 border space-y-1">
            <Condition label={t('modelBlitecastHyreTempLabel')} value="< 25.5 °C" />
            <Condition label={t('modelBlitecastHyreRainLabel')} value="≥ 30 mm" />
            <Condition label={t('modelBlitecastHyreMinTempLabel')} value="≥ 7.2 °C" />
            <Condition label={t('modelBlitecastFirstSignalLabel')} value="18 SV (Wallin) / 10 d (Hyre)" />
          </ul>

          <h4 className="font-bold text-slate-800 pt-2">{t('modelBlitecastMatrixTitle')}</h4>
          <div className="overflow-x-auto my-2">
            <table className="min-w-full bg-white border border-slate-200 rounded-md text-xs sm:text-sm">
              <thead className="bg-slate-100 text-slate-800">
                <tr>
                  <th className="px-3 py-2 text-left border-b border-slate-200 font-bold">
                    {t('modelBlitecastMatrixHyreCol')}
                  </th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">SV 0–2</th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">SV 3</th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">SV 4</th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">SV 5</th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">SV 6</th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">SV &gt; 6</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-center">
                <tr>
                  <td className="px-3 py-2 text-left font-semibold">0–4</td>
                  <td className="px-2 py-2">-1</td>
                  <td className="px-2 py-2">-1</td>
                  <td className="px-2 py-2">0</td>
                  <td className="px-2 py-2">1</td>
                  <td className="px-2 py-2">1</td>
                  <td className="px-2 py-2 font-bold text-red-700">2</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 text-left font-semibold">5–7</td>
                  <td className="px-2 py-2">-1</td>
                  <td className="px-2 py-2">0</td>
                  <td className="px-2 py-2">1</td>
                  <td className="px-2 py-2 font-bold text-red-700">2</td>
                  <td className="px-2 py-2 font-bold text-red-700">2</td>
                  <td className="px-2 py-2 font-bold text-red-700">2</td>
                </tr>
              </tbody>
            </table>
          </div>

          <p>
            <strong>{t('modelBlitecastAdaptationTitle')}:</strong> {t('modelBlitecastAdaptationText')}
          </p>
          <p className="text-xs text-slate-500 pt-1">
            <strong>{t('modelTomcastSourcesTitle')}:</strong> Krause, Massie &amp; Hyre (1975) — BLITECAST (<em>Plant Disease Reporter</em> 59:95–98); Wallin (1962) — Late Blight Epidemic Prediction (<em>American Potato Journal</em> 39:306–312); Hyre (1954) — Progress in Forecasting Late Blight of Potato and Tomato (<em>Plant Disease Reporter</em> 38:245–253); UC IPM — Late Blight of Potato; University of Wisconsin — BioIPM Potato.
          </p>
        </ModelCard>

        {/* 2. TOMCAST (validated_model) */}
        <ModelCard title={t('modelTomcastTitle')} tier="validated_model">
          <p>{t('modelTomcastIntro')}</p>

          <div className="overflow-x-auto my-3">
            <table className="min-w-full bg-white border border-slate-200 rounded-md text-xs sm:text-sm">
              <thead className="bg-emerald-50 text-emerald-900">
                <tr>
                  <th className="px-3 py-2 text-left border-b border-slate-200 font-bold">
                    {t('modelTomcastMatrixTempCol')}
                  </th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">0 DSV</th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">1 DSV</th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">2 DSV</th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">3 DSV</th>
                  <th className="px-2 py-2 text-center border-b border-slate-200 font-bold">4 DSV</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="px-3 py-2 font-semibold text-slate-800">13–17 °C</td>
                  <td className="px-2 py-2 text-center">0–6 h</td>
                  <td className="px-2 py-2 text-center">7–15 h</td>
                  <td className="px-2 py-2 text-center">16–20 h</td>
                  <td className="px-2 py-2 text-center">≥ 21 h</td>
                  <td className="px-2 py-2 text-center text-slate-400">—</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-semibold text-slate-800">18–20 °C</td>
                  <td className="px-2 py-2 text-center">0–3 h</td>
                  <td className="px-2 py-2 text-center">4–8 h</td>
                  <td className="px-2 py-2 text-center">9–15 h</td>
                  <td className="px-2 py-2 text-center">16–22 h</td>
                  <td className="px-2 py-2 text-center">≥ 23 h</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-semibold text-slate-800">21–25 °C</td>
                  <td className="px-2 py-2 text-center">0–2 h</td>
                  <td className="px-2 py-2 text-center">3–5 h</td>
                  <td className="px-2 py-2 text-center">6–12 h</td>
                  <td className="px-2 py-2 text-center">13–20 h</td>
                  <td className="px-2 py-2 text-center">≥ 21 h</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-semibold text-slate-800">26–29 °C</td>
                  <td className="px-2 py-2 text-center">0–3 h</td>
                  <td className="px-2 py-2 text-center">4–8 h</td>
                  <td className="px-2 py-2 text-center">9–15 h</td>
                  <td className="px-2 py-2 text-center">16–22 h</td>
                  <td className="px-2 py-2 text-center">≥ 23 h</td>
                </tr>
              </tbody>
            </table>
          </div>

          <ul className="bg-white p-3 rounded-md my-2 border space-y-1">
            <Condition label={t('modelTomcastRoundingLabel')} value={t('modelTomcastRoundingValue')} />
            <Condition label={t('modelTomcastStrategiesLabel')} value="35/15 • 35/20 • 35/25 DSV" />
            <Condition
              label={t('tomcastDayBoundaryLabel')}
              value={`${t('tomcastBoundaryMidnight')} / ${t('tomcastBoundaryCornell')}`}
            />
          </ul>

          <p>
            <strong>{t('modelTomcastAlgorithmTitle')}:</strong> {t('modelTomcastAlgorithmText')}
          </p>
          <p>
            <strong>{t('modelTomcastAdaptationTitle')}:</strong> {t('modelTomcastAdaptationText')}
          </p>
          <p>
            <strong>{t('modelTomcastLimitationsTitle')}:</strong> {t('modelTomcastLimitationsText')}
          </p>
          <p className="text-xs text-slate-500 pt-1">
            <strong>{t('modelTomcastSourcesTitle')}:</strong> Madden, Pennypacker &amp; MacNab (1978, Phytopathology 68:1354–1358 — FAST); Pitblado (1988, 1992 — TOMCAST, Ridgetown College); Gleason et al. (1995, Plant Disease 79:113–121); Cornell Cooperative Extension (11:00 daily boundary convention).
          </p>
        </ModelCard>

        {/* 3. Bacterial Spot — Xanthomonas spp. (validated_model, Marcuzzo 2009) */}
        <ModelCard title={t('modelBspotTitle')} tier="validated_model">
          <p>{t('modelBspotIntro')}</p>
          <p className="text-xs font-mono bg-white border border-slate-200 rounded px-3 py-2 text-slate-800 overflow-x-auto">
            SE = 0.0001538 × (T − 8)^2.4855647 × (32 − T)^0.7091962 × (0.64289 / (1 + 21.26122 × exp(−0.12435 × H)))
          </p>
          <ul className="bg-white p-3 rounded-md my-2 border space-y-1">
            <Condition label={t('modelBspotInputsLabel')} value={t('modelBspotInputsValue')} />
            <Condition label={t('modelBspotCalibrationLabel')} value="T: 15–30 °C • H: 6–48 h" />
            <Condition label={t('modelBspotZeroBoundsLabel')} value="T ≤ 8 °C / T ≥ 32 °C → SE = 0" />
            <Condition label={t('modelBspotThresholdsLabel')} value="0.05 • 0.10 • 0.15 (default) • 0.25 SE" />
          </ul>
          <p>{t('modelBspotDisclaimer')}</p>
          <p className="text-xs text-slate-500 pt-1">
            <strong>{t('modelTomcastSourcesTitle')}:</strong> Marcuzzo, L.L., Fernandes, J.M.C. &amp; Becker, W.F. (2009) — Influence of temperature and leaf wetness duration on the severity of bacterial spot of tomato (<em>Summa Phytopathologica</em>, DOI: 10.1590/S0100-54052009000300013); Validation of a forecast system for tomato bacterial spot (2015, <em>Summa Phytopathologica</em>, DOI: 10.1590/0100-5405/1918); UC IPM Tomato Pest Management Guidelines.
          </p>
        </ModelCard>

        {/* 4. Bacterial Speck — Pseudomonas syringae pv. tomato (heuristic_model) */}
        <ModelCard title={t('modelBspeckTitle')} tier="heuristic_model">
          <p>{t('modelBspeckIntro')}</p>
          <ul className="bg-white p-3 rounded-md my-2 border space-y-1">
            <Condition label={t('modelConditionTemp')} value="13–25 °C (opt. 18–24 °C)" />
            <Condition label={t('modelBspeckDriversLabel')} value={t('modelBspeckDriversValue')} />
            <Condition label={t('modelRollingWindowsLabel')} value="24 h / 48 h / 72 h" />
          </ul>
          <p className="text-xs text-slate-500 pt-1">
            <strong>{t('modelTomcastSourcesTitle')}:</strong> UC IPM Tomato Pest Management Guidelines (Bacterial Speck); Ontario Crop IPM (Tomato Diseases); University of Minnesota Extension (Bacterial Speck of Tomato).
          </p>
        </ModelCard>

        {/* 5. Gray Mold — Botrytis cinerea (heuristic_model) */}
        <ModelCard title={t('modelGrayMoldTitle')} tier="heuristic_model">
          <p>{t('modelBotrytisIntro')}</p>
          <ul className="bg-white p-3 rounded-md my-2 border space-y-1">
            <Condition label={t('modelConditionTemp')} value="18–24 °C (wet hours)" />
            <Condition label={t('modelBotrytisDriversLabel')} value={t('modelBotrytisDriversValue')} />
            <Condition label={t('modelRollingWindowsLabel')} value="24 h / 48 h" />
          </ul>
          <p className="text-xs text-slate-500 pt-1">
            <strong>{t('modelTomcastSourcesTitle')}:</strong> UC IPM Tomato Pest Management Guidelines (Gray Mold); Ontario Crop IPM (Botrytis Gray Mold); University of Minnesota Extension.
          </p>
        </ModelCard>

        {/* 6. Leaf Mold — Passalora fulva (heuristic_model) */}
        <ModelCard title={t('modelLeafMoldTitle')} tier="heuristic_model">
          <p>{t('modelLeafMoldIntro')}</p>
          <ul className="bg-white p-3 rounded-md my-2 border space-y-1">
            <Condition label={t('modelLeafMoldRhLabel')} value="RH ≥ 85% (20–25 °C)" />
            <Condition label={t('modelRollingWindowsLabel')} value="24 h / 48 h / 72 h" />
            <Condition label={t('modelLeafMoldSensorsLabel')} value={t('modelLeafMoldSensorsValue')} />
          </ul>
          <p className="text-xs text-slate-500 pt-1">
            <strong>{t('modelTomcastSourcesTitle')}:</strong> University of Minnesota Extension (Tomato Leaf Mold); Ontario Crop IPM (Greenhouse Tomato Leaf Mold); UC IPM Tomato Pest Management Guidelines.
          </p>
        </ModelCard>

        {/* 7. Powdery Mildew — Leveillula taurica (heuristic_model) */}
        <ModelCard title={t('modelPmildewTitle')} tier="heuristic_model">
          <p>{t('modelPmildewIntro')}</p>
          <ul className="bg-white p-3 rounded-md my-2 border space-y-1">
            <Condition label={t('modelConditionTemp')} value="15–30 °C (opt. 20–28 °C)" />
            <Condition label={t('modelPmildewRhLabel')} value="RH 40–85% (opt. 50–75%)" />
            <Condition label={t('modelPmildewWetnessLabel')} value={t('modelPmildewWetnessValue')} />
            <Condition label={t('modelRollingWindowsLabel')} value="24 h / 48 h / 72 h" />
          </ul>
          <p className="text-xs text-slate-500 pt-1">
            <strong>{t('modelTomcastSourcesTitle')}:</strong> UC IPM Tomato Pest Management Guidelines (Powdery Mildew — Leveillula taurica); Ontario Crop IPM; University of Minnesota Extension.
          </p>
        </ModelCard>
      </div>
    </div>
  );
};