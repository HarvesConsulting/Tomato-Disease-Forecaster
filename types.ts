import type React from 'react';

export interface PredictionInput {
  lat: number;
  lon: number;
  plantingDate: string;
  harvestDate: string;
  selectedDiseases: string[];
  mode: 'forecast' | 'archive';
  lastApplicationDate?: string;
}

export interface DailyData {
  date: Date;
  wetHours: number;
  condHours: number; // For late blight
  grayMoldFavorableHours: number;
  alternariaFavorableHours: number;
  bacteriosisFavorableHours: number;
  rain?: number;
}

export interface HourlyData {
  date: Date;
  hour: number;
  temperature: number;
  humidity: number;
  windspeed: number;
  precipitation: number;
}

export interface RainData {
    date: Date;
    rain: number;
}

export interface SprayTreatment {
  Дата: string;
  Препарат: string;
  // FIX: Using React.ReactNode instead of JSX.Element to avoid issues with the JSX namespace not being found.
  Рекомендація: React.ReactNode;
  Інтервал: string;
  'Рекомендовані години': string;
  backData: {
    rain: number;
    condHours: number;
  };
}

export interface IntegratedTreatment {
  Номер: number;
  Дата: string;
  Препарат: string;
  // FIX: Using React.ReactNode instead of JSX.Element to avoid issues with the JSX namespace not being found.
  Рекомендація: React.ReactNode[];
  backData: {
    rain: number;
    condHours: number;
  };
  Хвороби: string;
}

export interface DiseaseSummary {
    name: string;
    riskDates: (Date | string)[];
}

export interface RiskDay {
  date: Date;
  favorableHours: number;
}

export interface PredictionResult {
  inputs: PredictionInput;
  lateBlight: SprayTreatment[];
  otherDiseases: {
    name: string;
    entries: SprayTreatment[];
  }[];
  integratedSystem: IntegratedTreatment[];
  diagnostics: DailyData[];
  rainDaily: RainData[];
  hourlyData: HourlyData[];
  suitableHours: Record<string, string[]>;
  diseaseRiskDays: Record<string, number>;
  allRiskDays: { diseaseName: string; riskDays: RiskDay[] }[];
}