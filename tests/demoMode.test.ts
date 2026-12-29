import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { demoModeTranslations, type DemoModeLang } from '../i18nDemoMode';
import {
  DEMO_FARM_ID,
  DEMO_GREENHOUSE_FIELD_ID,
  DEMO_GREENHOUSE_SEASON_ID,
  DEMO_OPEN_FIELD_ID,
  DEMO_OPEN_SEASON_ID,
  DEMO_OWNER_ID,
  createDemoWorkspaceSnapshot,
  runDemoForecastForField,
} from '../services/demoModeService';
import type { FungicideApplicationEntry } from '../types';

const TEST_TODAY_ISO = '2026-07-15';

describe('Guest Demo Workspace («АгроСвітанок», no Google sign-in required)', () => {
  it('builds the АгроСвітанок demo workspace with open-field and greenhouse real forecasts', () => {
    const snapshot = createDemoWorkspaceSnapshot(TEST_TODAY_ISO);

    expect(snapshot.todayIso).toBe(TEST_TODAY_ISO);
    expect(snapshot.farms).toHaveLength(1);
    expect(snapshot.farms[0].id).toBe(DEMO_FARM_ID);
    expect(snapshot.farms[0].ownerId).toBe(DEMO_OWNER_ID);
    expect(snapshot.farms[0].farmName).toContain('АгроСвітанок');
    expect(snapshot.farms[0].farmName).toContain('Демо');

    expect(snapshot.fields).toHaveLength(2);
    expect(snapshot.fields.map((f) => f.id)).toEqual([
      DEMO_OPEN_FIELD_ID,
      DEMO_GREENHOUSE_FIELD_ID,
    ]);
    expect(snapshot.fields[0].cultivationType).toBe('open_field');
    expect(snapshot.fields[1].cultivationType).toBe('greenhouse');

    expect(snapshot.seasons).toHaveLength(2);
    expect(snapshot.seasons.map((s) => s.seasonId)).toEqual([
      DEMO_OPEN_SEASON_ID,
      DEMO_GREENHOUSE_SEASON_ID,
    ]);

    expect(snapshot.configs).toHaveLength(2);
    for (const cfg of snapshot.configs) {
      expect(cfg.lastForecastSummary).toBeDefined();
      expect(cfg.lastForecastSummary?.updatedAtIso).toBeTruthy();
      expect(['low', 'moderate', 'high', 'unknown']).toContain(
        cfg.lastForecastSummary?.overallRiskLevel
      );
    }

    // Default result runs through the real open-field forecasting pipeline
    const res = snapshot.defaultResult;
    expect(snapshot.defaultFieldId).toBe(DEMO_OPEN_FIELD_ID);
    expect(snapshot.defaultSeasonId).toBe(DEMO_OPEN_SEASON_ID);
    expect(res.hourlyData.length).toBeGreaterThan(24 * 14);
    expect(res.diagnostics.length).toBeGreaterThan(0);
    expect(res.tomcast).toBeDefined();
    expect(res.blitecast).toBeDefined();
    expect(res.fungicideProtection).toBeDefined();
    expect(Object.keys(res.unifiedDiseaseRisks ?? {}).length).toBeGreaterThan(0);
    expect(Object.keys(res.suitableHours).length).toBeGreaterThan(0);
  });

  it('adapts demo Crop Protection operational plans cleanly (executed, executed_modified tank mix, planned separated)', () => {
    const snapshot = createDemoWorkspaceSnapshot(TEST_TODAY_ISO);

    const openEntries = snapshot.journal.filter((e) => e.fieldId === DEMO_OPEN_FIELD_ID);
    const openExecuted = openEntries.filter((e) => e.status === 'executed');
    const openPlanned = openEntries.filter((e) => e.status === 'planned');

    // Executed (newest first): Скор (executed_modified actual product, -4d) + Ревус Топ (executed, -12d); Кораген insecticide skipped
    expect(openExecuted.map((e) => e.productName)).toEqual(['Скор', 'Ревус Топ']);
    expect(openEntries.some((e) => e.productName.toLowerCase().includes('кораген'))).toBe(false);

    // Planned: Інфініто separated as planned-only and excluded from active protection calculation
    expect(openPlanned).toHaveLength(1);
    expect(openPlanned[0].productName).toBe('Інфініто');
    expect(openPlanned[0].sourceOperationalStatus).toBe('planned');

    // Greenhouse entries: Світч executed + Квадріс planned
    const ghEntries = snapshot.journal.filter((e) => e.fieldId === DEMO_GREENHOUSE_FIELD_ID);
    expect(ghEntries.filter((e) => e.status === 'executed').map((e) => e.productName)).toEqual([
      'Світч',
    ]);
    expect(ghEntries.filter((e) => e.status === 'planned').map((e) => e.productName)).toEqual([
      'Квадріс',
    ]);

    // Active protection on open field must NOT count planned Інфініто as last executed treatment
    const fp = snapshot.defaultResult.fungicideProtection;
    expect(fp).toBeDefined();
    const countedProducts = Object.values(fp?.byDisease ?? {})
      .map((ev) => ev?.lastExecutedApplication?.productName)
      .filter((name): name is string => Boolean(name));
    expect(countedProducts).not.toContain('Інфініто');
  });

  it('computes real greenhouse demo forecast with Botrytis model and active Switch protection', () => {
    const snapshot = createDemoWorkspaceSnapshot(TEST_TODAY_ISO);
    const ghField = snapshot.fields[1];
    const ghSeason = snapshot.seasons[1];

    const ghResult = runDemoForecastForField({
      field: ghField,
      season: ghSeason,
      journal: snapshot.journal,
      todayIso: TEST_TODAY_ISO,
      forecastDays: 7,
    });

    expect(ghResult.inputs.cultivationContext?.cultivationType).toBe('greenhouse');
    expect(ghResult.otherDiseaseModels?.botrytis).toBeDefined();
    expect(ghResult.fungicideProtection).toBeDefined();

    const botrytisEval = ghResult.fungicideProtection?.byDisease['Botrytis cinerea'];
    expect(botrytisEval).toBeDefined();
    expect(botrytisEval?.lastExecutedApplication?.productName).toBe('Світч');
    expect(['active', 'approaching_end']).toContain(botrytisEval?.basicStatus);
  });

  it('recalculates demo protection in-memory when a visitor logs a quick treatment without mutating snapshot', () => {
    const snapshot = createDemoWorkspaceSnapshot(TEST_TODAY_ISO);
    const openField = snapshot.fields[0];
    const openSeason = snapshot.seasons[0];
    const originalJournalLength = snapshot.journal.length;

    const beforeEval =
      snapshot.defaultResult.fungicideProtection?.byDisease['Phytophthora infestans'];
    expect(beforeEval?.lastExecutedApplication?.productName).toBe('Ревус Топ');

    const quickEntry: FungicideApplicationEntry = {
      id: 'demo-quick-infinito',
      fieldId: openField.id,
      seasonId: openSeason.seasonId,
      applicationDate: TEST_TODAY_ISO,
      applicationTime: '07:30',
      productName: 'Інфініто',
      applicationRate: '1.6 л/га',
      activeIngredients: ['Флуопіколід', 'Пропамокарб гідрохлорид'],
      targetDiseases: ['Phytophthora infestans'],
      mobility: 'systemic_acropetal',
      expectedProtectionDays: 10,
      rainfastnessHours: 2,
      minRetreatmentIntervalDays: 7,
      preHarvestIntervalDays: 14,
      fracGroups: ['43', '28'],
      status: 'executed',
      parameterSource: 'harvest_consulting_catalog',
      entrySource: 'manual',
    };

    const updatedResult = runDemoForecastForField({
      field: openField,
      season: openSeason,
      journal: [...snapshot.journal, quickEntry],
      todayIso: TEST_TODAY_ISO,
      forecastDays: 7,
    });

    const afterEval = updatedResult.fungicideProtection?.byDisease['Phytophthora infestans'];
    expect(afterEval?.lastExecutedApplication?.productName).toBe('Інфініто');
    expect(afterEval?.basicStatus).toBe('active');
    expect(afterEval?.remainingProtectionDays).toBeGreaterThanOrEqual(8);
    // Original snapshot remains untouched
    expect(snapshot.journal).toHaveLength(originalJournalLength);
  });

  it('provides full 8-language translation parity for unified navigation selector strings', () => {
    const expectedLangs: DemoModeLang[] = ['uk', 'en', 'es', 'pt', 'fr', 'kk', 'az', 'sw'];
    const baseKeys = Object.keys(demoModeTranslations.uk).sort();

    expect(baseKeys.length).toBeGreaterThanOrEqual(5);
    for (const lang of expectedLangs) {
      const langDict = demoModeTranslations[lang];
      expect(langDict).toBeDefined();
      expect(Object.keys(langDict).sort()).toEqual(baseKeys);
      for (const key of baseKeys) {
        expect(langDict[key].trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('keeps demoModeService strictly isolated from Firestore and localStorage writes', () => {
    const serviceSource = fs.readFileSync(
      path.resolve(process.cwd(), 'services/demoModeService.ts'),
      'utf8'
    );

    expect(serviceSource).not.toMatch(/firebase\/firestore/);
    expect(serviceSource).not.toMatch(/\b(setDoc|addDoc|updateDoc|deleteDoc)\b/);
    expect(serviceSource).not.toMatch(/\blocalStorage\s*\.\s*(setItem|getItem|removeItem|clear)\b/);
  });

  it('keeps a single Google Sign-In button in the top header with no DemoModeBanner or duplicate auth CTAs', () => {
    expect(fs.existsSync(path.resolve(process.cwd(), 'components/DemoModeBanner.tsx'))).toBe(false);

    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'App.tsx'), 'utf8');
    const sharedWorkspaceSource = fs.readFileSync(
      path.resolve(process.cwd(), 'components/SharedFieldsWorkspace.tsx'),
      'utf8'
    );

    // Exactly one Google Sign-In click handler in App.tsx (top-right header)
    const signInClicksInApp = appSource.match(/signInWithGoogle\(\)/g) ?? [];
    expect(signInClicksInApp).toHaveLength(1);

    // Zero duplicate sign-in buttons in SharedFieldsWorkspace
    expect(sharedWorkspaceSource).not.toMatch(/signInWithGoogle|sharedAuthSignInGoogle|demoBannerSignInBtn/);
    expect(appSource).not.toMatch(/DemoModeBanner/);
  });
});
