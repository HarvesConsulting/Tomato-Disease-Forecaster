import type React from 'react';

export const productInfo: Record<string, string> = {
  // Late Blight
  "oxathiapiproline, 30 g/l + famoxadone, 300 g/l": "0,5л/га", // Зорвек Інкантія
  "Mankotseb 640 g/kg + metalaxyl–M 40 g/kg": "2,5кг/га", // Ридоміл Голд
  "cimoxanil - 250 g/kg, famoxadone - 250 g/kg": "0,6кг/га", // Танос
  "Dimethomorph, 90 g/kg + Mancozeb 600 g/kg": "2кг/га", // Акробат МЦ
  "Oxathiapiproline 30 g/l + Mandipropamide 250 g/l": "0,4л/га", // Орондіс Ультра
  "ciazofamide 160 g/l": "0,5л/га", // Ранман ТОП
  "Mandipropamide, 250 g/l + Difenoconazole, 250 g/l": "0,6л/га", // Ревус ТОП
  "cymoxanil - 4.2%, copper chloride - 39.8%": "2,5кг/га", // Курзат Р
  "fluopicolide - 62.5 g/l + propamocarb hydrochloride - 625 g/l": "1,6л/га", // Інфініто
  
  // Gray Mold & Alternaria
  "fluopiram - 200 g/l, tebuconazole - 200 g/l": "0,75л/га", // Луна Експірієнс
  "Boskalid, 267 g/kg + Pyraclostrobin 67 g/kg": "1,5кг/га", // Сігнум
  "pyrimethanil, 400 g/l": "2л/га", // Скала
  "phenhexamid, 500 g/kg": "1,5кг/га", // Тельдор
  "Difenoconazole 250 g/l": "0,6л/га", // Скор
  "trifloxystrobin - 250 g/kg, tebuconazole - 500 g/kg": "0,4кг/га", // Натіво
  
  // Bacteriosis
  "copper chloride, 350 g/l": "2л/га", // Медян Екстра
  "Streptomyces kasugaensis, 20 g/l": "1,5-3л/га", // Казумін
  "bacillus amyloliquefaciens": "2л/га", // Серенада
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