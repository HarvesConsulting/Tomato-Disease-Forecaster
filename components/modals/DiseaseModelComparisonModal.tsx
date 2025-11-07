import React from 'react';
import { CloseIcon } from '../Icons';

interface DiseaseModelComparisonModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const modelsData = [
  {
    name: 'Фітофтороз',
    tempRange: '13°C - 26°C',
    moistureCondition: 'Вологість ≥ 90% або Опади > 0',
    dailyThreshold: '≥ 3 сприятливих годин',
    color: 'border-l-4 border-red-500',
  },
  {
    name: 'Сіра гниль',
    tempRange: '15°C - 28°C',
    moistureCondition: 'Вологість ≥ 90% або Опади > 0',
    dailyThreshold: '≥ 6 сприятливих годин',
    color: 'border-l-4 border-purple-500',
  },
  {
    name: 'Альтернаріоз',
    tempRange: '15°C - 30°C',
    moistureCondition: 'Вологість ≥ 90% або Опади > 0',
    dailyThreshold: '≥ 5 сприятливих годин',
    color: 'border-l-4 border-green-500',
  },
  {
    name: 'Бактеріоз',
    tempRange: '20°C - 32°C',
    moistureCondition: 'Опади ≥ 3мм АБО Вологих годин ≥ 5',
    dailyThreshold: '> 0 сприятливих годин ТА виконана умова вологості',
    color: 'border-l-4 border-blue-500',
  },
];

export const DiseaseModelComparisonModal: React.FC<DiseaseModelComparisonModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-start justify-center p-4 pt-16">
      <div className="bg-white rounded-lg shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">
        <div className="flex justify-between items-center p-4 border-b">
          <h2 className="text-xl font-bold text-gray-800">Порівняння моделей хвороб</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-800">
            <CloseIcon className="w-6 h-6" />
          </button>
        </div>
        <div className="overflow-y-auto p-4">
          <p className="text-sm text-gray-600 mb-4">
            У таблиці наведено ключові погодні параметри, які використовуються для визначення ризикованого дня для кожної хвороби.
          </p>
          <div className="overflow-x-auto border rounded-lg">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Хвороба</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Температурний діапазон</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Умова вологості</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Добовий поріг ризику</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {modelsData.map((model) => (
                  <tr key={model.name}>
                    <td className={`px-6 py-4 whitespace-nowrap text-sm font-semibold text-gray-900 ${model.color}`}>
                      {model.name}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{model.tempRange}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">{model.moistureCondition}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">{model.dailyThreshold}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="p-4 border-t text-right">
          <button onClick={onClose} className="px-4 py-2 bg-gray-200 text-gray-800 rounded-md hover:bg-gray-300">Закрити</button>
        </div>
      </div>
    </div>
  );
};