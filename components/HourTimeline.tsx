import React, { useState } from 'react';
import './HourTimeline.css';
import { useTranslation } from 'react-i18next';
import type { HourlyData } from '../types';
import { parseDDMMYYYYToDateStr } from '../services/timezoneUtils';

interface HourTimelineProps {
  date: string; // The date string "dd.MM.yyyy"
  hourlyData: HourlyData[]; // All hourly data for the entire period
}

// Helper to determine if an hour is suitable for spraying
const isHourSuitable = (hour: HourlyData): boolean => {
  if (!hour) return false;
  if (hour.temperature === null || hour.windspeed === null || hour.precipitation === null) {
    return false;
  }
  const isGoodTemp = hour.temperature >= 10 && hour.temperature <= 28;
  const isLowWind = hour.windspeed <= 15; // km/h
  const noRain = hour.precipitation === 0;
  return isGoodTemp && isLowWind && noRain;
};

const formatNullable = (val: number | null | undefined, digits: number): string =>
  val !== null && val !== undefined && Number.isFinite(val) ? val.toFixed(digits) : '—';

export const HourTimeline: React.FC<HourTimelineProps> = ({ date, hourlyData = [] }) => {
  const { t } = useTranslation();
  const [activeHour, setActiveHour] = useState<number | null>(null);

  let formattedDate = '';
  try {
    formattedDate = parseDDMMYYYYToDateStr(date);
  } catch {
    formattedDate = date;
  }

  const hoursForDay = hourlyData.filter((h) => {
    if (h.localDate) return h.localDate === formattedDate;
    const d = h.date instanceof Date ? h.date : new Date(h.date as any);
    if (isNaN(d.getTime())) return false;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return key === formattedDate;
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
            const hourData = hoursForDay.find((h) => (h.localHour ?? h.hour) === hour);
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
                    suitable ? 'suitable' : 'not-suitable'
                  }`}
                  data-hour={hour}
                >
                  {hour}
                </div>

                {hourData && isActive && (
                  <div className="hour-details-tooltip mobile">
                    <strong>{hourData.localTimeLabel || `${String(hour).padStart(2, '0')}:00`}</strong>
                    <p>{t('tooltipTemp', { temp: formatNullable(hourData.temperature, 1) })}</p>
                    <p>{t('tooltipHumidity', { humidity: formatNullable(hourData.humidity, 0) })}</p>
                    <p>{t('tooltipWind', { wind: formatNullable(hourData.windspeed, 1) })}</p>
                    <p>{t('tooltipPrecip', { precip: formatNullable(hourData.precipitation, 1) })}</p>
                    {suitable ? (
                      <span style={{ color: '#4caf50', fontWeight: 'bold' }}>
                        {t('tooltipRecommended')}
                      </span>
                    ) : (
                      <span style={{ color: '#f44336', fontWeight: 'bold' }}>
                        {t('tooltipNotRecommended')}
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