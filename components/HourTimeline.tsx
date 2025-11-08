import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { format, parseISO } from 'date-fns';
import type { HourlyData } from '../../types';

// Helper to determine if an hour is suitable for spraying, based on logic in weatherEngine.ts
const isHourSuitable = (hour: HourlyData): boolean => {
    if (!hour) return false;
    const isGoodTemp = hour.temperature >= 10 && hour.temperature <= 28;
    const isLowWind = hour.windspeed <= 15; // km/h
    const noRain = hour.precipitation === 0;
    return isGoodTemp && isLowWind && noRain;
};

interface HourTimelineProps {
  date: string; // The date string "dd.MM.yyyy"
  hourlyData: HourlyData[]; // All hourly data for the entire period
}


export const HourTimeline: React.FC<HourTimelineProps> = ({ date, hourlyData = [] }) => {
  const { t } = useTranslation();
  const [activeHour, setActiveHour] = useState<number | null>(null);
  const [tooltipStyle, setTooltipStyle] = useState<React.CSSProperties>({ 
    opacity: 0, 
    pointerEvents: 'none',
    transform: 'translateX(-50%) translateY(-100%)' 
  });
  
  const hourRefs = useRef<(HTMLDivElement | null)[]>([]);
  const timelineContainerRef = useRef<HTMLDivElement | null>(null);

  // The date from props is "dd.MM.yyyy". We need to parse it and format to "yyyy-MM-dd" for comparison.
  const formattedDate = format(
    parseISO(date.split('.').reverse().join('-')),
    'yyyy-MM-dd'
  );

  // Filter hourly data for the specific date
  const hoursForDay = hourlyData.filter((h) => {
    const hDate = h.date instanceof Date
        ? format(h.date, 'yyyy-MM-dd')
        : format(parseISO(h.date as any), 'yyyy-MM-dd');
    return hDate === formattedDate;
  });

  const activeHourData = activeHour !== null ? hoursForDay.find(h => h.hour === activeHour) : null;

  useEffect(() => {
    if (activeHour !== null && hourRefs.current[activeHour] && timelineContainerRef.current) {
      const hourElement = hourRefs.current[activeHour];
      const containerElement = timelineContainerRef.current;
      
      const hourRect = hourElement.getBoundingClientRect();
      const containerRect = containerElement.getBoundingClientRect();
      
      const left = hourRect.left - containerRect.left + hourRect.width / 2;
      const top = hourRect.top - containerRect.top;

      setTooltipStyle({
        position: 'absolute',
        left: `${left}px`,
        top: `${top - 12}px`, // Place 12px above the hour circle
        transform: 'translateX(-50%) translateY(-100%)', // Position relative to the bottom-center
        opacity: 1,
        transition: 'opacity 0.2s ease-in-out',
        pointerEvents: 'none', // Prevent the tooltip from capturing mouse events
        zIndex: 50,
      });
    } else {
      setTooltipStyle(prev => ({ ...prev, opacity: 0, pointerEvents: 'none' }));
    }
  }, [activeHour]);

  const closeTooltip = () => setActiveHour(null);
  
  return (
    <div className="w-full relative" ref={timelineContainerRef}>
      <div className="py-4">
        <div 
          className="grid grid-cols-12 gap-y-4 md:flex" 
          onMouseLeave={closeTooltip}
          onTouchEnd={closeTooltip}
          onTouchCancel={closeTooltip}
        >
          {[...Array(24).keys()].map((hour) => {
            const hourData = hoursForDay.find((h) => h.hour === hour);
            const isSuitable = hourData ? isHourSuitable(hourData) : false;
            const isActive = activeHour === hour;

            return (
              <div
                key={hour}
                // FIX: The ref callback was implicitly returning the assigned value, causing a type error.
                // Wrapped the assignment in curly braces to make it a block statement with no return.
                ref={(el) => { hourRefs.current[hour] = el; }}
                className="flex flex-col items-center md:flex-1"
                onMouseEnter={() => setActiveHour(hour)}
                onTouchStart={() => setActiveHour(hour)}
              >
                <div
                  className={`w-6 h-6 flex items-center justify-center rounded-full text-xs font-medium cursor-default transition-transform duration-200 ${
                    isSuitable ? 'bg-green-500 text-white' : 'bg-gray-300 text-gray-700'
                  } ${isActive ? 'transform scale-110 ring-2 ring-offset-2 ring-blue-500' : ''}`}
                  data-hour={hour}
                >
                  {String(hour).padStart(2, '0')}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      
      {/* Tooltip is now a sibling of the scroll container, positioned relative to the outer container */}
      {activeHourData && (
        <div style={tooltipStyle} className="w-48 bg-gray-800 text-white text-xs rounded-lg shadow-lg p-3">
            <strong className="block text-center mb-1 text-base">{String(activeHour).padStart(2, '0')}:00</strong>
            <div className="space-y-1">
                <p>{t('tooltipTemp', { temp: activeHourData.temperature.toFixed(1) })}</p>
                <p>{t('tooltipHumidity', { humidity: activeHourData.humidity.toFixed(0) })}</p>
                <p>{t('tooltipWind', { wind: activeHourData.windspeed.toFixed(1) })}</p>
                <p>{t('tooltipPrecip', { precip: activeHourData.precipitation.toFixed(1) })}</p>
            </div>
            {isHourSuitable(activeHourData) ? (
              <span className="text-green-400 font-bold block mt-2 text-center border-t border-gray-600 pt-1">
                {t('tooltipRecommended')}
              </span>
            ) : (
              <span className="text-red-400 font-bold block mt-2 text-center border-t border-gray-600 pt-1">
                {t('tooltipNotRecommended')}
              </span>
            )}
             <div className="absolute bottom-[-4px] left-1/2 -translate-x-1/2 w-0 h-0 border-l-8 border-l-transparent border-r-8 border-r-transparent border-t-8 border-t-gray-800"></div>
          </div>
        )}

       <div className="flex items-center gap-4 mt-2 text-sm justify-center">
            <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded-full bg-green-500"></div>
                <span>{t('legendFavorable')}</span>
            </div>
            <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded-full bg-gray-300"></div>
                <span>{t('legendUnfavorable')}</span>
            </div>
        </div>
    </div>
  );
};