import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { IntegratedTreatment } from '../../types';
import { parse } from 'date-fns';
import { ArrowLeftIcon, TxtFileIcon, SortUpIcon, SortDownIcon } from '../Icons';
import { diseaseHexColorMap } from '../../constants';

const diseaseKeyMap: Record<string, string> = {
    'Phytophthora infestans': 'diseaseLateBlight',
    'Botrytis cinerea': 'diseaseGrayMold',
    'Alternaria solani': 'diseaseAlternaria',
    'Xanthomonas campestris': 'diseaseBacteriosis',
};

interface IntegratedSystemPageProps {
  data: IntegratedTreatment[];
  onBack: () => void;
}

export const IntegratedSystemPage: React.FC<IntegratedSystemPageProps> = ({ data, onBack }) => {
    const { t } = useTranslation();
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

    const sortedData = useMemo(() => {
        if (!data) return [];
        const sorted = [...data].sort((a, b) => {
          try {
            const dateA = parse(a.Дата, 'dd.MM.yyyy', new Date()).getTime();
            const dateB = parse(b.Дата, 'dd.MM.yyyy', new Date()).getTime();
            // FIX: Corrected a typo in the sorting logic. `a.getTime()` was incorrect and has been changed to `dateA`.
            return sortOrder === 'asc' ? dateA - dateB : dateB - dateA;
          } catch(e) {
            return 0;
          }
        });
        return sorted.map((item, index) => ({ ...item, Номер: index + 1 }));
    }, [data, sortOrder]);

    const handleSort = () => {
        setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    };

    const handleExportTxt = () => {
      let content = `${t('integratedSystemTitle')}\n\n`;
      sortedData.forEach(item => {
        content += `${t('tableColNum')}${item.Номер}\n`;
        content += `${t('tableColDate')}: ${item.Дата}\n`;
        content += `${t('tableColProducts')}: ${item.Препарат}\n`;
        content += `${t('tableColDiseases')}: ${item.Хвороби.split(', ').map(d => t(diseaseKeyMap[d.trim()] || d.trim())).join(', ')}\n`;
        content += `----------------------------------\n`;
      });

      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", "integrated_system_report.txt");
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    };

    return (
        <div className="bg-white/80 backdrop-blur-xl p-4 sm:p-6 md:p-8 rounded-2xl shadow-xl border border-white/30">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 mb-6">
                <button onClick={onBack} className="flex items-center gap-2 text-sm font-semibold bg-slate-200 hover:bg-slate-300 text-slate-800 px-4 py-2 rounded-full transition shadow-sm">
                    <ArrowLeftIcon className="w-4 h-4" /> {t('backToResults')}
                </button>
                <h2 className="text-xl font-bold text-slate-800">{t('integratedSystemTitle')}</h2>
                 <div className="flex-grow"></div>
                <button 
                  onClick={handleExportTxt} 
                  className="flex items-center justify-center gap-2 px-4 py-2 bg-slate-700 text-white rounded-md hover:bg-slate-800 transition shadow-sm"
                >
                    <TxtFileIcon className="w-5 h-5" />
                    {t('saveTxtButton')}
                </button>
            </div>
            
            <div className="overflow-y-auto">
                {/* Desktop Table */}
                <div className="hidden md:block bg-white rounded-lg border border-slate-200">
                    <table className="min-w-full divide-y divide-slate-200">
                        <thead className="bg-slate-50">
                            <tr>
                                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{t('tableColNum')}</th>
                                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                                    <button onClick={handleSort} className="flex items-center gap-1 group transition-colors">
                                        {t('tableColDate')}
                                        <span className="text-slate-400 group-hover:text-slate-800">
                                            {sortOrder === 'asc' ? <SortUpIcon className="w-4 h-4" /> : <SortDownIcon className="w-4 h-4" />}
                                        </span>
                                    </button>
                                </th>
                                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{t('tableColProducts')}</th>
                                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">{t('tableColDiseases')}</th>
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-slate-200">
                            {sortedData.map((item) => (
                            <tr key={item.Номер} className="odd:bg-white even:bg-slate-50/50 hover:bg-emerald-50/50 transition-colors">
                                <td className="px-4 py-4 whitespace-nowrap text-sm font-medium text-slate-500">{item.Номер}</td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900">{item.Дата}</td>
                                <td className="px-6 py-4 text-sm text-slate-700">{item.Препарат}</td>
                                <td className="px-6 py-4 text-sm">
                                    <div className="flex flex-col gap-1">
                                        {item.Хвороби.split(', ').map(disease => (
                                            <span key={disease} style={{ color: diseaseHexColorMap[disease.trim()] }} className="font-semibold">
                                                {t(diseaseKeyMap[disease.trim()] || disease.trim())}
                                            </span>
                                        ))}
                                    </div>
                                </td>
                            </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {/* Mobile Cards */}
                <div className="md:hidden space-y-4">
                    {sortedData.map((item) => (
                        <div key={item.Номер} className="bg-white p-4 rounded-lg shadow-md border border-slate-200">
                            <div className="mb-2">
                                <p className="text-sm text-slate-500">{t('tableColNum')} {item.Номер}</p>
                                <p className="font-bold text-lg text-slate-800">{item.Дата}</p>
                            </div>
                            <div className="space-y-3 text-sm pt-3 border-t border-slate-100">
                                <div>
                                    <p className="font-medium text-slate-600">{t('tableColProducts')}:</p>
                                    <p className="text-slate-800">{item.Препарат}</p>
                                </div>
                                <div>
                                    <p className="font-medium text-slate-600">{t('tableColDiseases')}:</p>
                                     <div className="flex flex-col gap-1 mt-1">
                                        {item.Хвороби.split(', ').map(disease => (
                                            <span key={disease} style={{ color: diseaseHexColorMap[disease.trim()] }} className="text-sm font-semibold">
                                                {t(diseaseKeyMap[disease.trim()] || disease.trim())}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};