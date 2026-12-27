import React from 'react';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import type {
  FungicideApplicationEntry,
  FungicideProtectionConfig,
  PotentialManualImportDuplicate,
} from '../../types';
import {
  FungicideJournalPanel,
  type CropProtectionJournalSyncProps,
} from '../FungicideJournalPanel';
import { ALL_EXTENDED_DISEASES } from '../../services/savedFieldsStore';
import { filterJournalForFieldAndSeason } from '../../services/cropProtectionTreatmentAdapter';
import { CloseIcon } from '../Icons';

const DISEASE_KEY_MAP: Record<string, string> = {
  'Phytophthora infestans': 'diseaseLateBlight',
  'Botrytis cinerea': 'diseaseGrayMold',
  'Alternaria solani': 'diseaseAlternaria',
  'Septoria lycopersici': 'diseaseSeptoria',
  'Colletotrichum spp.': 'diseaseAnthracnose',
  'Xanthomonas campestris': 'diseaseBacteriosis',
  'Pseudomonas syringae pv. tomato': 'diseaseBacterialSpeck',
  'Passalora fulva': 'diseaseLeafMold',
  'Leveillula taurica': 'diseasePowderyMildew',
};

interface FungicideJournalModalProps {
  isOpen: boolean;
  fieldId?: string;
  seasonId?: string;
  fieldName?: string;
  allJournalEntries: FungicideApplicationEntry[];
  onChangeAllJournalEntries: (entries: FungicideApplicationEntry[]) => void;
  config: FungicideProtectionConfig;
  onChangeConfig: (config: FungicideProtectionConfig) => void;
  selectedDiseases?: string[];
  cropProtectionSync?: CropProtectionJournalSyncProps;
  potentialDuplicates?: PotentialManualImportDuplicate[];
  onConfirmDuplicateMatch?: (manualEntryId: string, importedEntryId: string) => void;
  onDismissDuplicate?: (pairKey: string) => void;
  onClose: () => void;
}

export const FungicideJournalModal: React.FC<FungicideJournalModalProps> = ({
  isOpen,
  fieldId,
  seasonId,
  fieldName,
  allJournalEntries,
  onChangeAllJournalEntries,
  config,
  onChangeConfig,
  selectedDiseases,
  cropProtectionSync,
  potentialDuplicates,
  onConfirmDuplicateMatch,
  onDismissDuplicate,
  onClose,
}) => {
  const { t } = useTranslation();

  if (!isOpen) return null;

  const scopedEntries = fieldId
    ? filterJournalForFieldAndSeason(allJournalEntries, fieldId, seasonId, {
        includeLegacyUnscoped: !seasonId,
      })
    : allJournalEntries;

  const handleScopedChange = (nextScoped: FungicideApplicationEntry[]) => {
    if (!fieldId) {
      onChangeAllJournalEntries(nextScoped);
      return;
    }
    const stamped = nextScoped.map((entry) => ({
      ...entry,
      fieldId: entry.fieldId ?? fieldId,
      seasonId: entry.seasonId ?? seasonId,
      entrySource: entry.entrySource ?? 'manual',
    }));

    const scopedIds = new Set(scopedEntries.map((e) => e.id));
    const untouchedOthers = allJournalEntries.filter((entry) => !scopedIds.has(entry.id));
    onChangeAllJournalEntries([...untouchedOthers, ...stamped]);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="journal-modal-title"
    >
      <div className="w-full max-w-3xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 id="journal-modal-title" className="text-lg font-bold text-slate-900">
              {t('journalModalTitle')}
            </h3>
            {fieldName && (
              <p className="text-xs text-slate-500">
                {t('journalModalFieldScope', { name: fieldName })}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
            aria-label={t('closeButton')}
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1">
          <FungicideJournalPanel
            journal={scopedEntries}
            onChangeJournal={handleScopedChange}
            config={config}
            onChangeConfig={onChangeConfig}
            selectedDiseases={
              selectedDiseases && selectedDiseases.length > 0
                ? selectedDiseases
                : ALL_EXTENDED_DISEASES
            }
            allDiseases={ALL_EXTENDED_DISEASES}
            diseaseKeyMap={DISEASE_KEY_MAP}
            defaultDate={format(new Date(), 'yyyy-MM-dd')}
            cropProtectionSync={cropProtectionSync}
            potentialDuplicates={potentialDuplicates}
            onConfirmDuplicateMatch={onConfirmDuplicateMatch}
            onDismissDuplicate={onDismissDuplicate}
          />
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm transition-colors"
          >
            {t('journalModalDone')}
          </button>
        </div>
      </div>
    </div>
  );
};
