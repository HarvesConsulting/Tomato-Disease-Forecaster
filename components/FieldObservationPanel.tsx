import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  CropGrowthStage,
  DiseaseSeverityScale,
  ExtendedDiseaseKey,
  FieldObservation,
  FieldObservationPhoto,
  FieldObservationStatus,
  FieldProfile,
} from '../types';
import {
  calculateDiseaseIncidence,
  createFieldObservation,
  deleteFieldObservation,
  upsertFieldObservation,
  VALID_EXTENDED_DISEASES,
  VALID_GROWTH_STAGES,
} from '../services/fieldObservationStore';
import {
  downloadCsvFile,
  exportFieldObservationsCsv,
  importFieldObservationsFromCsv,
} from '../services/validationExportService';

const DISEASE_I18N_MAP: Record<ExtendedDiseaseKey, string> = {
  'Phytophthora infestans': 'diseaseLateBlight',
  'Alternaria solani': 'diseaseAlternaria',
  'Septoria lycopersici': 'diseaseSeptoria',
  'Colletotrichum spp.': 'diseaseAnthracnose',
  'Xanthomonas campestris': 'diseaseBacteriosis',
  'Pseudomonas syringae pv. tomato': 'diseaseBacterialSpeck',
  'Botrytis cinerea': 'diseaseGrayMold',
  'Passalora fulva': 'diseaseLeafMold',
  'Leveillula taurica': 'diseasePowderyMildew',
};

interface FieldObservationPanelProps {
  fields: FieldProfile[];
  activeFieldId: string;
  observations: FieldObservation[];
  onChangeObservations: (next: FieldObservation[]) => void;
}

export const FieldObservationPanel: React.FC<FieldObservationPanelProps> = ({
  fields,
  activeFieldId,
  observations,
  onChangeObservations,
}) => {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [fieldId, setFieldId] = useState(activeFieldId);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState('09:00');
  const [crop, setCrop] = useState('Tomato');
  const [hybrid, setHybrid] = useState('');
  const [growthStage, setGrowthStage] = useState<CropGrowthStage>('vegetative');
  const [disease, setDisease] = useState<ExtendedDiseaseKey>('Phytophthora infestans');
  const [diagnosisStatus, setDiagnosisStatus] = useState<FieldObservationStatus>('no_symptoms');
  const [inspectedPlants, setInspectedPlants] = useState<string>('');
  const [affectedPlants, setAffectedPlants] = useState<string>('');
  const [severityScore, setSeverityScore] = useState<string>('');
  const [severityScale, setSeverityScale] = useState<DiseaseSeverityScale>('percent_0_100');
  const [photos, setPhotos] = useState<FieldObservationPhoto[]>([]);
  const [agronomistComment, setAgronomistComment] = useState('');
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [importFeedback, setImportFeedback] = useState<{
    importedCount: number;
    errors: { row: number; message: string }[];
  } | null>(null);
  const [filterFieldId, setFilterFieldId] = useState<string>('ALL');

  const liveIncidence = useMemo(() => {
    const ins = inspectedPlants.trim() === '' ? null : Number(inspectedPlants);
    const aff = affectedPlants.trim() === '' ? null : Number(affectedPlants);
    return calculateDiseaseIncidence(ins, aff);
  }, [inspectedPlants, affectedPlants]);

  const resetForm = () => {
    setEditingId(null);
    setFieldId(activeFieldId);
    setTime('09:00');
    setInspectedPlants('');
    setAffectedPlants('');
    setSeverityScore('');
    setPhotos([]);
    setAgronomistComment('');
    setFormErrors([]);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    (Array.from(files) as File[])
      .slice(0, 4)
      .forEach((file) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            setPhotos((prev) => [
              ...prev,
              {
                id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: file.name,
                dataUrl: reader.result as string,
                addedAtIso: new Date().toISOString(),
              },
            ]);
          }
        };
        reader.readAsDataURL(file);
      });
    e.target.value = '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ins = inspectedPlants.trim() === '' ? null : Number(inspectedPlants);
    const aff = affectedPlants.trim() === '' ? null : Number(affectedPlants);
    const sev = severityScore.trim() === '' ? null : Number(severityScore);

    const existing = editingId ? observations.find((o) => o.id === editingId) : undefined;

    const created = createFieldObservation({
      id: editingId ?? undefined,
      fieldId,
      date,
      time: time.trim() || undefined,
      crop,
      hybrid,
      growthStage,
      disease,
      diagnosisStatus,
      inspectedPlants: ins,
      affectedPlants: aff,
      severityScore: sev,
      severityScale,
      photos,
      agronomistComment,
      createdAtIso: existing?.createdAtIso,
    });

    if (!created.observation) {
      setFormErrors(created.errors.map((err) => err.message));
      return;
    }

    onChangeObservations(upsertFieldObservation(observations, created.observation));
    resetForm();
  };

  const handleEdit = (obs: FieldObservation) => {
    setEditingId(obs.id);
    setFieldId(obs.fieldId);
    setDate(obs.date);
    setTime(obs.time ?? '');
    setCrop(obs.crop);
    setHybrid(obs.hybrid);
    setGrowthStage(obs.growthStage);
    setDisease(obs.disease);
    setDiagnosisStatus(obs.diagnosisStatus);
    setInspectedPlants(obs.inspectedPlants !== null ? String(obs.inspectedPlants) : '');
    setAffectedPlants(obs.affectedPlants !== null ? String(obs.affectedPlants) : '');
    setSeverityScore(obs.severityScore !== null ? String(obs.severityScore) : '');
    setSeverityScale(obs.severityScale);
    setPhotos(obs.photos ?? []);
    setAgronomistComment(obs.agronomistComment);
    setFormErrors([]);
  };

  const handleDelete = (id: string) => {
    onChangeObservations(deleteFieldObservation(observations, id));
    if (editingId === id) resetForm();
  };

  const handleExportCsv = () => {
    const csv = exportFieldObservationsCsv(observations);
    downloadCsvFile('field_observations.csv', csv);
  };

  const handleImportCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const res = importFieldObservationsFromCsv(reader.result, activeFieldId);
        let merged = [...observations];
        for (const obs of res.imported) {
          merged = upsertFieldObservation(merged, obs);
        }
        if (res.imported.length > 0) {
          onChangeObservations(merged);
        }
        setImportFeedback({ importedCount: res.imported.length, errors: res.errors });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const visibleObservations = useMemo(() => {
    if (filterFieldId === 'ALL') return observations;
    return observations.filter((o) => o.fieldId === filterFieldId);
  }, [observations, filterFieldId]);

  const fieldNameById = useMemo(
    () => new Map(fields.map((f) => [f.id, f.name])),
    [fields]
  );

  return (
    <div className="space-y-6">
      {/* Unrecorded day disclaimer */}
      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
        {t('valObsUnrecordedDisclaimer')}
      </div>

      {/* Observation Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-800">
            {editingId ? t('valObsEditTitle') : t('valObsAddTitle')}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline"
            >
              {t('valCancelEdit')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {t('valFieldLabel')}
            </label>
            <select
              value={fieldId}
              onChange={(e) => setFieldId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white"
            >
              {fields.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.lat.toFixed(2)}, {f.lon.toFixed(2)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {t('valObsDateLabel')}
            </label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {t('valObsTimeLabel')}
            </label>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {t('valObsHybridLabel')}
            </label>
            <input
              type="text"
              value={hybrid}
              onChange={(e) => setHybrid(e.target.value)}
              placeholder={t('valHybridPlaceholder')}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {t('valObsGrowthStageLabel')}
            </label>
            <select
              value={growthStage}
              onChange={(e) => setGrowthStage(e.target.value as CropGrowthStage)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white"
            >
              {VALID_GROWTH_STAGES.map((st) => (
                <option key={st} value={st}>
                  {t(`valStage_${st}`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {t('valObsDiseaseLabel')}
            </label>
            <select
              value={disease}
              onChange={(e) => setDisease(e.target.value as ExtendedDiseaseKey)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white"
            >
              {VALID_EXTENDED_DISEASES.map((d) => (
                <option key={d} value={d}>
                  {t(DISEASE_I18N_MAP[d] || d)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {t('valObsStatusLabel')}
            </label>
            <select
              value={diagnosisStatus}
              onChange={(e) => setDiagnosisStatus(e.target.value as FieldObservationStatus)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm bg-white"
            >
              <option value="no_symptoms">{t('valObsStatusNoSymptoms')}</option>
              <option value="suspected">{t('valObsStatusSuspected')}</option>
              <option value="confirmed">{t('valObsStatusConfirmed')}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {t('valObsCropLabel')}
            </label>
            <input
              type="text"
              value={crop}
              onChange={(e) => setCrop(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            />
          </div>
        </div>

        {/* Disease Incidence vs Severity (STRICTLY SEPARATED) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
          <div className="p-3 rounded-lg bg-rose-50/50 border border-rose-200/70 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-rose-900">
                {t('valDiseaseIncidenceLabel')}
              </span>
              <span className="text-xs font-mono text-rose-700">
                {liveIncidence.value !== null ? `${liveIncidence.value}%` : '—'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                  {t('valInspectedPlantsLabel')}
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={inspectedPlants}
                  onChange={(e) => setInspectedPlants(e.target.value)}
                  placeholder="100"
                  className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                  {t('valAffectedPlantsLabel')}
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={affectedPlants}
                  onChange={(e) => setAffectedPlants(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm bg-white"
                />
              </div>
            </div>
            {liveIncidence.error && (
              <p className="text-xs text-red-600 font-medium">{liveIncidence.error.message}</p>
            )}
          </div>

          <div className="p-3 rounded-lg bg-amber-50/50 border border-amber-200/70 space-y-2">
            <span className="block text-xs font-bold text-amber-900">
              {t('valDiseaseSeverityLabel')} ({t('valSeveritySeparateNote')})
            </span>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                  {t('valSeverityValueLabel')}
                </label>
                <input
                  type="number"
                  min={0}
                  max={severityScale === 'scale_0_5' ? 5 : 100}
                  step="0.1"
                  value={severityScore}
                  onChange={(e) => setSeverityScore(e.target.value)}
                  placeholder={severityScale === 'scale_0_5' ? '0..5' : '0..100'}
                  className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                  {t('valSeverityScaleLabel')}
                </label>
                <select
                  value={severityScale}
                  onChange={(e) => setSeverityScale(e.target.value as DiseaseSeverityScale)}
                  className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm bg-white"
                >
                  <option value="percent_0_100">0–100%</option>
                  <option value="scale_0_5">0–5</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Photos & Comment */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {t('valObsCommentLabel')}
            </label>
            <textarea
              rows={2}
              value={agronomistComment}
              onChange={(e) => setAgronomistComment(e.target.value)}
              placeholder={t('valObsCommentPlaceholder')}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {t('valObsPhotosLabel')}
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="text-xs font-semibold px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300"
              >
                {t('valAddPhotoButton')}
              </button>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handlePhotoUpload}
                className="hidden"
              />
              <span className="text-xs text-slate-500">({photos.length})</span>
            </div>
            {photos.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {photos.map((p) => (
                  <div key={p.id} className="relative group">
                    <img
                      src={p.dataUrl}
                      alt={p.name}
                      className="w-14 h-14 object-cover rounded-md border border-slate-300"
                    />
                    <button
                      type="button"
                      onClick={() => setPhotos((prev) => prev.filter((item) => item.id !== p.id))}
                      className="absolute -top-1.5 -right-1.5 bg-red-600 text-white rounded-full w-4 h-4 text-[10px] leading-none flex items-center justify-center"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {formErrors.length > 0 && (
          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 space-y-0.5">
            {formErrors.map((err, i) => (
              <p key={i}>{err}</p>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition"
          >
            {editingId ? t('valSaveChangesButton') : t('valAddObservationButton')}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold border border-slate-300"
            >
              {t('valExportObsCsv')}
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold border border-indigo-200"
            >
              {t('valImportObsCsv')}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleImportCsvFile}
              className="hidden"
            />
          </div>
        </div>

        {importFeedback && (
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
            <p className="font-semibold text-emerald-700">
              {t('valImportSummary', {
                imported: importFeedback.importedCount,
                errors: importFeedback.errors.length,
              })}
            </p>
            {importFeedback.errors.slice(0, 5).map((err, idx) => (
              <p key={idx} className="text-red-600">
                Row {err.row}: {err.message}
              </p>
            ))}
          </div>
        )}
      </form>

      {/* Saved Observations List */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-800">
            {t('valObsListTitle')} ({visibleObservations.length})
          </h4>
          <select
            value={filterFieldId}
            onChange={(e) => setFilterFieldId(e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
          >
            <option value="ALL">{t('valAllFieldsOption')}</option>
            {fields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>

        {visibleObservations.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">{t('valObsEmptyList')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">{t('valObsDateLabel')}</th>
                  <th className="py-2 pr-3">{t('valFieldLabel')}</th>
                  <th className="py-2 pr-3">{t('valObsDiseaseLabel')}</th>
                  <th className="py-2 pr-3">{t('valObsStatusLabel')}</th>
                  <th className="py-2 pr-3">{t('valDiseaseIncidenceLabel')}</th>
                  <th className="py-2 pr-3">{t('valDiseaseSeverityLabel')}</th>
                  <th className="py-2 pr-3">{t('valObsCommentLabel')}</th>
                  <th className="py-2 text-right">{t('valActionsCol')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleObservations.map((obs) => (
                  <tr key={obs.id} className="hover:bg-slate-50">
                    <td className="py-2 pr-3 font-mono whitespace-nowrap">
                      {obs.date} {obs.time ?? ''}
                    </td>
                    <td className="py-2 pr-3">
                      {fieldNameById.get(obs.fieldId) ?? obs.fieldId}
                    </td>
                    <td className="py-2 pr-3 font-medium">
                      {t(DISEASE_I18N_MAP[obs.disease] || obs.disease)}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-semibold ${
                          obs.diagnosisStatus === 'confirmed'
                            ? 'bg-red-100 text-red-800'
                            : obs.diagnosisStatus === 'suspected'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-green-100 text-green-800'
                        }`}
                      >
                        {obs.diagnosisStatus === 'confirmed'
                          ? t('valObsStatusConfirmed')
                          : obs.diagnosisStatus === 'suspected'
                            ? t('valObsStatusSuspected')
                            : t('valObsStatusNoSymptoms')}
                      </span>
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {obs.diseaseIncidencePercent !== null
                        ? `${obs.diseaseIncidencePercent}% (${obs.affectedPlants}/${obs.inspectedPlants})`
                        : '—'}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {obs.severityScore !== null
                        ? obs.severityScale === 'scale_0_5'
                          ? `${obs.severityScore}/5`
                          : `${obs.severityScore}%`
                        : '—'}
                    </td>
                    <td className="py-2 pr-3 max-w-[180px] truncate" title={obs.agronomistComment}>
                      {obs.agronomistComment || '—'}
                      {obs.photos.length > 0 && (
                        <span className="ml-1 text-slate-400">[{obs.photos.length} img]</span>
                      )}
                    </td>
                    <td className="py-2 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => handleEdit(obs)}
                        className="text-emerald-700 hover:underline font-semibold"
                      >
                        {t('valEditButton')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(obs.id)}
                        className="text-red-600 hover:underline font-semibold"
                      >
                        {t('valDeleteButton')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
