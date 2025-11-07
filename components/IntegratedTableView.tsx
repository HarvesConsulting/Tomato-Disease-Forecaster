import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { IntegratedTreatment } from '../types';
import { parse } from 'date-fns';
import { CloseIcon, TxtFileIcon, SortUpIcon, SortDownIcon } from './Icons';

const diseaseKeyMap: Record<string, string> = {
    'Phytophthora infestans': 'diseaseLateBlight',
    'Botrytis cinerea': 'diseaseGrayMold',
    'Alternaria solani': 'diseaseAlternaria',
    'Xanthomonas campestris': 'diseaseBacteriosis',
};

interface IntegratedTableViewProps {
  data: IntegratedTreatment[];
  isOpen: boolean;
  onClose: () => void;
}

export const IntegratedTableView: React.FC<IntegratedTableViewProps> = ({ data, isOpen, onClose }) => {
    const { t } = useTranslation();
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

    const sortedData = useMemo(() => {
        if (!data) return [];
        const sorted = [...data].sort((a, b) => {
          try {
            const dateA = parse(a.Дата, 'dd.MM.yyyy', new Date()).getTime();
            const dateB = parse(b.Дата, 'dd.MM.yyyy', new Date()).getTime();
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

    if (!isOpen) return null;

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
        <div 
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 flex items-center justify-center p-4 transition-opacity duration-300"
            onClick={onClose}
        >
            <div 
                className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex justify-between items-center p-4 border-b border-slate-200">
                    <h2 className="text-xl font-bold text-slate-800">{t('integratedSystemTitle')}</h2>
                    <button onClick={onClose} className="text-slate-500 hover:text-slate-800 transition-colors">
                        <CloseIcon className="w-6 h-6" />
                    </button>
                </div>
                <div className="overflow-y-auto p-4 bg-slate-50/50">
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
                                    <td className="px-6 py-4 text-sm text-slate-600">{item.Хвороби.split(', ').map(d => t(diseaseKeyMap[d.trim()] || d.trim())).join(', ')}</td>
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
                                        <p className="text-slate-800">{item.Хвороби.split(', ').map(d => t(diseaseKeyMap[d.trim()] || d.trim())).join(', ')}</p>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
                 <div className="p-4 border-t border-slate-200 flex flex-col sm:flex-row justify-end items-center gap-3 bg-slate-50">
                    <button 
                      onClick={handleExportTxt} 
                      className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2 bg-slate-700 text-white rounded-md hover:bg-slate-800 transition shadow-sm"
                    >
                        <TxtFileIcon className="w-5 h-5" />
                        {t('saveTxtButton')}
                    </button>
                    <button onClick={onClose} className="w-full sm:w-auto px-4 py-2 bg-slate-200 text-slate-800 rounded-md hover:bg-slate-300 transition shadow-sm">{t('closeButton')}</button>
                </div>
            </div>
        </div>
    );
};