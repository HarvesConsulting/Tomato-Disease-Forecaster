import React from 'react';
import { useTranslation } from 'react-i18next';
import type { HourlyData } from '../../types';
import { format } from 'date-fns';
import { ArrowLeftIcon } from '../Icons';

interface WeatherPageProps {
  onBack: () => void;
  hourlyData: HourlyData[];
}

const FavorableCell: React.FC<{isFavorable: boolean; color: 'red' | 'purple' | 'green' | 'blue'}> = ({ isFavorable, color }) => {
    const { t } = useTranslation();
    const baseClass = 'px-3 py-2 whitespace-nowrap text-sm text-center font-semibold';
    if (!isFavorable) {
        return <td className={`${baseClass} text-slate-400`}>{t('favorableNo')}</td>
    }
    
    let colorClass = '';
    switch (color) {
        case 'red': colorClass = 'bg-red-100 text-red-800'; break;
        case 'purple': colorClass = 'bg-purple-100 text-purple-800'; break;
        case 'green': colorClass = 'bg-emerald-100 text-emerald-800'; break;
        case 'blue': colorClass = 'bg-blue-100 text-blue-800'; break;
    }

    return (
        <td className={`${baseClass} ${colorClass}`}>
            {t('favorableYes')}
        </td>
    );
};

export const WeatherPage: React.FC<WeatherPageProps> = ({ onBack, hourlyData }) => {
  const { t } = useTranslation();

  const groupedData: Record<string, HourlyData[]> = hourlyData.reduce((acc, hour) => {
    const dateKey = format(hour.date, 'yyyy-MM-dd');
    if (!acc[dateKey]) {
      acc[dateKey] = [];
    }
    acc[dateKey].push(hour);
    return acc;
  }, {} as Record<string, HourlyData[]>);

  return (
    <div className="bg-white/80 backdrop-blur-xl p-4 sm:p-6 md:p-8 rounded-2xl shadow-xl border border-white/30">
        <div className="flex items-center gap-4 mb-6">
            <button onClick={onBack} className="flex items-center gap-2 text-sm font-semibold bg-slate-200 hover:bg-slate-300 text-slate-800 px-4 py-2 rounded-full transition shadow-sm">
                <ArrowLeftIcon className="w-4 h-4" /> {t('backToResults')}
            </button>
            <h2 className="text-xl font-bold text-slate-800">{t('weatherModalTitle')}</h2>
        </div>
        <div className="space-y-6">
        {Object.keys(groupedData).map(dateKey => {
            return (
            <div key={dateKey}>
            <h3 className="text-lg font-semibold mb-2 bg-slate-200 p-2 rounded-lg text-slate-700 sticky top-[70px]">
                {format(new Date(dateKey), 'dd.MM.yyyy')}
            </h3>
            <div className="overflow-x-auto border rounded-lg bg-white shadow-sm">
                <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-100">
                    <tr>
                        <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">{t('tableColHour')}</th>
                        <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">{t('tableColTemp')}</th>
                        <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">{t('tableColHumidity')}</th>
                        <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">{t('tableColPrecip')}</th>
                        <th scope="col" className="px-3 py-3 text-left text-xs font-semibold text-slate-600 uppercase">{t('tableColWind')}</th>
                        <th scope="col" className="px-3 py-3 text-center text-xs font-semibold text-red-600 uppercase">{t('diseaseLateBlight')}</th>
                        <th scope="col" className="px-3 py-3 text-center text-xs font-semibold text-purple-600 uppercase">{t('diseaseGrayMold')}</th>
                        <th scope="col" className="px-3 py-3 text-center text-xs font-semibold text-emerald-600 uppercase">{t('diseaseAlternaria')}</th>
                        <th scope="col" className="px-3 py-3 text-center text-xs font-semibold text-blue-600 uppercase">{t('diseaseBacteriosis')}</th>
                    </tr>
                </thead>
                <tbody className="bg-white divide-y divide-slate-200">
                    {groupedData[dateKey].map((hour, index) => {
                        const isMoisture = hour.humidity >= 90 || hour.precipitation > 0;
                        const temp = hour.temperature;
                        
                        const isFavorableLateBlight = isMoisture && temp >= 13 && temp <= 26;
                        const isFavorableGrayMold = isMoisture && temp >= 15 && temp <= 28;
                        const isFavorableAlternaria = isMoisture && temp >= 15 && temp <= 30;
                        const isFavorableBacteriosis = isMoisture && temp >= 20 && temp <= 32;

                        return (
                        <tr key={index} className="odd:bg-white even:bg-slate-50/50 hover:bg-blue-50/50 transition-colors">
                            <td className="px-3 py-2 whitespace-nowrap text-sm font-medium text-slate-800">{format(hour.date, 'HH:00')}</td>
                            <td className="px-3 py-2 whitespace-nowrap text-sm text-slate-600">{hour.temperature.toFixed(1)}</td>
                            <td className="px-3 py-2 whitespace-nowrap text-sm text-slate-600">{hour.humidity.toFixed(0)}</td>
                            <td className="px-3 py-2 whitespace-nowrap text-sm text-slate-600">{hour.precipitation.toFixed(1)}</td>
                            <td className="px-3 py-2 whitespace-nowrap text-sm text-slate-600">{hour.windspeed.toFixed(1)}</td>
                            <FavorableCell isFavorable={isFavorableLateBlight} color="red" />
                            <FavorableCell isFavorable={isFavorableGrayMold} color="purple" />
                            <FavorableCell isFavorable={isFavorableAlternaria} color="green" />
                            <FavorableCell isFavorable={isFavorableBacteriosis} color="blue" />
                        </tr>
                        );
                    })}
                </tbody>
                </table>
            </div>
            </div>
        )})}
        </div>
    </div>
  );
};