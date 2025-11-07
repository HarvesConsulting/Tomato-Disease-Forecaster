import type { DailyData } from '../types';

export function isGrayMoldRisk(day: DailyData): boolean {
  // Ризик, якщо було 6 або більше годин, сприятливих для сірої гнилі
  return day.grayMoldFavorableHours >= 6;
}

export function isAlternariaRisk(day: DailyData): boolean {
  // Ризик, якщо було 5 або більше годин, сприятливих для альтернаріозу
  return day.alternariaFavorableHours >= 5;
}

export function isBacterialRisk(day: DailyData, rainValue: number): boolean {
  // Умови вологості: сильний дощ або тривала роса
  const strongRain = rainValue >= 3;
  const heavyDew = (day.wetHours || 0) >= 5;
  
  // Умова температури: чи була хоча б одна година в сприятливому діапазоні
  const hasFavorableTemp = (day.bacteriosisFavorableHours || 0) > 0;

  // Ризик, якщо виконані і умова вологості, і умова температури
  return hasFavorableTemp && (strongRain || heavyDew);
}