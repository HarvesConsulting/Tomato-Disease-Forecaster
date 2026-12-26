import type { SupportedLang } from './i18nWeatherExtras';

const uk = {
  // Fungicide Journal Panel (InputForm)
  journalPanelTitle: 'Журнал захисних обробок та оцінка залишкової дії фунгіцидів',
  journalPanelSubtitle:
    'Заповнюйте параметри згідно з офіційною етикеткою препарату. Система не підставляє вигадані значення.',
  journalAddButton: 'Додати обробку',
  journalMigratedLegacyNotice:
    'Наявну дату останньої обробки автоматично перенесено до журналу без втрати даних. За потреби відредагуйте запис і внесіть параметри з етикетки препарату.',
  journalHarvestConsultingNote:
    'Параметри препаратів вводяться вручну за етикеткою; архітектура підготовлена для майбутньої інтеграції з базою засобів захисту рослин Harvest Consulting.',
  protectionModeLabel: 'Режим оцінки захисту',
  protectionModeBasic: 'Базовий (календарний)',
  protectionModeExperimental: 'Експериментальний (PI)',
  protectionExperimentalNote:
    'Увага: Protection Index (PI = 100 × Kt × Kr × Kg) є експериментальною моделлю і розраховується лише за наявності всіх необхідних параметрів.',
  protectionCurrentLaiLabel: 'Поточний індекс листкової поверхні LAI (опційно)',
  protectionCurrentLaiHelper:
    'Використовується для оцінки розбавлення контактного препарату приростом листя (Kg). Без LAI система виводить якісне попередження.',
  protectionOptionalPlaceholder: 'Не вказано (за етикеткою)',
  journalNewEntryTitle: 'Новий запис захисної обробки',
  journalEditEntryTitle: 'Редагування запису обробки',
  journalCancelButton: 'Скасувати',
  journalSaveButton: 'Зберегти запис',
  journalEditButton: 'Редагувати',
  journalDeleteButton: 'Видалити',
  journalMarkPlanned: 'У заплановані',
  journalMarkExecuted: 'Позначити виконаною',
  journalEmptyState:
    'Записів захисних обробок ще немає. Додайте виконані або заплановані обробки для оцінки стану захисту по кожній хворобі окремо.',
  journalErrorDateRequired: 'Вкажіть коректну дату обробки.',
  journalErrorTargetRequired: 'Оберіть хоча б одне цільове захворювання.',

  journalFieldDate: 'Дата застосування',
  journalFieldTime: 'Час застосування (локальний)',
  journalFieldStatus: 'Статус обробки',
  journalStatusExecuted: 'Виконано',
  journalStatusPlanned: 'Заплановано',
  journalFieldProductName: 'Назва препарату',
  journalProductPlaceholder: 'Напр., назва з етикетки',
  journalFieldActiveIngredients: 'Діючі речовини (через кому)',
  journalAiPlaceholder: 'Напр., манкоцеб, металаксил-М',
  journalFieldTargetDiseases: 'Цільові захворювання (за етикеткою)',
  journalFieldMobility: 'Характер переміщення в рослині',
  journalFieldProtectionDays: 'Очікувана тривалість захисту (днів)',
  journalFieldRainfastnessHours: 'Час закріплення / поглинання (год)',
  journalFieldMinIntervalDays: 'Мін. інтервал між обробками (днів)',
  journalFieldPhiDays: 'Строк очікування до збору — PHI (днів)',
  journalFieldFracGroups: 'FRAC-група(и) (через кому)',
  journalFieldMaxApps: 'Макс. обробок за сезон',
  journalRainfastShort: 'Закріпл.',

  journalExperimentalParamsTitle:
    'Експериментальні параметри для PI (заповнювати лише за наявності обґрунтованих даних)',
  journalFieldHalfLife: 'Параметр напівзниження захисного індексу (днів)',
  journalFieldR50: 'R50 — опади для зниження індексу вдвічі (мм)',
  journalFieldLaiAtApp: 'LAI на момент обробки',

  fungicideMobility_unknown: 'Не вказано',
  fungicideMobility_contact: 'Контактний',
  fungicideMobility_translaminar: 'Трансламінарний',
  fungicideMobility_systemic_acropetal: 'Системний (акропетальний)',
  fungicideMobility_systemic_ambimobile: 'Системний (амбімобільний)',
  fungicideMobility_mixed: 'Комбінований (контактно-системний)',

  protectionConfirmedSymptomsToggle: 'Підтверджені симптоми хвороб на полі (опційно)',
  protectionConfirmedSymptomsDesc:
    'Якщо симптоми захворювання вже підтверджені візуально на рослинах, система сформує окреме критичне попередження незалежно від розрахункового захисту.',

  // Protection Status Block (on every disease card)
  protectionBlockTitle: 'Стан захисту',
  protectionInfectionRiskLabel: 'Інфекційний ризик',
  protectionRiskHigh: 'Високий',
  protectionRiskModerate: 'Помірний',
  protectionRiskLow: 'Низький',
  protectionRiskUnknown: 'Невідомо',

  protectionStatusActive: 'Очікувано активний захист',
  protectionStatusApproachingEnd: 'Наближається завершення захисту',
  protectionStatusExpired: 'Очікуваний період захисту завершено',
  protectionStatusUnknownDuration: 'Тривалість захисту невідома',
  protectionStatusNoApplication: 'Відповідних обробок не зафіксовано',
  protectionDurationUnknownShort: 'Тривалість невідома',

  protectionLastSprayLabel: 'Остання відповідна обробка',
  protectionUnnamedProduct: 'Препарат без назви',
  protectionNoneLabel: 'Немає виконаних обробок',
  protectionDaysSinceLabel: 'Днів після внесення',
  protectionRemainingLabel: 'Очікуваний залишок захисту',
  protectionEndDateLabel: 'Очікуване завершення',
  protectionRainAfterLabel: 'Опади після внесення',
  protectionRainEventsShort: '{{count}} дощ. подій • макс. {{max}} мм/год',
  protectionRainBeforeFastLabel: 'До закріплення',
  protectionRainAfterFastLabel: 'Після закріплення',
  protectionSolarAccumLabel: 'Накопичена сонячна радіація',
  protectionExperimentalPiTitle: 'Експериментальний Protection Index (PI = 100 × Kt × Kr × Kg)',
  protectionPiUnavailableNote:
    'Повний експериментальний PI не розраховується через відсутність обов’язкових параметрів: {{params}}. Використовується базовий календарний режим.',
  protectionParam_experimentalHalfLifeDays: 'параметр напівзниження захисного індексу',
  protectionParam_experimentalR50Mm: 'R50 опадів',
  protectionParam_laiAtApplication: 'LAI на момент обробки',
  protectionParam_currentLai: 'поточний LAI',
  protectionParam_kgSystemicNewGrowthUnvalidated:
    'валідований коефіцієнт Kg для неконтактного препарату (системні не гарантують повний захист нового приросту)',

  protectionRecommendationLabel: 'Рекомендація щодо подальших дій',
  protectionParamSourceLabel: 'Джерело та достовірність параметрів',
  protectionSource_manual_label: 'Ручне введення (етикетка)',
  protectionSource_harvest_consulting_catalog: 'База ЗЗР Harvest Consulting',
  protectionSource_migrated_legacy_date: 'Перенесена дата (без параметрів етикетки)',
  protectionSource_unknown: 'Параметри не задані',
  protectionCompleteness_complete: 'повні',
  protectionCompleteness_partial: 'часткові',
  protectionCompleteness_unknown: 'невідомі',
  protectionNextPlannedLabel: 'Заплановано (лише для сценарію прогнозу): {{date}}',

  // Dual-Track Risk vs Protection Chart
  protectionChartTitle: 'Інфекційний ризик (окремо) та очікуваний захисний період',
  protectionChartLegendRisk: 'Метеорологічний ризик (без зниження)',
  protectionChartLegendActual: 'Фактичний захист (виконані)',
  protectionChartLegendPlanned: 'Сценарій (із запланованими)',
  protectionChartRiskShort: 'Ризик',
  protectionChartActualShort: 'Факт',
  protectionChartPlanShort: 'План',

  // Recommendation Action Codes
  protectionAction_CONFIRMED_SYMPTOMS_URGENT_REVIEW:
    'КРИТИЧНО: підтверджені симптоми на полі — терміново перегляньте тактику захисту з агрономом',
  protectionAction_HIGH_RISK_UNPROTECTED_EVALUATE:
    'Високий інфекційний ризик за відсутності активного захисту — оцініть доцільність захисної обробки',
  protectionAction_HIGH_RISK_PROTECTION_ENDING_EVALUATE:
    'Високий інфекційний ризик на тлі завершення захисного періоду — підготуйте оцінку наступної обробки',
  protectionAction_HIGH_RISK_CHECK_CONSTRAINTS:
    'Високий інфекційний ризик, але діють обмеження етикетки (інтервал / PHI / ліміт) — перевірте регламент перед внесенням',
  protectionAction_MODERATE_RISK_MONITOR:
    'Помірний інфекційний ризик — посильте польовий моніторинг та стежте за прогнозом опадів',
  protectionAction_PROTECTED_MONITOR:
    'Очікувано активний захист — продовжуйте моніторинг поля та погодних умов',
  protectionAction_LOW_RISK_NO_ACTION_NEEDED:
    'Низький інфекційний ризик — автоматичне повторне внесення не рекомендоване навіть після завершення захисного періоду',
  protectionAction_INCOMPLETE_DATA_VERIFY:
    'Неповні дані про інфекційний ризик — перевірте стан посівів на полі',

  // Recommendation Reason & Constraint Codes
  PROTECTION_REC_REASON_CONFIRMED_SYMPTOMS:
    'Підтверджено симптоми захворювання на полі — фактична присутність патогена має пріоритет над розрахунковим захистом.',
  PROTECTION_REC_REASON_SYMPTOMS_DESPITE_PROTECTION:
    'Симптоми зафіксовані попри календарно активний захисний період — перевірте якість внесення, змивання або резистентність.',
  PROTECTION_REC_REASON_INCOMPLETE_RISK_DATA:
    'Недостатньо метеоданих для повної оцінки інфекційного ризику.',
  PROTECTION_REC_REASON_LOW_INFECTION_RISK:
    'Метеорологічний інфекційний ризик залишається низьким.',
  PROTECTION_REC_REASON_NO_AUTO_SPRAY_ON_EXPIRY:
    'Завершення календарного захисного періоду без високого інфекційного ризику не є підставою для автоматичної обробки.',
  PROTECTION_REC_REASON_HIGH_RISK_UNDER_ACTIVE_PROTECTION:
    'Метеорологічний ризик високий (не зменшується обробкою), однак культура перебуває в межах очікуваного захисного періоду виконаної обробки.',
  PROTECTION_REC_REASON_RAIN_BEFORE_RAINFASTNESS:
    'Дощ розпочався до завершення періоду закріплення препарату — захисна дія може бути суттєво знижена.',
  PROTECTION_REC_REASON_HIGH_RISK_CONSTRAINTS_ACTIVE:
    'Попри високий інфекційний ризик, виявлено регламентні обмеження етикетки — не виконуйте обробку з порушенням інтервалів або PHI.',
  PROTECTION_REC_REASON_HIGH_RISK_PROTECTION_ENDING:
    'Захисний період добігає кінця за високого інфекційного ризику.',
  PROTECTION_REC_REASON_HIGH_RISK_UNPROTECTED:
    'Високий інфекційний ризик і відсутність активного підтвердженого захисту проти цієї хвороби.',
  PROTECTION_REC_REASON_MODERATE_RISK_PROTECTED:
    'Помірний інфекційний ризик на тлі очікувано активного захисту.',
  PROTECTION_REC_REASON_MODERATE_RISK_MONITOR:
    'Помірний інфекційний ризик без підтвердженого активного захисту — спостерігайте за розвитком погоди.',

  PROTECTION_CONSTRAINT_MIN_INTERVAL:
    'Обмеження етикетки: мінімальний дозволений інтервал між обробками ще не минув.',
  PROTECTION_CONSTRAINT_PHI_EXCEEDED:
    'Обмеження етикетки: строк очікування до збору врожаю (PHI) перевищує час до запланованого збору.',
  PROTECTION_CONSTRAINT_MAX_APPLICATIONS:
    'Обмеження етикетки: досягнуто максимальну кількість застосувань препарату за сезон.',
  PROTECTION_CONSTRAINT_FRAC_ROTATION:
    'Ризик резистентності: дві останні виконані обробки проти цієї хвороби мають спільну FRAC-групу — розгляньте ротацію механізму дії.',
  PROTECTION_CONSTRAINT_MISSING_LABEL_DATA:
    'Увага: частина параметрів етикетки (тривалість, час закріплення, мін. інтервал, PHI або FRAC) не заповнена — обов’язково звіртеся з етикеткою препарату.',

  // Engine Warning Codes
  PROTECTION_WARN_NO_EXECUTED_APPLICATION:
    'Немає виконаної захисної обробки, спрямованої саме проти цього захворювання.',
  PROTECTION_WARN_APPLICATION_TIME_UNKNOWN:
    'Точний час внесення не вказаний — накопичення опадів і радіації розпочато з початку доби обробки.',
  PROTECTION_WARN_MIGRATED_LEGACY_ENTRY:
    'Запис перенесено зі старої дати останньої обробки без параметрів етикетки; заповніть деталі препарату в журналі.',
  PROTECTION_WARN_UNKNOWN_DURATION:
    'Очікувана тривалість захисної дії не вказана — календарний залишок захисту визначити неможливо.',
  PROTECTION_WARN_RAIN_BEFORE_RAINFASTNESS:
    'Увага: опади почалися раніше завершення періоду закріплення / поглинання препарату — можливе зниження ефективності обробки!',
  PROTECTION_WARN_RAIN_QUALITATIVE_NO_R50:
    'Після обробки зафіксовано опади; оскільки експериментальний параметр R50 не заданий, числове зниження ефективності не оцінюється (перевірте стійкість до змивання за етикеткою).',
  PROTECTION_WARN_INCOMPLETE_RAIN_DATA:
    'У погодинному ряді після обробки є пропущені години опадів — фактична сума дощу може бути вищою.',
  PROTECTION_WARN_ACTIVE_GROWTH_NO_LAI:
    'Активний ріст культури без даних про LAI: новоутворена листкова поверхня може залишатися незахищеною (якісне попередження без довільного коефіцієнта).',
  PROTECTION_WARN_SYSTEMIC_NEW_GROWTH_LIMITATION:
    'Навіть системні та трансламінарні препарати не гарантують повного захисту нового приросту листя.',
  PROTECTION_WARN_EXPERIMENTAL_PI_INCOMPLETE:
    'Експериментальний Protection Index (PI) не обчислено повністю через брак обґрунтованих параметрів; показано базовий режим.',
  PROTECTION_INFO_PLANNED_FORECAST_ONLY:
    'Запланована обробка враховується лише в прогнозному сценарії і не змінює фактичний стан захисту.',
  PROTECTION_WARN_CONFIRMED_SYMPTOMS:
    'УВАГА: Позначено підтверджені симптоми хвороби на полі — ризик потребує негайної оцінки незалежно від розрахункового захисту!',
};

export type FungicideProtectionTranslationKey = keyof typeof uk;

const en: Record<FungicideProtectionTranslationKey, string> = {
  journalPanelTitle: 'Fungicide Application Journal & Residual Protection Assessment',
  journalPanelSubtitle:
    'Enter parameters strictly from the official product label. The system never fabricates product defaults.',
  journalAddButton: 'Add Application',
  journalMigratedLegacyNotice:
    'Your existing last application date was migrated into the journal without data loss. Edit the entry to enter official label parameters.',
  journalHarvestConsultingNote:
    'Product parameters are entered manually per label; architecture is prepared for future integration with the Harvest Consulting crop protection database.',
  protectionModeLabel: 'Protection Evaluation Mode',
  protectionModeBasic: 'Basic (Calendar)',
  protectionModeExperimental: 'Experimental (PI)',
  protectionExperimentalNote:
    'Note: Protection Index (PI = 100 × Kt × Kr × Kg) is an experimental model and is computed ONLY when all required parameters are provided.',
  protectionCurrentLaiLabel: 'Current Leaf Area Index — LAI (optional)',
  protectionCurrentLaiHelper:
    'Used to estimate contact fungicide canopy dilution (Kg). Without LAI, a qualitative active-growth warning is shown.',
  protectionOptionalPlaceholder: 'Not specified (per label)',
  journalNewEntryTitle: 'New Fungicide Application Entry',
  journalEditEntryTitle: 'Edit Application Entry',
  journalCancelButton: 'Cancel',
  journalSaveButton: 'Save Entry',
  journalEditButton: 'Edit',
  journalDeleteButton: 'Delete',
  journalMarkPlanned: 'Mark Planned',
  journalMarkExecuted: 'Mark Executed',
  journalEmptyState:
    'No fungicide applications recorded yet. Add executed or planned applications to evaluate protection independently per disease.',
  journalErrorDateRequired: 'Please enter a valid application date.',
  journalErrorTargetRequired: 'Please select at least one target disease.',

  journalFieldDate: 'Application Date',
  journalFieldTime: 'Application Time (local)',
  journalFieldStatus: 'Application Status',
  journalStatusExecuted: 'Executed',
  journalStatusPlanned: 'Planned',
  journalFieldProductName: 'Product Name',
  journalProductPlaceholder: 'e.g. label product name',
  journalFieldActiveIngredients: 'Active Ingredients (comma-separated)',
  journalAiPlaceholder: 'e.g. mancozeb, metalaxyl-M',
  journalFieldTargetDiseases: 'Target Diseases (per label)',
  journalFieldMobility: 'Plant Mobility / Translocation',
  journalFieldProtectionDays: 'Expected Protection Duration (days)',
  journalFieldRainfastnessHours: 'Rainfastness / Absorption Time (h)',
  journalFieldMinIntervalDays: 'Min Retreatment Interval (days)',
  journalFieldPhiDays: 'Pre-Harvest Interval — PHI (days)',
  journalFieldFracGroups: 'FRAC Group(s) (comma-separated)',
  journalFieldMaxApps: 'Max Applications / Season',
  journalRainfastShort: 'Rainfast',

  journalExperimentalParamsTitle:
    'Experimental PI Parameters (fill only when justified data is available)',
  journalFieldHalfLife: 'Protection index halving parameter (days)',
  journalFieldR50: 'R50 — rain halving experimental index (mm)',
  journalFieldLaiAtApp: 'LAI at Application',

  fungicideMobility_unknown: 'Not specified',
  fungicideMobility_contact: 'Contact / Protectant',
  fungicideMobility_translaminar: 'Translaminar',
  fungicideMobility_systemic_acropetal: 'Systemic (Acropetal)',
  fungicideMobility_systemic_ambimobile: 'Systemic (Ambimobile)',
  fungicideMobility_mixed: 'Mixed (Contact + Systemic)',

  protectionConfirmedSymptomsToggle: 'Confirmed Field Disease Symptoms (optional)',
  protectionConfirmedSymptomsDesc:
    'If disease symptoms are already confirmed on plants, the system issues an independent critical warning regardless of calculated protection.',

  protectionBlockTitle: 'Protection Status',
  protectionInfectionRiskLabel: 'Infection Risk',
  protectionRiskHigh: 'High',
  protectionRiskModerate: 'Moderate',
  protectionRiskLow: 'Low',
  protectionRiskUnknown: 'Unknown',

  protectionStatusActive: 'Expected Active Protection',
  protectionStatusApproachingEnd: 'Protection Approaching End',
  protectionStatusExpired: 'Expected Protection Period Ended',
  protectionStatusUnknownDuration: 'Protection Duration Unknown',
  protectionStatusNoApplication: 'No Relevant Application Recorded',
  protectionDurationUnknownShort: 'Duration unknown',

  protectionLastSprayLabel: 'Last Relevant Application',
  protectionUnnamedProduct: 'Unnamed product',
  protectionNoneLabel: 'No executed applications',
  protectionDaysSinceLabel: 'Days Since Application',
  protectionRemainingLabel: 'Expected Remaining Period',
  protectionEndDateLabel: 'Expected end',
  protectionRainAfterLabel: 'Rainfall Since Application',
  protectionRainEventsShort: '{{count}} rain event(s) • max {{max}} mm/h',
  protectionRainBeforeFastLabel: 'Before rainfastness',
  protectionRainAfterFastLabel: 'After rainfastness',
  protectionSolarAccumLabel: 'Accumulated Solar Radiation',
  protectionExperimentalPiTitle: 'Experimental Protection Index (PI = 100 × Kt × Kr × Kg)',
  protectionPiUnavailableNote:
    'Full experimental PI is not computed because required parameters are missing: {{params}}. Falling back to basic calendar mode.',
  protectionParam_experimentalHalfLifeDays: 'protection index halving parameter',
  protectionParam_experimentalR50Mm: 'rainfall R50',
  protectionParam_laiAtApplication: 'LAI at application',
  protectionParam_currentLai: 'current LAI',
  protectionParam_kgSystemicNewGrowthUnvalidated:
    'validated Kg for non-contact product (systemic products do not guarantee full new-growth protection)',

  protectionRecommendationLabel: 'Action Recommendation',
  protectionParamSourceLabel: 'Parameter Source & Reliability',
  protectionSource_manual_label: 'Manual entry (product label)',
  protectionSource_harvest_consulting_catalog: 'Harvest Consulting PPP Catalog',
  protectionSource_migrated_legacy_date: 'Migrated legacy date (label params missing)',
  protectionSource_unknown: 'No parameters specified',
  protectionCompleteness_complete: 'complete',
  protectionCompleteness_partial: 'partial',
  protectionCompleteness_unknown: 'unknown',
  protectionNextPlannedLabel: 'Planned (forecast scenario only): {{date}}',

  protectionChartTitle: 'Meteorological Infection Risk (Separate) vs Expected Protection Period',
  protectionChartLegendRisk: 'Meteorological risk (unreduced)',
  protectionChartLegendActual: 'Actual protection (executed)',
  protectionChartLegendPlanned: 'Scenario (with planned)',
  protectionChartRiskShort: 'Risk',
  protectionChartActualShort: 'Actual',
  protectionChartPlanShort: 'Plan',

  protectionAction_CONFIRMED_SYMPTOMS_URGENT_REVIEW:
    'CRITICAL: Confirmed field symptoms — urgently review protection strategy with an agronomist',
  protectionAction_HIGH_RISK_UNPROTECTED_EVALUATE:
    'High infection risk without active protection — evaluate protective intervention',
  protectionAction_HIGH_RISK_PROTECTION_ENDING_EVALUATE:
    'High infection risk as protection nears end — prepare evaluation for follow-up protection',
  protectionAction_HIGH_RISK_CHECK_CONSTRAINTS:
    'High infection risk with active label constraints (interval / PHI / limit) — verify label compliance before spraying',
  protectionAction_MODERATE_RISK_MONITOR:
    'Moderate infection risk — intensify field scouting and monitor upcoming weather',
  protectionAction_PROTECTED_MONITOR:
    'Expected active protection — continue field scouting and weather monitoring',
  protectionAction_LOW_RISK_NO_ACTION_NEEDED:
    'Low infection risk — automatic re-application is NOT recommended merely because calendar protection ended',
  protectionAction_INCOMPLETE_DATA_VERIFY:
    'Incomplete infection risk data — verify field conditions directly',

  PROTECTION_REC_REASON_CONFIRMED_SYMPTOMS:
    'Confirmed field symptoms take priority over calculated residual protection.',
  PROTECTION_REC_REASON_SYMPTOMS_DESPITE_PROTECTION:
    'Symptoms reported despite active calendar protection — inspect spray coverage, wash-off, or resistance.',
  PROTECTION_REC_REASON_INCOMPLETE_RISK_DATA:
    'Meteorological data is incomplete for full infection risk evaluation.',
  PROTECTION_REC_REASON_LOW_INFECTION_RISK:
    'Meteorological infection risk remains low.',
  PROTECTION_REC_REASON_NO_AUTO_SPRAY_ON_EXPIRY:
    'Calendar expiry without elevated infection risk does not trigger an automatic spray recommendation.',
  PROTECTION_REC_REASON_HIGH_RISK_UNDER_ACTIVE_PROTECTION:
    'Meteorological infection risk is high (unreduced by spray), while the crop is within the expected protective period of an executed application.',
  PROTECTION_REC_REASON_RAIN_BEFORE_RAINFASTNESS:
    'Rain began before the rainfastness period finished — treatment efficacy may be reduced.',
  PROTECTION_REC_REASON_HIGH_RISK_CONSTRAINTS_ACTIVE:
    'Despite high infection risk, label restrictions apply — do not violate retreatment intervals, PHI, or seasonal caps.',
  PROTECTION_REC_REASON_HIGH_RISK_PROTECTION_ENDING:
    'Expected protective period is nearing completion under high infection risk.',
  PROTECTION_REC_REASON_HIGH_RISK_UNPROTECTED:
    'High infection risk with no active confirmed protection targeting this disease.',
  PROTECTION_REC_REASON_MODERATE_RISK_PROTECTED:
    'Moderate infection risk while expected protection is active.',
  PROTECTION_REC_REASON_MODERATE_RISK_MONITOR:
    'Moderate infection risk without active confirmed protection — monitor weather progression.',

  PROTECTION_CONSTRAINT_MIN_INTERVAL:
    'Label restriction: minimum retreatment interval has not elapsed yet.',
  PROTECTION_CONSTRAINT_PHI_EXCEEDED:
    'Label restriction: Pre-Harvest Interval (PHI) exceeds time remaining until planned harvest.',
  PROTECTION_CONSTRAINT_MAX_APPLICATIONS:
    'Label restriction: maximum allowed seasonal applications for this product has been reached.',
  PROTECTION_CONSTRAINT_FRAC_ROTATION:
    'Resistance risk: the last two executed applications for this disease share a FRAC group — consider rotating mode of action.',
  PROTECTION_CONSTRAINT_MISSING_LABEL_DATA:
    'Warning: some label fields (duration, rainfastness, min interval, PHI, or FRAC) are missing — verify the official product label.',

  PROTECTION_WARN_NO_EXECUTED_APPLICATION:
    'No executed fungicide application targeting this specific disease is recorded.',
  PROTECTION_WARN_APPLICATION_TIME_UNKNOWN:
    'Exact application time was not provided — post-application rain and solar radiation are accumulated from start of application day.',
  PROTECTION_WARN_MIGRATED_LEGACY_ENTRY:
    'Entry migrated from legacy last-application date without label details; edit journal entry to add product parameters.',
  PROTECTION_WARN_UNKNOWN_DURATION:
    'Expected protection duration is not specified — calendar remaining days cannot be determined.',
  PROTECTION_WARN_RAIN_BEFORE_RAINFASTNESS:
    'Warning: Rainfall occurred before the product rainfastness / absorption period completed — efficacy may be reduced!',
  PROTECTION_WARN_RAIN_QUALITATIVE_NO_R50:
    'Post-application rainfall occurred; without an experimental R50 parameter, numerical wash-off reduction is not fabricated (consult product label).',
  PROTECTION_WARN_INCOMPLETE_RAIN_DATA:
    'Missing hourly precipitation records after application — actual accumulated rainfall may be higher.',
  PROTECTION_WARN_ACTIVE_GROWTH_NO_LAI:
    'Active crop growth without LAI measurements: newly expanding foliage may be unprotected (qualitative warning without arbitrary numeric factor).',
  PROTECTION_WARN_SYSTEMIC_NEW_GROWTH_LIMITATION:
    'Even systemic and translaminar fungicides do not guarantee full protection of new foliage growth.',
  PROTECTION_WARN_EXPERIMENTAL_PI_INCOMPLETE:
    'Experimental Protection Index (PI) cannot be fully calculated due to missing parameters; displaying basic calendar mode.',
  PROTECTION_INFO_PLANNED_FORECAST_ONLY:
    'Planned application affects ONLY the forecast scenario and does not alter actual protection state.',
  PROTECTION_WARN_CONFIRMED_SYMPTOMS:
    'WARNING: Confirmed field disease symptoms reported — requires immediate agronomic review regardless of calculated protection!',
};

export const fungicideProtectionTranslations: Record<
  SupportedLang,
  Record<FungicideProtectionTranslationKey, string>
> = {
  uk,
  en,
  az: {
    ...en,
    journalPanelTitle: 'Fungisid tətbiqi jurnalı və qalıq mühafizə qiymətləndirməsi',
    journalAddButton: 'İşlənmə əlavə et',
    journalStatusExecuted: 'İcra olunub',
    journalStatusPlanned: 'Planlaşdırılıb',
    protectionBlockTitle: 'Mühafizə vəziyyəti',
    protectionModeBasic: 'Əsas (təqvim)',
    protectionModeExperimental: 'Eksperimental (PI)',
  },
  es: {
    ...en,
    journalPanelTitle: 'Registro de aplicaciones y evaluación de protección residual',
    journalAddButton: 'Añadir aplicación',
    journalStatusExecuted: 'Ejecutada',
    journalStatusPlanned: 'Planificada',
    protectionBlockTitle: 'Estado de protección',
    protectionModeBasic: 'Básico (calendario)',
    protectionModeExperimental: 'Experimental (PI)',
  },
  pt: {
    ...en,
    journalPanelTitle: 'Registro de aplicações e avaliação da proteção residual',
    journalAddButton: 'Adicionar aplicação',
    journalStatusExecuted: 'Executada',
    journalStatusPlanned: 'Planejada',
    protectionBlockTitle: 'Estado de proteção',
    protectionModeBasic: 'Básico (calendário)',
    protectionModeExperimental: 'Experimental (PI)',
  },
  fr: {
    ...en,
    journalPanelTitle: 'Journal des traitements et évaluation de la protection résiduelle',
    journalAddButton: 'Ajouter un traitement',
    journalStatusExecuted: 'Réalisé',
    journalStatusPlanned: 'Planifié',
    protectionBlockTitle: 'État de protection',
    protectionModeBasic: 'Basique (calendaire)',
    protectionModeExperimental: 'Expérimental (PI)',
  },
  kk: {
    ...en,
    journalPanelTitle: 'Фунгицидтік өңдеулер журналы және қалдық қорғанысты бағалау',
    journalAddButton: 'Өңдеу қосу',
    journalStatusExecuted: 'Орындалды',
    journalStatusPlanned: 'Жоспарланды',
    protectionBlockTitle: 'Қорғаныс жағдайы',
    protectionModeBasic: 'Негізгі (күнтізбелік)',
    protectionModeExperimental: 'Эксперименттік (PI)',
  },
  sw: {
    ...en,
    journalPanelTitle: 'Daftari la dawa za kuvu na tathmini ya ulinzi uliobaki',
    journalAddButton: 'Ongeza dawa',
    journalStatusExecuted: 'Imefanyika',
    journalStatusPlanned: 'Imepangwa',
    protectionBlockTitle: 'Hali ya ulinzi',
    protectionModeBasic: 'Msingi (kalenda)',
    protectionModeExperimental: 'Majaribio (PI)',
  },
};
