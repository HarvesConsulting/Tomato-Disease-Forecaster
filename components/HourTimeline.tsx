import React, { useState } from 'react';
import './HourTimeline.css';
import { useTranslation } from 'react-i18next';
import { format, parseISO } from 'date-fns';
import type { HourlyData } from '../../types';

interface HourTimelineProps {
  date: string; // The date string "dd.MM.yyyy"
  hourlyData: HourlyData[]; // All hourly data for the entire period
}

// Helper to determine if an hour is suitable for spraying
const isHourSuitable = (hour: HourlyData): boolean => {
    if (!hour) return false;
    const isGoodTemp = hour.temperature >= 10 && hour.temperature <= 28;
    const isLowWind = hour.windspeed <= 15; // km/h
    const noRain = hour.precipitation === 0;
    return isGoodTemp && isLowWind && noRain;
};

export const HourTimeline: React.FC<HourTimelineProps> = ({ date, hourlyData = [] }) => {
  const { t } = useTranslation();
  const [activeHour, setActiveHour] = useState<number | null>(null);

  const formattedDate = format(
    parseISO(date.split('.').reverse().join('-')),
    'yyyy-MM-dd'
  );

  const hoursForDay = hourlyData.filter((h) => {
    const hDate = h.date instanceof Date
        ? format(h.date, 'yyyy-MM-dd')
        : format(parseISO(h.date as any), 'yyyy-MM-dd');
    return hDate === formattedDate;
  });

  const closeTooltip = () => setActiveHour(null);
  
  return (
    <div className="timeline-wrapper">
      <div className="timeline-scroll">
        <div 
          className="timeline-bar"
          onMouseLeave={closeTooltip} 
          onTouchEnd={closeTooltip}
          onTouchCancel={closeTooltip}
        >
          {[...Array(24).keys()].map((hour) => {
            const hourData = hoursForDay.find((h) => h.hour === hour);
            const isActive = activeHour === hour;
            const suitable = hourData ? isHourSuitable(hourData) : false;

            return (
              <div
                key={hour}
                className="hour-segment-wrapper"
                onMouseEnter={() => setActiveHour(hour)}
                onTouchStart={() => setActiveHour(hour)}
                onTouchMove={(e) => {
                  const touch = e.touches[0];
                  const element = document.elementFromPoint(
                    touch.clientX,
                    touch.clientY
                  );
                  if (element && (element as HTMLElement).dataset.hour) {
                    const newHour = Number((element as HTMLElement).dataset.hour);
                    if (activeHour !== newHour) {
                       setActiveHour(newHour);
                    }
                  }
                }}
              >
                <div
                  className={`hour-segment ${
                    suitable ? "suitable" : "not-suitable"
                  }`}
                  data-hour={hour}
                >
                  {hour}
                </div>

                {hourData && isActive && (
                  <div className="hour-details-tooltip mobile">
                    <strong>{String(hour).padStart(2, '0')}:00</strong>
                    <p>{t('tooltipTemp', { temp: hourData.temperature.toFixed(1) })}</p>
                    <p>{t('tooltipHumidity', { humidity: hourData.humidity.toFixed(0) })}</p>
                    <p>{t('tooltipWind', { wind: hourData.windspeed.toFixed(1) })}</p>
                    <p>{t('tooltipPrecip', { precip: hourData.precipitation.toFixed(1) })}</p>
                    {suitable ? (
                      <span style={{ color: "#4caf50", fontWeight: "bold" }}>
                        {t("tooltipRecommended")}
                      </span>
                    ) : (
                      <span style={{ color: "#f44336", fontWeight: "bold" }}>
                        {t("tooltipNotRecommended")}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};