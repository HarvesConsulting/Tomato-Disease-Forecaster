import React from 'react';
import { CloseIcon } from '../Icons';
import {
  productInfo,
  productLinks,
  rotationLateBlight,
  rotationGrayMold,
  rotationAlternaria,
  rotationBacteriosis,
} from '../../constants';

interface ProductListModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const diseaseSections = [
  {
    title: 'Фітофтороз',
    products: rotationLateBlight,
    color: 'border-l-4 border-red-500',
  },
  {
    title: 'Сіра гниль',
    products: rotationGrayMold,
    color: 'border-l-4 border-purple-500',
  },
  {
    title: 'Альтернаріоз',
    products: rotationAlternaria,
    color: 'border-l-4 border-green-500',
  },
  {
    title: 'Бактеріоз',
    products: rotationBacteriosis,
    color: 'border-l-4 border-blue-500',
  },
];

const ProductCard: React.FC<{productName: string}> = ({ productName }) => {
    const info = productInfo[productName] || 'N/A';
    const link = productLinks[productName];

    return (
        <div className="flex justify-between items-center bg-white p-3 rounded-md shadow-sm border border-gray-200">
            <div>
                <p className="font-semibold text-gray-800">{productName}</p>
                <p className="text-sm text-gray-500">Норма: {info}</p>
            </div>
            {link && (
                <a 
                    href={link} 
                    target="_blank" 
                    rel="noopener noreferrer" 
                    className="text-sm font-medium text-blue-600 hover:text-blue-800 hover:underline transition"
                >
                    Детальніше
                </a>
            )}
        </div>
    )
}

export const ProductListModal: React.FC<ProductListModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-start justify-center p-4 pt-16">
      <div className="bg-gray-50 rounded-lg shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">
        <div className="flex justify-between items-center p-4 border-b bg-white rounded-t-lg">
          <h2 className="text-xl font-bold text-gray-800">Довідник препаратів</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-800">
            <CloseIcon className="w-6 h-6" />
          </button>
        </div>
        <div className="overflow-y-auto p-4 space-y-6">
          {diseaseSections.map((section) => (
            <div key={section.title} className={`bg-white p-4 rounded-lg shadow-md ${section.color}`}>
              <h3 className="text-lg font-bold text-gray-700 mb-3">{section.title}</h3>
              <div className="space-y-2">
                {section.products.map((product) => (
                  <ProductCard key={product} productName={product} />
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="p-4 border-t text-right bg-white rounded-b-lg">
          <button onClick={onClose} className="px-4 py-2 bg-gray-200 text-gray-800 rounded-md hover:bg-gray-300">
            Закрити
          </button>
        </div>
      </div>
    </div>
  );
};