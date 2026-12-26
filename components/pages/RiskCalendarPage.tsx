import React, { useState, useRef, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { format, differenceInDays, addDays, parseISO } from 'date-fns';
import { ArrowLeftIcon } from '../Icons';
import type { PredictionResult, DailyData } from '../../types';
import { diseaseHexColorMap } from '../../constants';

interface RiskGraphPageProps {
  onBack: () => void;
  result: PredictionResult;
}

const diseaseKeyMap: Record<string, string> = {
    'Phytophthora infestans': 'diseaseLateBlight',
    'Botrytis cinerea': 'diseaseGrayMold',
    'Alternaria solani': 'diseaseAlternaria',
    'Septoria lycopersici': 'diseaseSeptoria',
    'Colletotrichum spp.': 'diseaseAnthracnose',
    'Xanthomonas campestris': 'diseaseBacteriosis',
};

const diseaseDataKeyMap: Record<string, keyof DailyData> = {
    'Phytophthora infestans': 'condHours',
    'Botrytis cinerea': 'grayMoldFavorableHours',
    'Alternaria solani': 'alternariaFavorableHours',
    'Septoria lycopersici': 'alternariaFavorableHours',
    'Colletotrichum spp.': 'alternariaFavorableHours',
    'Xanthomonas campestris': 'bacteriosisFavorableHours',
};

export const RiskGraphPage: React.FC<RiskGraphPageProps> = ({ onBack, result }) => {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const [{ width, height }, setDimensions] = useState({ width: 0, height: 400 });
  const [tooltip, setTooltip] = useState<{
    visible: boolean;
    x: number;
    y: number;
    content: React.ReactNode;
  } | null>(null);
  const [visibleDiseases, setVisibleDiseases] = useState<string[]>(result.inputs.selectedDiseases);

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      setDimensions({ width: element.offsetWidth, height: 400 });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const handleToggleDisease = (diseaseToToggle: string) => {
    setVisibleDiseases(prev => 
      prev.includes(diseaseToToggle)
        ? prev.filter(d => d !== diseaseToToggle)
        : [...prev, diseaseToToggle]
    );
  };

  const chartData = result.diagnostics;
  const hasData = chartData && chartData.length > 0;

  // Chart constants
  const margin = { top: 20, right: 20, bottom: 50, left: 40 };
  const innerWidth = width - margin.left - margin.right;
  const innerHeight = height - margin.top - margin.bottom;

  const tomcastDsvByDate = React.useMemo(() => {
    const map = new Map<string, number>();
    result.tomcast?.displaySeries.forEach((td) => {
      map.set(td.periodDate, td.dsv ?? 0);
    });
    return map;
  }, [result.tomcast]);

  const getDiseaseValue = (disease: string, day: DailyData): number => {
    if (
      disease === 'Alternaria solani' ||
      disease === 'Septoria lycopersici' ||
      disease === 'Colletotrichum spp.'
    ) {
      return tomcastDsvByDate.get(day.localDate) ?? 0;
    }
    const key = diseaseDataKeyMap[disease];
    const raw = key ? Number(day[key]) : 0;
    return Number.isFinite(raw) ? raw : 0;
  };

  // Scales
  const maxHours = hasData ? Math.max(
    ...result.inputs.selectedDiseases.flatMap(disease => 
      chartData.map(d => getDiseaseValue(disease, d))
    ), 10
  ) : 10;
  const yMax = Math.ceil((maxHours + 1) / 5) * 5;

  const dateDomain = hasData ? [chartData[0].date, chartData[chartData.length - 1].date] : [new Date(), new Date()];
  
  const xScale = (date: Date) => {
    const totalDays = Math.max(1, differenceInDays(dateDomain[1], dateDomain[0]));
    const daysFromStart = differenceInDays(date, dateDomain[0]);
    return (daysFromStart / totalDays) * innerWidth;
  };

  const yScale = (hours: number) => innerHeight - (hours / yMax) * innerHeight;

  // Axes Ticks
  const xAxisTicks = [];
  if(hasData) {
    const totalDays = differenceInDays(dateDomain[1], dateDomain[0]);
    const tickInterval = totalDays <= 14 ? 1 : totalDays <= 40 ? Math.ceil(totalDays / 7) : Math.ceil(totalDays / 10);
    for (let i = 0; i <= totalDays; i += tickInterval) {
      const date = addDays(dateDomain[0], i);
      if(date <= dateDomain[1]) xAxisTicks.push(date);
    }
  }
  const yAxisTicks = Array.from({ length: yMax / 5 + 1 }, (_, i) => i * 5);

  // Path generator
  const createLinePath = (diseaseName: string) => {
    let path = 'M';
    chartData.forEach((d, i) => {
      const x = xScale(d.date);
      const y = yScale(getDiseaseValue(diseaseName, d));
      if (!isNaN(x) && !isNaN(y)) {
         path += `${i === 0 ? '' : 'L'}${x.toFixed(2)},${y.toFixed(2)} `;
      }
    });
    return path.trim();
  };
  
  const handleMouseMove = (e: React.MouseEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;

    const totalDays = Math.max(1, differenceInDays(dateDomain[1], dateDomain[0]));
    const dayIndex = Math.min(chartData.length -1, Math.max(0, Math.round((x / innerWidth) * totalDays)));
    const dayData = chartData[dayIndex];

    if (!dayData) {
      setTooltip(null); return;
    }

    const tooltipX = xScale(dayData.date) + margin.left;

    setTooltip({
      visible: true,
      x: tooltipX,
      y: margin.top,
      content: (
        <>
          <div className="font-bold text-center mb-1">{format(dayData.date, 'dd.MM.yyyy')}</div>
          <ul className="space-y-1">
            {visibleDiseases.map(disease => (
              <li key={disease} className="flex items-center justify-between text-xs">
                <span className="flex items-center">
                  <span className="w-2 h-2 rounded-full mr-2" style={{ backgroundColor: diseaseHexColorMap[disease] }}></span>
                  {t(diseaseKeyMap[disease] || disease)}:
                </span>
                <span className="font-bold ml-2">
                  {getDiseaseValue(disease, dayData)}
                  {(disease === 'Alternaria solani' ||
                    disease === 'Septoria lycopersici' ||
                    disease === 'Colletotrichum spp.')
                    ? ' DSV'
                    : ''}
                </span>
              </li>
            ))}
          </ul>
        </>
      ),
    });
  };

  const handleMouseLeave = () => setTooltip(null);

  return (
    <div className="bg-white/80 backdrop-blur-xl p-4 sm:p-6 md:p-8 rounded-2xl shadow-xl border border-white/30">
      <div className="flex items-center gap-4 mb-6">
        <button onClick={onBack} className="flex items-center gap-2 text-sm font-semibold bg-slate-200 hover:bg-slate-300 text-slate-800 px-4 py-2 rounded-full transition shadow-sm">
          <ArrowLeftIcon className="w-4 h-4" /> {t('backToResults')}
        </button>
        <h2 className="text-xl font-bold text-slate-800">{t('riskGraphTitle')}</h2>
      </div>

      {!hasData ? (
        <div className="text-center py-12 px-6 bg-slate-50 rounded-lg border">
          <h3 className="text-xl font-semibold text-slate-700">{t('noRiskDataForGraph')}</h3>
        </div>
      ) : (
        <div>
            <div className="flex flex-wrap justify-center gap-x-2 gap-y-2 mb-4" title={t('toggleDiseases')}>
                {result.inputs.selectedDiseases.map(disease => (
                    <button 
                      key={disease} 
                      onClick={() => handleToggleDisease(disease)}
                      className={`flex items-center text-sm px-3 py-1 rounded-full transition-all duration-200 cursor-pointer border-2 ${
                          visibleDiseases.includes(disease) 
                            ? 'bg-white shadow-sm' 
                            : 'opacity-50 bg-slate-100 border-transparent hover:opacity-100'
                      }`}
                      style={{borderColor: visibleDiseases.includes(disease) ? diseaseHexColorMap[disease] : 'transparent'}}
                    >
                        <div className="w-2.5 h-2.5 rounded-full mr-2" style={{ backgroundColor: diseaseHexColorMap[disease] }}></div>
                        <span className={`font-medium ${visibleDiseases.includes(disease) ? 'text-slate-800' : 'text-slate-600'}`}>{t(diseaseKeyMap[disease])}</span>
                    </button>
                ))}
            </div>
            <div className="relative" ref={containerRef}>
            {/* FIX: Removed duplicate `ref` from SVG element.
The `containerRef` is correctly typed for the parent `HTMLDivElement` and is used to measure its width for the chart. Attaching it to the SVG caused a type mismatch error. This resolves the error on line 187 (actual line 186). */}
            <svg width={width} height={height} className="font-sans">
              <g transform={`translate(${margin.left}, ${margin.top})`}>
                {/* Y-Axis Grid Lines & Labels */}
                {yAxisTicks.map(tick => (
                  <g key={tick} transform={`translate(0, ${yScale(tick)})`}>
                    <line x2={innerWidth} className="stroke-slate-200" />
                    <text x="-10" dy="0.32em" className="text-xs fill-slate-500 text-right" textAnchor="end">{tick}</text>
                  </g>
                ))}
                <text transform={`translate(${-margin.left + 10}, ${innerHeight / 2}) rotate(-90)`} textAnchor="middle" className="text-sm fill-slate-600 font-medium">
                    {t('graphYAxisLabel')}
                </text>
                
                {/* X-Axis Labels */}
                {xAxisTicks.map(tick => (
                  <g key={tick.toString()} transform={`translate(${xScale(tick)}, ${innerHeight})`}>
                      <text y="15" textAnchor="middle" className="text-xs fill-slate-500">
                          {format(tick, 'dd.MM')}
                      </text>
                  </g>
                ))}

                {/* Data Lines */}
                {visibleDiseases.map(disease => (
                  <path
                    key={disease}
                    d={createLinePath(disease)}
                    className="fill-none"
                    stroke={diseaseHexColorMap[disease]}
                    strokeWidth="2.5"
                    strokeLinecap='round'
                    strokeLinejoin='round'
                  />
                ))}

                {/* Tooltip Interaction Area */}
                <rect 
                  width={innerWidth} 
                  height={innerHeight} 
                  className="fill-transparent"
                  onMouseMove={handleMouseMove}
                  onMouseLeave={handleMouseLeave}
                />
                
                {/* Tooltip vertical line */}
                {tooltip?.visible && (
                    <line
                        x1={tooltip.x - margin.left} y1="0"
                        x2={tooltip.x - margin.left} y2={innerHeight}
                        className="stroke-slate-400 stroke-2"
                        strokeDasharray="4 2"
                        pointerEvents="none"
                    />
                )}
              </g>
            </svg>

            {/* Tooltip Element */}
            {tooltip?.visible && (
                <div 
                    className="absolute top-0 p-2 bg-white/80 backdrop-blur-md rounded-lg shadow-lg border text-slate-800 pointer-events-none transition-transform duration-100"
                    style={{ 
                        left: `${tooltip.x}px`, 
                        transform: tooltip.x > width / 2 ? 'translateX(calc(-100% - 10px))' : 'translateX(10px)',
                        minWidth: '150px'
                    }}
                >
                    {tooltip.content}
                </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};