export type DemoModeLang = 'uk' | 'en' | 'es' | 'pt' | 'fr' | 'kk' | 'az' | 'sw';

export const demoModeTranslations: Record<DemoModeLang, Record<string, string>> = {
  uk: {
    demoBannerLabel: 'Демо-версія',
    demoBannerBody:
      'Перегляд на реальних моделях прогнозування без входу в Google. Дані демонстраційні та не зберігаються в хмарі.',
    demoBannerTryOwnBtn: 'Перевірити своє поле',
    demoBannerSignInBtn: 'Увійти через Google',
    demoBannerOpenFieldsBtn: 'Демо-поля ({{count}})',
    demoContextOpenBtn: 'Демо-версія',
    demoFieldSwitcherLabel: 'Демо-ділянка:',
    demoWorkspaceSubtitle:
      'Інтерактивний приклад господарства з відкритим ґрунтом, теплицею та журналом виконаних обробок. Увійдіть через Google, щоб працювати зі своїми полями.',
    demoWorkspaceReadOnlyNote:
      'У демо-режимі зміни обробок діють лише в поточній сесії перегляду.',
    demoStartDemoBtn: 'Переглянути демо-прогноз',
  },
  en: {
    demoBannerLabel: 'Demo version',
    demoBannerBody:
      'Exploring real disease forecasting models without Google sign-in. Sample data stays local and is not saved to the cloud.',
    demoBannerTryOwnBtn: 'Check my field',
    demoBannerSignInBtn: 'Sign in with Google',
    demoBannerOpenFieldsBtn: 'Demo fields ({{count}})',
    demoContextOpenBtn: 'Demo version',
    demoFieldSwitcherLabel: 'Demo field:',
    demoWorkspaceSubtitle:
      'Interactive sample farm with open-field and greenhouse tomatoes plus synced treatments. Sign in with Google to use your own fields.',
    demoWorkspaceReadOnlyNote:
      'In demo mode, treatment edits apply only to this preview session.',
    demoStartDemoBtn: 'View demo forecast',
  },
  es: {
    demoBannerLabel: 'Versión demo',
    demoBannerBody:
      'Vista previa con modelos reales de pronóstico sin iniciar sesión con Google. Los datos son de ejemplo y no se guardan en la nube.',
    demoBannerTryOwnBtn: 'Probar mi parcela',
    demoBannerSignInBtn: 'Iniciar sesión con Google',
    demoBannerOpenFieldsBtn: 'Parcelas demo ({{count}})',
    demoContextOpenBtn: 'Versión demo',
    demoFieldSwitcherLabel: 'Parcela demo:',
    demoWorkspaceSubtitle:
      'Finca de ejemplo interactiva con campo abierto, invernadero y tratamientos registrados. Inicia sesión con Google para usar tus propias parcelas.',
    demoWorkspaceReadOnlyNote:
      'En el modo demo, los cambios en tratamientos solo aplican a esta sesión.',
    demoStartDemoBtn: 'Ver pronóstico demo',
  },
  pt: {
    demoBannerLabel: 'Versão demo',
    demoBannerBody:
      'Pré-visualização com modelos reais de previsão sem login Google. Os dados são demonstrativos e não são salvos na nuvem.',
    demoBannerTryOwnBtn: 'Testar meu talhão',
    demoBannerSignInBtn: 'Entrar com Google',
    demoBannerOpenFieldsBtn: 'Talhões demo ({{count}})',
    demoContextOpenBtn: 'Versão demo',
    demoFieldSwitcherLabel: 'Talhão demo:',
    demoWorkspaceSubtitle:
      'Fazenda de exemplo interativa com campo aberto, estufa e tratamentos sincronizados. Entre com o Google para trabalhar com seus talhões.',
    demoWorkspaceReadOnlyNote:
      'No modo demo, alterações de tratamentos valem apenas para esta sessão.',
    demoStartDemoBtn: 'Ver previsão demo',
  },
  fr: {
    demoBannerLabel: 'Version démo',
    demoBannerBody:
      'Aperçu basé sur de vrais modèles de prévision sans connexion Google. Les données sont fictives et ne sont pas enregistrées dans le cloud.',
    demoBannerTryOwnBtn: 'Tester ma parcelle',
    demoBannerSignInBtn: 'Se connecter avec Google',
    demoBannerOpenFieldsBtn: 'Parcelles démo ({{count}})',
    demoContextOpenBtn: 'Version démo',
    demoFieldSwitcherLabel: 'Parcelle démo :',
    demoWorkspaceSubtitle:
      'Exploitation de démonstration interactive (plein champ, serre et traitements synchronisés). Connectez-vous avec Google pour gérer vos propres parcelles.',
    demoWorkspaceReadOnlyNote:
      'En mode démo, les modifications de traitements ne s’appliquent qu’à cette session.',
    demoStartDemoBtn: 'Voir la prévision démo',
  },
  kk: {
    demoBannerLabel: 'Демо-нұсқа',
    demoBannerBody:
      'Google аккаунтына кірмей-ақ нақты болжау модельдерін көру. Деректер үлгі ретінде берілген және бұлтта сақталмайды.',
    demoBannerTryOwnBtn: 'Өз алқабымды тексеру',
    demoBannerSignInBtn: 'Google арқылы кіру',
    demoBannerOpenFieldsBtn: 'Демо-алқаптар ({{count}})',
    demoContextOpenBtn: 'Демо-нұсқа',
    demoFieldSwitcherLabel: 'Демо-алқап:',
    demoWorkspaceSubtitle:
      'Ашық топырақ, жылыжай және өңдеу журналы бар интерактивті үлгі шаруашылық. Өз алқаптарыңызбен жұмыс істеу үшін Google арқылы кіріңіз.',
    demoWorkspaceReadOnlyNote:
      'Демо-режимде өңдеулерге енгізілген өзгерістер тек осы сессияда сақталады.',
    demoStartDemoBtn: 'Демо-болжамды көру',
  },
  az: {
    demoBannerLabel: 'Demo versiya',
    demoBannerBody:
      'Google hesabına daxil olmadan real proqnoz modellərinə baxış. Məlumatlar nümunəvidir və buludda saxlanılmır.',
    demoBannerTryOwnBtn: 'Öz sahəmi yoxla',
    demoBannerSignInBtn: 'Google ilə daxil ol',
    demoBannerOpenFieldsBtn: 'Demo sahələr ({{count}})',
    demoContextOpenBtn: 'Demo versiya',
    demoFieldSwitcherLabel: 'Demo sahə:',
    demoWorkspaceSubtitle:
      'Açıq sahə, istixana və tətbiq jurnalı olan interaktiv nümunə təsərrüfatı. Öz sahələriniz üçün Google ilə daxil olun.',
    demoWorkspaceReadOnlyNote:
      'Demo rejimində tətbiq dəyişiklikləri yalnız bu baxış sessiyasında qüvvədədir.',
    demoStartDemoBtn: 'Demo proqnoza bax',
  },
  sw: {
    demoBannerLabel: 'Toleo la majaribio',
    demoBannerBody:
      'Kagua mifano halisi ya utabiri bila kuingia na Google. Data ni ya mfano na haihifadhiwi kwenye wingu.',
    demoBannerTryOwnBtn: 'Kagua shamba langu',
    demoBannerSignInBtn: 'Ingia na Google',
    demoBannerOpenFieldsBtn: 'Mashamba ya demo ({{count}})',
    demoContextOpenBtn: 'Toleo la majaribio',
    demoFieldSwitcherLabel: 'Shamba la demo:',
    demoWorkspaceSubtitle:
      'Shamba la mfano lenye shamba wazi, chafu na kumbukumbu za dawa. Ingia na Google kutumia mashamba yako halisi.',
    demoWorkspaceReadOnlyNote:
      'Katika hali ya majaribio, mabadiliko ya dawa yanatumika kwa kipindi hiki tu.',
    demoStartDemoBtn: 'Tazama utabiri wa demo',
  },
};
