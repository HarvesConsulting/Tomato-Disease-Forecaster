import type {
  CropProtectionFieldSyncResult,
  CropProtectionOperationalPlan,
  CropProtectionOperationalTreatment,
  CropProtectionProduct,
  CropProtectionSyncWarning,
  FungicideApplicationEntry,
  PotentialManualImportDuplicate,
  SharedFieldPassport,
  SharedFieldSeason,
} from '../types';
import { addCalendarDays, diffCalendarDays, isValidDateString } from './timezoneUtils';
import { isTomatoCropType } from './harvestSharedDbService';
import {
  inferMobilityFromCropProtectionProduct,
  lookupHarvestFungicideCatalog,
  mapCropProtectionSpectrumToDiseases,
  normalizeFungicideLookupKey,
} from './harvestFungicideCatalog';

/**
 * Stage 3: Crop Protection -> Tomato Disease Forecaster Treatment Adapter.
 *
 * Strictly pure, read-only, deterministic module:
 * - NEVER mutates Crop Protection `operational_plans` documents.
 * - Matches plans strictly by `(ownerId, farmId, fieldId, seasonId)` — NEVER by `fieldName` alone.
 * - Verifies `isInterimTreatment` membership against the target field and tomato crop.
 * - Uses ONLY `executed` and `executed_modified` (non-cancelled) for actual fungicide protection.
 * - Ignores `isCancelled === true` completely.
 * - Keeps `planned` / `planned_modified` separate with `status: 'planned'` so they NEVER affect
 *   current actual protection state in `fungicideProtectionEngine`.
 * - Uses `actualDate` strictly for executed treatments — NEVER substitutes planned dates.
 * - Uses `actualProducts` for `executed_modified` when present.
 * - Splits multi-fungicide tank mixes into separate `FungicideApplicationEntry` records with stable
 *   deterministic IDs and shared `tankMixGroupId`.
 * - Excludes insecticides, herbicides, fertilizers, and untyped products strictly.
 * - NEVER fabricates missing protection duration, rainfastness, PHI, or disease spectrum.
 */

const DEFAULT_SEEDLING_OFFSET_DAYS = -2;

function normalizeLabel(value?: string | null): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function slugifyIdPart(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9а-яіїєґ_\-]+/gi, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned.slice(0, 48) || 'item';
}

function stableHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Deterministic stable ID for a Crop Protection fungicide record.
 * Guarantees idempotent re-sync (no duplicate rows on repeated syncs) and clean in-place updates
 * when actualDate or products are corrected in Crop Protection.
 */
export function buildStableCropProtectionEntryId(params: {
  operationalPlanId: string;
  operationalId: string;
  productName: string;
  productOccurrenceIndex: number;
}): string {
  const planPart = slugifyIdPart(params.operationalPlanId);
  const opPart = slugifyIdPart(params.operationalId);
  const prodKey = normalizeFungicideLookupKey(params.productName) || 'unknown';
  const prodHash = stableHash(`${prodKey}::${params.productOccurrenceIndex}`);
  return `cp__${planPart}__${opPart}__${prodHash}`;
}

export function buildTankMixGroupId(operationalPlanId: string, operationalId: string): string {
  return `tm__${slugifyIdPart(operationalPlanId)}__${slugifyIdPart(operationalId)}`;
}

/**
 * Resolves the planned scheduled date of an OperationalTreatment using Crop Protection's
 * `weeklyScheduleService` / `operationalRulesService` cumulative interval logic.
 *
 * CRITICAL: Used ONLY for `planned` / `planned_modified` future plan display.
 * NEVER used to substitute a missing `actualDate` on `executed` / `executed_modified` treatments!
 */
export function resolveCropProtectionScheduledDate(
  plan: CropProtectionOperationalPlan,
  treatmentIndex: number
): string | null {
  const treatments = plan.plan || [];
  const treatment = treatments[treatmentIndex];
  if (!treatment) return null;

  if (treatment.scheduledDateOverride && isValidDateString(treatment.scheduledDateOverride.trim())) {
    return treatment.scheduledDateOverride.trim();
  }

  if (!plan.sowingDate || !isValidDateString(plan.sowingDate.trim())) {
    return null;
  }

  const baseDate = plan.sowingDate.trim();
  if (treatment.treatmentNumber === -1) {
    const offset =
      typeof treatment.interval === 'number' && treatment.interval !== 0
        ? treatment.interval
        : DEFAULT_SEEDLING_OFFSET_DAYS;
    return addCalendarDays(baseDate, offset);
  }

  let totalDays = 0;
  for (let i = 0; i <= treatmentIndex; i++) {
    const item = treatments[i];
    if (!item || item.treatmentNumber === -1) continue;
    totalDays += typeof item.interval === 'number' && Number.isFinite(item.interval) ? item.interval : 0;
  }
  return addCalendarDays(baseDate, totalDays);
}

function splitListTokens(raw?: string | null): string[] {
  if (!raw || typeof raw !== 'string') return [];
  return Array.from(
    new Set(
      raw
        .split(/[+,;/]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

function extractProductRate(
  product: CropProtectionProduct,
  plotType: 'home' | 'field'
): string | null {
  const primary = plotType === 'home' ? product.rateHome : product.rateField;
  const fallback = plotType === 'home' ? product.rateField : product.rateHome;
  const value = (primary || fallback || '').trim();
  return value.length > 0 ? value : null;
}

function isDefinitelyFungicideProduct(product: CropProtectionProduct): {
  isFungicide: boolean;
  isUntyped: boolean;
} {
  const rawType = typeof product.type === 'string' ? product.type.trim().toLowerCase() : '';
  if (rawType === 'fungicide') {
    return { isFungicide: true, isUntyped: false };
  }
  if (
    rawType === 'insecticide' ||
    rawType === 'herbicide' ||
    rawType === 'fertilizer' ||
    rawType === 'biostimulant' ||
    rawType === 'adjuvant' ||
    rawType === 'acaricide' ||
    rawType === 'nematicide'
  ) {
    return { isFungicide: false, isUntyped: false };
  }
  return { isFungicide: false, isUntyped: true };
}

/**
 * Checks whether an OperationalPlan belongs strictly to `(ownerId, farmId, fieldId, seasonId)`.
 * NEVER matches by `fieldName` alone!
 */
export function doesOperationalPlanMatchFieldSeason(
  plan: CropProtectionOperationalPlan,
  target: {
    ownerId: string;
    farmId?: string;
    fieldId: string;
    seasonId: string;
  }
): { matches: boolean; reason?: 'owner_mismatch' | 'farm_mismatch' | 'unlinked_field_or_season' | 'field_mismatch' | 'season_mismatch' } {
  if (!plan.ownerId || plan.ownerId !== target.ownerId) {
    return { matches: false, reason: 'owner_mismatch' };
  }
  if (!plan.fieldId || !plan.seasonId) {
    return { matches: false, reason: 'unlinked_field_or_season' };
  }
  if (plan.fieldId !== target.fieldId) {
    return { matches: false, reason: 'field_mismatch' };
  }
  if (plan.seasonId !== target.seasonId) {
    return { matches: false, reason: 'season_mismatch' };
  }
  if (target.farmId && plan.farmId && plan.farmId !== target.farmId) {
    return { matches: false, reason: 'farm_mismatch' };
  }
  return { matches: true };
}

/**
 * Verifies whether an interim treatment (`isInterimTreatment === true`) actually belongs to
 * the selected field and tomato season.
 */
function verifyInterimTreatmentMembership(
  treatment: CropProtectionOperationalTreatment,
  plan: CropProtectionOperationalPlan,
  field: Pick<SharedFieldPassport, 'id' | 'fieldName'>,
  warnings: CropProtectionSyncWarning[],
  operationalId: string
): boolean {
  if (!treatment.isInterimTreatment) return true;

  // Check interim crop type if specified: must be tomato for Tomato Disease Forecaster
  if (treatment.interimCropType && !isTomatoCropType(treatment.interimCropType)) {
    warnings.push({
      code: 'interim_crop_mismatch',
      operationalPlanId: plan.id,
      operationalId,
      treatmentNumber: treatment.treatmentNumber,
      detail: treatment.interimCropType,
    });
    return false;
  }

  // Check interimFieldName if explicitly overridden to a different field name
  if (treatment.interimFieldName && treatment.interimFieldName.trim().length > 0) {
    const interimNorm = normalizeLabel(treatment.interimFieldName);
    const passportNorm = normalizeLabel(field.fieldName);
    const planNorm = normalizeLabel(plan.fieldName);
    if (interimNorm !== passportNorm && (planNorm === '' || interimNorm !== planNorm)) {
      warnings.push({
        code: 'interim_field_mismatch',
        operationalPlanId: plan.id,
        operationalId,
        treatmentNumber: treatment.treatmentNumber,
        detail: treatment.interimFieldName.trim(),
      });
      return false;
    }
  }

  return true;
}

export interface AdaptOperationalPlansParams {
  plans: CropProtectionOperationalPlan[];
  ownerId: string;
  field: Pick<SharedFieldPassport, 'id' | 'farmId' | 'fieldName'>;
  season: Pick<SharedFieldSeason, 'seasonId' | 'fieldId' | 'year' | 'cropType' | 'plantingDate' | 'harvestDate'>;
  /** Optional local today date ('YYYY-MM-DD') for contradictory future actualDate warnings. */
  todayIso?: string;
  syncedAtIso?: string;
}

/**
 * Converts Crop Protection `operational_plans` into Disease Forecaster `FungicideApplicationEntry[]`
 * strictly scoped to one owner, farm, field, and tomato season.
 */
export function adaptCropProtectionOperationalPlansForFieldSeason(
  params: AdaptOperationalPlansParams
): CropProtectionFieldSyncResult {
  const { plans, ownerId, field, season } = params;
  const syncedAtIso = params.syncedAtIso ?? new Date().toISOString();
  const todayIso = params.todayIso && isValidDateString(params.todayIso) ? params.todayIso : null;

  const matchedPlanIds: string[] = [];
  const executedEntries: FungicideApplicationEntry[] = [];
  const plannedEntries: FungicideApplicationEntry[] = [];
  const warnings: CropProtectionSyncWarning[] = [];
  let cancelledCount = 0;
  let nonFungicideProductsSkipped = 0;

  // Guard: Disease Forecaster only evaluates tomato seasons
  if (season.fieldId !== field.id || !isTomatoCropType(season.cropType)) {
    return {
      fieldId: field.id,
      seasonId: season.seasonId,
      farmId: field.farmId,
      matchedPlanIds,
      executedEntries,
      plannedEntries,
      cancelledCount,
      nonFungicideProductsSkipped,
      warnings,
      syncedAtIso,
    };
  }

  for (const plan of plans) {
    if (!plan || !plan.id) continue;

    const match = doesOperationalPlanMatchFieldSeason(plan, {
      ownerId,
      farmId: field.farmId,
      fieldId: field.id,
      seasonId: season.seasonId,
    });

    if (!match.matches) {
      // Surface an explicit warning ONLY when a same-owner plan has the same fieldName
      // yet lacks fieldId/seasonId linkage — explaining why name-only matching is refused.
      if (
        match.reason === 'unlinked_field_or_season' &&
        plan.fieldName &&
        normalizeLabel(plan.fieldName) === normalizeLabel(field.fieldName) &&
        isTomatoCropType(plan.cropType)
      ) {
        warnings.push({
          code: 'unlinked_plan_ignored',
          operationalPlanId: plan.id,
          detail: plan.operationalName || plan.fieldName,
        });
      }
      continue;
    }

    if (!isTomatoCropType(plan.cropType)) {
      continue;
    }

    matchedPlanIds.push(plan.id);
    const treatments = Array.isArray(plan.plan) ? plan.plan : [];

    treatments.forEach((treatment, treatmentIndex) => {
      if (!treatment) return;

      const operationalId =
        treatment.operationalId && treatment.operationalId.trim().length > 0
          ? treatment.operationalId.trim()
          : `idx_${treatmentIndex}_t${treatment.treatmentNumber}`;

      // Requirement 3: strictly ignore cancelled treatments
      if (treatment.isCancelled) {
        cancelledCount += 1;
        return;
      }

      // Requirement 2: verify interim treatment belongs to this field & season
      if (!verifyInterimTreatmentMembership(treatment, plan, field, warnings, operationalId)) {
        return;
      }

      const isExecuted =
        treatment.status === 'executed' || treatment.status === 'executed_modified';
      const isPlanned =
        treatment.status === 'planned' || treatment.status === 'planned_modified';

      if (!isExecuted && !isPlanned) {
        return;
      }

      // Requirement 4: resolve date honestly (NEVER substitute planned date for executed actualDate!)
      let applicationDate: string | null = null;
      if (isExecuted) {
        const rawActual = typeof treatment.actualDate === 'string' ? treatment.actualDate.trim() : '';
        if (!rawActual || !isValidDateString(rawActual)) {
          warnings.push({
            code: 'missing_actual_date',
            operationalPlanId: plan.id,
            operationalId,
            treatmentNumber: treatment.treatmentNumber,
            detail: rawActual || undefined,
          });
          return;
        }
        applicationDate = rawActual;

        // Detect contradictory actualDate (in the future relative to today, or completely outside season year)
        const actualYear = Number(applicationDate.slice(0, 4));
        const seasonYearDiff = Math.abs(actualYear - season.year);
        const isFutureActual = todayIso !== null && diffCalendarDays(todayIso, applicationDate) > 1;
        const isWayBeforePlanting =
          season.plantingDate &&
          isValidDateString(season.plantingDate) &&
          diffCalendarDays(season.plantingDate, applicationDate) < -45;

        if (isFutureActual || seasonYearDiff > 1 || isWayBeforePlanting) {
          warnings.push({
            code: 'contradictory_actual_date',
            operationalPlanId: plan.id,
            operationalId,
            treatmentNumber: treatment.treatmentNumber,
            actualDate: applicationDate,
          });
        }
      } else {
        applicationDate = resolveCropProtectionScheduledDate(plan, treatmentIndex);
        if (!applicationDate) {
          return;
        }
      }

      // Requirement 4: select products (actualProducts for executed_modified)
      let sourceProducts: CropProtectionProduct[] = [];
      if (treatment.status === 'executed_modified') {
        if (Array.isArray(treatment.actualProducts)) {
          if (treatment.actualProducts.length > 0) {
            sourceProducts = treatment.actualProducts;
          } else {
            // Contradictory: executed_modified explicitly has an empty actualProducts array
            warnings.push({
              code: 'executed_modified_empty_actual_products',
              operationalPlanId: plan.id,
              operationalId,
              treatmentNumber: treatment.treatmentNumber,
              actualDate: applicationDate,
            });
            return;
          }
        } else if (Array.isArray(treatment.products) && treatment.products.length > 0) {
          // Crop Protection marks `executed_modified` also when only date/area/note changed
          // and `actualProducts` was omitted (unchanged from planned products).
          sourceProducts = treatment.products;
          warnings.push({
            code: 'executed_modified_fallback_planned_products',
            operationalPlanId: plan.id,
            operationalId,
            treatmentNumber: treatment.treatmentNumber,
            actualDate: applicationDate,
          });
        } else {
          warnings.push({
            code: 'executed_modified_empty_actual_products',
            operationalPlanId: plan.id,
            operationalId,
            treatmentNumber: treatment.treatmentNumber,
            actualDate: applicationDate,
          });
          return;
        }
      } else {
        sourceProducts = Array.isArray(treatment.products) ? treatment.products : [];
      }

      // Requirement 5: strictly keep ONLY fungicides; exclude insecticides, herbicides, fertilizers, etc.
      const fungicideProducts: CropProtectionProduct[] = [];
      for (const product of sourceProducts) {
        if (!product || typeof product !== 'object') continue;
        const check = isDefinitelyFungicideProduct(product);
        if (check.isFungicide) {
          fungicideProducts.push(product);
        } else {
          nonFungicideProductsSkipped += 1;
          if (check.isUntyped) {
            warnings.push({
              code: 'untyped_product_skipped',
              operationalPlanId: plan.id,
              operationalId,
              treatmentNumber: treatment.treatmentNumber,
              productName: product.productName || undefined,
            });
          }
        }
      }

      if (fungicideProducts.length === 0) {
        return;
      }

      const effectivePlotType: 'home' | 'field' =
        treatment.isInterimTreatment && treatment.interimPlotType
          ? treatment.interimPlotType
          : plan.plotType === 'home'
          ? 'home'
          : 'field';

      const tankMixGroupId = buildTankMixGroupId(plan.id, operationalId);
      const tankMixSize = fungicideProducts.length;
      const occurrenceByProductKey = new Map<string, number>();

      for (const product of fungicideProducts) {
        const cleanName = (product.productName || '').trim();
        const prodKey = normalizeFungicideLookupKey(cleanName) || 'unnamed';
        const occurrenceIndex = occurrenceByProductKey.get(prodKey) ?? 0;
        occurrenceByProductKey.set(prodKey, occurrenceIndex + 1);

        // Requirement 6: verified catalog lookup — NEVER fabricate unknown label parameters!
        const catalogEntry = lookupHarvestFungicideCatalog(cleanName);

        const activeIngredients = (() => {
          const fromProduct = splitListTokens(product.activeIngredient);
          if (fromProduct.length > 0) return fromProduct;
          if (catalogEntry && catalogEntry.activeIngredients.length > 0) {
            return [...catalogEntry.activeIngredients];
          }
          return [];
        })();

        const fracGroups = (() => {
          const fromProduct = splitListTokens(product.fracCode || product.resistanceCode);
          if (fromProduct.length > 0) return fromProduct;
          if (catalogEntry && catalogEntry.fracGroups.length > 0) {
            return [...catalogEntry.fracGroups];
          }
          return [];
        })();

        const targetDiseases = mapCropProtectionSpectrumToDiseases({
          productName: cleanName,
          controls: product.controls,
          rotDetails: product.rotDetails,
          catalogEntry,
        });

        const mobility = inferMobilityFromCropProtectionProduct({
          category: product.category,
          systemicType: product.systemicType,
          catalogEntry,
        });

        const expectedProtectionDays = catalogEntry ? catalogEntry.expectedProtectionDays : null;
        const rainfastnessHours = catalogEntry ? catalogEntry.rainfastnessHours : null;
        const minRetreatmentIntervalDays = catalogEntry
          ? catalogEntry.minRetreatmentIntervalDays
          : null;
        const preHarvestIntervalDays = catalogEntry ? catalogEntry.preHarvestIntervalDays : null;
        const maxApplicationsPerSeason = catalogEntry
          ? catalogEntry.maxApplicationsPerSeason
          : null;

        const parameterSource = catalogEntry ? 'harvest_consulting_catalog' : 'unknown';

        // Warn when an executed fungicide has unknown protection duration or unknown disease spectrum
        if (isExecuted && (expectedProtectionDays === null || targetDiseases.length === 0)) {
          warnings.push({
            code: 'unknown_product_parameters',
            operationalPlanId: plan.id,
            operationalId,
            treatmentNumber: treatment.treatmentNumber,
            productName: cleanName || undefined,
            actualDate: applicationDate,
          });
        }

        const noteParts: string[] = [];
        if (treatment.executionNote?.trim()) noteParts.push(treatment.executionNote.trim());
        if (treatment.modificationNote?.trim()) noteParts.push(treatment.modificationNote.trim());

        const entry: FungicideApplicationEntry = {
          id: buildStableCropProtectionEntryId({
            operationalPlanId: plan.id,
            operationalId,
            productName: cleanName,
            productOccurrenceIndex: occurrenceIndex,
          }),
          fieldId: field.id,
          seasonId: season.seasonId,
          farmId: field.farmId,
          applicationDate,
          applicationTime: null,
          productName: cleanName,
          applicationRate: extractProductRate(product, effectivePlotType),
          activeIngredients,
          targetDiseases,
          mobility,
          expectedProtectionDays,
          rainfastnessHours,
          minRetreatmentIntervalDays,
          preHarvestIntervalDays,
          maxApplicationsPerSeason,
          fracGroups,
          status: isExecuted ? 'executed' : 'planned',
          parameterSource,
          entrySource: 'crop_protection',
          sourceOperationalPlanId: plan.id,
          sourceOperationalId: operationalId,
          sourceTreatmentNumber: treatment.treatmentNumber,
          sourceOperationalStatus: treatment.status,
          tankMixGroupId,
          tankMixSize,
          isInterimTreatment: Boolean(treatment.isInterimTreatment),
          syncedAtIso,
          notes: noteParts.length > 0 ? noteParts.join(' · ') : undefined,
        };

        if (isExecuted) {
          executedEntries.push(entry);
        } else {
          plannedEntries.push(entry);
        }
      }
    });
  }

  // Sort deterministically by date desc, then ID
  const sortEntries = (list: FungicideApplicationEntry[]) =>
    list.sort((a, b) => {
      const dateCmp = b.applicationDate.localeCompare(a.applicationDate);
      return dateCmp !== 0 ? dateCmp : a.id.localeCompare(b.id);
    });

  sortEntries(executedEntries);
  sortEntries(plannedEntries);

  return {
    fieldId: field.id,
    seasonId: season.seasonId,
    farmId: field.farmId,
    matchedPlanIds,
    executedEntries,
    plannedEntries,
    cancelledCount,
    nonFungicideProductsSkipped,
    warnings,
    syncedAtIso,
  };
}

/**
 * Idempotently merges freshly synced Crop Protection entries for `(fieldId, seasonId)` into
 * the journal while:
 * - Never duplicating entries on repeated syncs.
 * - Automatically reflecting corrected `actualDate`, changed `actualProducts`, or newly cancelled treatments.
 * - Preserving ALL manual entries and ALL entries belonging to other fields or seasons.
 */
export function mergeSyncedCropProtectionEntries(
  existingJournal: FungicideApplicationEntry[],
  syncedEntries: FungicideApplicationEntry[],
  scope: { fieldId: string; seasonId: string }
): FungicideApplicationEntry[] {
  const preserved = existingJournal.filter((entry) => {
    if (!entry) return false;
    const isSameScopeSynced =
      entry.entrySource === 'crop_protection' &&
      entry.fieldId === scope.fieldId &&
      entry.seasonId === scope.seasonId;
    return !isSameScopeSynced;
  });

  // Deduplicate incoming by stable id defensively
  const dedupedIncoming = new Map<string, FungicideApplicationEntry>();
  for (const entry of syncedEntries) {
    dedupedIncoming.set(entry.id, entry);
  }

  return [...preserved, ...Array.from(dedupedIncoming.values())];
}

/**
 * Strict multi-field + multi-season isolation filter for journal entries.
 * Ensures treatments from Field A or Season 2025 NEVER leak into Field B or Season 2026.
 */
export function filterJournalForFieldAndSeason(
  allJournal: FungicideApplicationEntry[],
  fieldId?: string | null,
  seasonId?: string | null,
  options?: { includeLegacyUnscoped?: boolean }
): FungicideApplicationEntry[] {
  const cleanFieldId = fieldId?.trim() || null;
  const cleanSeasonId = seasonId?.trim() || null;
  const includeLegacy = options?.includeLegacyUnscoped ?? !cleanSeasonId;

  return allJournal.filter((entry) => {
    if (!entry || !isValidDateString(entry.applicationDate)) return false;

    const entryField = entry.fieldId?.trim() || null;
    const entrySeason = entry.seasonId?.trim() || null;

    if (cleanFieldId) {
      if (entryField === null) {
        if (!includeLegacy) return false;
      } else if (entryField !== cleanFieldId) {
        return false;
      }
    }

    if (cleanSeasonId) {
      // Strictly exclude entries explicitly stamped with a DIFFERENT seasonId
      if (entrySeason !== null && entrySeason !== cleanSeasonId) {
        return false;
      }
      // For imported Crop Protection entries, seasonId MUST match strictly
      if (entry.entrySource === 'crop_protection' && entrySeason !== cleanSeasonId) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Detects potential duplicate entries between manual Disease Forecaster records and imported
 * Crop Protection treatments so the user can explicitly confirm or dismiss each pair.
 * NEVER auto-deletes manual records silently!
 */
export function detectManualImportDuplicates(
  journalEntries: FungicideApplicationEntry[],
  dismissedPairKeys: ReadonlySet<string> = new Set()
): PotentialManualImportDuplicate[] {
  const manualExecuted = journalEntries.filter(
    (e) => e.entrySource !== 'crop_protection' && e.status === 'executed'
  );
  const importedExecuted = journalEntries.filter(
    (e) => e.entrySource === 'crop_protection' && e.status === 'executed'
  );

  const matches: PotentialManualImportDuplicate[] = [];

  for (const manual of manualExecuted) {
    const manualProd = normalizeFungicideLookupKey(manual.productName);
    const manualAis = new Set(manual.activeIngredients.map((a) => normalizeLabel(a)).filter(Boolean));
    const manualTargets = new Set(manual.targetDiseases);

    for (const imported of importedExecuted) {
      // Must belong to same field (when both have fieldId)
      if (manual.fieldId && imported.fieldId && manual.fieldId !== imported.fieldId) continue;
      if (manual.seasonId && imported.seasonId && manual.seasonId !== imported.seasonId) continue;

      const pairKey = `${manual.id}::${imported.id}`;
      if (dismissedPairKeys.has(pairKey)) continue;

      const dayDiff = Math.abs(diffCalendarDays(manual.applicationDate, imported.applicationDate));
      if (!Number.isFinite(dayDiff) || dayDiff > 2) continue;

      const importedProd = normalizeFungicideLookupKey(imported.productName);
      if (manualProd && importedProd && manualProd === importedProd) {
        matches.push({
          pairKey,
          manualEntry: manual,
          importedEntry: imported,
          dayDiff,
          matchReason: 'same_product',
        });
        continue;
      }

      const importedAis = imported.activeIngredients.map((a) => normalizeLabel(a)).filter(Boolean);
      const hasSharedAi = importedAis.some((ai) => manualAis.has(ai));
      if (hasSharedAi) {
        matches.push({
          pairKey,
          manualEntry: manual,
          importedEntry: imported,
          dayDiff,
          matchReason: 'shared_active_ingredient',
        });
        continue;
      }

      if (
        dayDiff === 0 &&
        imported.targetDiseases.some((d) => manualTargets.has(d))
      ) {
        matches.push({
          pairKey,
          manualEntry: manual,
          importedEntry: imported,
          dayDiff,
          matchReason: 'same_date_and_target',
        });
      }
    }
  }

  return matches;
}
