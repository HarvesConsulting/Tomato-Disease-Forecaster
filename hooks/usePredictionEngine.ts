import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { PredictionInput, PredictionResult, DailyData, RainData, SprayTreatment, IntegratedTreatment, RiskDay } from '../types';
import { 
    fetchCombinedWeather,
    computeMultiSpraySchedule,
    extractSuitableSprayHours 
} from '../services/weatherEngine';
import { isGrayMoldRisk, isAlternariaRisk, isBacterialRisk } from '../services/diseaseModels';
import { format, parseISO, differenceInDays, isValid as isValidDate } from 'date-fns';
import React from 'react';
import { productInfo, productLinks, rotationLateBlight, rotationGrayMold, rotationAlternaria, rotationBacteriosis } from '../constants';


// Helper from original Step4Results.js
function getAdvancedTreatments(riskDates: (Date|string)[], minGap = 7, shortGap = 5): { date: Date, gap: number }[] {
  if (!riskDates || riskDates.length === 0) return [];

  const parsedDates = riskDates
    .map((d) => typeof d === "string" ? parseISO(d) : d)
    .filter((d) => isValidDate(d));

  if (parsedDates.length === 0) return [];

  const sorted = parsedDates.sort((a, b) => a.getTime() - b.getTime());
  const selected: { date: Date, gap: number }[] = [];
  let i = 0;

  while (i < sorted.length) {
    const current = sorted[i];
    if (
      !selected.length ||
      differenceInDays(current, selected[selected.length - 1].date) >= selected[selected.length - 1].gap
    ) {
      let streak = 1;
      let j = i + 1;
      while (j < sorted.length && differenceInDays(sorted[j], sorted[j - 1]) === 1) {
        streak++;
        j++;
      }
      const gap = streak >= 4 ? shortGap : minGap;
      selected.push({ date: current, gap });
    }
    i++;
  }

  return selected;
}

function getAccumulatedStats(diagnostics: DailyData[] = [], prevDate: Date, currentDate: Date, rainDaily: RainData[] = []) {
  if (!prevDate || !currentDate || !isValidDate(prevDate) || !isValidDate(currentDate)) {
    return { rain: 0, condHours: 0 };
  }

  const rainEntries = rainDaily.filter(entry => entry.date >= prevDate && entry.date <= currentDate);
  const condEntries = diagnostics.filter(entry => entry.date >= prevDate && entry.date <= currentDate);
  const rainSum = rainEntries.reduce((sum, entry) => sum + (Number(entry.rain) || 0), 0);
  const hoursSum = condEntries.reduce((sum, entry) => sum + (Number(entry.condHours) || 0), 0);

  return { rain: rainSum, condHours: hoursSum };
}

function generateSprayTreatments(
    dates: Date[],
    rotation: string[],
    diagnostics: DailyData[],
    rainDaily: RainData[],
    suitableHours: Record<string, string[]>,
    plantingDate: Date,
    t: (key: string, options?: any) => string,
    lastApplicationDate?: Date
): SprayTreatment[] {
    return dates.map((date, i) => {
        const prev = (i === 0 && lastApplicationDate)
          ? lastApplicationDate
          : (i > 0 ? dates[i - 1] : plantingDate);
        const dateStr = format(date, "dd.MM.yyyy");
        const product = rotation[i % rotation.length];
        const recommendedHours = suitableHours[dateStr] || [];
        const backData = getAccumulatedStats(diagnostics, prev, date, rainDaily);
        const intervalDays = differenceInDays(date, prev);

        return {
            Дата: dateStr,
            Препарат: `${product} (${productInfo[product] || "—"})`,
            // FIX: Replaced JSX with React.createElement. The .ts file extension caused the JSX syntax to be misinterpreted by the compiler, leading to a cascade of errors.
            Рекомендація: productLinks[product]
              ? React.createElement(
                  'a',
                  {
                    href: productLinks[product],
                    target: '_blank',
                    rel: 'noreferrer',
                    className: 'text-blue-600 hover:underline',
                  },
                  'Деталі продукту'
                )
              : "—",
            Інтервал: t('cardInterval_days', { count: intervalDays }),
            'Рекомендовані години': recommendedHours.length ? recommendedHours.join(", ") : "—",
            backData,
        };
    });
}

const COND_HOURS_TRIGGER = 3;
const hasCond = (day: DailyData) => (day.condHours || 0) >= COND_HOURS_TRIGGER;

export const usePredictionEngine = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t } = useTranslation();

  const generatePredictions = useCallback(async (inputs: PredictionInput): Promise<PredictionResult | null> => {
    setIsLoading(true);
    setError(null);

    try {
      const { daily, hourly, rain } = await fetchCombinedWeather(inputs.lat, inputs.lon, inputs.plantingDate, inputs.harvestDate);
      if (daily.length === 0) {
        throw new Error("errorFetchWeather");
      }
      
      const plantingDate = parseISO(inputs.plantingDate);
      const lastApplicationDate = inputs.lastApplicationDate && isValidDate(parseISO(inputs.lastApplicationDate))
        ? parseISO(inputs.lastApplicationDate)
        : undefined;

      // --- Models ---
      
      // 1. Late Blight (Main Model) - Process only if selected
      const lateBlightTreatments = inputs.selectedDiseases.includes('Phytophthora infestans') 
        ? generateSprayTreatments(
            computeMultiSpraySchedule(daily, rain, plantingDate, inputs.mode, lastApplicationDate),
            rotationLateBlight,
            daily,
            rain,
            extractSuitableSprayHours(hourly),
            plantingDate,
            t,
            lastApplicationDate
          )
        : [];

      // 2. Other Diseases - Process only selected ones & prepare risk data for calendar
      const lateBlightRisks = daily.filter(hasCond).map(d => ({ date: d.date, favorableHours: d.condHours }));
      const grayMoldRisks = daily.filter(isGrayMoldRisk).map(d => ({ date: d.date, favorableHours: d.grayMoldFavorableHours }));
      const alternariaRisks = daily.filter(isAlternariaRisk).map(d => ({ date: d.date, favorableHours: d.alternariaFavorableHours }));
      const bacteriosisRisks = daily.filter(d => isBacterialRisk(d, d.rain || 0)).map(d => ({ date: d.date, favorableHours: d.bacteriosisFavorableHours }));
      
      const diseaseRiskDays: Record<string, number> = {};
      const allRiskDays: { diseaseName: string; riskDays: RiskDay[] }[] = [];

      if (inputs.selectedDiseases.includes('Phytophthora infestans')) {
        diseaseRiskDays['Phytophthora infestans'] = lateBlightRisks.length;
        allRiskDays.push({ diseaseName: 'Phytophthora infestans', riskDays: lateBlightRisks });
      }
      if (inputs.selectedDiseases.includes('Botrytis cinerea')) {
        diseaseRiskDays['Botrytis cinerea'] = grayMoldRisks.length;
        allRiskDays.push({ diseaseName: 'Botrytis cinerea', riskDays: grayMoldRisks });
      }
      if (inputs.selectedDiseases.includes('Alternaria solani')) {
        diseaseRiskDays['Alternaria solani'] = alternariaRisks.length;
        allRiskDays.push({ diseaseName: 'Alternaria solani', riskDays: alternariaRisks });
      }
      if (inputs.selectedDiseases.includes('Xanthomonas campestris')) {
        diseaseRiskDays['Xanthomonas campestris'] = bacteriosisRisks.length;
        allRiskDays.push({ diseaseName: 'Xanthomonas campestris', riskDays: bacteriosisRisks });
      }

      const otherDiseasesConfig = [
          { name: "Botrytis cinerea", riskDates: grayMoldRisks.map(r => r.date), rotation: rotationGrayMold },
          { name: "Alternaria solani", riskDates: alternariaRisks.map(r => r.date), rotation: rotationAlternaria },
          { name: "Xanthomonas campestris", riskDates: bacteriosisRisks.map(r => r.date), rotation: rotationBacteriosis },
      ];

      const otherDiseasesTreatments = otherDiseasesConfig
        .filter(disease => inputs.selectedDiseases.includes(disease.name))
        .map(disease => ({
            name: disease.name,
            entries: generateSprayTreatments(
                getAdvancedTreatments(disease.riskDates).map(t => t.date),
                disease.rotation,
                daily,
                rain,
                extractSuitableSprayHours(hourly),
                plantingDate,
                t
            )
        }));

      // --- Integrated System ---
      const allTreatments: (SprayTreatment & { disease: string })[] = [];
      lateBlightTreatments.forEach(t => allTreatments.push({...t, disease: 'Phytophthora infestans'}));
      otherDiseasesTreatments.forEach(group => {
          group.entries.forEach(t => allTreatments.push({...t, disease: group.name}));
      });
      
      const integratedMap: { [key: string]: { date: Date, treatments: (SprayTreatment & { disease: string })[] } } = {};
      allTreatments.sort((a,b) => parseISO(a.Дата.split('.').reverse().join('-')).getTime() - parseISO(b.Дата.split('.').reverse().join('-')).getTime()).forEach(t => {
          const date = parseISO(t.Дата.split('.').reverse().join('-'));
          let merged = false;
          for (const key in integratedMap) {
              const existingDate = integratedMap[key].date;
              if (Math.abs(differenceInDays(date, existingDate)) <= 3) {
                  integratedMap[key].treatments.push(t);
                  merged = true;
                  break;
              }
          }
          if (!merged) {
              integratedMap[t.Дата] = { date, treatments: [t] };
          }
      });

      const integratedSystem: IntegratedTreatment[] = Object.values(integratedMap)
        .sort((a, b) => a.date.getTime() - b.date.getTime())
        .map((group, index) => {
          const uniqueProducts = [...new Set(group.treatments.map(t => t.Препарат))];
          const uniqueRecs = [...new Set(group.treatments.map(t => t.Рекомендація))];
          const uniqueDiseases = [...new Set(group.treatments.map(t => t.disease))];

          return {
              Номер: index + 1,
              Дата: format(group.date, "dd.MM.yyyy"),
              Препарат: uniqueProducts.join(', '),
              Рекомендація: uniqueRecs,
              backData: group.treatments[0].backData,
              Хвороби: uniqueDiseases.join(', '),
          }
      });

      return {
        inputs,
        lateBlight: lateBlightTreatments,
        otherDiseases: otherDiseasesTreatments,
        integratedSystem,
        diagnostics: daily,
        rainDaily: rain,
        hourlyData: hourly,
        suitableHours: extractSuitableSprayHours(hourly),
        diseaseRiskDays,
        allRiskDays,
      };
    } catch (e: any) {
      setError(e.message || "errorUnknown");
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  return { isLoading, error, generatePredictions };
};