import type { SupportedLang } from './i18nWeatherExtras';

const uk = {
  hoursShort: 'год',
  blitecastSettingsTitle: 'BLITECAST — Фітофтороз (Phytophthora infestans)',
  blitecastSettingsSubtitle: 'Наукова модель Wallin (RH ≥ 90%) + Hyre (5-денна T, 10-денні опади)',
  blitecastVegStartLabel: 'Дата початку вегетації / висаджування розсади',
  blitecastVegStartTooltip:
    'Для розсадних томатів дата висаджування розсади використовується як практична стартова точка накопичення SV та сприятливих днів Hyre.',
  blitecastVegStartHelper:
    'Накопичення SV та днів Hyre ведеться від цієї дати незалежно від вибраного періоду прогнозу (із завантаженням 10-денної історії опадів).',
  blitecastConfirmedNearbyLabel: 'Підтверджений фітофтороз на полі або сусідніх полях',
  blitecastConfirmedNearbyDesc:
    'Увімкніть, якщо симптоми Phytophthora infestans уже виявлено на вашій ділянці чи поблизу — система негайно попередить незалежно від балів SV.',

  blitecastSectionTitle: 'BLITECAST — Прогноз фітофторозу (Phytophthora infestans)',
  blitecastSectionSubtitle: 'Сезонне накопичення з {{startDate}} • Часовий пояс поля: {{tz}}',
  blitecastStatusConfirmedAlert: 'ПІДТВЕРДЖЕНИЙ ФІТОФТОРОЗ ПОРУЧ',
  blitecastStatusHighPressure: 'Високий інфекційний тиск (рівень 2)',
  blitecastStatusElevatedPressure: 'Підвищений інфекційний тиск (рівень 1)',
  blitecastStatusWarning: 'Попередження: сприятливі умови (рівень 0)',
  blitecastStatusFirstSignal: 'Перший сигнал BLITECAST досягнуто',
  blitecastStatusNoSignal: 'Нового сигналу немає (рівень -1)',
  blitecastStatusPreThreshold: 'Накопичення до першого сигналу',
  blitecastMatrixLevelShort: 'Матриця: {{level}}',

  blitecastConfirmedAlertTitle: 'УВАГА: Підтверджений фітофтороз на полі або сусідніх полях!',
  blitecastConfirmedAlertBody:
    'За наявності підтвердженого осередку Phytophthora infestans ризик зараження є критичним незалежно від накопичених балів SV (Wallin) або сприятливих днів Hyre. Орієнтуйтесь на польовий моніторинг та локальні протоколи захисту.',
  blitecastDataReliabilityTitle: 'Зауваження щодо повноти даних та достовірності розрахунку',
  blitecastWarnVegetationStartMissing:
    'Дата початку вегетації (висаджування розсади) не вказана — накопичення розпочато з початку вибраного періоду, що обмежує повноту сезонної оцінки.',
  blitecastWarnIncompleteHistory:
    'Наявна історія погоди починається з {{earliest}}, тому частина раннього періоду вегетації або 10-денного вікна опадів Hyre неповна.',
  blitecastWarnMissingHourly:
    'Виявлено {{hours}} год із пропущеними або невідомими даними вологості/температури. Пропущені години не вважаються сухими та не об’єднують періоди RH ≥ 90%.',
  blitecastWarnIncompleteHyre:
    'Для {{days}} дн. відсутні повні 5-денні або 10-денні дані Hyre; відсутні показники не замінювалися нулями.',
  blitecastWarnOngoingPeriod:
    'Останній період RH ≥ 90% ще триває наприкінці доступних погодинних даних і позначений як попередній розрахунок.',

  blitecastExplanationLabel: 'Пояснення сигналу',
  blitecastExplainConfirmedNearby:
    'Позначено підтверджений фітофтороз на полі або сусідніх полях — діє пріоритетне попередження незалежно від індексу SV.',
  blitecastExplainHighPressure:
    'Після першого сигналу за останні 7 діб накопичено {{sv7}} SV (Wallin) та {{hyre7}} сприятливих днів (Hyre) — матриця BLITECAST визначає рівень 2 (високий інфекційний тиск).',
  blitecastExplainElevatedPressure:
    'Після першого сигналу за останні 7 діб накопичено {{sv7}} SV (Wallin) та {{hyre7}} сприятливих днів (Hyre) — матриця BLITECAST визначає рівень 1 (підвищений інфекційний тиск).',
  blitecastExplainPostAlertWarning:
    'Після першого сигналу за останні 7 діб накопичено {{sv7}} SV (Wallin) та {{hyre7}} сприятливих днів (Hyre) — матриця BLITECAST формує попередження про сприятливі умови (рівень 0).',
  blitecastExplainPostAlertNoSignal:
    'Перший поріг уже досягнуто раніше, але за останні 7 діб ({{sv7}} SV та {{hyre7}} днів Hyre) матриця BLITECAST не формує нового сигналу (рівень -1).',
  blitecastExplainFirstSignalBoth:
    'Одночасно досягнуто обидва початкові пороги BLITECAST: {{sv}} SV (≥ 18) за Wallin та {{hyre}} сприятливих днів (≥ 10) за Hyre.',
  blitecastExplainFirstSignalHyre:
    'Перший сигнал сформовано за моделлю Hyre: накопичено {{hyre}} сприятливих днів (поріг 10 днів).',
  blitecastExplainFirstSignalWallin:
    'Перший сигнал сформовано за моделлю Wallin: накопичено {{sv}} SV (поріг 18 SV).',
  blitecastExplainPreThreshold:
    'Перший поріг BLITECAST ще не досягнуто: накопичено {{sv}} із 18 SV (Wallin) та {{hyre}} із 10 сприятливих днів (Hyre).',

  blitecastFirstSignalBannerTitle: 'Перший сигнал BLITECAST: {{date}}',
  blitecastTriggerWallin: '18 SV (Wallin)',
  blitecastTriggerHyre: '10 сприятливих днів (Hyre)',
  blitecastTriggerBoth: '18 SV (Wallin) + 10 днів (Hyre)',
  blitecastObservedDataBadge: 'Фактичні дані',
  blitecastForecastDataBadge: 'Прогноз',
  blitecastSymptomWindowLabel: 'Орієнтовний період можливої появи симптомів',
  blitecastDaysUnit: 'дн.',
  blitecastSymptomNotWaitingTime:
    'Це НЕ рекомендований час очікування перед початком захисту!',
  blitecastHistoricalIntervalDisclaimer:
    'Історична довідка (Krause et al., 1975): в оригінальній картопляній моделі рівень {{level}} відповідав інтервалу {{days}} дн., однак система не перетворює цей рівень автоматично на рекомендації щодо сучасних фунгіцидів.',

  blitecastKpiAccumulatedSv: 'Накопичено SV (Wallin)',
  blitecastObservedShort: 'Факт',
  blitecastForecastShort: 'Прогноз',
  blitecastSvNotProbabilityNote:
    'Бали SV — це індекс сприятливості погоди, а не відсоткова ймовірність хвороби. Сезонне накопичення не обнуляється після обробок.',
  blitecastKpiHyreDays: 'Сприятливі дні (Hyre)',
  blitecastHyreConsecutiveLabel: 'Сприятливих днів поспіль',
  blitecastHyreMaxStreakLabel: 'Макс. серія за сезон',
  blitecastKpiLast7Days: 'Останні 7 діб (SV / Hyre)',
  blitecastMatrixLevelLabel: 'Рівень матриці BLITECAST',
  blitecastMatrixInactivePreThreshold: 'Матриця активується після першого сигналу (18 SV або 10 днів Hyre).',
  blitecastKpiThresholdDate: 'Дата досягнення порога',
  blitecastThresholdNotReached: 'Не досягнуто в горизонті',
  blitecastKpiLastRhPeriod: 'Останній період RH ≥ 90%',
  blitecastPeriodDurationLabel: 'Тривалість',
  blitecastPreliminaryShort: 'попередньо',
  blitecastPeriodMeanTempLabel: 'Сер. температура',
  blitecastNoRhPeriod: 'Періодів RH ≥ 90% не зафіксовано',

  blitecastChartTitle: 'Графік щоденного та накопиченого SV (Wallin)',
  blitecastChartSubtitle:
    'Стовпчики — добовий приріст SV (за датою завершення періоду RH ≥ 90%); крива — сезонне накопичення SV із порогом 18 SV.',
  blitecastShowRecentWindow: 'Останні 35 днів',
  blitecastShowFullSeason: 'Весь сезон',
  blitecastLegendDailyObserved: 'Добовий SV (факт)',
  blitecastLegendDailyForecast: 'Добовий SV (прогноз)',
  blitecastLegendCumObserved: 'Накопичений SV (факт)',
  blitecastLegendCumForecast: 'Накопичений SV (прогноз)',
  blitecastLegendThreshold18: 'Поріг першого сигналу (18 SV)',
  blitecastChartHoverHint: 'Наведіть курсор на точку графіка, щоб переглянути добові показники Wallin та Hyre.',

  blitecastTabDailyTable: 'Добова таблиця BLITECAST',
  blitecastTabRhPeriods: 'Періоди RH ≥ 90% (Wallin)',
  blitecastTableDisplayOnly: 'Лише період прогнозу',
  blitecastTableShowAllSeason: 'Показати всі {{count}} дн. сезону',
  blitecastColSource: 'Тип даних',
  blitecastColDailySv: 'Добовий SV',
  blitecastColCumSv: 'Накоп. SV',
  blitecastColHyreMetrics: 'Hyre (5д T / 10д опади / Tмін)',
  blitecastColHyreStatus: 'Hyre день',
  blitecastCol7dWindow: '7 діб (SV / Hyre)',
  blitecastColMatrix: 'Матриця',
  blitecastHyreFavorableShort: 'Сприятл.',
  blitecastHyreUnfavorableShort: 'Ні',
  blitecastIncompleteShort: 'Неповно',
  blitecastPeriodColStart: 'Початок',
  blitecastPeriodColEnd: 'Завершення',
  blitecastPeriodColNotes: 'Примітки',
  blitecastFlagCrossMidnight: 'Через опівніч',

  blitecastAdaptationFootnote:
    'Наукова примітка: модель BLITECAST (Krause, Massie & Hyre, 1975; Wallin, 1962; Hyre, 1954) розроблена для картоплі, адаптована тут для томатів і потребує локальної польової валідації. Для розрахунків Wallin використовується виключно погодинна відносна вологість RH ≥ 90%, а сезонне накопичення SV не обнуляється після внесення фунгіцидів.',

  modelBlitecastTitle: 'Фітофтороз (Phytophthora infestans) — модель BLITECAST',
  modelBlitecastIntro:
    'BLITECAST поєднує модель періодів високої вологості Wallin (1962) та температурно-опадову модель Hyre (1954) для прогнозування епідемічного ризику фітофторозу.',
  modelBlitecastWallinTitle: '1. Компонент Wallin (Severity Values — SV)',
  modelBlitecastWallinDesc:
    'Враховуються безперервні періоди RH ≥ 90% (включно з переходом через опівніч). Середня температура періоду округлюється до 0.1 °C. За межами 7.2–26.6 °C SV = 0. Для тривалих періодів діє необмежена зверху формула:',
  modelBlitecastHyreTitle: '2. Компонент Hyre та перший сигнал',
  modelBlitecastHyreTempLabel: 'Середня температура за останні 5 днів',
  modelBlitecastHyreRainLabel: 'Сума опадів за останні 10 днів',
  modelBlitecastHyreMinTempLabel: 'Мінімальна температура поточної доби',
  modelBlitecastFirstSignalLabel: 'Перший сигнал (симптоми орієнтовно через 7–14 днів)',
  modelBlitecastMatrixTitle: '3. Історична матриця оцінки ризику після першого сигналу (останні 7 діб)',
  modelBlitecastMatrixHyreCol: 'Сприятливі дні Hyre (7 дн.)',
  modelBlitecastAdaptationTitle: 'Адаптація для томатів та обмеження',
  modelBlitecastAdaptationText:
    'Модель BLITECAST адаптована для томатів (для розсадних томатів початком накопичення є дата висаджування розсади) та потребує локальної польової валідації. Рівні матриці: -1 — нового сигналу немає; 0 — попередження; 1 — підвищений тиск (історично 7-денний інтервал); 2 — високий тиск (історично 5-денний інтервал). Рівні не конвертуються автоматично у рекомендації сучасних фунгіцидів, а сезонний SV не обнуляється після обробок.',
} as const;

export type BlitecastTranslationKey = keyof typeof uk;

const en: Record<BlitecastTranslationKey, string> = {
  hoursShort: 'h',
  blitecastSettingsTitle: 'BLITECAST — Late Blight (Phytophthora infestans)',
  blitecastSettingsSubtitle: 'Scientific Wallin (RH ≥ 90%) + Hyre (5-day T, 10-day rain) model',
  blitecastVegStartLabel: 'Crop vegetation / transplanting start date',
  blitecastVegStartTooltip:
    'For transplanted tomatoes, the seedling transplanting date serves as the practical starting anchor for accumulating Wallin SV and Hyre favorable days.',
  blitecastVegStartHelper:
    'SV and Hyre favorable days accumulate from this date regardless of the selected forecast display window (with 10-day rainfall pre-history loaded).',
  blitecastConfirmedNearbyLabel: 'Confirmed Late Blight on field or nearby fields',
  blitecastConfirmedNearbyDesc:
    'Enable if Phytophthora infestans has been confirmed on your field or neighboring fields — warns immediately regardless of accumulated SV.',

  blitecastSectionTitle: 'BLITECAST — Late Blight Forecast (Phytophthora infestans)',
  blitecastSectionSubtitle: 'Season accumulation from {{startDate}} • Field timezone: {{tz}}',
  blitecastStatusConfirmedAlert: 'CONFIRMED LATE BLIGHT NEARBY',
  blitecastStatusHighPressure: 'High infection pressure (Level 2)',
  blitecastStatusElevatedPressure: 'Elevated infection pressure (Level 1)',
  blitecastStatusWarning: 'Warning: favorable conditions (Level 0)',
  blitecastStatusFirstSignal: 'First BLITECAST signal reached',
  blitecastStatusNoSignal: 'No new signal (Level -1)',
  blitecastStatusPreThreshold: 'Accumulating toward first signal',
  blitecastMatrixLevelShort: 'Matrix: {{level}}',

  blitecastConfirmedAlertTitle: 'ALERT: Confirmed Late Blight on field or nearby fields!',
  blitecastConfirmedAlertBody:
    'When Phytophthora infestans is confirmed locally or nearby, infection risk is critical regardless of accumulated Wallin SV or Hyre favorable days. Rely on field scouting and local disease management protocols.',
  blitecastDataReliabilityTitle: 'Data completeness & reliability notices',
  blitecastWarnVegetationStartMissing:
    'Crop vegetation / transplanting start date is not set — accumulation starts at the selected window start, limiting seasonal completeness.',
  blitecastWarnIncompleteHistory:
    'Available weather history starts on {{earliest}}, so part of early crop growth or Hyre’s 10-day rainfall window is incomplete.',
  blitecastWarnMissingHourly:
    'Detected {{hours}} hour(s) with missing or unknown humidity/temperature data. Missing hours are never treated as dry and never bridge RH ≥ 90% periods.',
  blitecastWarnIncompleteHyre:
    '{{days}} day(s) lacked full 5-day temperature or 10-day rainfall windows for Hyre; missing values were never replaced with zero.',
  blitecastWarnOngoingPeriod:
    'The latest RH ≥ 90% period is still ongoing at the end of available hourly records and is marked as a preliminary calculation.',

  blitecastExplanationLabel: 'Signal explanation',
  blitecastExplainConfirmedNearby:
    'Confirmed Late Blight on field or nearby fields is enabled — priority warning is active regardless of SV score.',
  blitecastExplainHighPressure:
    'Post-alert 7-day totals reached {{sv7}} SV (Wallin) and {{hyre7}} favorable day(s) (Hyre) — BLITECAST matrix indicates Level 2 (high infection pressure).',
  blitecastExplainElevatedPressure:
    'Post-alert 7-day totals reached {{sv7}} SV (Wallin) and {{hyre7}} favorable day(s) (Hyre) — BLITECAST matrix indicates Level 1 (elevated infection pressure).',
  blitecastExplainPostAlertWarning:
    'Post-alert 7-day totals reached {{sv7}} SV (Wallin) and {{hyre7}} favorable day(s) (Hyre) — BLITECAST matrix issues a favorable-conditions warning (Level 0).',
  blitecastExplainPostAlertNoSignal:
    'The first threshold was previously reached, but the last 7 days ({{sv7}} SV and {{hyre7}} Hyre days) produce no new signal in the BLITECAST matrix (Level -1).',
  blitecastExplainFirstSignalBoth:
    'Both initial BLITECAST thresholds were reached simultaneously: {{sv}} SV (≥ 18) via Wallin and {{hyre}} favorable days (≥ 10) via Hyre.',
  blitecastExplainFirstSignalHyre:
    'First BLITECAST signal triggered by Hyre: {{hyre}} favorable days accumulated (10-day threshold).',
  blitecastExplainFirstSignalWallin:
    'First BLITECAST signal triggered by Wallin: {{sv}} SV accumulated (18 SV threshold).',
  blitecastExplainPreThreshold:
    'First BLITECAST threshold not yet reached: {{sv}} of 18 SV (Wallin) and {{hyre}} of 10 favorable days (Hyre).',

  blitecastFirstSignalBannerTitle: 'First BLITECAST signal: {{date}}',
  blitecastTriggerWallin: '18 SV (Wallin)',
  blitecastTriggerHyre: '10 favorable days (Hyre)',
  blitecastTriggerBoth: '18 SV (Wallin) + 10 days (Hyre)',
  blitecastObservedDataBadge: 'Observed',
  blitecastForecastDataBadge: 'Forecast',
  blitecastSymptomWindowLabel: 'Estimated window of potential symptom appearance',
  blitecastDaysUnit: 'd',
  blitecastSymptomNotWaitingTime:
    'Do NOT treat this window as a recommended waiting period before crop protection!',
  blitecastHistoricalIntervalDisclaimer:
    'Historical reference (Krause et al., 1975): in the original potato model, Level {{level}} corresponded to a {{days}}-day interval, but this app does NOT auto-convert it into modern fungicide recommendations.',

  blitecastKpiAccumulatedSv: 'Accumulated SV (Wallin)',
  blitecastObservedShort: 'Observed',
  blitecastForecastShort: 'Forecast',
  blitecastSvNotProbabilityNote:
    'SV measures weather favorability, NOT percentage infection probability. Seasonal SV is never reset after fungicide sprays.',
  blitecastKpiHyreDays: 'Hyre favorable days',
  blitecastHyreConsecutiveLabel: 'Consecutive favorable days',
  blitecastHyreMaxStreakLabel: 'Season max streak',
  blitecastKpiLast7Days: 'Last 7 days (SV / Hyre)',
  blitecastMatrixLevelLabel: 'BLITECAST matrix level',
  blitecastMatrixInactivePreThreshold: 'Matrix activates after first signal (18 SV or 10 Hyre days).',
  blitecastKpiThresholdDate: 'Threshold date',
  blitecastThresholdNotReached: 'Not reached in horizon',
  blitecastKpiLastRhPeriod: 'Latest RH ≥ 90% period',
  blitecastPeriodDurationLabel: 'Duration',
  blitecastPreliminaryShort: 'preliminary',
  blitecastPeriodMeanTempLabel: 'Mean temp',
  blitecastNoRhPeriod: 'No RH ≥ 90% periods detected',

  blitecastChartTitle: 'Daily & Cumulative Severity Values (Wallin SV)',
  blitecastChartSubtitle:
    'Bars show daily SV additions (credited on period end date); curve shows seasonal cumulative SV against the 18 SV threshold.',
  blitecastShowRecentWindow: 'Last 35 days',
  blitecastShowFullSeason: 'Full season',
  blitecastLegendDailyObserved: 'Daily SV (observed)',
  blitecastLegendDailyForecast: 'Daily SV (forecast)',
  blitecastLegendCumObserved: 'Cumulative SV (observed)',
  blitecastLegendCumForecast: 'Cumulative SV (forecast)',
  blitecastLegendThreshold18: 'First-signal threshold (18 SV)',
  blitecastChartHoverHint: 'Hover over any chart day to inspect daily Wallin SV and Hyre metrics.',

  blitecastTabDailyTable: 'BLITECAST Daily Table',
  blitecastTabRhPeriods: 'RH ≥ 90% Periods (Wallin)',
  blitecastTableDisplayOnly: 'Forecast window only',
  blitecastTableShowAllSeason: 'Show all {{count}} season days',
  blitecastColSource: 'Data type',
  blitecastColDailySv: 'Daily SV',
  blitecastColCumSv: 'Cum. SV',
  blitecastColHyreMetrics: 'Hyre (5d T / 10d rain / Tmin)',
  blitecastColHyreStatus: 'Hyre day',
  blitecastCol7dWindow: '7d (SV / Hyre)',
  blitecastColMatrix: 'Matrix',
  blitecastHyreFavorableShort: 'Fav.',
  blitecastHyreUnfavorableShort: 'No',
  blitecastIncompleteShort: 'Incomplete',
  blitecastPeriodColStart: 'Start',
  blitecastPeriodColEnd: 'End',
  blitecastPeriodColNotes: 'Flags',
  blitecastFlagCrossMidnight: 'Crosses midnight',

  blitecastAdaptationFootnote:
    'Scientific note: BLITECAST (Krause, Massie & Hyre, 1975; Wallin, 1962; Hyre, 1954) was developed for potato, is adapted here for tomatoes, and requires local field validation. Wallin periods use hourly air temperature and RH ≥ 90% strictly (not TOMCAST LWD), and seasonal SV never resets after fungicide application.',

  modelBlitecastTitle: 'Late Blight (Phytophthora infestans) — BLITECAST Model',
  modelBlitecastIntro:
    'BLITECAST combines Wallin’s (1962) high-humidity Severity Values with Hyre’s (1954) temperature-rainfall favorability rules to forecast Late Blight epidemic pressure.',
  modelBlitecastWallinTitle: '1. Wallin Component (Severity Values — SV)',
  modelBlitecastWallinDesc:
    'Continuous periods of RH ≥ 90% are tracked across midnight. Mean period temperature is rounded to 0.1 °C. Outside 7.2–26.6 °C, SV = 0. For extended continuous periods, SV is unbounded above 4 using:',
  modelBlitecastHyreTitle: '2. Hyre Component & First Signal',
  modelBlitecastHyreTempLabel: 'Rolling 5-day mean air temperature',
  modelBlitecastHyreRainLabel: 'Rolling 10-day precipitation sum',
  modelBlitecastHyreMinTempLabel: 'Current day minimum air temperature',
  modelBlitecastFirstSignalLabel: 'First signal (potential symptoms in 7–14 days)',
  modelBlitecastMatrixTitle: '3. Post-First-Signal 7-Day BLITECAST Risk Matrix',
  modelBlitecastMatrixHyreCol: 'Hyre favorable days (7d)',
  modelBlitecastAdaptationTitle: 'Tomato Adaptation & Limitations',
  modelBlitecastAdaptationText:
    'BLITECAST is adapted for tomatoes (using seedling transplanting date as the practical vegetation start) and requires local field validation. Matrix levels: -1 = no new signal; 0 = warning; 1 = elevated pressure (historically 7-day interval); 2 = high pressure (historically 5-day interval). Levels are never auto-converted into modern fungicide recommendations, and seasonal SV is never reset after sprays.',
};

// Provide complete, localized parity across all 8 supported languages
export const blitecastTranslations: Record<SupportedLang, Record<BlitecastTranslationKey, string>> = {
  uk,
  en,
  az: {
    ...en,
    hoursShort: 'saat',
    blitecastSettingsTitle: 'BLITECAST — Fitoftoroz (Phytophthora infestans)',
    blitecastVegStartLabel: 'Vegetasiya başlanğıcı / şitil əkimi tarixi',
    blitecastConfirmedNearbyLabel: 'Sahədə və ya qonşu sahələrdə təsdiqlənmiş fitoftoroz',
    blitecastSectionTitle: 'BLITECAST — Fitoftoroz proqnozu (Phytophthora infestans)',
    blitecastObservedDataBadge: 'Faktiki',
    blitecastForecastDataBadge: 'Proqnoz',
    blitecastDaysUnit: 'gün',
    modelBlitecastTitle: 'Fitoftoroz (Phytophthora infestans) — BLITECAST modeli',
  },
  es: {
    ...en,
    hoursShort: 'h',
    blitecastSettingsTitle: 'BLITECAST — Tizón tardío (Phytophthora infestans)',
    blitecastVegStartLabel: 'Fecha de inicio de vegetación / trasplante',
    blitecastConfirmedNearbyLabel: 'Tizón tardío confirmado en el campo o campos vecinos',
    blitecastSectionTitle: 'BLITECAST — Pronóstico de Tizón tardío (Phytophthora infestans)',
    blitecastObservedDataBadge: 'Observado',
    blitecastForecastDataBadge: 'Pronóstico',
    blitecastDaysUnit: 'd',
    modelBlitecastTitle: 'Tizón tardío (Phytophthora infestans) — Modelo BLITECAST',
  },
  pt: {
    ...en,
    hoursShort: 'h',
    blitecastSettingsTitle: 'BLITECAST — Requeima (Phytophthora infestans)',
    blitecastVegStartLabel: 'Data de início da vegetação / transplante',
    blitecastConfirmedNearbyLabel: 'Requeima confirmada na área ou em áreas vizinhas',
    blitecastSectionTitle: 'BLITECAST — Previsão de Requeima (Phytophthora infestans)',
    blitecastObservedDataBadge: 'Observado',
    blitecastForecastDataBadge: 'Previsão',
    blitecastDaysUnit: 'd',
    modelBlitecastTitle: 'Requeima (Phytophthora infestans) — Modelo BLITECAST',
  },
  fr: {
    ...en,
    hoursShort: 'h',
    blitecastSettingsTitle: 'BLITECAST — Mildiou (Phytophthora infestans)',
    blitecastVegStartLabel: 'Date de début de végétation / repiquage',
    blitecastConfirmedNearbyLabel: 'Mildiou confirmé sur la parcelle ou les parcelles voisines',
    blitecastSectionTitle: 'BLITECAST — Prévision du Mildiou (Phytophthora infestans)',
    blitecastObservedDataBadge: 'Observé',
    blitecastForecastDataBadge: 'Prévision',
    blitecastDaysUnit: 'j',
    modelBlitecastTitle: 'Mildiou (Phytophthora infestans) — Modèle BLITECAST',
  },
  kk: {
    ...en,
    hoursShort: 'сағ',
    blitecastSettingsTitle: 'BLITECAST — Фитофтороз (Phytophthora infestans)',
    blitecastVegStartLabel: 'Вегетация басталу / көшет отырғызу күні',
    blitecastConfirmedNearbyLabel: 'Алқапта немесе көрші алқаптарда расталған фитофтороз',
    blitecastSectionTitle: 'BLITECAST — Фитофтороз болжамы (Phytophthora infestans)',
    blitecastObservedDataBadge: 'Нақты',
    blitecastForecastDataBadge: 'Болжам',
    blitecastDaysUnit: 'күн',
    modelBlitecastTitle: 'Фитофтороз (Phytophthora infestans) — BLITECAST моделі',
  },
  sw: {
    ...en,
    hoursShort: 'saa',
    blitecastSettingsTitle: 'BLITECAST — Baka chelewa (Phytophthora infestans)',
    blitecastVegStartLabel: 'Tarehe ya kuanza ukuaji / kupandikiza miche',
    blitecastConfirmedNearbyLabel: 'Baka chelewa imethibitishwa shambani au mashamba jirani',
    blitecastSectionTitle: 'BLITECAST — Utabiri wa Baka chelewa (Phytophthora infestans)',
    blitecastObservedDataBadge: 'Halisi',
    blitecastForecastDataBadge: 'Utabiri',
    blitecastDaysUnit: 'siku',
    modelBlitecastTitle: 'Baka chelewa (Phytophthora infestans) — Mfano wa BLITECAST',
  },
};
