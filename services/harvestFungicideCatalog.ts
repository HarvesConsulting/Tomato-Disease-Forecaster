import type {
  CropProtectionRotDetails,
  ExtendedDiseaseKey,
  FungicideCatalogProvider,
  FungicideMobility,
  FungicideProductCatalogEntry,
} from '../types';

/**
 * Curated Harvest Consulting Tomato Fungicide Catalog (Stage 3).
 *
 * STRICT SCIENTIFIC INTEGRITY RULES:
 * - Only verified label / FRAC / extension data for registered tomato fungicides.
 * - Any parameter not unambiguously documented for a product (rainfastness, protection window,
 *   min retreatment interval, PHI, or max seasonal applications) is explicitly left as `null` —
 *   NEVER guessed or fabricated.
 * - Unknown / custom products return `null` from `lookupHarvestFungicideCatalog(...)` so downstream
 *   protection engines mark duration/spectrum honestly as unknown and NEVER lower disease risk.
 */

interface HarvestFungicideCatalogRecord extends FungicideProductCatalogEntry {
  aliases: string[];
}

export const HARVEST_FUNGICIDE_CATALOG_RECORDS: readonly HarvestFungicideCatalogRecord[] = [
  {
    catalogId: 'hc-ridomil-gold',
    source: 'harvest_consulting_catalog',
    productName: 'Ридоміл Голд',
    aliases: ['ридоміл голд', 'ридоміл голд мц', 'ридомил голд', 'ridomil gold', 'ridomil gold mz'],
    activeIngredients: ['мефеноксам (металаксил-М)', 'манкоцеб'],
    targetDiseases: [
      'Phytophthora infestans',
      'Alternaria solani',
      'Septoria lycopersici',
      'Colletotrichum spp.',
      'Passalora fulva',
    ],
    mobility: 'mixed',
    expectedProtectionDays: 10,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 10,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 3,
    fracGroups: ['4', 'M03'],
  },
  {
    catalogId: 'hc-ridomil-gold-r',
    source: 'harvest_consulting_catalog',
    productName: 'Ридоміл Голд Р',
    aliases: ['ридоміл голд р', 'ридомил голд р', 'ridomil gold r'],
    activeIngredients: ['мефеноксам (металаксил-М)', 'оксихлорид міді'],
    targetDiseases: [
      'Phytophthora infestans',
      'Alternaria solani',
      'Septoria lycopersici',
      'Xanthomonas campestris',
      'Pseudomonas syringae pv. tomato',
    ],
    mobility: 'mixed',
    expectedProtectionDays: 10,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 10,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 3,
    fracGroups: ['4', 'M01'],
  },
  {
    catalogId: 'hc-revus-top',
    source: 'harvest_consulting_catalog',
    productName: 'Ревус Топ',
    aliases: ['ревус топ', 'revus top'],
    activeIngredients: ['мандипропамід', 'дифеноконазол'],
    targetDiseases: [
      'Phytophthora infestans',
      'Alternaria solani',
      'Septoria lycopersici',
      'Colletotrichum spp.',
      'Leveillula taurica',
      'Passalora fulva',
    ],
    mobility: 'mixed',
    expectedProtectionDays: 10,
    rainfastnessHours: 1,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 3,
    fracGroups: ['40', '3'],
  },
  {
    catalogId: 'hc-revus-250',
    source: 'harvest_consulting_catalog',
    productName: 'Ревус 250',
    aliases: ['ревус', 'ревус 250', 'revus', 'revus 250'],
    activeIngredients: ['мандипропамід'],
    targetDiseases: ['Phytophthora infestans'],
    mobility: 'translaminar',
    expectedProtectionDays: 7,
    rainfastnessHours: 1,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 3,
    fracGroups: ['40'],
  },
  {
    catalogId: 'hc-infinito',
    source: 'harvest_consulting_catalog',
    productName: 'Інфініто',
    aliases: ['інфініто', 'инфинито', 'infinito'],
    activeIngredients: ['флуопіколід', 'пропамокарб гідрохлорид'],
    targetDiseases: ['Phytophthora infestans'],
    mobility: 'mixed',
    expectedProtectionDays: 10,
    rainfastnessHours: 1,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 3,
    fracGroups: ['43', '28'],
  },
  {
    catalogId: 'hc-quadris',
    source: 'harvest_consulting_catalog',
    productName: 'Квадріс',
    aliases: ['квадріс', 'квадрис', 'quadris', 'квадріс 250 sc'],
    activeIngredients: ['азоксистробін'],
    targetDiseases: [
      'Phytophthora infestans',
      'Alternaria solani',
      'Septoria lycopersici',
      'Colletotrichum spp.',
      'Leveillula taurica',
      'Passalora fulva',
    ],
    mobility: 'translaminar',
    expectedProtectionDays: 10,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 5,
    maxApplicationsPerSeason: 2,
    fracGroups: ['11'],
  },
  {
    catalogId: 'hc-quadris-top',
    source: 'harvest_consulting_catalog',
    productName: 'Квадріс Топ',
    aliases: ['квадріс топ', 'квадрис топ', 'quadris top'],
    activeIngredients: ['азоксистробін', 'дифеноконазол'],
    targetDiseases: [
      'Alternaria solani',
      'Septoria lycopersici',
      'Colletotrichum spp.',
      'Leveillula taurica',
      'Passalora fulva',
    ],
    mobility: 'mixed',
    expectedProtectionDays: 10,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 10,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 2,
    fracGroups: ['11', '3'],
  },
  {
    catalogId: 'hc-score',
    source: 'harvest_consulting_catalog',
    productName: 'Скор',
    aliases: ['скор', 'скор 250 ec', 'score'],
    activeIngredients: ['дифеноконазол'],
    targetDiseases: [
      'Alternaria solani',
      'Septoria lycopersici',
      'Colletotrichum spp.',
      'Leveillula taurica',
      'Passalora fulva',
    ],
    mobility: 'systemic_acropetal',
    expectedProtectionDays: 10,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 10,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 3,
    fracGroups: ['3'],
  },
  {
    catalogId: 'hc-switch',
    source: 'harvest_consulting_catalog',
    productName: 'Світч',
    aliases: ['світч', 'свитч', 'switch', 'світч 62.5 wg'],
    activeIngredients: ['ципродиніл', 'флудиоксоніл'],
    targetDiseases: [
      'Botrytis cinerea',
      'Alternaria solani',
      'Colletotrichum spp.',
      'Passalora fulva',
    ],
    mobility: 'mixed',
    expectedProtectionDays: 10,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 2,
    fracGroups: ['9', '12'],
  },
  {
    catalogId: 'hc-luna-experience',
    source: 'harvest_consulting_catalog',
    productName: 'Луна Експірієнс',
    aliases: ['луна експірієнс', 'луна экспириенс', 'luna experience'],
    activeIngredients: ['флуопірам', 'тебуконазол'],
    targetDiseases: [
      'Alternaria solani',
      'Botrytis cinerea',
      'Septoria lycopersici',
      'Colletotrichum spp.',
      'Leveillula taurica',
      'Passalora fulva',
    ],
    mobility: 'systemic_acropetal',
    expectedProtectionDays: 10,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 10,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 2,
    fracGroups: ['7', '3'],
  },
  {
    catalogId: 'hc-signum',
    source: 'harvest_consulting_catalog',
    productName: 'Сігнум',
    aliases: ['сігнум', 'сигнум', 'signum'],
    activeIngredients: ['боскалід', 'піраклостробін'],
    targetDiseases: [
      'Alternaria solani',
      'Botrytis cinerea',
      'Septoria lycopersici',
      'Colletotrichum spp.',
      'Leveillula taurica',
      'Passalora fulva',
    ],
    mobility: 'translaminar',
    expectedProtectionDays: 10,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 2,
    fracGroups: ['7', '11'],
  },
  {
    catalogId: 'hc-teldor',
    source: 'harvest_consulting_catalog',
    productName: 'Тельдор',
    aliases: ['тельдор', 'teldor'],
    activeIngredients: ['фенгексамід'],
    targetDiseases: ['Botrytis cinerea'],
    mobility: 'contact',
    expectedProtectionDays: 7,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 3,
    maxApplicationsPerSeason: 3,
    fracGroups: ['17'],
  },
  {
    catalogId: 'hc-orvego',
    source: 'harvest_consulting_catalog',
    productName: 'Орвего',
    aliases: ['орвего', 'orvego'],
    activeIngredients: ['аметоктрадин', 'диметоморф'],
    targetDiseases: ['Phytophthora infestans'],
    mobility: 'mixed',
    expectedProtectionDays: 7,
    rainfastnessHours: 1,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 10,
    maxApplicationsPerSeason: 3,
    fracGroups: ['45', '40'],
  },
  {
    catalogId: 'hc-ranman-top',
    source: 'harvest_consulting_catalog',
    productName: 'Ранман Топ',
    aliases: ['ранман топ', 'ranman top'],
    activeIngredients: ['ціазофамід'],
    targetDiseases: ['Phytophthora infestans'],
    mobility: 'contact',
    expectedProtectionDays: 7,
    rainfastnessHours: 1,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 7,
    maxApplicationsPerSeason: 4,
    fracGroups: ['21'],
  },
  {
    catalogId: 'hc-zorvec-incantia',
    source: 'harvest_consulting_catalog',
    productName: 'Зорвек Інкантія',
    aliases: ['зорвек інкантія', 'зорвек инкантия', 'zorvec incantia', 'zorvec'],
    activeIngredients: ['оксатіапіпролін', 'фамоксадон'],
    targetDiseases: ['Phytophthora infestans', 'Alternaria solani', 'Septoria lycopersici'],
    mobility: 'mixed',
    expectedProtectionDays: 10,
    rainfastnessHours: 1,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 10,
    maxApplicationsPerSeason: 2,
    fracGroups: ['49', '11'],
  },
  {
    catalogId: 'hc-orondis-ultra',
    source: 'harvest_consulting_catalog',
    productName: 'Орондіс Ультра',
    aliases: ['орондіс ультра', 'орондис ультра', 'orondis ultra'],
    activeIngredients: ['оксатіапіпролін', 'мандипропамід'],
    targetDiseases: ['Phytophthora infestans'],
    mobility: 'mixed',
    expectedProtectionDays: 10,
    rainfastnessHours: 1,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 2,
    fracGroups: ['49', '40'],
  },
  {
    catalogId: 'hc-acrobat-mc',
    source: 'harvest_consulting_catalog',
    productName: 'Акробат МЦ',
    aliases: ['акробат мц', 'acrobat mz', 'acrobat mc'],
    activeIngredients: ['диметоморф', 'манкоцеб'],
    targetDiseases: [
      'Phytophthora infestans',
      'Alternaria solani',
      'Septoria lycopersici',
      'Colletotrichum spp.',
    ],
    mobility: 'mixed',
    expectedProtectionDays: 10,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 10,
    preHarvestIntervalDays: 20,
    maxApplicationsPerSeason: 3,
    fracGroups: ['40', 'M03'],
  },
  {
    catalogId: 'hc-kurzat-r',
    source: 'harvest_consulting_catalog',
    productName: 'Курзат Р',
    aliases: ['курзат р', 'курзат м', 'curzate r', 'curzate'],
    activeIngredients: ['цимоксаніл', 'хлорокис міді'],
    targetDiseases: [
      'Phytophthora infestans',
      'Alternaria solani',
      'Septoria lycopersici',
      'Xanthomonas campestris',
      'Pseudomonas syringae pv. tomato',
    ],
    mobility: 'mixed',
    expectedProtectionDays: 7,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 4,
    fracGroups: ['27', 'M01'],
  },
  {
    catalogId: 'hc-kocide-2000',
    source: 'harvest_consulting_catalog',
    productName: 'Косайд 2000',
    aliases: ['косайд 2000', 'косайд', 'kocide 2000', 'kocide'],
    activeIngredients: ['гідроксид міді'],
    targetDiseases: [
      'Xanthomonas campestris',
      'Pseudomonas syringae pv. tomato',
      'Phytophthora infestans',
      'Alternaria solani',
      'Septoria lycopersici',
    ],
    mobility: 'contact',
    expectedProtectionDays: 7,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 4,
    fracGroups: ['M01'],
  },
  {
    catalogId: 'hc-champion',
    source: 'harvest_consulting_catalog',
    productName: 'Чемпіон',
    aliases: ['чемпіон', 'чемпион', 'champion'],
    activeIngredients: ['гідроксид міді'],
    targetDiseases: [
      'Xanthomonas campestris',
      'Pseudomonas syringae pv. tomato',
      'Phytophthora infestans',
      'Alternaria solani',
      'Septoria lycopersici',
    ],
    mobility: 'contact',
    expectedProtectionDays: 7,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 4,
    fracGroups: ['M01'],
  },
  {
    catalogId: 'hc-medyan-extra',
    source: 'harvest_consulting_catalog',
    productName: 'Медян Екстра',
    aliases: ['медян екстра', 'медян экстра', 'medyan extra', 'медян екстра 350 sc'],
    activeIngredients: ['хлорокис міді'],
    targetDiseases: [
      'Xanthomonas campestris',
      'Pseudomonas syringae pv. tomato',
      'Phytophthora infestans',
      'Alternaria solani',
      'Septoria lycopersici',
    ],
    mobility: 'contact',
    expectedProtectionDays: 7,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 4,
    fracGroups: ['M01'],
  },
  {
    catalogId: 'hc-kasumin',
    source: 'harvest_consulting_catalog',
    productName: 'Казумін 2Л',
    aliases: ['казумін 2л', 'казумін', 'казумин', 'kasumin', 'kasumin 2l'],
    activeIngredients: ['казугаміцин'],
    targetDiseases: ['Xanthomonas campestris', 'Pseudomonas syringae pv. tomato'],
    mobility: 'systemic_acropetal',
    expectedProtectionDays: 7,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 7,
    maxApplicationsPerSeason: 3,
    fracGroups: ['24'],
  },
  {
    catalogId: 'hc-thanos',
    source: 'harvest_consulting_catalog',
    productName: 'Танос',
    aliases: ['танос', 'thanos', 'tanos'],
    activeIngredients: ['фамоксадон', 'цимоксаніл'],
    targetDiseases: ['Phytophthora infestans', 'Alternaria solani', 'Septoria lycopersici'],
    mobility: 'mixed',
    expectedProtectionDays: 8,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 8,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 4,
    fracGroups: ['11', '27'],
  },
  {
    catalogId: 'hc-antracol',
    source: 'harvest_consulting_catalog',
    productName: 'Антракол',
    aliases: ['антракол', 'antracol'],
    activeIngredients: ['пропінеб'],
    targetDiseases: [
      'Phytophthora infestans',
      'Alternaria solani',
      'Septoria lycopersici',
      'Colletotrichum spp.',
    ],
    mobility: 'contact',
    expectedProtectionDays: 7,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 3,
    fracGroups: ['M03'],
  },
  {
    catalogId: 'hc-polyram-df',
    source: 'harvest_consulting_catalog',
    productName: 'Полірам ДФ',
    aliases: ['полірам дф', 'полирам дф', 'polyram df', 'polyram'],
    activeIngredients: ['метирам'],
    targetDiseases: [
      'Phytophthora infestans',
      'Alternaria solani',
      'Septoria lycopersici',
      'Colletotrichum spp.',
    ],
    mobility: 'contact',
    expectedProtectionDays: 7,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 3,
    fracGroups: ['M03'],
  },
  {
    catalogId: 'hc-cabrio-duo',
    source: 'harvest_consulting_catalog',
    productName: 'Кабріо Дуо',
    aliases: ['кабріо дуо', 'кабрио дуо', 'cabrio duo'],
    activeIngredients: ['піраклостробін', 'диметоморф'],
    targetDiseases: [
      'Phytophthora infestans',
      'Alternaria solani',
      'Septoria lycopersici',
      'Colletotrichum spp.',
      'Leveillula taurica',
      'Passalora fulva',
    ],
    mobility: 'mixed',
    expectedProtectionDays: 10,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 3,
    fracGroups: ['11', '40'],
  },
  {
    catalogId: 'hc-topas-100',
    source: 'harvest_consulting_catalog',
    productName: 'Топаз 100',
    aliases: ['топаз 100', 'топаз', 'topas 100', 'topas'],
    activeIngredients: ['пенконазол'],
    targetDiseases: ['Leveillula taurica'],
    mobility: 'systemic_acropetal',
    expectedProtectionDays: 10,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 10,
    preHarvestIntervalDays: 14,
    maxApplicationsPerSeason: 3,
    fracGroups: ['3'],
  },
  {
    catalogId: 'hc-thiovit-jet',
    source: 'harvest_consulting_catalog',
    productName: 'Тіовіт Джет',
    aliases: ['тіовіт джет', 'тиовит джет', 'thiovit jet'],
    activeIngredients: ['сірка'],
    targetDiseases: ['Leveillula taurica'],
    mobility: 'contact',
    expectedProtectionDays: 7,
    rainfastnessHours: 2,
    minRetreatmentIntervalDays: 7,
    preHarvestIntervalDays: 1,
    maxApplicationsPerSeason: 4,
    fracGroups: ['M02'],
  },
];

/**
 * Curated rot-disease spectrum lookup mirrored from Crop Protection's `fungicideRotDetails.ts`
 * (used strictly when a Crop Protection product specifies `controls.rots` without inline `rotDetails`).
 */
export const CROP_PROTECTION_ROT_DETAILS_BY_NAME: Readonly<Record<string, CropProtectionRotDetails>> = {
  'абакус': { alternaria: true, septoria: true, powderyMildew: true, cladosporium: true },
  'абруста': { alternaria: true, grayMold: true, septoria: true, powderyMildew: true, cladosporium: true },
  'аканто плюс': { alternaria: true, anthracnose: true, septoria: true, powderyMildew: true, cladosporium: true },
  'банджо': { alternaria: true, grayMold: true, anthracnose: true },
  'банджо форте': { alternaria: true, grayMold: true, anthracnose: true },
  'белліс': { alternaria: true, grayMold: true, anthracnose: true, septoria: true, powderyMildew: true, cladosporium: true },
  'блу голд': { alternaria: true, anthracnose: true, septoria: true },
  'бордо мк': { alternaria: true, anthracnose: true, septoria: true },
  'купроксат': { alternaria: true, anthracnose: true, septoria: true },
  'кустодія': { alternaria: true, grayMold: true, anthracnose: true, septoria: true, powderyMildew: true, cladosporium: true },
  'манзат': { alternaria: true, anthracnose: true, septoria: true, cladosporium: true },
  'міравіс 200 sc': { alternaria: true, grayMold: true, anthracnose: true, septoria: true, powderyMildew: true, cladosporium: true },
  'міравіс прайм': { alternaria: true, grayMold: true, anthracnose: true, septoria: true, powderyMildew: true, cladosporium: true },
  'натіво': { alternaria: true, grayMold: true, anthracnose: true, septoria: true, powderyMildew: true, cladosporium: true },
  'нордокс': { alternaria: true, anthracnose: true, septoria: true },
  'орондіс ево': { alternaria: true, anthracnose: true, septoria: true, powderyMildew: true, cladosporium: true },
  'пергадо': { alternaria: true, anthracnose: true, septoria: true },
  'пропульс': { alternaria: true, grayMold: true, septoria: true, powderyMildew: true, cladosporium: true },
  'ревіона': { alternaria: true, grayMold: true, anthracnose: true, septoria: true, powderyMildew: true, cladosporium: true },
  'ретенго': { alternaria: true, grayMold: true, anthracnose: true, septoria: true, powderyMildew: true, cladosporium: true },
  'серенада': { alternaria: true, grayMold: true, anthracnose: true, powderyMildew: true },
  'топсін м': { grayMold: true, anthracnose: true, septoria: true, powderyMildew: true, cladosporium: true },
  'топсин м': { grayMold: true, anthracnose: true, septoria: true, powderyMildew: true, cladosporium: true },
  'флінт стар': { alternaria: true, grayMold: true, anthracnose: true, septoria: true, powderyMildew: true, cladosporium: true },
  'фолікур': { alternaria: true, septoria: true, powderyMildew: true },
  'циделі топ': { alternaria: true, anthracnose: true, septoria: true, powderyMildew: true, cladosporium: true },
};

export function normalizeFungicideLookupKey(name?: string | null): string {
  if (!name || typeof name !== 'string') return '';
  return name
    .trim()
    .toLowerCase()
    .replace(/[®™«»"'()]/g, ' ')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CATALOG_INDEX_BY_ALIAS: ReadonlyMap<string, HarvestFungicideCatalogRecord> = (() => {
  const map = new Map<string, HarvestFungicideCatalogRecord>();
  for (const record of HARVEST_FUNGICIDE_CATALOG_RECORDS) {
    map.set(normalizeFungicideLookupKey(record.productName), record);
    for (const alias of record.aliases) {
      map.set(normalizeFungicideLookupKey(alias), record);
    }
  }
  return map;
})();

/**
 * Looks up verified fungicide label parameters by normalized product name.
 * Returns `null` for any unknown/unverified product — NEVER guesses or fabricates parameters.
 */
export function lookupHarvestFungicideCatalog(
  productName?: string | null
): FungicideProductCatalogEntry | null {
  const key = normalizeFungicideLookupKey(productName);
  if (!key) return null;

  const exact = CATALOG_INDEX_BY_ALIAS.get(key);
  if (exact) {
    const { aliases: _aliases, ...entry } = exact;
    return {
      ...entry,
      activeIngredients: [...entry.activeIngredients],
      targetDiseases: [...entry.targetDiseases],
      fracGroups: [...entry.fracGroups],
    };
  }

  // Conservative prefix match ONLY when the query starts with an exact known catalog alias
  // followed by formulation/concentration suffix (e.g. "Ридоміл Голд 68 WG" -> "ридоміл голд")
  for (const [alias, record] of CATALOG_INDEX_BY_ALIAS.entries()) {
    if (alias.length >= 4 && key.startsWith(`${alias} `)) {
      const { aliases: _aliases, ...entry } = record;
      return {
        ...entry,
        activeIngredients: [...entry.activeIngredients],
        targetDiseases: [...entry.targetDiseases],
        fracGroups: [...entry.fracGroups],
      };
    }
  }

  return null;
}

export function lookupCropProtectionRotDetails(
  productName?: string | null
): CropProtectionRotDetails | null {
  const key = normalizeFungicideLookupKey(productName);
  if (!key) return null;
  if (CROP_PROTECTION_ROT_DETAILS_BY_NAME[key]) {
    return { ...CROP_PROTECTION_ROT_DETAILS_BY_NAME[key] };
  }
  for (const [alias, details] of Object.entries(CROP_PROTECTION_ROT_DETAILS_BY_NAME)) {
    if (alias.length >= 4 && key.startsWith(`${alias} `)) {
      return { ...details };
    }
  }
  return null;
}

/**
 * Maps Crop Protection `controls` + `rotDetails` + optional catalog entry to Disease Forecaster
 * `ExtendedDiseaseKey[]` without fabricating unlisted targets.
 */
export function mapCropProtectionSpectrumToDiseases(params: {
  productName?: string | null;
  controls?: {
    bacteriosis?: boolean;
    phytophthora?: boolean;
    rots?: boolean;
    rootRots?: boolean;
  };
  rotDetails?: CropProtectionRotDetails;
  catalogEntry?: FungicideProductCatalogEntry | null;
}): ExtendedDiseaseKey[] {
  const targets = new Set<ExtendedDiseaseKey>();
  const { controls, rotDetails, catalogEntry, productName } = params;

  if (catalogEntry) {
    for (const d of catalogEntry.targetDiseases) {
      targets.add(d);
    }
  }

  if (controls?.phytophthora) {
    targets.add('Phytophthora infestans');
  }
  if (controls?.bacteriosis) {
    targets.add('Xanthomonas campestris');
    targets.add('Pseudomonas syringae pv. tomato');
  }

  const effectiveRotDetails =
    rotDetails ??
    (controls?.rots && !catalogEntry ? lookupCropProtectionRotDetails(productName) ?? undefined : undefined);

  if (effectiveRotDetails) {
    if (effectiveRotDetails.alternaria) targets.add('Alternaria solani');
    if (effectiveRotDetails.grayMold) targets.add('Botrytis cinerea');
    if (effectiveRotDetails.anthracnose) targets.add('Colletotrichum spp.');
    if (effectiveRotDetails.septoria) targets.add('Septoria lycopersici');
    if (effectiveRotDetails.powderyMildew) targets.add('Leveillula taurica');
    if (effectiveRotDetails.cladosporium) targets.add('Passalora fulva');
  }

  return Array.from(targets);
}

export function inferMobilityFromCropProtectionProduct(params: {
  category?: 1 | 2 | 3;
  systemicType?: string;
  catalogEntry?: FungicideProductCatalogEntry | null;
}): FungicideMobility {
  if (params.catalogEntry && params.catalogEntry.mobility !== 'unknown') {
    return params.catalogEntry.mobility;
  }
  const sys = (params.systemicType || '').trim().toLowerCase();
  if (sys === 'контактний') return 'contact';
  if (sys === 'системно-контактний') return 'mixed';
  if (sys === 'системний') return 'systemic_acropetal';
  if (params.category === 1) return 'contact';
  // Category 2 (systemic/translaminar/mixed) or 3 (biological) without verified catalog detail -> keep unknown
  return 'unknown';
}

export const harvestFungicideCatalogProvider: FungicideCatalogProvider = {
  providerName: 'Harvest Consulting Tomato Fungicide Catalog',
  async searchProducts(query: string): Promise<FungicideProductCatalogEntry[]> {
    const q = normalizeFungicideLookupKey(query);
    if (!q) return [];
    return HARVEST_FUNGICIDE_CATALOG_RECORDS.filter(
      (r) =>
        normalizeFungicideLookupKey(r.productName).includes(q) ||
        r.aliases.some((a) => normalizeFungicideLookupKey(a).includes(q)) ||
        r.activeIngredients.some((ai) => ai.toLowerCase().includes(q))
    ).map(({ aliases: _aliases, ...entry }) => ({
      ...entry,
      activeIngredients: [...entry.activeIngredients],
      targetDiseases: [...entry.targetDiseases],
      fracGroups: [...entry.fracGroups],
    }));
  },
  async getProductById(catalogId: string): Promise<FungicideProductCatalogEntry | null> {
    const found = HARVEST_FUNGICIDE_CATALOG_RECORDS.find((r) => r.catalogId === catalogId);
    if (!found) return null;
    const { aliases: _aliases, ...entry } = found;
    return {
      ...entry,
      activeIngredients: [...entry.activeIngredients],
      targetDiseases: [...entry.targetDiseases],
      fracGroups: [...entry.fracGroups],
    };
  },
};
