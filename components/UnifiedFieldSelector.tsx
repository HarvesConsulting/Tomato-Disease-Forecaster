import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { SharedFarmProfile, SharedFieldPassport } from '../types';

interface UnifiedFieldSelectorProps {
  farms: SharedFarmProfile[];
  fields: SharedFieldPassport[];
  selectedFarmId: string;
  activeFieldId: string | null;
  isLoading?: boolean;
  onSelectFarm: (farmId: string) => void;
  onSelectField: (fieldId: string) => void;
}

/**
 * Unified Farm & Field selector shared identically by guest demo mode («АгроСвітанок (Демо)»)
 * and authenticated Harvest Consulting accounts. Eliminates duplicate "Demo fields" / "My fields" controls.
 */
export const UnifiedFieldSelector: React.FC<UnifiedFieldSelectorProps> = ({
  farms,
  fields,
  selectedFarmId,
  activeFieldId,
  isLoading = false,
  onSelectFarm,
  onSelectField,
}) => {
  const { t } = useTranslation();

  const resolvedFarmId = useMemo(() => {
    if (farms.length === 0) return '__all__';
    if (selectedFarmId && selectedFarmId !== '__all__' && farms.some((f) => f.id === selectedFarmId)) {
      return selectedFarmId;
    }
    return farms[0].id;
  }, [farms, selectedFarmId]);

  const visibleFields = useMemo(() => {
    if (farms.length <= 1 || resolvedFarmId === '__all__') return fields;
    return fields.filter((f) => f.farmId === resolvedFarmId);
  }, [farms.length, fields, resolvedFarmId]);

  const activeFarm = farms.find((f) => f.id === resolvedFarmId) ?? farms[0] ?? null;
  const fieldSelectValue =
    activeFieldId && visibleFields.some((f) => f.id === activeFieldId) ? activeFieldId : '';

  if (isLoading && farms.length === 0 && fields.length === 0) {
    return (
      <div className="h-[38px] w-56 rounded-lg bg-slate-100 border border-slate-200 animate-pulse" />
    );
  }

  if (farms.length === 0 && fields.length === 0) {
    return null;
  }

  return (
    <div className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-initial">
      {/* Farm selector (single-farm shows crisp label; multi-farm shows select) */}
      {farms.length > 1 ? (
        <select
          aria-label={t('navFarmSelectAria')}
          value={resolvedFarmId}
          onChange={(e) => onSelectFarm(e.target.value)}
          className="h-[38px] min-w-0 max-w-[165px] sm:max-w-[210px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 truncate"
        >
          {farms.map((farm) => (
            <option key={farm.id} value={farm.id}>
              {farm.farmName}
            </option>
          ))}
        </select>
      ) : activeFarm ? (
        <span
          title={activeFarm.farmName}
          className="h-[38px] inline-flex items-center px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 truncate max-w-[165px] sm:max-w-[210px] shrink-0"
        >
          {activeFarm.farmName}
        </span>
      ) : null}

      <span className="text-slate-300 text-sm select-none shrink-0" aria-hidden="true">
        /
      </span>

      {/* Field selector */}
      <select
        aria-label={t('navFieldSelectAria')}
        value={fieldSelectValue}
        disabled={visibleFields.length === 0}
        onChange={(e) => {
          const nextId = e.target.value;
          if (nextId) {
            onSelectField(nextId);
          }
        }}
        className="h-[38px] min-w-0 flex-1 sm:flex-initial sm:min-w-[180px] sm:max-w-[240px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 disabled:bg-slate-50 disabled:text-slate-400 truncate"
      >
        {visibleFields.length === 0 ? (
          <option value="">{t('navNoFieldsInFarm')}</option>
        ) : (
          <>
            {!fieldSelectValue && (
              <option value="">{t('navCoordsModeOption')}</option>
            )}
            {visibleFields.map((field) => (
              <option key={field.id} value={field.id}>
                {field.fieldName}
              </option>
            ))}
          </>
        )}
      </select>
    </div>
  );
};
