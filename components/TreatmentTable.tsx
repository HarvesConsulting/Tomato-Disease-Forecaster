import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { SprayTreatment } from '../types';
import { parse } from 'date-fns';
import { SortUpIcon, SortDownIcon, EyeIcon } from './Icons';

interface TreatmentTableProps {
  data: SprayTreatment[];
  title: string;
  onCardSelect: (item: SprayTreatment, index: number) => void;
}

export const TreatmentTable: React.FC<TreatmentTableProps> = ({ data, title, onCardSelect }) => {
  const { t } = useTranslation();
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const sortedData = useMemo(() => {
    if (!data) return [];
    const sorted = [...data].sort((a, b) => {
      try {
        const dateA = parse(a.Дата, 'dd.MM.yyyy', new Date()).getTime();
        const dateB = parse(b.Дата, 'dd.MM.yyyy', new Date()).getTime();
        // FIX: Corrected a typo in the sorting logic. The subtraction should be between two numbers (dateB - dateA).
        return sortOrder === 'asc' ? dateA - dateB : dateB - dateA;
      } catch (e) {
        return 0;
      }
    });
    return sorted;
  }, [data, sortOrder]);

  const handleSort = () => {
    setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
  };

  if (!data || data.length === 0) {
    return (
      <div className="treatment-table-section">
        <h3 className="text-xl font-bold mb-3 text-slate-700">{title}</h3>
        <div className="bg-slate-50 p-4 rounded-lg text-center text-slate-500 border">
          <p>{t('noRecommendedTreatments')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="treatment-table-section">
      <h3 className="text-2xl font-bold mb-4 text-slate-800">{title}</h3>
      
      {/* Desktop Table View */}
      <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200">
        <table className="min-w-full divide-y divide-slate-200 bg-white">
          <thead className="bg-slate-50">
            <tr>
              <th scope="col" className="px-4 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider w-16">{t('tableColNum')}</th>
              <th scope="col" className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <button onClick={handleSort} className="flex items-center gap-1 group transition-colors">
                  {t('tableColDate')}
                  <span className="text-slate-400 group-hover:text-slate-800">
                    {sortOrder === 'asc' ? <SortUpIcon className="w-4 h-4" /> : <SortDownIcon className="w-4 h-4" />}
                  </span>
                </button>
              </th>
              <th scope="col" className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{t('tableColProduct')}</th>
              <th scope="col" className="px-4 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">{t('tableColCard')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {sortedData.map((item, index) => (
              <tr key={index} className="odd:bg-white even:bg-slate-50/50 hover:bg-emerald-50/50 transition-colors">
                <td className="px-4 py-4 whitespace-nowrap text-sm font-medium text-slate-500 text-center">{index + 1}</td>
                <td className="px-4 py-4 whitespace-nowrap text-sm text-slate-800 font-semibold">{item.Дата}</td>
                <td className="px-6 py-4 text-sm text-slate-700 max-w-sm">{item.Препарат}</td>
                <td className="px-4 py-4 whitespace-nowrap text-center text-sm font-medium">
                  <button
                    onClick={() => onCardSelect(item, index + 1)}
                    className="inline-flex items-center gap-2 text-emerald-800 bg-emerald-100 hover:bg-emerald-200 px-3 py-1 rounded-full font-semibold transition-colors duration-200 text-sm"
                    title={t('treatmentCardTitle')}
                  >
                    <EyeIcon className="w-4 h-4" />
                    <span>{t('tableColCard')}</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Card View */}
      <div className="md:hidden space-y-4">
        {sortedData.map((item, index) => (
          <div key={index} className="bg-white p-4 rounded-lg shadow-md border border-slate-200">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-sm text-slate-500">{t('cardModalTitle', { index: index + 1 })}</p>
                <p className="font-bold text-lg text-slate-800">{item.Дата}</p>
              </div>
              <button
                onClick={() => onCardSelect(item, index + 1)}
                className="inline-flex items-center gap-2 text-emerald-800 bg-emerald-100 hover:bg-emerald-200 px-3 py-1 rounded-full text-sm font-semibold transition-colors"
              >
                <EyeIcon className="w-4 h-4" />
                <span>{t('tableColCard')}</span>
              </button>
            </div>
            <div className="mt-4 pt-4 border-t border-slate-100">
              <p className="text-sm font-medium text-slate-600">{t('tableColProduct')}:</p>
              <p className="text-sm text-slate-800">{item.Препарат}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};