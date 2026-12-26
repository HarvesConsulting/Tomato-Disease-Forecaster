import type { DailyData } from '../types';

export type DiseaseRiskEvaluation = 'risk' | 'no_risk' | 'insufficient_data';

export function evaluateLateBlightDay(day: DailyData): DiseaseRiskEvaluation {
  if ((day.condHours || 0) >= 3) {
    return 'risk';
  }
  if (day.modelDataStatus?.['Phytophthora infestans'] === 'insufficient_data') {
    return 'insufficient_data';
  }
  return 'no_risk';
}

export function isGrayMoldRisk(day: DailyData): boolean {
  // Ризик, якщо було 6 або більше годин, сприятливих для сірої гнилі
  return day.grayMoldFavorableHours >= 6;
}

export function evaluateGrayMoldDay(day: DailyData): DiseaseRiskEvaluation {
  if (isGrayMoldRisk(day)) {
    return 'risk';
  }
  if (day.modelDataStatus?.['Botrytis cinerea'] === 'insufficient_data') {
    return 'insufficient_data';
  }
  return 'no_risk';
}

export function isAlternariaRisk(day: DailyData): boolean {
  // Ризик, якщо було 5 або більше годин, сприятливих для альтернаріозу
  return day.alternariaFavorableHours >= 5;
}

export function evaluateAlternariaDay(day: DailyData): DiseaseRiskEvaluation {
  if (isAlternariaRisk(day)) {
    return 'risk';
  }
  if (day.modelDataStatus?.['Alternaria solani'] === 'insufficient_data') {
    return 'insufficient_data';
  }
  return 'no_risk';
}

export function isBacterialRisk(day: DailyData, rainValue: number | null | undefined): boolean {
  // Умови вологості: сильний дощ або тривала роса
  const strongRain = typeof rainValue === 'number' && Number.isFinite(rainValue) && rainValue >= 3;
  const heavyDew = (day.wetHours || 0) >= 5;

  // Умова температури: чи була хоча б одна година в сприятливому діапазоні
  const hasFavorableTemp = (day.bacteriosisFavorableHours || 0) > 0;

  // Ризик, якщо виконані і умова вологості, і умова температури
  return hasFavorableTemp && (strongRain || heavyDew);
}

export function evaluateBacterialDay(
  day: DailyData,
  rainValue?: number | null
): DiseaseRiskEvaluation {
  const effectiveRain = rainValue !== undefined ? rainValue : (day.precipitationSum ?? day.rain ?? null);
  if (isBacterialRisk(day, effectiveRain)) {
    return 'risk';
  }
  if (day.modelDataStatus?.['Xanthomonas campestris'] === 'insufficient_data') {
    return 'insufficient_data';
  }
  return 'no_risk';
}