import type { SupportedLang } from './i18nWeatherExtras';

const uk = {
  // New diseases in catalog
  diseaseBacterialSpeck: 'Бактеріальна крапчастість (Pseudomonas syringae pv. tomato)',
  diseaseLeafMold: 'Кладоспоріоз / бура плямистість листя (Passalora fulva)',
  diseasePowderyMildew: 'Борошниста роса (Leveillula taurica)',

  // Scientific validity tier badges & legend
  scientificTierValidated: 'Валідована модель',
  scientificTierAdapted: 'Адаптована модель',
  scientificTierHeuristic: 'Евристичний індикатор',
  modelTiersLegendTitle: 'Класифікація моделей за рівнем наукової валідності',
  modelTierValidatedDesc:
    'Математичні моделі з опублікованою польовою валідацією на томатах (TOMCAST, Xanthomonas spp. — Marcuzzo 2009).',
  modelTierAdaptedDesc:
    'Наукові моделі, розроблені для картоплі й адаптовані для томатів (BLITECAST); потребують локальної перевірки.',
  modelTierHeuristicDesc:
    'Агрометеорологічні індикатори сприятливості умов. Налаштовувані пороги попередження НЕ є науково валідованими порогами зараження чи відсотком імовірності хвороби.',

  // Cultivation & Crop Context (Open Field vs Greenhouse)
  cultivationSettingsTitle: 'Середовище вирощування та стан культури',
  cultivationSettingsSubtitle:
    'Впливає на інтерпретацію ризиків сірої гнилі, кладоспоріозу, бактеріальної крапчастості та борошнистої роси.',
  cultivationTypeLabel: 'Тип вирощування',
  cultivationOpenField: 'Відкритий ґрунт',
  cultivationGreenhouse: 'Теплиця / закритий ґрунт',
  cultivationGreenhouseWarning:
    'Увага: наразі використовуються зовнішні погодні дані (Open-Meteo), які не відображають фактичний мікроклімат усередині теплиці. Архітектура підготовлена для підключення внутрішніх датчиків температури та вологості.',
  cropStageLabel: 'Фаза розвитку культури',
  cropStage_vegetative: 'Вегетація',
  cropStage_flowering: 'Цвітіння',
  cropStage_fruiting: 'Плодоношення',
  cultivationOverheadIrrigationLabel: 'Застосовується дощування (верхній полив)',
  cultivationDamagedTissuesLabel: 'Наявні пошкоджені тканини (пасинкування, град, вітер, старіюче листя)',

  // Bacterial Spot (Marcuzzo 2009) settings
  bspotSettingsTitle: 'Чорна бактеріальна плямистість (Xanthomonas spp. — Marcuzzo, 2009)',
  bspotSettingsSubtitle:
    'Польово валідована модель накопичення індексу сприятливості SE за середньодобовою T та добовою тривалістю зволоження листя H.',
  bspotThresholdLabel: 'Поріг накопичення SE',
  bspotThresholdPreset_0_05: 'Консервативний',
  bspotThresholdPreset_0_1: 'Проміжний',
  bspotThresholdPreset_0_15: 'Базовий (за замовч.)',
  bspotThresholdPreset_0_25: 'Менш чутливий',
  bspotThresholdHelper:
    '0.15 SE використовується як стартовий експериментальний поріг. Накопичений SE циклу обнуляється лише після підтвердженої захисної обробки, а сезонне накопичення не обнуляється.',
  bspotVegStartLabel: 'Дата початку вегетації (Xanthomonas)',
  bspotLastAppLabel: 'Остання підтверджена обробка (Xanthomonas)',
  bspotLastAppTooltip:
    'Новий цикл накопичення SE починається наступного дня після підтвердженої відповідної захисної обробки. Досягнення порога без обробки не обнуляє SE.',

  // Heuristic Alert Thresholds settings
  heuristicSettingsToggle: 'Пороги попереджень для евристичних індикаторів (48 год)',
  heuristicSettingsDisclaimer:
    'Ці пороги призначені лише для гнучкого налаштування попереджень. Вони НЕ є науково валідованими порогами зараження і не виражають імовірність ураження у відсотках.',
  heuristicResetDefaults: 'Скинути за замовчуванням',
  heuristicSpeckThresholdLabel: 'Бактеріальна крапчастість (год / 48 год)',
  heuristicBotrytisThresholdLabel: 'Сіра гниль Botrytis (вол. год 18–24 °C / 48 год)',
  heuristicLeafMoldThresholdLabel: 'Кладоспоріоз Passalora (RH ≥ 85%, 20–25 °C / 48 год)',
  heuristicPowderyMildewThresholdLabel: 'Борошниста роса Leveillula (сприятл. год / 48 год)',

  // Other Diseases Section & Shared Card Labels
  otherModelsSectionTitle: 'Спеціалізовані моделі та агрометеорологічні індикатори хвороб',
  otherModelsSectionSubtitle:
    'Незалежні розрахунки з чітким розділенням валідованих моделей та евристичних індикаторів.',
  otherModelLevelElevated: 'Підвищена сприятливість',
  otherModelLevelModerate: 'Помірна сприятливість',
  otherModelLevelLow: 'Низька сприятливість',
  otherCardCurrentMetric: 'Поточний показник',
  otherCardForecastChange: 'Прогнозна зміна',
  otherCardReasonsLabel: 'Причини попередження / оцінки',
  otherCardReliabilityLabel: 'Повнота та достовірність метеоданих',
  otherCardSourcesLabel: 'Наукові джерела',
  otherEnvOpenField: 'Відкритий ґрунт',
  otherEnvGreenhouseOutdoor: 'Теплиця (зовнішня погода)',
  otherEnvGreenhouseSensors: 'Теплиця (внутрішні датчики)',
  otherPeakLabel: 'пік прогнозу',
  otherHeuristicThresholdNote:
    'Поріг попередження користувача: {{hours}} год/48 год (не є валідованим порогом зараження)',
  otherContinuousWetLabel: 'Макс. безперерв. зволоження',

  // Bacterial Spot Card
  bspotCardTitle: 'Чорна бактеріальна плямистість — Xanthomonas spp.',
  bspotCardSubtitle: 'Модель Marcuzzo, Fernandes & Becker (2009) — індекс SE',
  bspotStatusReached: 'Поріг SE досягнуто',
  bspotStatusApproaching: 'Наближення до порога SE',
  bspotStatusBelow: 'Нижче порога SE',
  bspotSeasonTotalLabel: 'Сезонне накопичення (без скидання)',
  bspotCrossingDateValue: 'Досягнення порога: {{date}}',
  bspotThresholdNotReached: 'Поріг не досягається у горизонті прогнозу',
  bspotNotProbabilityNote:
    'SE — індекс щоденної сприятливості погоди (не є ймовірністю зараження чи виміряним % розвитку хвороби).',

  // Bacterial Speck Card
  bspeckCardTitle: 'Бактеріальна крапчастість — Pseudomonas syringae pv. tomato',
  bspeckCardSubtitle: 'Евристичні індикатори прохолодної вологої погоди (13–25 °C)',
  bspeckOptimal1824Label: 'Оптимум 18–24 °C (48 год)',
  bspeckRainSplashLabel: 'Години дощу / розбризк. (72 год)',

  // Botrytis Card
  botrytisCardTitle: 'Сіра гниль — Botrytis cinerea',
  botrytisCardSubtitle: 'Евристичні індикатори зволоження (18–24 °C), конденсації та стану рослин',
  botrytisCondensationLabel: 'Конденсація (48 год)',
  botrytisHostStageLabel: 'Фаза культури',

  // Leaf Mold Card
  leafMoldCardTitle: 'Кладоспоріоз / бура плямистість — Passalora fulva',
  leafMoldCardSubtitle: 'Евристичні індикатори високої відносної вологості (RH ≥ 85%)',
  leafMoldRh85TotalLabel: 'Усього RH ≥ 85% (24/48/72 год)',
  leafMoldContinuousRh85Label: 'Макс. безперервний період RH ≥ 85%',

  // Powdery Mildew Card
  pmildewCardTitle: 'Борошниста роса — Leveillula taurica',
  pmildewCardSubtitle: 'Агрометеорологічні індикатори теплої помірно вологої погоди (без вимоги зволоження листя)',
  pmildewMeanTempRhLabel: 'Сер. T / RH (вікно)',
  pmildewContinuousFavLabel: 'Макс. безперерв. сприятл.',

  // Engine Warning Codes
  BSPOT_ANCHOR_MISSING:
    'Дата початку вегетації або останньої підтвердженої обробки не задана — накопичення розпочато з початку вибраного періоду.',
  BSPOT_INCOMPLETE_HISTORY:
    'Наявна історія погоди починається пізніше за дату початку вегетації/обробки — частина накопичення SE може бути неповною.',
  BSPOT_INCOMPLETE_DAYS:
    'У розрахунковому періоді є дні з неповними метеоданими; пропущені дні позначені як incomplete і не замінювалися нулем.',
  BSPOT_EXTRAPOLATED_DAYS:
    'Частина днів виходить за експериментальні межі калібрування моделі (T: 15–30 °C, H: 6–48 год) і позначена як екстраполяція.',
  BSPOT_OUTSIDE_TEMP_RANGE:
    'Зафіксовано дні із середньодобовою T ≤ 8 °C або T ≥ 32 °C — поза межами рівняння Marcuzzo (2009), для яких SE = 0.',
  GREENHOUSE_OUTDOOR_WEATHER_LIMITATION:
    'Вибрано режим «Теплиця», але розрахунок виконано за зовнішніми погодними даними без внутрішніх датчиків T/RH — результати потребують перевірки мікроклімату в теплиці.',
  INCOMPLETE_HOURLY_WEATHER:
    'Частина погодинних записів має пропуски температури, вологості або стану листка; пропущені години не вважаються сприятливими чи сухими.',
  LEAFMOLD_RH85_NOT_ABSOLUTE_BOUNDARY:
    'Поріг RH ≥ 85% є практичним індикатором підвищеної сприятливості, але НЕ є абсолютною біологічною межею інфікування Passalora fulva.',
  PMILDEW_INDICATORS_ONLY_NO_WETNESS_REQUIRED:
    'Борошниста роса (Leveillula taurica) НЕ потребує зволоження листкової поверхні; показники є орієнтовними агрометеорологічними індикаторами, а не валідованою моделлю зараження.',

  // Engine Reason Codes
  BSPOT_REASON_THRESHOLD_REACHED:
    'Накопичене значення SE поточного циклу досягло або перевищило встановлений поріг.',
  BSPOT_REASON_APPROACHING_THRESHOLD:
    'Накопичене значення SE наближається до встановленого порога (≥ 70%).',
  BSPOT_REASON_BELOW_THRESHOLD:
    'Накопичене значення SE залишається нижче встановленого порога.',
  BSPOT_REASON_WET_WARM_FORECAST:
    'У прогнозному вікні очікується додатковий приріст SE через поєднання теплої погоди та зволоження листя.',
  BSPOT_REASON_CYCLE_AFTER_APPLICATION:
    'Поточний цикл SE обчислюється після останньої підтвердженої захисної обробки; сезонна сума зберігається окремо.',
  BSPECK_REASON_COOL_WET_WINDOW:
    'Зафіксовано накопичення вологих годин у сприятливому діапазоні 13–25 °C.',
  BSPECK_REASON_OPTIMAL_18_24:
    'Значна частина вологих годин припадає на оптимальний для бактеріальної крапчастості діапазон 18–24 °C.',
  BSPECK_REASON_RAIN_SPLASH:
    'Опади під час сприятливих температур сприяють механічному розбризкуванню бактерій по листковому апарату.',
  BSPECK_REASON_OVERHEAD_IRRIGATION:
    'Дощування додатково посилює поширення Pseudomonas syringae pv. tomato та подовжує зволоження листя.',
  BSPECK_REASON_LONG_WET_PERIOD:
    'Спостерігаються тривалі безперервні періоди зволоження листя (≥ 6 год).',
  BSPECK_REASON_LOW_FAVORABILITY:
    'За 24/48/72 год зафіксовано незначну кількість прохолодних вологих годин.',
  BOTRYTIS_REASON_WET_18_24:
    'Накопичуються вологі години у сприятливому для Botrytis cinerea діапазоні 18–24 °C.',
  BOTRYTIS_REASON_CONDENSATION:
    'Високий ризик конденсації вологи на тканинах рослин (малий дефіцит точки роси / висока RH).',
  BOTRYTIS_REASON_FLOWERING:
    'Фаза цвітіння підвищує вразливість томатів через колонізацію старіючих пелюсток.',
  BOTRYTIS_REASON_DAMAGED_TISSUES:
    'Наявність механічних пошкоджень (пасинкування, рани, старіючі тканини) створює ворота для Botrytis cinerea.',
  BOTRYTIS_REASON_GREENHOUSE_HUMIDITY:
    'У тепличних умовах підвищена вологість та обмежене провітрювання посилюють ризик сірої гнилі.',
  BOTRYTIS_REASON_LOW_FAVORABILITY:
    'Тривалість зволоження в діапазоні 18–24 °C наразі невисока.',
  LEAFMOLD_REASON_HIGH_RH_20_25:
    'Поєднання високої вологості (RH ≥ 85%) і температури 20–25 °C формує сприятливі умови для Passalora fulva.',
  LEAFMOLD_REASON_PROLONGED_RH85:
    'Зафіксовано тривалі безперервні періоди високої відносної вологості (RH ≥ 85%).',
  LEAFMOLD_REASON_INDOOR_SENSORS_USED:
    'Розрахунок виконано за пріоритетними показами внутрішніх датчиків температури та вологості теплиці.',
  LEAFMOLD_REASON_GREENHOUSE_RISK:
    'У закритому ґрунті кладоспоріоз становить підвищену загрозу за недостатньої вентиляції.',
  LEAFMOLD_REASON_LOW_FAVORABILITY:
    'Тривалість періодів з RH ≥ 85% у діапазоні 20–25 °C залишається невисокою.',
  PMILDEW_REASON_WARM_MODERATE_RH:
    'Тепла погода (15–30 °C) у поєднанні з помірною вологістю (RH 40–85%) сприяє розвитку Leveillula taurica без потреби у крапельній волозі.',
  PMILDEW_REASON_OPTIMAL_20_28:
    'Температура (20–28 °C) та відносна вологість (50–75%) перебувають у найбільш сприятливому діапазоні.',
  PMILDEW_REASON_MATURE_STAGE:
    'У фазах цвітіння та плодоношення нижнє й середнє листя зазвичай більш сприйнятливе до борошнистої роси.',
  PMILDEW_REASON_LOW_FAVORABILITY:
    'Тривалість теплої погоди з помірною вологістю наразі обмежена.',

  // DiseaseModelsPage documentation keys
  modelBspotTitle: 'Чорна бактеріальна плямистість (Xanthomonas spp.) — модель Marcuzzo (2009)',
  modelBspotIntro:
    'Математична модель Marcuzzo, Fernandes & Becker (2009), яка пройшла польову валідацію на томатах, обчислює щоденний індекс сприятливості SE на основі середньодобової температури повітря T та добової тривалості зволоження листя H (з Leaf Wetness Engine).',
  modelBspotInputsLabel: 'Вхідні параметри',
  modelBspotInputsValue: 'T — середньодобова T (°C), H — добовий LWD (год)',
  modelBspotCalibrationLabel: 'Експериментальний діапазон калібрування',
  modelBspotZeroBoundsLabel: 'Граничні температури моделі',
  modelBspotThresholdsLabel: 'Доступні пороги накопичення SE',
  modelBspotDisclaimer:
    'SE накопичується від початку вегетації або після останньої підтвердженої відповідної обробки і НЕ обнуляється автоматично при досягненні порога. SE не є відсотковою ймовірністю інфікування чи виміряним відсотком ураження. Значення поза T ∈ [15, 30] °C або H ∈ [6, 48] год позначаються як екстраполяція.',
  modelBspeckTitle: 'Бактеріальна крапчастість (Pseudomonas syringae pv. tomato)',
  modelBspeckIntro:
    'Окрема евристична модель оцінки сприятливості прохолодної вологої погоди. Для бактеріальної крапчастості НЕ використовується формула Marcuzzo (2009), оскільки патоген має нижчий температурний оптимум і залежить від розбризкування краплями дощу або дощування.',
  modelBspeckDriversLabel: 'Ключові фактори',
  modelBspeckDriversValue: 'LWD, безперервні вологі періоди, опади, дощування',
  modelRollingWindowsLabel: 'Ковзні вікна накопичення',
  modelBotrytisIntro:
    'Евристична система індикаторів сприятливості для Botrytis cinerea. Враховує вологі години при 18–24 °C, тривалість безперервного зволоження, умови конденсації, фазу цвітіння, наявність пошкоджених тканин та тип вирощування (відкритий ґрунт / теплиця).',
  modelBotrytisDriversLabel: 'Ключові фактори',
  modelBotrytisDriversValue: 'LWD, RH, конденсація, цвітіння, пошкодження тканин, теплиця',
  modelLeafMoldTitle: 'Кладоспоріоз / бура плямистість листя (Passalora fulva)',
  modelLeafMoldIntro:
    'Евристичний індикатор для умов високої відносної вологості (RH ≥ 85%), особливо актуальний у теплицях. Поріг 85% RH не трактується як абсолютна біологічна межа інфікування.',
  modelLeafMoldRhLabel: 'Основні показники',
  modelLeafMoldSensorsLabel: 'Пріоритет даних у теплиці',
  modelLeafMoldSensorsValue: 'Внутрішні датчики T/RH (якщо доступні), інакше зовнішні дані з попередженням',
  modelPmildewTitle: 'Борошниста роса (Leveillula taurica)',
  modelPmildewIntro:
    'Агрометеорологічні індикатори сприятливості для Leveillula taurica. Модель НЕ вимагає зволоження листкової поверхні (краплинної вологи) і базується на теплій погоді, помірній відносній вологості, тривалості сприятливих умов та фазі розвитку рослин.',
  modelPmildewRhLabel: 'Відносна вологість повітря',
  modelPmildewWetnessLabel: 'Вимога до зволоження листя',
  modelPmildewWetnessValue: 'Не потрібне (може розвиватися за сухого листка)',
};

export type OtherDiseasesTranslationKey = keyof typeof uk;

const en: Record<OtherDiseasesTranslationKey, string> = {
  diseaseBacterialSpeck: 'Bacterial Speck (Pseudomonas syringae pv. tomato)',
  diseaseLeafMold: 'Leaf Mold (Passalora fulva)',
  diseasePowderyMildew: 'Powdery Mildew (Leveillula taurica)',

  scientificTierValidated: 'Validated model',
  scientificTierAdapted: 'Adapted model',
  scientificTierHeuristic: 'Heuristic indicator',
  modelTiersLegendTitle: 'Scientific Validity Classification of Models',
  modelTierValidatedDesc:
    'Mathematical models with published field validation on tomato (TOMCAST, Xanthomonas spp. — Marcuzzo 2009).',
  modelTierAdaptedDesc:
    'Scientific models developed on potato and adapted for tomato (BLITECAST); require local field verification.',
  modelTierHeuristicDesc:
    'Agrometeorological favorability indicators. Configurable alert thresholds are NOT scientifically validated infection thresholds or disease probability percentages.',

  cultivationSettingsTitle: 'Cultivation Environment & Crop Context',
  cultivationSettingsSubtitle:
    'Guides risk interpretation for Gray Mold, Leaf Mold, Bacterial Speck, and Powdery Mildew.',
  cultivationTypeLabel: 'Cultivation System',
  cultivationOpenField: 'Open Field',
  cultivationGreenhouse: 'Greenhouse / Protected',
  cultivationGreenhouseWarning:
    'Warning: Outdoor weather data (Open-Meteo) is currently used and does not reflect actual indoor greenhouse microclimate. The architecture supports future indoor temperature and humidity sensors.',
  cropStageLabel: 'Crop Growth Stage',
  cropStage_vegetative: 'Vegetative',
  cropStage_flowering: 'Flowering',
  cropStage_fruiting: 'Fruiting',
  cultivationOverheadIrrigationLabel: 'Overhead / sprinkler irrigation is used',
  cultivationDamagedTissuesLabel: 'Damaged tissues present (pruning wounds, hail, wind, senescing foliage)',

  bspotSettingsTitle: 'Bacterial Spot (Xanthomonas spp. — Marcuzzo, 2009)',
  bspotSettingsSubtitle:
    'Field-validated SE accumulation model using mean daily air temperature T and daily leaf wetness duration H.',
  bspotThresholdLabel: 'SE Accumulation Threshold',
  bspotThresholdPreset_0_05: 'Conservative',
  bspotThresholdPreset_0_1: 'Intermediate',
  bspotThresholdPreset_0_15: 'Baseline (default)',
  bspotThresholdPreset_0_25: 'Less sensitive',
  bspotThresholdHelper:
    '0.15 SE is used as the default experimental starting threshold. Cycle SE resets ONLY after a confirmed protective application; season-total SE never resets.',
  bspotVegStartLabel: 'Vegetation Start Date (Xanthomonas)',
  bspotLastAppLabel: 'Last Confirmed Application (Xanthomonas)',
  bspotLastAppTooltip:
    'A new SE accumulation cycle starts the day after a confirmed appropriate protective application. Merely reaching the threshold does not reset SE.',

  heuristicSettingsToggle: 'Alert Thresholds for Heuristic Indicators (48h)',
  heuristicSettingsDisclaimer:
    'These thresholds only configure user alerts. They are NOT scientifically validated infection thresholds and do not represent % infection probability.',
  heuristicResetDefaults: 'Reset to Defaults',
  heuristicSpeckThresholdLabel: 'Bacterial Speck (favorable hrs / 48h)',
  heuristicBotrytisThresholdLabel: 'Botrytis Gray Mold (wet hrs 18–24 °C / 48h)',
  heuristicLeafMoldThresholdLabel: 'Passalora Leaf Mold (RH ≥ 85%, 20–25 °C / 48h)',
  heuristicPowderyMildewThresholdLabel: 'Leveillula Powdery Mildew (favorable hrs / 48h)',

  otherModelsSectionTitle: 'Specialized Disease Models & Agrometeorological Indicators',
  otherModelsSectionSubtitle:
    'Independent calculations clearly separating field-validated models from heuristic indicators.',
  otherModelLevelElevated: 'Elevated favorability',
  otherModelLevelModerate: 'Moderate favorability',
  otherModelLevelLow: 'Low favorability',
  otherCardCurrentMetric: 'Current Metric',
  otherCardForecastChange: 'Forecast Change',
  otherCardReasonsLabel: 'Reasons for Advisory / Status',
  otherCardReliabilityLabel: 'Meteorological Data Reliability',
  otherCardSourcesLabel: 'Scientific Sources',
  otherEnvOpenField: 'Open Field',
  otherEnvGreenhouseOutdoor: 'Greenhouse (outdoor weather)',
  otherEnvGreenhouseSensors: 'Greenhouse (indoor sensors)',
  otherPeakLabel: 'forecast peak',
  otherHeuristicThresholdNote:
    'User alert threshold: {{hours}} h/48h (not a validated infection threshold)',
  otherContinuousWetLabel: 'Max continuous wetness',

  bspotCardTitle: 'Bacterial Spot — Xanthomonas spp.',
  bspotCardSubtitle: 'Marcuzzo, Fernandes & Becker (2009) — SE index',
  bspotStatusReached: 'SE Threshold Reached',
  bspotStatusApproaching: 'Approaching SE Threshold',
  bspotStatusBelow: 'Below SE Threshold',
  bspotSeasonTotalLabel: 'Season cumulative (no reset)',
  bspotCrossingDateValue: 'Threshold crossing: {{date}}',
  bspotThresholdNotReached: 'Threshold not reached within forecast horizon',
  bspotNotProbabilityNote:
    'SE is a daily weather favorability index (NOT infection probability or measured % disease severity).',

  bspeckCardTitle: 'Bacterial Speck — Pseudomonas syringae pv. tomato',
  bspeckCardSubtitle: 'Heuristic indicators for cool wet weather (13–25 °C)',
  bspeckOptimal1824Label: 'Optimal 18–24 °C (48h)',
  bspeckRainSplashLabel: 'Rain / splash hours (72h)',

  botrytisCardTitle: 'Gray Mold — Botrytis cinerea',
  botrytisCardSubtitle: 'Heuristic wetness (18–24 °C), condensation, and host-stage indicators',
  botrytisCondensationLabel: 'Condensation (48h)',
  botrytisHostStageLabel: 'Crop stage',

  leafMoldCardTitle: 'Leaf Mold — Passalora fulva',
  leafMoldCardSubtitle: 'Heuristic high relative humidity indicators (RH ≥ 85%)',
  leafMoldRh85TotalLabel: 'Total RH ≥ 85% (24/48/72h)',
  leafMoldContinuousRh85Label: 'Max continuous RH ≥ 85% period',

  pmildewCardTitle: 'Powdery Mildew — Leveillula taurica',
  pmildewCardSubtitle: 'Agrometeorological indicators for warm, moderate-RH conditions (no leaf wetness required)',
  pmildewMeanTempRhLabel: 'Mean T / RH (window)',
  pmildewContinuousFavLabel: 'Max continuous favorable',

  BSPOT_ANCHOR_MISSING:
    'Vegetation start date or last confirmed application is not set — accumulation starts from the beginning of the selected period.',
  BSPOT_INCOMPLETE_HISTORY:
    'Available weather history starts after the vegetation/application anchor — early SE accumulation may be incomplete.',
  BSPOT_INCOMPLETE_DAYS:
    'Some days had incomplete weather records; missing days are marked incomplete and were NOT replaced with zero.',
  BSPOT_EXTRAPOLATED_DAYS:
    'Some days fall outside the model’s experimental calibration bounds (T: 15–30 °C, H: 6–48 h) and are flagged as extrapolated.',
  BSPOT_OUTSIDE_TEMP_RANGE:
    'Days with mean daily T ≤ 8 °C or T ≥ 32 °C fall outside the Marcuzzo (2009) equation domain and yield SE = 0.',
  GREENHOUSE_OUTDOOR_WEATHER_LIMITATION:
    'Greenhouse mode is selected, but outdoor weather data is used without indoor T/RH sensors — verify actual greenhouse microclimate.',
  INCOMPLETE_HOURLY_WEATHER:
    'Some hourly records are missing temperature, humidity, or leaf-wetness data; missing hours are not treated as favorable or dry.',
  LEAFMOLD_RH85_NOT_ABSOLUTE_BOUNDARY:
    'RH ≥ 85% is a practical favorability indicator, NOT an absolute biological infection boundary for Passalora fulva.',
  PMILDEW_INDICATORS_ONLY_NO_WETNESS_REQUIRED:
    'Powdery Mildew (Leveillula taurica) does NOT require leaf wetness; metrics are agrometeorological indicators, not a validated infection model.',

  BSPOT_REASON_THRESHOLD_REACHED:
    'Accumulated cycle SE has reached or exceeded the configured threshold.',
  BSPOT_REASON_APPROACHING_THRESHOLD:
    'Accumulated cycle SE is approaching the configured threshold (≥ 70%).',
  BSPOT_REASON_BELOW_THRESHOLD:
    'Accumulated cycle SE remains below the configured threshold.',
  BSPOT_REASON_WET_WARM_FORECAST:
    'Forecast period adds meaningful SE due to warm temperatures combined with leaf wetness.',
  BSPOT_REASON_CYCLE_AFTER_APPLICATION:
    'Current SE cycle is accumulated after the last confirmed protective application; season total is tracked separately.',
  BSPECK_REASON_COOL_WET_WINDOW:
    'Favorable cool wet hours (13–25 °C) are accumulating across rolling 24/48/72h windows.',
  BSPECK_REASON_OPTIMAL_18_24:
    'A notable share of wet hours falls in the optimal 18–24 °C range for Bacterial Speck.',
  BSPECK_REASON_RAIN_SPLASH:
    'Rainfall during favorable temperatures promotes splash dispersal of bacteria.',
  BSPECK_REASON_OVERHEAD_IRRIGATION:
    'Overhead irrigation increases splash dispersal and prolongs leaf wetness for Pseudomonas syringae pv. tomato.',
  BSPECK_REASON_LONG_WET_PERIOD:
    'Extended continuous leaf wetness periods (≥ 6 h) were detected.',
  BSPECK_REASON_LOW_FAVORABILITY:
    'Limited cool wet hours detected over the 24/48/72h rolling windows.',
  BOTRYTIS_REASON_WET_18_24:
    'Wet hours in the 18–24 °C range favorable for Botrytis cinerea are accumulating.',
  BOTRYTIS_REASON_CONDENSATION:
    'Elevated condensation potential on plant surfaces (low dew-point depression / high RH).',
  BOTRYTIS_REASON_FLOWERING:
    'Flowering stage increases susceptibility through senescing blossom colonization.',
  BOTRYTIS_REASON_DAMAGED_TISSUES:
    'Damaged plant tissues (pruning wounds, wind/hail injury, senescing foliage) provide entry points for Botrytis cinerea.',
  BOTRYTIS_REASON_GREENHOUSE_HUMIDITY:
    'Protected greenhouse environments with elevated humidity heighten Gray Mold pressure.',
  BOTRYTIS_REASON_LOW_FAVORABILITY:
    'Limited wet hours within 18–24 °C across recent 24/48h windows.',
  LEAFMOLD_REASON_HIGH_RH_20_25:
    'High relative humidity (RH ≥ 85%) combined with 20–25 °C favors Passalora fulva.',
  LEAFMOLD_REASON_PROLONGED_RH85:
    'Prolonged continuous high-humidity periods (RH ≥ 85%) were recorded.',
  LEAFMOLD_REASON_INDOOR_SENSORS_USED:
    'Calculation uses priority indoor greenhouse T/RH sensor readings.',
  LEAFMOLD_REASON_GREENHOUSE_RISK:
    'Protected greenhouse crops face heightened Leaf Mold risk when ventilation is limited.',
  LEAFMOLD_REASON_LOW_FAVORABILITY:
    'Limited duration of RH ≥ 85% within 20–25 °C.',
  PMILDEW_REASON_WARM_MODERATE_RH:
    'Warm air (15–30 °C) and moderate humidity (40–85% RH) favor Leveillula taurica without requiring free leaf wetness.',
  PMILDEW_REASON_OPTIMAL_20_28:
    'Temperatures (20–28 °C) and RH (50–75%) fall within the optimal favorability zone.',
  PMILDEW_REASON_MATURE_STAGE:
    'Flowering and fruiting canopies are typically more susceptible to powdery mildew development.',
  PMILDEW_REASON_LOW_FAVORABILITY:
    'Limited duration of warm, moderate-humidity conditions.',

  modelBspotTitle: 'Bacterial Spot (Xanthomonas spp.) — Marcuzzo (2009) Model',
  modelBspotIntro:
    'Field-validated mathematical model by Marcuzzo, Fernandes & Becker (2009) computing daily weather favorability index SE from mean daily air temperature T and daily leaf wetness duration H (from Leaf Wetness Engine).',
  modelBspotInputsLabel: 'Input Variables',
  modelBspotInputsValue: 'T — mean daily air temp (°C), H — daily LWD (hours)',
  modelBspotCalibrationLabel: 'Experimental Calibration Bounds',
  modelBspotZeroBoundsLabel: 'Zero-Output Temperature Bounds',
  modelBspotThresholdsLabel: 'Selectable SE Thresholds',
  modelBspotDisclaimer:
    'SE accumulates from vegetation start or the day after the last confirmed protective application and NEVER auto-resets merely upon reaching threshold. SE is not infection probability or measured % severity. Days outside T ∈ [15, 30] °C or H ∈ [6, 48] h are flagged as extrapolated.',
  modelBspeckTitle: 'Bacterial Speck (Pseudomonas syringae pv. tomato)',
  modelBspeckIntro:
    'Standalone heuristic favorability indicator for cool wet conditions. It NEVER uses the Marcuzzo (2009) formula, as Bacterial Speck has a cooler optimum and depends on splash dispersal from rain or overhead irrigation.',
  modelBspeckDriversLabel: 'Key Drivers',
  modelBspeckDriversValue: 'LWD, continuous wet periods, rain splash, overhead irrigation',
  modelRollingWindowsLabel: 'Rolling Accumulation Windows',
  modelBotrytisIntro:
    'Heuristic favorability indicators for Botrytis cinerea tracking wet hours at 18–24 °C, continuous wetness duration, condensation potential, flowering stage, damaged tissues, and open-field vs greenhouse environment.',
  modelBotrytisDriversLabel: 'Key Drivers',
  modelBotrytisDriversValue: 'LWD, RH, condensation, flowering, damaged tissues, greenhouse',
  modelLeafMoldTitle: 'Leaf Mold (Passalora fulva)',
  modelLeafMoldIntro:
    'Heuristic high-humidity indicator (RH ≥ 85%) especially relevant in greenhouse production. The 85% RH threshold is explicitly NOT treated as an absolute biological infection boundary.',
  modelLeafMoldRhLabel: 'Primary Indicators',
  modelLeafMoldSensorsLabel: 'Greenhouse Sensor Priority',
  modelLeafMoldSensorsValue: 'Indoor T/RH sensors prioritized when available; outdoor fallback flagged',
  modelPmildewTitle: 'Powdery Mildew (Leveillula taurica)',
  modelPmildewIntro:
    'Agrometeorological favorability indicators for Leveillula taurica. This model does NOT require leaf wetness and evaluates warm temperatures, moderate RH, duration of favorable conditions, and crop growth stage.',
  modelPmildewRhLabel: 'Relative Humidity',
  modelPmildewWetnessLabel: 'Leaf Wetness Requirement',
  modelPmildewWetnessValue: 'Not required (develops on dry foliage)',
};

export const otherDiseasesTranslations: Record<
  SupportedLang,
  Record<OtherDiseasesTranslationKey, string>
> = {
  uk,
  en,
  az: {
    ...en,
    diseaseBacterialSpeck: 'Bakterial ləkəlik (Pseudomonas syringae pv. tomato)',
    diseaseLeafMold: 'Kladosporioz / yarpaq kiflənməsi (Passalora fulva)',
    diseasePowderyMildew: 'Unlu şeh (Leveillula taurica)',
    scientificTierValidated: 'Təsdiqlənmiş model',
    scientificTierAdapted: 'Uyğunlaşdırılmış model',
    scientificTierHeuristic: 'Evristik göstərici',
    cultivationOpenField: 'Açıq sahə',
    cultivationGreenhouse: 'İstixana',
  },
  es: {
    ...en,
    diseaseBacterialSpeck: 'Peca bacteriana (Pseudomonas syringae pv. tomato)',
    diseaseLeafMold: 'Moho foliar / Cladosporiosis (Passalora fulva)',
    diseasePowderyMildew: 'Oídio (Leveillula taurica)',
    scientificTierValidated: 'Modelo validado',
    scientificTierAdapted: 'Modelo adaptado',
    scientificTierHeuristic: 'Indicador heurístico',
    cultivationOpenField: 'Campo abierto',
    cultivationGreenhouse: 'Invernadero',
  },
  pt: {
    ...en,
    diseaseBacterialSpeck: 'Pinta-bacteriana (Pseudomonas syringae pv. tomato)',
    diseaseLeafMold: 'Mancha-de-cladospório (Passalora fulva)',
    diseasePowderyMildew: 'Oídio (Leveillula taurica)',
    scientificTierValidated: 'Modelo validado',
    scientificTierAdapted: 'Modelo adaptado',
    scientificTierHeuristic: 'Indicador heurístico',
    cultivationOpenField: 'Campo aberto',
    cultivationGreenhouse: 'Estufa',
  },
  fr: {
    ...en,
    diseaseBacterialSpeck: 'Moucheture bactérienne (Pseudomonas syringae pv. tomato)',
    diseaseLeafMold: 'Cladosporiose (Passalora fulva)',
    diseasePowderyMildew: 'Oïdium (Leveillula taurica)',
    scientificTierValidated: 'Modèle validé',
    scientificTierAdapted: 'Modèle adapté',
    scientificTierHeuristic: 'Indicateur heuristique',
    cultivationOpenField: 'Plein champ',
    cultivationGreenhouse: 'Serre / abri',
  },
  kk: {
    ...en,
    diseaseBacterialSpeck: 'Бактериялық дақтылық (Pseudomonas syringae pv. tomato)',
    diseaseLeafMold: 'Кладоспориоз (Passalora fulva)',
    diseasePowderyMildew: 'Ақ ұнтақ (Leveillula taurica)',
    scientificTierValidated: 'Валидацияланған модель',
    scientificTierAdapted: 'Бейімделген модель',
    scientificTierHeuristic: 'Эвристикалық индикатор',
    cultivationOpenField: 'Ашық топырақ',
    cultivationGreenhouse: 'Жылыжай',
  },
  sw: {
    ...en,
    diseaseBacterialSpeck: 'Madoa ya bakteria (Pseudomonas syringae pv. tomato)',
    diseaseLeafMold: 'Ukungu wa majani (Passalora fulva)',
    diseasePowderyMildew: 'Ubwega / ukungu mweupe (Leveillula taurica)',
    scientificTierValidated: 'Mfano uliothibitishwa',
    scientificTierAdapted: 'Mfano uliorekebishwa',
    scientificTierHeuristic: 'Kiashiria cha makadirio',
    cultivationOpenField: 'Shamba wazi',
    cultivationGreenhouse: 'Kitalu nyumba (Greenhouse)',
  },
};
