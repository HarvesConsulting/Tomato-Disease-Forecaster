import type React from 'react';

export const productInfo: Record<string, string> = {
  // Late Blight
  "oxathiapiproline, 30 g/l + famoxadone, 300 g/l": "0.5 l/ha", // Зорвек Інкантія
  "Mankotseb 640 g/kg + metalaxyl–M 40 g/kg": "2.5 kg/ha", // Ридоміл Голд
  "cimoxanil - 250 g/kg, famoxadone - 250 g/kg": "0.6 kg/ha", // Танос
  "Dimethomorph, 90 g/kg + Mancozeb 600 g/kg": "2 kg/ha", // Акробат МЦ
  "Oxathiapiproline 30 g/l + Mandipropamide 250 g/l": "0.4 l/ha", // Орондіс Ультра
  "ciazofamide 160 g/l": "0.5 l/ha", // Ранман ТОП
  "Mandipropamide, 250 g/l + Difenoconazole, 250 g/l": "0.6 l/ha", // Ревус ТОП
  "cymoxanil - 4.2%, copper chloride - 39.8%": "2.5 kg/ha", // Курзат Р
  "fluopicolide - 62.5 g/l + propamocarb hydrochloride - 625 g/l": "1.6 l/ha", // Інфініто
  
  // Gray Mold & Alternaria
  "fluopiram - 200 g/l, tebuconazole - 200 g/l": "0.75 l/ha", // Луна Експірієнс
  "Boskalid, 267 g/kg + Pyraclostrobin 67 g/kg": "1.5 kg/ha", // Сігнум
  "pyrimethanil, 400 g/l": "2 l/ha", // Скала
  "phenhexamid, 500 g/kg": "1.5 kg/ha", // Тельдор
  "Difenoconazole 250 g/l": "0.6 l/ha", // Скор
  "trifloxystrobin - 250 g/kg, tebuconazole - 500 g/kg": "0.4 kg/ha", // Натіво
  
  // Bacteriosis
  "copper chloride, 350 g/l": "2 l/ha", // Медян Екстра
  "Streptomyces kasugaensis, 20 g/l": "1.5-3 l/ha", // Казумін
  "bacillus amyloliquefaciens": "2 l/ha", // Серенада
};

// Links are to brand names, which are no longer used. Clearing this object.
export const productLinks: Record<string, string> = {};

export const rotationLateBlight = [
  "oxathiapiproline, 30 g/l + famoxadone, 300 g/l",
  "Mankotseb 640 g/kg + metalaxyl–M 40 g/kg",
  "cimoxanil - 250 g/kg, famoxadone - 250 g/kg",
  "Dimethomorph, 90 g/kg + Mancozeb 600 g/kg",
  "Oxathiapiproline 30 g/l + Mandipropamide 250 g/l",
  "ciazofamide 160 g/l",
  "Mandipropamide, 250 g/l + Difenoconazole, 250 g/l",
  "cymoxanil - 4.2%, copper chloride - 39.8%",
  "fluopicolide - 62.5 g/l + propamocarb hydrochloride - 625 g/l",
];

export const rotationGrayMold = [
  "fluopiram - 200 g/l, tebuconazole - 200 g/l",
  "Boskalid, 267 g/kg + Pyraclostrobin 67 g/kg",
  "pyrimethanil, 400 g/l",
  "phenhexamid, 500 g/kg",
  "Difenoconazole 250 g/l",
  "trifloxystrobin - 250 g/kg, tebuconazole - 500 g/kg",
];

export const rotationAlternaria = [
  "fluopiram - 200 g/l, tebuconazole - 200 g/l",
  "Boskalid, 267 g/kg + Pyraclostrobin 67 g/kg",
  "pyrimethanil, 400 g/l",
  "phenhexamid, 500 g/kg",
  "Difenoconazole 250 g/l",
  "trifloxystrobin - 250 g/kg, tebuconazole - 500 g/kg"
];

export const rotationBacteriosis = [
  "copper chloride, 350 g/l",
  "Streptomyces kasugaensis, 20 g/l",
  "bacillus amyloliquefaciens"
];

export const diseaseRotationMap: Record<string, string[]> = {
  "Botrytis cinerea": rotationGrayMold,
  "Alternaria solani": rotationAlternaria,
  "Xanthomonas campestris": rotationBacteriosis,
};

export const diseaseHexColorMap: Record<string, string> = {
    'Phytophthora infestans': '#EF4444', // red-500
    'Botrytis cinerea': '#8B5CF6', // purple-500
    'Alternaria solani': '#10B981', // emerald-500
    'Septoria lycopersici': '#0D9488', // teal-600
    'Colletotrichum spp.': '#D97706', // amber-600
    'TOMCAST': '#059669', // emerald-600
    'Xanthomonas campestris': '#3B82F6', // blue-500
    'Pseudomonas syringae pv. tomato': '#0284C7', // sky-600
    'Passalora fulva': '#65A30D', // lime-600
    'Leveillula taurica': '#CA8A04', // yellow-600
};