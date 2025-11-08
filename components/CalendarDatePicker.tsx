import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { format, parse, parseISO, startOfMonth, endOfMonth, startOfWeek, endOfWeek, addMonths, subMonths, addDays, isSameDay, isSameMonth, isBefore, isAfter, isValid, getDay } from 'date-fns';
import { ChevronLeftIcon, ChevronRightIcon } from './Icons';

interface CalendarDatePickerProps {
  selectedDate: string; // 'yyyy-MM-dd'
  onDateChange: (date: string) => void;
  minDate?: string; // 'yyyy-MM-dd'
  maxDate?: string; // 'yyyy-MM-dd'
}

export const CalendarDatePicker: React.FC<CalendarDatePickerProps> = ({ selectedDate, onDateChange, minDate, maxDate }) => {
  const { t, i18n } = useTranslation();
  
  const initialDate = selectedDate && isValid(parseISO(selectedDate)) ? parseISO(selectedDate) : new Date();
  const [currentMonth, setCurrentMonth] = useState(startOfMonth(initialDate));

  const monthNames = t('monthNames', { returnObjects: true }) as string[];
  const dayNamesShort = t('dayNamesShort', { returnObjects: true }) as string[];

  const renderHeader = () => {
    return (
      <div className="flex justify-between items-center mb-4">
        <button
          type="button"
          onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
          className="p-2 rounded-full hover:bg-slate-100 transition-colors"
        >
          <ChevronLeftIcon className="w-5 h-5 text-slate-600" />
        </button>
        <div className="font-bold text-slate-800">
          {monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}
        </div>
        <button
          type="button"
          onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
          className="p-2 rounded-full hover:bg-slate-100 transition-colors"
        >
          <ChevronRightIcon className="w-5 h-5 text-slate-600" />
        </button>
      </div>
    );
  };

  const renderDays = () => {
    return (
      <div className="grid grid-cols-7 text-center text-xs font-semibold text-slate-500 mb-2">
        {dayNamesShort.map((day) => (
          <div key={day}>{day}</div>
        ))}
      </div>
    );
  };

  const renderCells = () => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    // Adjust start of week based on locale, assuming Monday start for 'uk' and 'az'
    const weekStartsOn = i18n.language.startsWith('en') ? 0 : 1;
    const startDate = startOfWeek(monthStart, { weekStartsOn });
    const endDate = endOfWeek(monthEnd, { weekStartsOn });

    const rows = [];
    let days = [];
    let day = startDate;

    while (day <= endDate) {
      for (let i = 0; i < 7; i++) {
        const cloneDay = day;
        const parsedSelectedDate = selectedDate ? parseISO(selectedDate) : null;
        const isSelected = parsedSelectedDate ? isSameDay(day, parsedSelectedDate) : false;
        const isCurrentMonth = isSameMonth(day, currentMonth);
        const isToday = isSameDay(day, new Date());
        
        const isDisabled = !isCurrentMonth || 
                             (minDate && isBefore(day, parseISO(minDate))) || 
                             (maxDate && isAfter(day, parseISO(maxDate)));

        days.push(
          <div
            key={day.toString()}
            className="flex items-center justify-center h-9"
          >
            <button
              type="button"
              disabled={isDisabled}
              onClick={() => onDateChange(format(cloneDay, 'yyyy-MM-dd'))}
              className={`w-9 h-9 flex items-center justify-center rounded-full text-sm transition-colors
                ${isDisabled ? 'text-slate-300 cursor-not-allowed' : 'hover:bg-emerald-100'}
                ${!isDisabled && isCurrentMonth ? 'text-slate-700' : 'text-slate-400'}
                ${isSelected ? 'bg-emerald-600 text-white font-bold hover:bg-emerald-700' : ''}
                ${!isSelected && isToday ? 'border-2 border-emerald-500' : ''}
              `}
            >
              {format(day, 'd')}
            </button>
          </div>
        );
        day = addDays(day, 1);
      }
      rows.push(
        <div className="grid grid-cols-7" key={day.toString()}>
          {days}
        </div>
      );
      days = [];
    }
    return <div>{rows}</div>;
  };


  return (
    <div className="absolute top-full mt-2 w-full max-w-xs bg-white p-4 rounded-lg shadow-2xl border border-slate-200 z-30">
      {renderHeader()}
      {renderDays()}
      {renderCells()}
    </div>
  );
};
