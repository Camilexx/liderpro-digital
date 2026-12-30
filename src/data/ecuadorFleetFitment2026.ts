/**
 * MILO V3.7 — ECUADOR AUTOMOTIVE FITMENT ENGINE (1990–2026)
 * =========================================================
 * Base vehicular soberana verificada para el parque automotor real de Ecuador
 * (Costa/Manabí/Pedernales, Sierra, AEADE 2025–2026, Boom de Marcas Chinas >56%,
 * Camiones 12V/24V, Camaroneras, Motos 4T y Maquinaria 2T).
 *
 * - 400 modelos/motorizaciones verificados en 65 marcas.
 * - 100% de SKUs cruzados contra los 414 SKUs `IN_STOCK` en Neon Postgres (`0` `-FE` retirados).
 * - Importado EXCLUSIVAMENTE en servidor/API y suite `node --test` (`0` bytes en bundle cliente).
 */

export const MILO_FITMENT_ENGINE_VERSION = "MILO_V3_7" as const;

export type FitmentFuelTypeV37 =
  | "gasolina"
  | "diesel"
  | "hibrido"
  | "phev"
  | "ev"
  | "moto_4t"
  | "maquinaria_2t";

export type FitmentSegmentV37 =
  | "auto"
  | "suv"
  | "pickup"
  | "van"
  | "camion_ligero"
  | "camion_pesado"
  | "bus"
  | "agro_camaronera"
  | "moto_4t"
  | "maquinaria_2t";

export type FitmentComboTierV37 =
  | "COMBO_4L_GALON"
  | "COMBO_5L"
  | "KIT_4X4_7L"
  | "KIT_GASOLINA_6L_7L"
  | "KIT_7L_PLUS_EXTRA_OR_20L"
  | "CANECA_20L_FLOTA"
  | "MOTO_4T_1L"
  | "EV_NO_OIL"
  | "TWO_STROKE_OUT_OF_STOCK";

export type FitmentMechanicalGuardV37 =
  | "EV_NO_ENGINE_OIL"
  | "WET_BELT_STRICT_5W30"
  | "POLARITY_GUARD"
  | "DPF_LOW_SAPS_5W30"
  | "HEAVY_TRUCK_NO_COMPACT_BATTERY"
  | "MOTO_4T_NO_CAR_BATTERY"
  | "TWO_STROKE_NO_STOCK";

export type BatteryPolarityV37 =
  | "DERECHO"
  | "INVERTIDO"
  | "VERIFICAR_BORNE"
  | "NO_APLICA_AUTO";

export interface VehicleFitmentSpecV37 {
  id: string;
  wave: number;
  make: string;
  model: string;
  generationOrTrim: string;
  yearStart: number;
  yearEnd: number;
  engine: string;
  fuel: FitmentFuelTypeV37;
  segment: FitmentSegmentV37;
  crankcaseLiters: number;
  comboTier: FitmentComboTierV37;
  viscosityOem: string;
  viscosityHighMileageOrAlt: string | null;
  electricalVoltage: string;
  batteryQty: number;
  batteryGroupBciJis: string;
  batteryPolarity: BatteryPolarityV37;
  recommendedBatterySkus: string[];
  recommendedLubricantSkus: string[];
  recommendedFilterSkus: string[];
  guards: FitmentMechanicalGuardV37[];
  aliases: string[];
  gearOilSpec: string | null;
  ecuadorTechnicalNote: string;
}

export interface DisambiguationFamilyV37 {
  familyKey: string;
  displayModel: string;
  triggerRegexSource: string;
  resolvedWhenRegexSource: string;
  orientativeOilNote: string;
  orientativeBatteryNote: string;
  singleQuestion: string;
  defaultPreviewSkus: string[];
}

export interface ComboByLitersPlanV37 {
  bracket: "<=4.2L" | "4.3-5.2L" | "5.3-7.6L" | ">=8.0L" | "SPECIAL";
  crankcaseLiters: number;
  primaryComboSku: string | null;
  extraLiterSku: string | null;
  extraLiterQty: number;
  filterSku: string | null;
  recommendedSkus: string[];
  summaryLabel: string;
}

export interface FleetResolutionResultV37 {
  normalizedInput: string;
  matchedSpec: VehicleFitmentSpecV37 | null;
  canonicalLabel: string | null;
  detectedYear: number | null;
  needsDisambiguation: boolean;
  disambiguationFamily: DisambiguationFamilyV37 | null;
  activeGuards: FitmentMechanicalGuardV37[];
  explicitInvertedPolarityRequested: boolean;
  comboPlan: ComboByLitersPlanV37 | null;
}

export const ECUADOR_FLEET_FITMENT_2026: readonly VehicleFitmentSpecV37[] = [
  {
    "id": "chev-groove-15",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Groove",
    "generationOrTrim": "1.5 LT / Premier",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "1.5L L2B DOHC 16V",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "LP-LUR-010-C4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "078AO-2841",
      "080AO-2841ST",
      "LP-FIL-019",
      "AA-9322",
      "LP-FIL-009",
      "LP-FIL-017"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "groove",
      "chevrolet groove",
      "grobe",
      "gruv",
      "chevy groove"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Top ventas SUV compacto Ecuador AEADE; usa 4.0L 5W-30 sintético y batería formato LN2 / 42-I."
  },
  {
    "id": "chev-onix-turbo-10",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Onix Turbo 1.0",
    "generationOrTrim": "RS / LTZ / Premier 1.0T",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.0L Turbo CSS Prime 3-Cil",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.75,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "LP-LUR-010-C4",
      "012MN7701-1"
    ],
    "recommendedFilterSkus": [
      "079AOE-10246",
      "LP-FIL-016",
      "080AC-65210",
      "078AO-2841"
    ],
    "guards": [
      "WET_BELT_STRICT_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "onix turbo",
      "onix rs",
      "onix 1.0 turbo",
      "onix rs turbo",
      "onix premier"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "CORREA BAÑADA EN ACEITE: obligatorio 5W-30 100% sintético dexos1; PROHIBIDO 20W-50 o 15W-40."
  },
  {
    "id": "chev-onix-turbo-12",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Onix Turbo 1.2",
    "generationOrTrim": "Hatch / Sedán 1.2T",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.2L Turbo CSS Prime 3-Cil",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "LP-LUR-010-C4",
      "012MN7701-1"
    ],
    "recommendedFilterSkus": [
      "079AOE-10246",
      "LP-FIL-016",
      "080AC-65210",
      "078AO-2841"
    ],
    "guards": [
      "WET_BELT_STRICT_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "onix 1.2",
      "onix 1.2 turbo"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "CORREA BAÑADA EN ACEITE: exclusivo 5W-30 sintético."
  },
  {
    "id": "chev-onix-joy-14",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Onix Joy 1.4",
    "generationOrTrim": "Joy / Prisma 1.4 SPE/4",
    "yearStart": 2017,
    "yearEnd": 2023,
    "engine": "1.4L SPE/4 8V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "LP-LUR-010-C4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3387",
      "LP-FIL-060",
      "080AFP-573"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "onix joy",
      "prisma",
      "onix 1.4",
      "chevrolet prisma",
      "onix",
      "chevrolet onix"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Motor 1.4 SPE/4 correa seca; batería Grupo 42 Invertida."
  },
  {
    "id": "chev-sail-14",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Sail 1.4",
    "generationOrTrim": "1ra Gen 1.4 S-TEC III",
    "yearStart": 2011,
    "yearEnd": 2017,
    "engine": "1.4L 16V S-TEC III",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.7,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "03042-HP",
      "02742HPIS4",
      "03042-HP-I",
      "42HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "LP-LUR-010-C4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "078AO-2841",
      "080AO-2841ST",
      "LP-FIL-019",
      "AA-9322",
      "LP-FIL-009",
      "LP-FIL-017"
    ],
    "guards": [],
    "aliases": [
      "sail 1.4",
      "chevrolet sail 1.4",
      "seil 1.4"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Sedán popular Ecuador; cárter 3.7L, verificar orientación de borne Grupo 42."
  },
  {
    "id": "chev-sail-15",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Sail 1.5",
    "generationOrTrim": "New Sail / All New Sail 1.5",
    "yearStart": 2018,
    "yearEnd": 2026,
    "engine": "1.5L DVVT L2B 16V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "03042-HP",
      "02742HPIS4",
      "03042-HP-I",
      "42HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "LP-LUR-010-C4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "078AO-2841",
      "080AO-2841ST",
      "LP-FIL-019",
      "AA-9322",
      "LP-FIL-009",
      "LP-FIL-017"
    ],
    "guards": [],
    "aliases": [
      "sail 1.5",
      "new sail",
      "all new sail",
      "sail nuevo",
      "sail",
      "chevrolet sail"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Motor L2B 1.5 con cadena; 4.0L 5W-30 y batería Grupo 42."
  },
  {
    "id": "chev-aveo-activo-14",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Aveo Activo",
    "generationOrTrim": "Activo 1.4 / 1.6 3p y 5p",
    "yearStart": 2005,
    "yearEnd": 2014,
    "engine": "1.4L / 1.6L E-TEC II 16V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.75,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3387",
      "LP-FIL-060",
      "080AFP-573"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "aveo activo",
      "abeo activo"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "ALERTA POLARIDAD: Aveo requiere batería Grupo 42 INVERTIDA (-I / 03042-HP-I / 02742HPIS4) por largo de cables."
  },
  {
    "id": "chev-aveo-family-15",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Aveo Family",
    "generationOrTrim": "Family 1.5 8V",
    "yearStart": 2006,
    "yearEnd": 2020,
    "engine": "1.5L SOHC 8V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.75,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3387",
      "LP-FIL-060",
      "080AFP-573"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "aveo family",
      "aveo famili",
      "abeo family",
      "aveo 1.5",
      "aveo",
      "chevrolet aveo"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "ALERTA POLARIDAD: bornes invertidos Grupo 42-I (`03042-HP-I` / `02742HPIS4`)."
  },
  {
    "id": "chev-aveo-emotion-16",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Aveo Emotion",
    "generationOrTrim": "Emotion / GT 1.6 16V",
    "yearStart": 2007,
    "yearEnd": 2019,
    "engine": "1.6L DOHC 16V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3387",
      "LP-FIL-060",
      "080AFP-573"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "aveo emotion",
      "aveo emocion",
      "aveo gt",
      "abeo emocion",
      "aveo 1.6"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "ALERTA POLARIDAD: bornes invertidos Grupo 42-I (`03042-HP-I` 62Ah / `02742HPIS4` Bosch 55Ah)."
  },
  {
    "id": "chev-spark-08",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Spark 0.8",
    "generationOrTrim": "Cronos / 0.8 3-Cil",
    "yearStart": 2004,
    "yearEnd": 2014,
    "engine": "0.8L F8CV 3-Cil",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 2.7,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-30",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7512-4A",
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "078AO-2841",
      "080AO-2841ST",
      "LP-FIL-019",
      "AA-9322",
      "LP-FIL-009",
      "LP-FIL-017"
    ],
    "guards": [],
    "aliases": [
      "spark 0.8",
      "spark cronos",
      "matiz",
      "espark 0.8"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Batería asiática compacta NS40."
  },
  {
    "id": "chev-spark-10",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Spark Life 1.0",
    "generationOrTrim": "Life 1.0 8V",
    "yearStart": 2006,
    "yearEnd": 2019,
    "engine": "1.0L B10S1 4-Cil",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7512-4A",
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "078AO-2841",
      "080AO-2841ST",
      "LP-FIL-019",
      "AA-9322",
      "LP-FIL-009",
      "LP-FIL-017"
    ],
    "guards": [],
    "aliases": [
      "spark life",
      "spark 1.0",
      "espark life",
      "spark",
      "chevrolet spark"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Cárter 3.2L; batería compacta NS40."
  },
  {
    "id": "chev-spark-gt-12",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Spark GT 1.2",
    "generationOrTrim": "Spark GT / Beat / Activ 1.2",
    "yearStart": 2011,
    "yearEnd": 2023,
    "engine": "1.2L S-TEC II 16V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.75,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "030N40-HP-I",
      "027NS40FEIFS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "LP-LUR-010-C4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "078AO-2841",
      "080AO-2841ST",
      "LP-FIL-019",
      "AA-9322",
      "LP-FIL-009",
      "LP-FIL-017"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "spark gt",
      "chevrolet beat",
      "spark activ",
      "espark gt"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Usa 3.75L 5W-30 y batería compacta NS40/N40."
  },
  {
    "id": "chev-corsa-wind",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Corsa Wind",
    "generationOrTrim": "Wind 1.3 / 1.4 / 1.6",
    "yearStart": 1994,
    "yearEnd": 2007,
    "engine": "1.4L / 1.6L MPFI 8V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "038LUB-PC2050-0100"
    ],
    "recommendedFilterSkus": [
      "080AO-3387",
      "LP-FIL-060",
      "080AFP-573"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "corsa wind",
      "corza wind",
      "corsa 1.4",
      "corsa 1.6"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Clásico Ecuador/taxis; batería 42-I."
  },
  {
    "id": "chev-corsa-evolution",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Corsa Evolution",
    "generationOrTrim": "Evolution 1.4 / 1.8 GLS",
    "yearStart": 2002,
    "yearEnd": 2009,
    "engine": "1.4L / 1.8L MPFI 8V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3387",
      "LP-FIL-060",
      "080AFP-573"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "corsa evolution",
      "corsa evolucion",
      "corsa 1.8",
      "corsa",
      "chevrolet corsa"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-optra-18",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Optra 1.8",
    "generationOrTrim": "Design / Advance / Limited 1.8",
    "yearStart": 2004,
    "yearEnd": 2013,
    "engine": "1.8L D-TEC 16V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3387",
      "LP-FIL-060",
      "080AFP-573"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "optra",
      "chevrolet optra",
      "optra 1.8",
      "optra limited"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-vivant-20",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Vivant 2.0",
    "generationOrTrim": "2.0 DOHC 16V",
    "yearStart": 2004,
    "yearEnd": 2010,
    "engine": "2.0L X20SED 16V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3387",
      "LP-FIL-060",
      "080AFP-573"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "vivant",
      "chevrolet vivant",
      "vivan"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Caso real Neon Censo Dic 2026: monovolumen Daewoo/GM 2.0, batería 42-I / 34-I."
  },
  {
    "id": "chev-cruze-18",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Cruze",
    "generationOrTrim": "1.8 Ecotec / 1.4 Turbo",
    "yearStart": 2010,
    "yearEnd": 2019,
    "engine": "1.8L Ecotec / 1.4L Turbo",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "079AOE-10246",
      "LP-FIL-016",
      "080AC-65210",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "cruze",
      "chevrolet cruze",
      "cruz 1.8"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Cárter 4.5L -> Combo 5L 5W-30; batería DIN 65-84Ah."
  },
  {
    "id": "chev-tracker-18",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Tracker 1.8",
    "generationOrTrim": "1ra Gen Tracker 1.8 Ecotec",
    "yearStart": 2013,
    "yearEnd": 2020,
    "engine": "1.8L Ecotec 16V",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "079AOE-10246",
      "LP-FIL-016",
      "080AC-65210",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tracker 1.8",
      "traker 1.8"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-tracker-turbo-12",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Tracker Turbo 1.2",
    "generationOrTrim": "All New Tracker 1.2T",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "1.2L Turbo CSS Prime 3-Cil",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "LP-LUR-010-C4",
      "012MN7701-1"
    ],
    "recommendedFilterSkus": [
      "079AOE-10246",
      "LP-FIL-016",
      "080AC-65210",
      "078AO-2841"
    ],
    "guards": [
      "WET_BELT_STRICT_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tracker turbo",
      "tracker 1.2",
      "traker turbo",
      "nueva tracker"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "CORREA BAÑADA EN ACEITE: exclusivo 5W-30 sintético."
  },
  {
    "id": "chev-captiva-sport-24",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Captiva Sport",
    "generationOrTrim": "2.4 Ecotec / 3.0 V6 (Antigua)",
    "yearStart": 2008,
    "yearEnd": 2017,
    "engine": "2.4L Ecotec / 3.0L V6 SIDI",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "34",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03034-HP",
      "02734HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "079AOE-10246",
      "LP-FIL-016",
      "080AC-65210",
      "078AO-2841"
    ],
    "guards": [],
    "aliases": [
      "captiva sport",
      "captiva 2.4",
      "captiva 3.0"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-captiva-turbo-15",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Captiva Turbo 1.5",
    "generationOrTrim": "All New Captiva XL 1.5T",
    "yearStart": 2019,
    "yearEnd": 2026,
    "engine": "1.5L Turbo LJO DOHC",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "LP-LUR-010-C4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "078AO-2841",
      "080AO-2841ST",
      "LP-FIL-019",
      "AA-9322",
      "LP-FIL-009",
      "LP-FIL-017"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "captiva turbo",
      "captiva 1.5",
      "captiva xl",
      "nueva captiva"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-trailblazer-28d",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Trailblazer 2.8D",
    "generationOrTrim": "2.8 CTDI Duramax 4x4",
    "yearStart": 2013,
    "yearEnd": 2026,
    "engine": "2.8L Duramax Turbo Diésel",
    "fuel": "diesel",
    "segment": "suv",
    "crankcaseLiters": 6.5,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03027-HP-I",
      "02727HPIS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-1539",
      "LP-FIL-010",
      "AA-2662",
      "LP-FIL-033",
      "AA-6127"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "trailblazer",
      "trail blazer",
      "chevrolet trailblazer"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "SUV chasis D-Max/Colorado; lleva Kit 7L Diésel y batería Grupo 27."
  },
  {
    "id": "chev-montana-12t",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Montana 1.2 Turbo",
    "generationOrTrim": "All New Montana RS / Premier 1.2T",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "1.2L Turbo CSS Prime 3-Cil",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "LP-LUR-010-C4",
      "012MN7701-1"
    ],
    "recommendedFilterSkus": [
      "079AOE-10246",
      "LP-FIL-016",
      "080AC-65210",
      "078AO-2841"
    ],
    "guards": [
      "WET_BELT_STRICT_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "montana turbo",
      "montana 1.2",
      "nueva montana"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "CORREA BAÑADA EN ACEITE: exclusivo 5W-30 sintético."
  },
  {
    "id": "chev-montana-18",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Montana 1.8",
    "generationOrTrim": "Montana Clásica 1.8 MPFI",
    "yearStart": 2005,
    "yearEnd": 2018,
    "engine": "1.8L MPFI 8V",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3387",
      "LP-FIL-060",
      "080AFP-573"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "montana 1.8"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-grand-vitara-3p-16",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Grand Vitara 3P 1.6",
    "generationOrTrim": "3 Puertas 1.6 4x4",
    "yearStart": 2000,
    "yearEnd": 2016,
    "engine": "1.6L G16B 16V",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "N40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030N40-HP",
      "027N40FES4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3614",
      "LP-FIL-006",
      "LP-FIL-045",
      "LP-FIL-046",
      "LP-FIL-041",
      "LP-FIL-043"
    ],
    "guards": [],
    "aliases": [
      "grand vitara 3p",
      "gran vitara 3 puertas",
      "vitara 3p 1.6"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-grand-vitara-5p-20",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Grand Vitara 5P 2.0",
    "generationOrTrim": "5 Puertas 2.0 J20A",
    "yearStart": 2000,
    "yearEnd": 2016,
    "engine": "2.0L J20A DOHC 16V",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03042-HP",
      "42HPS4",
      "03055-HD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "080AO-3614",
      "LP-FIL-006",
      "LP-FIL-045",
      "LP-FIL-046",
      "LP-FIL-041",
      "LP-FIL-043"
    ],
    "guards": [],
    "aliases": [
      "grand vitara 5p",
      "gran vitara 5 puertas",
      "grand vitara 2.0"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-grand-vitara-v6",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Grand Vitara V6 / XL7",
    "generationOrTrim": "2.5 V6 / XL7 2.7 V6",
    "yearStart": 2001,
    "yearEnd": 2009,
    "engine": "2.5L H25A / 2.7L H27A V6 24V",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.5,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2C",
      "COMBO-MANNOL-1A",
      "012MN7501-1",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3614",
      "LP-FIL-006",
      "LP-FIL-045",
      "LP-FIL-046",
      "LP-FIL-041",
      "LP-FIL-043"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "grand vitara v6",
      "grand vitara xl7",
      "gran vitara xl7",
      "vitara 2.7"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Motor V6 H25A/H27A requiere 5.5L (Kit 6L o Combo 5L + 1L extra)."
  },
  {
    "id": "chev-grand-vitara-sz-20",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Grand Vitara SZ 2.0",
    "generationOrTrim": "SZ / SZ Next 2.0",
    "yearStart": 2008,
    "yearEnd": 2021,
    "engine": "2.0L J20A DOHC 16V",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614",
      "LP-FIL-006",
      "LP-FIL-045",
      "LP-FIL-046",
      "LP-FIL-041",
      "LP-FIL-043"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "grand vitara sz",
      "gran vitara sz",
      "vitara sz",
      "sz next 2.0",
      "chevrolet grand vitara"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-grand-vitara-sz-24",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Grand Vitara SZ 2.4",
    "generationOrTrim": "SZ 2.4 4x2 / 4x4",
    "yearStart": 2009,
    "yearEnd": 2020,
    "engine": "2.4L J24B VVT 16V",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614",
      "LP-FIL-006",
      "LP-FIL-045",
      "LP-FIL-046",
      "LP-FIL-041",
      "LP-FIL-043"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "grand vitara sz 2.4",
      "vitara sz 2.4"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-vitara-clasico-16",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Vitara Clásico 1.6",
    "generationOrTrim": "3P / 5P Clásico 1.6",
    "yearStart": 1992,
    "yearEnd": 2011,
    "engine": "1.6L G16A/G16B 8V/16V",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "038LUB-PC2050-0100"
    ],
    "recommendedFilterSkus": [
      "080AO-3614",
      "LP-FIL-006",
      "LP-FIL-045",
      "LP-FIL-046",
      "LP-FIL-041",
      "LP-FIL-043"
    ],
    "guards": [],
    "aliases": [
      "vitara clasico",
      "chevrolet vitara 1.6",
      "suzuki sidekick",
      "vitara",
      "chevrolet vitara"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-luv-22-23",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Luv 2.2 / 2.3",
    "generationOrTrim": "Luv 2200 / 2300 Clásica",
    "yearStart": 1990,
    "yearEnd": 2005,
    "engine": "2.2L C22NE / 2.3L 4ZD1 Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "015MS04-20W50"
    ],
    "recommendedFilterSkus": [
      "078AO-1539",
      "LP-FIL-010",
      "AA-2662",
      "LP-FIL-033",
      "AA-6127"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "chevrolet luv",
      "luv 2.2",
      "luv 2.3",
      "luv 2300",
      "camioneta luv"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-luv-dmax-24-gas",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Luv D-Max 2.4 Gasolina",
    "generationOrTrim": "Luv D-Max / D-Max 2.4 Gasolina",
    "yearStart": 2005,
    "yearEnd": 2019,
    "engine": "2.4L C24SE / 2.4 DOHC Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "078AO-1539",
      "LP-FIL-010",
      "AA-2662",
      "LP-FIL-033",
      "AA-6127"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "d-max 2.4",
      "dmax 2.4",
      "luv dmax 2.4",
      "d-max gasolina 2.4",
      "dimax 2.4"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Motor gasolina 4 cilindros 4.8L -> Combo 5L 10W-40/20W-50; jamás cotizar 15W-40 diésel."
  },
  {
    "id": "chev-luv-dmax-35-v6",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Luv D-Max 3.5 V6 Gasolina",
    "generationOrTrim": "Luv D-Max 3.5 V6 4x4",
    "yearStart": 2005,
    "yearEnd": 2014,
    "engine": "3.5L 6VE1 V6 24V Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 6.0,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2C",
      "COMBO-MANNOL-1A",
      "012MN7501-1",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "078AO-1539",
      "LP-FIL-010",
      "AA-2662",
      "LP-FIL-033",
      "AA-6127"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "d-max 3.5",
      "luv d-max 3.5",
      "dmax v6",
      "d-max v6",
      "luv dmax 3.5v6",
      "dimax 3.5"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "CÁRTER 6.0L GASOLINA: cotizar Kit 6L COMBO-MANNOL-2C 10W-40 ($65.90) o 5L+1L; jamás combo chico 4L ni diésel."
  },
  {
    "id": "chev-luv-dmax-30d",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Luv D-Max 3.0 Diésel",
    "generationOrTrim": "Luv D-Max 3.0 TD / CRDi 4JH1/4JJ1",
    "yearStart": 2005,
    "yearEnd": 2014,
    "engine": "3.0L 4JH1-TC / 4JJ1 Turbo Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2A",
      "COMBO-MANNOL-2B",
      "012MN7104-5A"
    ],
    "recommendedFilterSkus": [
      "078AO-1539",
      "LP-FIL-010",
      "AA-2662",
      "LP-FIL-033",
      "AA-6127"
    ],
    "guards": [],
    "aliases": [
      "luv d-max 3.0",
      "luv dmax diesel",
      "dmax 3.0 2011",
      "dmx 4x4 diesel"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-dmax-crdi-25",
    "wave": 1,
    "make": "Chevrolet",
    "model": "D-Max CRDi 2.5",
    "generationOrTrim": "D-Max CRDi / RT50 2.5 Bi-Turbo/TD",
    "yearStart": 2014,
    "yearEnd": 2025,
    "engine": "2.5L 4JK1-TCX CRDi Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-1539",
      "LP-FIL-010",
      "AA-2662",
      "LP-FIL-033",
      "AA-6127"
    ],
    "guards": [],
    "aliases": [
      "d-max 2.5",
      "dmax 2.5",
      "dimax 2.5",
      "d-max crdi 2.5",
      "d-max",
      "dmax",
      "chevrolet d-max",
      "chevrolet dmax"
    ],
    "gearOilSpec": "Caja manual 75W-90 GL-4 (3.0L) / Diferencial 80W-90 o 85W-140 LSD",
    "ecuadorTechnicalNote": "Cárter 7.0L -> Kit Exacto 4x4 7L (COMBO-MANNOL-2B 5W-40 o 2A 15W-40)."
  },
  {
    "id": "chev-dmax-premier-30",
    "wave": 1,
    "make": "Chevrolet",
    "model": "D-Max Hi-Ride / Premier 3.0",
    "generationOrTrim": "CRDi 3.0 / Hi-Ride / Premier",
    "yearStart": 2015,
    "yearEnd": 2026,
    "engine": "3.0L 4JJ1-TCX / 4JJ3-TCX CRDi",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.5,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-1539",
      "LP-FIL-010",
      "AA-2662",
      "LP-FIL-033",
      "AA-6127"
    ],
    "guards": [],
    "aliases": [
      "d-max 3.0",
      "dmax 3.0",
      "d-max hi-ride",
      "d-max premier",
      "dimax 3.0",
      "dmax diesel"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Cárter 7.0-7.5L -> Kit 7L MANNOL 5W-40 Sintético o 15W-40 + batería Grupo 27 HP."
  },
  {
    "id": "chev-n200-n300",
    "wave": 1,
    "make": "Chevrolet",
    "model": "N200 / N300",
    "generationOrTrim": "Move / Work 1.2 Cargo & Pasajeros",
    "yearStart": 2010,
    "yearEnd": 2022,
    "engine": "1.2L B12D1 / LAQ 16V",
    "fuel": "gasolina",
    "segment": "van",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "078AO-2841",
      "080AO-2841ST",
      "LP-FIL-019",
      "AA-9322",
      "LP-FIL-009",
      "LP-FIL-017"
    ],
    "guards": [],
    "aliases": [
      "n300",
      "n200",
      "chevrolet n300",
      "n300 max",
      "n300 work"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-n400-max",
    "wave": 1,
    "make": "Chevrolet",
    "model": "N400 Max",
    "generationOrTrim": "N400 / Tornado Van 1.5",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.5L LAR DOHC 16V",
    "fuel": "gasolina",
    "segment": "van",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "LP-LUR-010-C4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "078AO-2841",
      "080AO-2841ST",
      "LP-FIL-019",
      "AA-9322",
      "LP-FIL-009",
      "LP-FIL-017"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "n400",
      "n400 max",
      "tornado van"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-forsa-1-2",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Forsa 1 / Forsa 2",
    "generationOrTrim": "Suzuki Forsa 1.0 / 1.3",
    "yearStart": 1990,
    "yearEnd": 2003,
    "engine": "1.0L G10 / 1.3L G13A Carburado/MPFI",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.3,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "038LUB-PC2050-0100"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "forsa",
      "forsa 1",
      "forsa 2",
      "chevrolet forsa"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Clásico ecuatoriano; usa 20W-50 y batería NS40."
  },
  {
    "id": "chev-trooper",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Trooper",
    "generationOrTrim": "Isuzu / Chevrolet Trooper 2.6 / 3.2 V6",
    "yearStart": 1988,
    "yearEnd": 2002,
    "engine": "2.6L 4ZE1 / 3.2L 6VD1 V6 Gasolina",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.5,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2C",
      "COMBO-MANNOL-1A",
      "012MN7501-1",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "LP-FIL-032",
      "LP-FIL-044",
      "078AO-1539"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "trooper",
      "isuzu trooper",
      "chevrolet trooper",
      "truper"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Caso real Neon Censo Dic 2026: SUV clásico 4x4, batería Grupo 24/27 (jamás 55Ah compacta) y 5-6L aceite."
  },
  {
    "id": "chev-rodeo",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Rodeo",
    "generationOrTrim": "Rodeo 2.6 / 3.2 V6 4x4",
    "yearStart": 1993,
    "yearEnd": 2005,
    "engine": "2.6L 4ZE1 / 3.2L 6VD1 V6",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.5,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2C",
      "COMBO-MANNOL-1A",
      "012MN7501-1",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "LP-FIL-032",
      "LP-FIL-044",
      "078AO-1539"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "chevrolet rodeo",
      "isuzu rodeo",
      "rodeo v6"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-silverado-tahoe",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Silverado / Tahoe",
    "generationOrTrim": "5.3 V8 Vortec / EcoTec3",
    "yearStart": 2005,
    "yearEnd": 2026,
    "engine": "5.3L V8 EcoTec3",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 6.0,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "079AOE-10246",
      "LP-FIL-016",
      "080AC-65210",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "silverado",
      "tahoe",
      "chevrolet tahoe",
      "chevrolet silverado"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "V8 6.0-7.5L 5W-30 sintético y batería DIN H7/66-HP o Grupo 34."
  },
  {
    "id": "kia-soluto-14",
    "wave": 1,
    "make": "Kia",
    "model": "Soluto",
    "generationOrTrim": "1.4 Xcite / Smart",
    "yearStart": 2019,
    "yearEnd": 2026,
    "engine": "1.4L Kappa MPI 94HP",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "soluto",
      "kia soluto",
      "soluto 1.4"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Top ventas sedán Ecuador; cárter 3.5L 5W-30 y batería Grupo 42 Invertida."
  },
  {
    "id": "kia-sonet-15",
    "wave": 1,
    "make": "Kia",
    "model": "Sonet",
    "generationOrTrim": "1.5 Smartstream MPI",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "1.5L Smartstream 113HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "sonet",
      "kia sonet",
      "sonet 1.5"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-picanto-10-11",
    "wave": 1,
    "make": "Kia",
    "model": "Picanto 1.0 / 1.1",
    "generationOrTrim": "Morning / Picanto 1.0-1.1",
    "yearStart": 2005,
    "yearEnd": 2026,
    "engine": "1.0L Kappa 3-Cil / 1.1L Epsilon",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "030N40-HP-I",
      "027NS40FEIFS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "picanto 1.0",
      "picanto 1.1",
      "kia morning",
      "picanto"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-picanto-125",
    "wave": 1,
    "make": "Kia",
    "model": "Picanto 1.25",
    "generationOrTrim": "R / Ion / X-Line / Cross 1.25",
    "yearStart": 2012,
    "yearEnd": 2026,
    "engine": "1.25L Kappa MPI 4-Cil",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "030N40-HP-I",
      "027NS40FEIFS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "picanto r",
      "picanto x-line",
      "picanto cross",
      "picanto 1.25"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-rio-stylus-15",
    "wave": 1,
    "make": "Kia",
    "model": "Rio Stylus 1.5",
    "generationOrTrim": "Stylus 1.5 Taxi / Particular",
    "yearStart": 2002,
    "yearEnd": 2014,
    "engine": "1.5L MI-Tech 16V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "rio stylus",
      "kia stylus",
      "rio estilus"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-rio-r-14",
    "wave": 1,
    "make": "Kia",
    "model": "Rio R / Xcite 1.4",
    "generationOrTrim": "Rio R / UB 1.4 Gamma",
    "yearStart": 2011,
    "yearEnd": 2018,
    "engine": "1.4L Gamma MPI",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "rio r",
      "kia rio r",
      "rio xcite",
      "rio 1.4"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-rio-mexicano-16",
    "wave": 1,
    "make": "Kia",
    "model": "Rio Mexicano / SC 1.6",
    "generationOrTrim": "Rio 4 / Rio 5 / X-Line 1.4-1.6",
    "yearStart": 2018,
    "yearEnd": 2025,
    "engine": "1.6L Gamma MPI / 1.4L Kappa",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.6,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "rio mexicano",
      "rio x-line",
      "kia rio 1.6",
      "kia rio 2019",
      "kia k3"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-cerato-16",
    "wave": 1,
    "make": "Kia",
    "model": "Cerato / Forte 1.6",
    "generationOrTrim": "Cerato Forte / Koup / Pro 1.6",
    "yearStart": 2007,
    "yearEnd": 2025,
    "engine": "1.6L Gamma MPI",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.6,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "cerato",
      "kia cerato",
      "kia forte",
      "cerato 1.6"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-cerato-20",
    "wave": 1,
    "make": "Kia",
    "model": "Cerato / Forte 2.0",
    "generationOrTrim": "Cerato 2.0 Nu MPI",
    "yearStart": 2010,
    "yearEnd": 2024,
    "engine": "2.0L Nu MPI",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "cerato 2.0",
      "forte 2.0"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-seltos-16",
    "wave": 1,
    "make": "Kia",
    "model": "Seltos 1.6",
    "generationOrTrim": "Seltos 1.6 / 1.5 MPI",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.6L Gamma MPI / 1.5L Smartstream",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "seltos",
      "kia seltos",
      "seltos 1.6"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-seltos-14t",
    "wave": 1,
    "make": "Kia",
    "model": "Seltos 1.4 Turbo",
    "generationOrTrim": "Seltos 1.4 T-GDI",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.4L Kappa T-GDI",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "seltos turbo",
      "seltos 1.4"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-sportage-active-20",
    "wave": 1,
    "make": "Kia",
    "model": "Sportage Active 2.0",
    "generationOrTrim": "Active / Wagon 2.0 Beta II",
    "yearStart": 2005,
    "yearEnd": 2016,
    "engine": "2.0L Beta II 16V",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "012MN7512-4A",
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "sportage active",
      "esportage active",
      "sportage 2011"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-sportage-r-gas",
    "wave": 1,
    "make": "Kia",
    "model": "Sportage R 2.0 Gasolina",
    "generationOrTrim": "Revolution / Sportage R 2.0",
    "yearStart": 2011,
    "yearEnd": 2017,
    "engine": "2.0L Theta II / Nu MPI",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "sportage r",
      "sportage revolution",
      "esportage r",
      "sportage",
      "kia sportage"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-sportage-r-crdi",
    "wave": 1,
    "make": "Kia",
    "model": "Sportage R 2.0 CRDi Diésel",
    "generationOrTrim": "Sportage R / Active 2.0 CRDi",
    "yearStart": 2007,
    "yearEnd": 2018,
    "engine": "2.0L R-Engine CRDi Diésel",
    "fuel": "diesel",
    "segment": "suv",
    "crankcaseLiters": 6.5,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03027-HP-I",
      "02727HPIS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "sportage diesel",
      "sportage crdi",
      "sportage r diesel"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Versión diésel lleva 6.5-8.0L según cárter -> Kit 7L Diésel y batería Grupo 27."
  },
  {
    "id": "kia-sportage-gt-ql",
    "wave": 1,
    "make": "Kia",
    "model": "Sportage GT Line / QL 2.0",
    "generationOrTrim": "All New Sportage QL 2.0",
    "yearStart": 2016,
    "yearEnd": 2022,
    "engine": "2.0L Nu MPI 154HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "sportage gt",
      "sportage gt line",
      "sportage ql"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-sportage-nq5",
    "wave": 1,
    "make": "Kia",
    "model": "Sportage NQ5",
    "generationOrTrim": "NQ5 2.0 / 1.6T / Híbrida",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "2.0L Smartstream / 1.6L T-GDI HEV",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "sportage nq5",
      "nueva sportage",
      "sportage hibrida"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-carens",
    "wave": 1,
    "make": "Kia",
    "model": "Carens",
    "generationOrTrim": "1.8 / 2.0 Rondó",
    "yearStart": 2002,
    "yearEnd": 2025,
    "engine": "2.0L Nu / 1.5L Smartstream",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "kia carens",
      "carens"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-soul",
    "wave": 1,
    "make": "Kia",
    "model": "Soul",
    "generationOrTrim": "1.6 Gamma MPI",
    "yearStart": 2009,
    "yearEnd": 2024,
    "engine": "1.6L Gamma MPI",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.6,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "kia soul",
      "soul 1.6"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-sorento-gas",
    "wave": 1,
    "make": "Kia",
    "model": "Sorento Gasolina",
    "generationOrTrim": "2.4 / 3.3 / 3.5 V6",
    "yearStart": 2004,
    "yearEnd": 2026,
    "engine": "2.4L Theta II / 3.5L V6",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "sorento gasolina",
      "sorento 2.4",
      "sorento v6",
      "kia sorento"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-sorento-crdi",
    "wave": 1,
    "make": "Kia",
    "model": "Sorento CRDi Diésel",
    "generationOrTrim": "2.2 / 2.5 CRDi",
    "yearStart": 2003,
    "yearEnd": 2023,
    "engine": "2.2L / 2.5L CRDi Turbo Diésel",
    "fuel": "diesel",
    "segment": "suv",
    "crankcaseLiters": 6.7,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03027-HP-I",
      "02727HPIS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "sorento diesel",
      "sorento crdi"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-carnival",
    "wave": 1,
    "make": "Kia",
    "model": "Carnival / Sedona",
    "generationOrTrim": "3.3 / 3.5 V6 & 2.2 CRDi",
    "yearStart": 2006,
    "yearEnd": 2026,
    "engine": "3.5L V6 / 2.2L CRDi",
    "fuel": "gasolina",
    "segment": "van",
    "crankcaseLiters": 5.7,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03027-HP-I",
      "02727HPIS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "kia carnival",
      "carnival",
      "kia sedona"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-niro-hybrid",
    "wave": 1,
    "make": "Kia",
    "model": "Niro Hybrid",
    "generationOrTrim": "1.6 GDI HEV",
    "yearStart": 2018,
    "yearEnd": 2026,
    "engine": "1.6L Kappa GDI Hybrid",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "030N40-HP-I",
      "027NS40FEIFS4"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "kia niro",
      "niro",
      "niro hibrido"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-ev5-ev6",
    "wave": 1,
    "make": "Kia",
    "model": "EV5 / EV6 / EV9",
    "generationOrTrim": "100% Eléctrico E-GMP",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "Motor Síncrono 100% Eléctrico EV",
    "fuel": "ev",
    "segment": "suv",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "kia ev5",
      "kia ev6",
      "kia ev9",
      "ev5",
      "ev6"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "100% ELÉCTRICO: prohibido cotizar aceite o filtro de motor; solo batería auxiliar 12V o refrigerante especial."
  },
  {
    "id": "kia-pregio",
    "wave": 1,
    "make": "Kia",
    "model": "Pregio / Grand Pregio",
    "generationOrTrim": "2.7 / 3.0 J2/JT Diésel",
    "yearStart": 1998,
    "yearEnd": 2016,
    "engine": "2.7L J2 / 3.0L JT Diésel",
    "fuel": "diesel",
    "segment": "van",
    "crankcaseLiters": 7.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2A",
      "COMBO-MANNOL-2B",
      "012MN7104-5A"
    ],
    "recommendedFilterSkus": [
      "LP-FIL-028",
      "LP-FIL-027",
      "080AO-3593"
    ],
    "guards": [],
    "aliases": [
      "kia pregio",
      "pregio",
      "grand pregio"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-k2700-k3000",
    "wave": 1,
    "make": "Kia",
    "model": "K2700 / K3000",
    "generationOrTrim": "Camioncito Kia K2700 / K3000S 2.7D",
    "yearStart": 2000,
    "yearEnd": 2026,
    "engine": "2.7L J2 / 2.5L A2 CRDi Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.8,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "LP-FIL-028",
      "LP-FIL-027",
      "080AO-3593"
    ],
    "guards": [],
    "aliases": [
      "k2700",
      "k3000",
      "kia k2700",
      "kia k3000",
      "camioncito kia"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-grand-i10",
    "wave": 1,
    "make": "Hyundai",
    "model": "Grand i10",
    "generationOrTrim": "1.0 / 1.25 Kappa Hatch & Sedán",
    "yearStart": 2014,
    "yearEnd": 2026,
    "engine": "1.0L / 1.2L Kappa MPI",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "030N40-HP-I",
      "027NS40FEIFS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "grand i10",
      "gran i10",
      "hyundai i10",
      "i10"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-atos-eon",
    "wave": 1,
    "make": "Hyundai",
    "model": "Atos / Eon",
    "generationOrTrim": "Atos Prime 1.0-1.1 / Eon 0.8",
    "yearStart": 1999,
    "yearEnd": 2019,
    "engine": "1.0L / 1.1L Epsilon / 0.8L",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "030N40-HP-I",
      "027NS40FEIFS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "atos",
      "atos prime",
      "hyundai eon",
      "eon"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-accent-verna",
    "wave": 1,
    "make": "Hyundai",
    "model": "Accent Verna / Gyro",
    "generationOrTrim": "1.3 / 1.5 Alpha Clásico",
    "yearStart": 1996,
    "yearEnd": 2011,
    "engine": "1.5L Alpha 12V/16V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "accent verna",
      "hyundai verna",
      "accent gyro",
      "accent clasico"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-accent-rb-solaris",
    "wave": 1,
    "make": "Hyundai",
    "model": "Accent RB / Solaris / All New",
    "generationOrTrim": "1.4 / 1.6 Gamma MPI",
    "yearStart": 2011,
    "yearEnd": 2026,
    "engine": "1.4L / 1.6L Gamma / Smartstream",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.6,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "accent",
      "hyundai accent",
      "hiunday accent",
      "accent rb",
      "accent solaris",
      "all new accent"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-elantra",
    "wave": 1,
    "make": "Hyundai",
    "model": "Elantra",
    "generationOrTrim": "1.6 / 1.8 / 2.0 MPI",
    "yearStart": 2001,
    "yearEnd": 2026,
    "engine": "1.6L Gamma / 1.8L-2.0L Nu",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "elantra",
      "hyundai elantra",
      "avante"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-creta",
    "wave": 1,
    "make": "Hyundai",
    "model": "Creta / Creta Grand",
    "generationOrTrim": "1.6 / 1.5 MPI & Grand 2.0",
    "yearStart": 2016,
    "yearEnd": 2026,
    "engine": "1.5L / 1.6L / 2.0L MPI",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "creta",
      "hyundai creta",
      "creta grand"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-venue",
    "wave": 1,
    "make": "Hyundai",
    "model": "Venue",
    "generationOrTrim": "1.6 Smartstream",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.6L Smartstream",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "venue",
      "hyundai venue"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-kona-gas-hev",
    "wave": 1,
    "make": "Hyundai",
    "model": "Kona / Kona Hybrid",
    "generationOrTrim": "2.0 / 1.6T / 1.6 HEV",
    "yearStart": 2019,
    "yearEnd": 2026,
    "engine": "1.6L GDI Hybrid / 2.0L",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "kona",
      "hyundai kona",
      "kona hibrido"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-kona-ev-ioniq",
    "wave": 1,
    "make": "Hyundai",
    "model": "Kona EV / Ioniq 5",
    "generationOrTrim": "100% Eléctrico",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "Motor 100% Eléctrico EV",
    "fuel": "ev",
    "segment": "suv",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "kona electrico",
      "kona ev",
      "ioniq 5",
      "ioniq ev"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-tucson-clasico-gas",
    "wave": 1,
    "make": "Hyundai",
    "model": "Tucson Clásico 2.0 / 2.7",
    "generationOrTrim": "1ra Gen JM Gasolina",
    "yearStart": 2005,
    "yearEnd": 2014,
    "engine": "2.0L Beta II / 2.7L V6",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "012MN7512-4A",
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tucson clasico",
      "tucson 2008",
      "tucson 2.0"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-tucson-crdi",
    "wave": 1,
    "make": "Hyundai",
    "model": "Tucson 2.0 CRDi Diésel",
    "generationOrTrim": "JM / ix / TL 2.0 CRDi",
    "yearStart": 2005,
    "yearEnd": 2021,
    "engine": "2.0L D4EA / R-Engine CRDi Diésel",
    "fuel": "diesel",
    "segment": "suv",
    "crankcaseLiters": 6.2,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03027-HP-I",
      "02727HPIS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tucson diesel",
      "tucson crdi"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-tucson-ix",
    "wave": 1,
    "make": "Hyundai",
    "model": "Tucson ix / ix35",
    "generationOrTrim": "2.0 / 2.4 Theta II",
    "yearStart": 2010,
    "yearEnd": 2016,
    "engine": "2.0L / 2.4L Theta II",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tucson ix",
      "tucson ix35",
      "ix35"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-tucson-tl-nx4",
    "wave": 1,
    "make": "Hyundai",
    "model": "Tucson TL / NX4",
    "generationOrTrim": "All New Tucson 2.0 / 1.6T / Hybrid",
    "yearStart": 2016,
    "yearEnd": 2026,
    "engine": "2.0L Nu / 1.6L T-GDI",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tucson tl",
      "tucson nx4",
      "all new tucson",
      "nueva tucson",
      "tucson",
      "hyundai tucson"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-santa-fe-gas",
    "wave": 1,
    "make": "Hyundai",
    "model": "Santa Fe Gasolina",
    "generationOrTrim": "2.4 / 2.7 / 3.3 / 3.5 V6",
    "yearStart": 2002,
    "yearEnd": 2026,
    "engine": "2.4L / 3.3L-3.5L V6",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "santa fe",
      "hyundai santa fe",
      "santafe gasolina"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-santa-fe-crdi",
    "wave": 1,
    "make": "Hyundai",
    "model": "Santa Fe 2.2 CRDi Diésel",
    "generationOrTrim": "2.2 CRDi Turbo Diésel",
    "yearStart": 2006,
    "yearEnd": 2023,
    "engine": "2.2L D4EB / R2.2 CRDi",
    "fuel": "diesel",
    "segment": "suv",
    "crankcaseLiters": 6.5,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03027-HP-I",
      "02727HPIS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "santa fe diesel",
      "santa fe crdi"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-terracan-29",
    "wave": 1,
    "make": "Hyundai",
    "model": "Terracan 2.9 CRDi",
    "generationOrTrim": "2.9 CRDi / 2.5 TD 4x4",
    "yearStart": 2001,
    "yearEnd": 2008,
    "engine": "2.9L J3 CRDi Turbo Diésel",
    "fuel": "diesel",
    "segment": "suv",
    "crankcaseLiters": 6.8,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2A",
      "COMBO-MANNOL-2B",
      "012MN7104-5A"
    ],
    "recommendedFilterSkus": [
      "LP-FIL-028",
      "LP-FIL-027",
      "080AO-3593"
    ],
    "guards": [],
    "aliases": [
      "terracan",
      "hyundai terracan",
      "terracan 2.9"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-h1-starex",
    "wave": 1,
    "make": "Hyundai",
    "model": "H-1 / Starex / Staria",
    "generationOrTrim": "2.5 CRDi D4CB / 2.2 CRDi",
    "yearStart": 2001,
    "yearEnd": 2026,
    "engine": "2.5L D4CB CRDi Turbo Diésel",
    "fuel": "diesel",
    "segment": "van",
    "crankcaseLiters": 7.4,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "LP-FIL-028",
      "LP-FIL-027",
      "080AO-3593"
    ],
    "guards": [],
    "aliases": [
      "hyundai h1",
      "h-1",
      "starex",
      "hyundai starex",
      "staria"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-porter-h100",
    "wave": 1,
    "make": "Hyundai",
    "model": "H-100 / Porter",
    "generationOrTrim": "Camioncito H-100 / Porter 2.5D",
    "yearStart": 1998,
    "yearEnd": 2026,
    "engine": "2.5L D4BB / D4CB Turbo Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.5,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "LP-FIL-028",
      "LP-FIL-027",
      "080AO-3593"
    ],
    "guards": [],
    "aliases": [
      "h100",
      "h-100",
      "hyundai porter",
      "porter"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-sonata-veloster",
    "wave": 1,
    "make": "Hyundai",
    "model": "Sonata / i20 / i30",
    "generationOrTrim": "2.0 / 2.4 / Hybrid",
    "yearStart": 2006,
    "yearEnd": 2024,
    "engine": "2.0L / 2.4L GDI/MPI",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.3,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "hyundai sonata",
      "sonata",
      "hyundai i20",
      "hyundai i30"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "gwm-poer-20d",
    "wave": 2,
    "make": "GWM",
    "model": "Poer 2.0 TDI",
    "generationOrTrim": "4x2 / 4x4 Manual y Automática ZF",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "2.0L GW4D20M Turbo Diésel 161HP",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 5.8,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03027-HP-I",
      "02727HPIS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "012MN7909-5",
      "012MN7909-1",
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "poer",
      "gwm poer",
      "great wall poer",
      "power camioneta"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Motor 4D20M con DPF: cárter ~5.5-6.0L, ideal MANNOL Diésel TDI 5W-30 ACEA C3 (012MN7909-5 + 1L) o Kit 5W-40."
  },
  {
    "id": "gwm-wingle-5-20d",
    "wave": 2,
    "make": "Great Wall",
    "model": "Wingle 5 2.0 Diésel",
    "generationOrTrim": "2.0 TDI / 2.8 TC Diésel",
    "yearStart": 2011,
    "yearEnd": 2025,
    "engine": "2.0L GW4D20 / 2.8L GW2.8TC Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 5.8,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [],
    "aliases": [
      "wingle 5 diesel",
      "wingle diesel",
      "wimgle 5 diesel",
      "wingle",
      "great wall wingle",
      "wingle 5"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "gwm-wingle-5-gas",
    "wave": 2,
    "make": "Great Wall",
    "model": "Wingle 5 Gasolina",
    "generationOrTrim": "2.2 / 2.4 Mitsubishi 4G69 Gasolina",
    "yearStart": 2011,
    "yearEnd": 2026,
    "engine": "2.4L 4G69S4N / 2.2L 491QE Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "wingle 5 gasolina",
      "wingle 2.4",
      "wingle 2.2",
      "wingle gasolina"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "gwm-wingle-7-20d",
    "wave": 2,
    "make": "Great Wall",
    "model": "Wingle 7 2.0 Diésel",
    "generationOrTrim": "2.0 TDI 141HP 4x2/4x4",
    "yearStart": 2019,
    "yearEnd": 2026,
    "engine": "2.0L GW4D20D Turbo Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [],
    "aliases": [
      "wingle 7",
      "great wall wingle 7",
      "wimgle 7"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "haval-jolion-15t",
    "wave": 2,
    "make": "Haval",
    "model": "Jolion",
    "generationOrTrim": "1.5T DCT & Jolion Hybrid HEV",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "1.5L GW4G15K Turbo / 1.5L DHT HEV",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jolion",
      "haval jolion",
      "joliom",
      "jolion hibrido"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "haval-h6",
    "wave": 2,
    "make": "Haval",
    "model": "H6",
    "generationOrTrim": "2.0T 3ra Gen / H6 GT / H6 Hybrid",
    "yearStart": 2015,
    "yearEnd": 2026,
    "engine": "2.0L GW4N20 / GW4C20B Turbo & 1.5T HEV",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "haval h6",
      "h6",
      "haval h6 hibrido",
      "h6 gt"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "haval-h5-gas",
    "wave": 2,
    "make": "Haval",
    "model": "H5 / Great Wall H5 Gasolina",
    "generationOrTrim": "2.4 4G69 / 2.0T Gasolina 4x2 y 4x4",
    "yearStart": 2011,
    "yearEnd": 2026,
    "engine": "2.4L Mitsubishi 4G69 / 2.0L Turbo",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "haval h5",
      "great wall h5",
      "h5 2.4",
      "haval h3"
    ],
    "gearOilSpec": "Caja manual 75W-90 GL-4 (012MN8108-4 / 012MN8108-1) y diferencial 80W-90 GL-5 (012MN8106-4)",
    "ecuadorTechnicalNote": "Caso real Neon Censo Dic 2026: caja de cambios usa 75W-90 GL-4 y diferencial 80W-90 GL-5."
  },
  {
    "id": "haval-h5-diesel",
    "wave": 2,
    "make": "Haval",
    "model": "H5 2.0 TDI Diésel",
    "generationOrTrim": "2.0 GW4D20 Turbo Diésel",
    "yearStart": 2012,
    "yearEnd": 2025,
    "engine": "2.0L GW4D20 Turbo Diésel",
    "fuel": "diesel",
    "segment": "suv",
    "crankcaseLiters": 5.8,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [],
    "aliases": [
      "haval h5 diesel",
      "great wall h5 diesel"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "haval-m4-h2",
    "wave": 2,
    "make": "Haval",
    "model": "M4 / H1 / H2",
    "generationOrTrim": "M4 1.5 VVT & H2 1.5T",
    "yearStart": 2014,
    "yearEnd": 2022,
    "engine": "1.5L GW4G15 / 1.5L Turbo",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "haval m4",
      "great wall m4",
      "haval h2",
      "haval h1"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "gwm-tank-300",
    "wave": 2,
    "make": "GWM",
    "model": "Tank 300",
    "generationOrTrim": "2.0T 4x4 & Tank 300 Hybrid",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "2.0L E20CB Turbo 217HP / HEV",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tank 300",
      "gwm tank 300",
      "haval tank 300"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "SUV 4x4 gasolina/híbrido (JAMÁS clasificar como camión Serie 300)."
  },
  {
    "id": "chery-tiggo-2",
    "wave": 2,
    "make": "Chery",
    "model": "Tiggo 2 / Tiggo 2 Pro",
    "generationOrTrim": "1.5 Acteco & 1.0T",
    "yearStart": 2017,
    "yearEnd": 2026,
    "engine": "1.5L SQRD4G15B / 1.0L Turbo",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tiggo 2",
      "tiggo 2 pro",
      "tigo 2",
      "tigo 2 pro",
      "chery tiggo 2"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chery-tiggo-3",
    "wave": 2,
    "make": "Chery",
    "model": "Tiggo 3",
    "generationOrTrim": "1.6 / 2.0 DVVT",
    "yearStart": 2010,
    "yearEnd": 2022,
    "engine": "1.6L SQRE4G16 / 2.0L Acteco",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tiggo 3",
      "tigo 3",
      "chery tiggo"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chery-tiggo-4-pro",
    "wave": 2,
    "make": "Chery",
    "model": "Tiggo 4 / Tiggo 4 Pro",
    "generationOrTrim": "1.5 / 1.5T / MHEV",
    "yearStart": 2019,
    "yearEnd": 2026,
    "engine": "1.5L Acteco / 1.5L Turbo 48V MHEV",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.7,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tiggo 4",
      "tiggo 4 pro",
      "tigo 4",
      "tiggo 5x"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chery-tiggo-7-pro",
    "wave": 2,
    "make": "Chery",
    "model": "Tiggo 7 Pro",
    "generationOrTrim": "1.5T / MHEV / PHEV / Max",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.5L Turbo SQRE4T15C / 1.6L TGDI",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.7,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tiggo 7",
      "tiggo 7 pro",
      "tigo 7",
      "tiggo 7 pro max"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chery-tiggo-8-pro",
    "wave": 2,
    "make": "Chery",
    "model": "Tiggo 8 Pro",
    "generationOrTrim": "1.6T TGDI / 2.0T / e+ PHEV",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "1.6L TGDI Kunpeng 194HP / 1.5T PHEV",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tiggo 8",
      "tiggo 8 pro",
      "tigo 8",
      "tiggo 8 pro max"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chery-arrizo-5",
    "wave": 2,
    "make": "Chery",
    "model": "Arrizo 5 / Arrizo 5 Pro",
    "generationOrTrim": "1.5 DVVT / 1.5T",
    "yearStart": 2017,
    "yearEnd": 2025,
    "engine": "1.5L SQRD4G15B",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.3,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "arrizo 5",
      "arrizo",
      "chery arrizo",
      "arizo 5"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chery-qq",
    "wave": 2,
    "make": "Chery",
    "model": "QQ / QQ3",
    "generationOrTrim": "0.8 / 1.1 Acteco",
    "yearStart": 2006,
    "yearEnd": 2018,
    "engine": "0.8L / 1.1L SQR372/472",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [],
    "aliases": [
      "chery qq",
      "qq3"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chery-q22-karry",
    "wave": 2,
    "make": "Chery",
    "model": "Practivan / Q22 / Karry",
    "generationOrTrim": "Camioncito y Van Chery Q22 / Yoki 1.1-1.5",
    "yearStart": 2011,
    "yearEnd": 2026,
    "engine": "1.2L / 1.3L / 1.5L Acteco",
    "fuel": "gasolina",
    "segment": "van",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [],
    "aliases": [
      "camioncito chery",
      "chery practivan",
      "practivan",
      "chery q22",
      "karry",
      "chery karry",
      "chery yoki"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Caso real Neon Censo Dic 2026 ('camioncito Chery'): utilitario liviano 12V gasolina, usa batería compacta NS40/N40 o 42-HP (jamás 24V pesado)."
  },
  {
    "id": "jac-js2-s2",
    "wave": 2,
    "make": "JAC",
    "model": "JS2 / S2",
    "generationOrTrim": "1.5 VVT Green Jet",
    "yearStart": 2016,
    "yearEnd": 2026,
    "engine": "1.5L HFC4GB2.3D 111HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2863",
      "LP-FIL-003",
      "AA-3038",
      "LP-FIL-036"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jac s2",
      "jac js2",
      "js2",
      "s2 1.5"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jac-js3-s3",
    "wave": 2,
    "make": "JAC",
    "model": "JS3 / S3",
    "generationOrTrim": "1.6 VVT",
    "yearStart": 2015,
    "yearEnd": 2026,
    "engine": "1.6L HFC4GB3.3D 118HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2863",
      "LP-FIL-003",
      "AA-3038",
      "LP-FIL-036"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jac s3",
      "jac js3",
      "js3"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jac-js4-s4",
    "wave": 2,
    "make": "JAC",
    "model": "JS4 / S4",
    "generationOrTrim": "1.5 Turbo / 1.6",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.5L Turbo HFC4GB2.4E 147HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.3,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2863",
      "LP-FIL-003",
      "AA-3038",
      "LP-FIL-036"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jac s4",
      "jac js4",
      "js4"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jac-js6-js8",
    "wave": 2,
    "make": "JAC",
    "model": "JS6 / JS8",
    "generationOrTrim": "1.5 TGDI DCT",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "1.5L TGDI 180HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2863",
      "LP-FIL-003",
      "AA-3038",
      "LP-FIL-036"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jac js6",
      "jac js8",
      "js6",
      "js8"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jac-refine",
    "wave": 2,
    "make": "JAC",
    "model": "Refine",
    "generationOrTrim": "M3 / M4 Gasolina & 1.9/2.0 CTI Diésel",
    "yearStart": 2012,
    "yearEnd": 2026,
    "engine": "2.0L Gasolina / 2.0L CTI Diésel",
    "fuel": "diesel",
    "segment": "van",
    "crankcaseLiters": 6.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-2863",
      "LP-FIL-003",
      "AA-3038",
      "LP-FIL-036"
    ],
    "guards": [],
    "aliases": [
      "jac refine",
      "refine"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jac-sunray",
    "wave": 2,
    "make": "JAC",
    "model": "Sunray",
    "generationOrTrim": "Furgoneta / Buseta 2.7-2.8 CTI Diésel",
    "yearStart": 2014,
    "yearEnd": 2026,
    "engine": "2.8L HFC4DA1 / 2.7L CTI Diésel",
    "fuel": "diesel",
    "segment": "van",
    "crankcaseLiters": 6.8,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-2863",
      "LP-FIL-003",
      "AA-3038",
      "LP-FIL-036"
    ],
    "guards": [],
    "aliases": [
      "jac sunray",
      "sunray"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jac-t6-gas",
    "wave": 2,
    "make": "JAC",
    "model": "T6 2.0 Gasolina",
    "generationOrTrim": "2.0 VVT / 2.0T Gasolina",
    "yearStart": 2016,
    "yearEnd": 2025,
    "engine": "2.0L VVT HFC4GA3",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2863",
      "LP-FIL-003",
      "AA-3038",
      "LP-FIL-036"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jac t6 gasolina",
      "t6 gasolina",
      "t6 2.0 gasolina"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jac-t6-t8-diesel",
    "wave": 2,
    "make": "JAC",
    "model": "T6 / T8 / T8 Pro / T9 Diésel",
    "generationOrTrim": "2.0 CTI Turbo Diésel 4x2/4x4",
    "yearStart": 2017,
    "yearEnd": 2026,
    "engine": "2.0L CTI HFC4DB2-1D1 Common Rail",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.8,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "012MN7909-5",
      "012MN7909-1",
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A"
    ],
    "recommendedFilterSkus": [
      "078AO-2863",
      "LP-FIL-003",
      "AA-3038",
      "LP-FIL-036"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30"
    ],
    "aliases": [
      "jac t8",
      "t8 pro",
      "jac t9",
      "jac t6 diesel",
      "t8",
      "t9"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Cárter 6.5-7.0L -> Kit 7L Diésel (5W-40 / 5W-30 TDI ACEA C3)."
  },
  {
    "id": "dongfeng-rich-6-diesel",
    "wave": 2,
    "make": "Dongfeng",
    "model": "Rich 6 / Rich 7 Diésel",
    "generationOrTrim": "2.5 ZD25T5 / 2.3 M9T Turbo Diésel 4x4",
    "yearStart": 2019,
    "yearEnd": 2026,
    "engine": "2.5L Nissan-ZD25T5 / 2.3L M9T Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.5,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-9617",
      "080AO-3614ST",
      "AA-11113",
      "080AC-25091",
      "080AFP-4102"
    ],
    "guards": [],
    "aliases": [
      "rich 6",
      "dongfeng rich 6",
      "dong feng rich 6",
      "rich 7",
      "dongfeng rich 7",
      "zna rich"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Motor tecnología Nissan ZD25/Renault M9T 6.0-7.0L -> Kit 7L MANNOL 5W-40 o 15W-40."
  },
  {
    "id": "dongfeng-rich-gas",
    "wave": 2,
    "make": "Dongfeng",
    "model": "Rich / Rich 6 Gasolina",
    "generationOrTrim": "2.4 Gasolina 4x2/4x4",
    "yearStart": 2014,
    "yearEnd": 2025,
    "engine": "2.4L 2TZD Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "080AO-9617",
      "080AO-3614ST",
      "AA-11113",
      "080AC-25091",
      "080AFP-4102"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "rich 6 gasolina",
      "dongfeng rich gasolina",
      "zna rich 2.4"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "dongfeng-mage-huge-ax7",
    "wave": 2,
    "make": "Dongfeng",
    "model": "Mage / Huge / Aeolus AX7 / T5 Evo",
    "generationOrTrim": "1.5T Mach Power / Hybrid",
    "yearStart": 2018,
    "yearEnd": 2026,
    "engine": "1.5L Turbo Mach Power 197HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "dongfeng mage",
      "dongfeng huge",
      "aeolus ax7",
      "forthing t5 evo",
      "dongfeng sx5",
      "dongfeng sx6"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "dfsk-glory-500",
    "wave": 2,
    "make": "DFSK",
    "model": "Glory 500",
    "generationOrTrim": "1.5 SFG15A",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "1.5L SFG15A 114HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "glory 500",
      "dfsk 500",
      "dfsk glory 500"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "dfsk-glory-560",
    "wave": 2,
    "make": "DFSK",
    "model": "Glory 560",
    "generationOrTrim": "1.8 SFG18 / 1.5T",
    "yearStart": 2019,
    "yearEnd": 2026,
    "engine": "1.8L SFG18 137HP / 1.5L Turbo",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.3,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "glory 560",
      "dfsk 560",
      "dfsk glory 560"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "dfsk-glory-580-ix5",
    "wave": 2,
    "make": "DFSK",
    "model": "Glory 580 / IX5",
    "generationOrTrim": "1.5 Turbo / 1.8",
    "yearStart": 2018,
    "yearEnd": 2026,
    "engine": "1.5L Turbo SFG15T 148HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "glory 580",
      "dfsk 580",
      "glory ix5",
      "dfsk ix5"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "dfsk-c35-c37-k01",
    "wave": 2,
    "make": "DFSK",
    "model": "C35 / C37 / K01 / K05 / K07",
    "generationOrTrim": "Furgonetas y Minicamiones DFSK 1.2-1.5",
    "yearStart": 2013,
    "yearEnd": 2026,
    "engine": "1.5L DK15 / 1.2L DK12 Gasolina",
    "fuel": "gasolina",
    "segment": "van",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [],
    "aliases": [
      "dfsk c37",
      "dfsk c35",
      "dfsk k01",
      "dfsk k05",
      "dfsk k07",
      "furgoneta dfsk"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jetour-x70",
    "wave": 2,
    "make": "Jetour",
    "model": "X70",
    "generationOrTrim": "1.5 Turbo Acteco 3 Filas",
    "yearStart": 2019,
    "yearEnd": 2026,
    "engine": "1.5L Turbo SQRE4T15C 147HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.7,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jetour x70",
      "x70",
      "yetur x70"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jetour-x70-plus",
    "wave": 2,
    "make": "Jetour",
    "model": "X70 Plus",
    "generationOrTrim": "1.5T / 1.6T TGDI",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "1.5L Turbo / 1.6L TGDI",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.7,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jetour x70 plus",
      "x70 plus"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jetour-x90-plus",
    "wave": 2,
    "make": "Jetour",
    "model": "X90 Plus",
    "generationOrTrim": "1.6T / 2.0T TGDI",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "1.6L / 2.0L TGDI Kunpeng",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jetour x90",
      "x90 plus"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jetour-dashing",
    "wave": 2,
    "make": "Jetour",
    "model": "Dashing",
    "generationOrTrim": "1.5T / 1.6T TGDI DCT",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "1.5L Turbo / 1.6L TGDI 194HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.7,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jetour dashing",
      "dashing",
      "dachin"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jetour-t2-traveller",
    "wave": 2,
    "make": "Jetour",
    "model": "T2 Traveller",
    "generationOrTrim": "2.0T TGDI 4WD XWD",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "2.0L TGDI Kunpeng 250HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jetour t2",
      "t2 traveller",
      "jetour traveller"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "changan-alsvin",
    "wave": 2,
    "make": "Changan",
    "model": "Alsvin",
    "generationOrTrim": "1.4 / 1.5 BlueCore",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.4L / 1.5L BlueCore VVT",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "alsvin",
      "changan alsvin",
      "alsbin"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "changan-cs15",
    "wave": 2,
    "make": "Changan",
    "model": "CS15",
    "generationOrTrim": "1.5 BlueCore",
    "yearStart": 2017,
    "yearEnd": 2025,
    "engine": "1.5L JL473QF 105HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "cs15",
      "changan cs15"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "changan-cs35-plus",
    "wave": 2,
    "make": "Changan",
    "model": "CS35 / CS35 Plus",
    "generationOrTrim": "1.6 BlueCore & 1.4T NE",
    "yearStart": 2015,
    "yearEnd": 2026,
    "engine": "1.4L Turbo BlueCore NE / 1.6L",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "cs35",
      "cs35 plus",
      "changan cs35"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "changan-cs55-plus",
    "wave": 2,
    "make": "Changan",
    "model": "CS55 Plus",
    "generationOrTrim": "1.5T BlueCore NE 185HP",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.5L Turbo BlueCore NE",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "cs55",
      "cs55 plus",
      "changan cs55"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "changan-uni-t-k",
    "wave": 2,
    "make": "Changan",
    "model": "UNI-T / UNI-K",
    "generationOrTrim": "1.5T / 2.0T BlueCore",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "1.5L / 2.0L TGDI BlueCore",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "changan uni-t",
      "uni-t",
      "uni-k",
      "changan uni-k"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "changan-hunter-19d",
    "wave": 2,
    "make": "Changan",
    "model": "Hunter 1.9 / 2.0 Diésel",
    "generationOrTrim": "1.9 Turbo Diésel D20TCIE 4x2/4x4",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.9L Kunming Yunnei D20TCIE 150HP",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "012MN7909-5",
      "012MN7909-1",
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A"
    ],
    "recommendedFilterSkus": [
      "078AO-2863",
      "LP-FIL-003",
      "AA-3038",
      "LP-FIL-036"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30"
    ],
    "aliases": [
      "changan hunter",
      "hunter diesel",
      "hunter 1.9"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Cárter 7.0L -> Kit 7L Diésel (5W-30 TDI ACEA C3 o 5W-40)."
  },
  {
    "id": "changan-hunter-gas-reev",
    "wave": 2,
    "make": "Changan",
    "model": "Hunter 2.4T Gasolina / REEV",
    "generationOrTrim": "2.4T Gasolina & Nueva Hunter REEV 2.0T",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "2.4L 4K22D4T / 2.0L JL486ZQ5 REEV",
    "fuel": "phev",
    "segment": "pickup",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "hunter gasolina",
      "hunter reev",
      "hunter 2.0t"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "changan-star-truck",
    "wave": 2,
    "make": "Changan",
    "model": "V3 / V5 / Star Truck / MD201",
    "generationOrTrim": "Furgonetas y Camioncitos Changan 1.2-1.5",
    "yearStart": 2014,
    "yearEnd": 2026,
    "engine": "1.2L / 1.5L E-Power Gasolina",
    "fuel": "gasolina",
    "segment": "van",
    "crankcaseLiters": 3.6,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [],
    "aliases": [
      "changan star",
      "star truck",
      "changan md201",
      "changan v3",
      "changan v5"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "deepal-s07-s05",
    "wave": 2,
    "make": "Deepal",
    "model": "S07 / S05",
    "generationOrTrim": "E-MAX EV Puro vs Max REEV (Rango Extendido)",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "EV Puro o Extensor 1.5L JL473QJ REEV",
    "fuel": "phev",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "deepal",
      "deepal s07",
      "deepal s05"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Si es versión EV pura no lleva aceite de motor; si es REEV (rango extendido) usa 4.0L sintético para el generador 1.5L."
  },
  {
    "id": "byd-yuan-pro-ev",
    "wave": 2,
    "make": "BYD",
    "model": "Yuan Pro EV",
    "generationOrTrim": "100% Eléctrico Blade Battery",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "Motor Síncrono 130kW 100% Eléctrico",
    "fuel": "ev",
    "segment": "suv",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "byd yuan pro",
      "yuan pro",
      "byd yuan",
      "yuan plus"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "100% ELÉCTRICO (Top AEADE EV Ecuador): PROHIBIDO cotizar aceite o filtro de motor."
  },
  {
    "id": "byd-seagull-ev",
    "wave": 2,
    "make": "BYD",
    "model": "Seagull EV",
    "generationOrTrim": "Dolphin Mini / Seagull 100% Eléctrico",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "Motor Síncrono 55kW 100% Eléctrico",
    "fuel": "ev",
    "segment": "auto",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "byd seagull",
      "seagull",
      "dolphin mini"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "byd-dolphin-ev",
    "wave": 2,
    "make": "BYD",
    "model": "Dolphin EV",
    "generationOrTrim": "100% Eléctrico Blade Battery",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "Motor Síncrono 70-150kW 100% Eléctrico",
    "fuel": "ev",
    "segment": "auto",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "byd dolphin",
      "dolphin ev"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "byd-tang-seal-ev",
    "wave": 2,
    "make": "BYD",
    "model": "Tang EV / Seal EV / Han EV",
    "generationOrTrim": "100% Eléctrico",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "Dual Motor AWD 100% Eléctrico",
    "fuel": "ev",
    "segment": "suv",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "byd tang",
      "byd seal",
      "byd han"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "byd-song-plus-dmi",
    "wave": 2,
    "make": "BYD",
    "model": "Song Plus DM-i / Song Pro DM-i",
    "generationOrTrim": "Híbrido Enchufable PHEV 1.5L",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "1.5L Xiaoyun Plug-in Hybrid DM-i",
    "fuel": "phev",
    "segment": "suv",
    "crankcaseLiters": 3.9,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "byd song",
      "song plus",
      "song pro",
      "song dmi"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "PHEV DM-i SÍ tiene motor térmico 1.5L: lleva ~3.9L 0W-20 / 5W-30 sintético."
  },
  {
    "id": "byd-shark-dmo",
    "wave": 2,
    "make": "BYD",
    "model": "Shark DM-O",
    "generationOrTrim": "Pickup Híbrida Enchufable PHEV 1.5T",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "1.5L Turbo Xiaoyun DM-O PHEV 430HP",
    "fuel": "phev",
    "segment": "pickup",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "byd shark",
      "shark phev",
      "camioneta byd shark"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Pickup PHEV DM-O con motor térmico 1.5T: sí usa aceite sintético."
  },
  {
    "id": "swm-g01-g01f",
    "wave": 2,
    "make": "SWM",
    "model": "G01 / G01F",
    "generationOrTrim": "1.5 Turbo Brilliance/SWM",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.5L Turbo DG15T 154HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "swm g01",
      "swm g01f",
      "shineray g01"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "swm-g03f",
    "wave": 2,
    "make": "SWM",
    "model": "G03F / G03",
    "generationOrTrim": "1.5 Aspirado 7 Pasajeros",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "1.5L DG15 110HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "swm g03",
      "swm g03f",
      "g03 2024",
      "shineray g03"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Caso real Neon Censo Dic 2026 (SWM G03 2024 Manta): 4.2L 5W-30 sintético COMBO-MANNOL-1B."
  },
  {
    "id": "swm-g05-pro",
    "wave": 2,
    "make": "SWM",
    "model": "G05 / G05 Pro",
    "generationOrTrim": "1.5T / 2.0 7 Pasajeros",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "1.5L Turbo DG15T / 2.0L",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "swm g05",
      "swm g05 pro"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "shineray-x30",
    "wave": 2,
    "make": "Shineray",
    "model": "X30 / X30L",
    "generationOrTrim": "Furgoneta Minivan Shineray 1.3 / 1.5",
    "yearStart": 2016,
    "yearEnd": 2026,
    "engine": "1.3L / 1.5L DLCG14 Gasolina",
    "fuel": "gasolina",
    "segment": "van",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [],
    "aliases": [
      "shineray x30",
      "x30",
      "furgoneta shineray"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Minivan comercial 4 ruedas (NO confundir con moto Shineray)."
  },
  {
    "id": "shineray-t30-t50",
    "wave": 2,
    "make": "Shineray",
    "model": "T30 / T32 / T50 / T52",
    "generationOrTrim": "Camioncito Utilitario Shineray Gasolina",
    "yearStart": 2017,
    "yearEnd": 2026,
    "engine": "1.5L / 1.6L SWD16M Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03042-HP",
      "42HPS4",
      "03055-HD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [],
    "aliases": [
      "shineray t30",
      "shineray t50",
      "shineray t32",
      "shineray t52",
      "camioncito shineray"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "foton-tunland-20d",
    "wave": 2,
    "make": "Foton",
    "model": "Tunland G7 / G9 / S / V7 / V9",
    "generationOrTrim": "2.0 TDI Aucan / 2.8 Cummins ISF 4x4",
    "yearStart": 2014,
    "yearEnd": 2026,
    "engine": "2.0L Aucan 4F20TC / 2.8L Cummins ISF",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.5,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [],
    "aliases": [
      "tunland",
      "foton tunland",
      "tunland g7",
      "tunland g9",
      "tunland v7",
      "tunland v9"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "foton-view-cs2",
    "wave": 2,
    "make": "Foton",
    "model": "View CS2 / C2 / Toano",
    "generationOrTrim": "Furgoneta 2.8 Cummins Diésel",
    "yearStart": 2014,
    "yearEnd": 2026,
    "engine": "2.8L Cummins ISF Diésel",
    "fuel": "diesel",
    "segment": "van",
    "crankcaseLiters": 6.8,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [],
    "aliases": [
      "foton view",
      "view cs2",
      "foton toano",
      "buseta foton"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jmc-vigus-boarding",
    "wave": 2,
    "make": "JMC",
    "model": "Vigus / Vigus Pro / Boarding",
    "generationOrTrim": "Camioneta JMC 2.4 / 2.5 / 2.8 / 2.0 Turbo Diésel",
    "yearStart": 2013,
    "yearEnd": 2026,
    "engine": "2.4L Ford Puma / 2.8L JX493 / 2.0L Puma Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.8,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [],
    "aliases": [
      "jmc vigus",
      "vigus",
      "jmc boarding",
      "camioneta jmc",
      "jmc 2.4",
      "jmc 2.8"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Caso real Neon Censo Dic 2026 (Camioneta JMC 2.4 Diésel): lleva 6.5-7.5L -> Kit 7L Diésel COMBO-MANNOL-2A/2B."
  },
  {
    "id": "baic-x25-x35-u5",
    "wave": 2,
    "make": "BAIC",
    "model": "X25 / X35 / U5 Plus",
    "generationOrTrim": "1.5 Aspirado y 1.5T",
    "yearStart": 2017,
    "yearEnd": 2026,
    "engine": "1.5L A151 / A151R1 Turbo",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "baic x25",
      "baic x35",
      "baic u5",
      "u5 plus"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "baic-x55-bj40",
    "wave": 2,
    "make": "BAIC",
    "model": "X55 II / BJ40 Plus",
    "generationOrTrim": "1.5T Magic Core / 2.0T 4x4",
    "yearStart": 2019,
    "yearEnd": 2026,
    "engine": "1.5L TGDI 185HP / 2.0L Turbo",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "baic x55",
      "baic bj40",
      "bj40"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "geely-gx3-pro",
    "wave": 2,
    "make": "Geely",
    "model": "GX3 Pro",
    "generationOrTrim": "1.5 DVVT",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "1.5L JLC-4G15C 102HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "gx3",
      "gx3 pro",
      "geely gx3"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "geely-coolray",
    "wave": 2,
    "make": "Geely",
    "model": "Coolray",
    "generationOrTrim": "1.5 Turbo 3-Cil / 4-Cil BHE15",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.5L TD NordThor / Volvo-Geely 172HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "coolray",
      "geely coolray",
      "culray"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "geely-azkarra-okavango",
    "wave": 2,
    "make": "Geely",
    "model": "Azkarra / Okavango / Starray",
    "generationOrTrim": "1.5T 48V MHEV & 2.0T",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "1.5L TD MHEV / 2.0L TD Drive-E",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "geely azkarra",
      "azkarra",
      "okavango",
      "geely okavango",
      "geely starray"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "mg-zs-zx",
    "wave": 2,
    "make": "MG",
    "model": "ZS / ZX",
    "generationOrTrim": "1.5 NSE & 1.3 Turbo",
    "yearStart": 2018,
    "yearEnd": 2026,
    "engine": "1.5L NSE 114HP / 1.3L Turbo",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.1,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "mg zs",
      "mg zx",
      "morris garages zs"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "mg-5-gt",
    "wave": 2,
    "make": "MG",
    "model": "MG5 / MG GT",
    "generationOrTrim": "1.5 VTi-Tech & 1.5 Turbo",
    "yearStart": 2019,
    "yearEnd": 2026,
    "engine": "1.5L 113HP / 1.5L Turbo 160HP",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.1,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "mg5",
      "mg 5",
      "mg gt"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "mg-rx5-hs",
    "wave": 2,
    "make": "MG",
    "model": "RX5 / HS",
    "generationOrTrim": "1.5 Turbo NetBlue / 2.0T",
    "yearStart": 2019,
    "yearEnd": 2026,
    "engine": "1.5L Turbo SGE 162HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "mg rx5",
      "mg hs"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "mg-zs-ev-mg4",
    "wave": 2,
    "make": "MG",
    "model": "ZS EV / MG4 Electric / Marvel R",
    "generationOrTrim": "100% Eléctrico",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "Motor 100% Eléctrico EV",
    "fuel": "ev",
    "segment": "suv",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "mg zs ev",
      "mg4",
      "mg marvel r"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "omoda-c5",
    "wave": 2,
    "make": "Omoda",
    "model": "C5",
    "generationOrTrim": "1.5T CVT & 1.6T DCT",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "1.5L Turbo / 1.6L TGDI Acteco",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.7,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "omoda c5",
      "omoda 5"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "omoda-e5-ev",
    "wave": 2,
    "make": "Omoda",
    "model": "E5 EV",
    "generationOrTrim": "100% Eléctrico",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "Motor Síncrono 150kW 100% Eléctrico",
    "fuel": "ev",
    "segment": "suv",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "omoda e5",
      "omoda electrico"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jaecoo-j7",
    "wave": 2,
    "make": "Jaecoo",
    "model": "J7",
    "generationOrTrim": "1.6T TGDI AWD & J7 PHEV",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "1.6L TGDI Kunpeng 183HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jaecoo j7",
      "jaecoo 7",
      "yaecoo j7"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "zx-terralord-grandtiger",
    "wave": 2,
    "make": "ZX Auto",
    "model": "Terralord / Grandtiger / Grandlion",
    "generationOrTrim": "2.5 ZD25 / 2.4T Isuzu/Nissan Diésel & 2.4 Gas",
    "yearStart": 2012,
    "yearEnd": 2026,
    "engine": "2.5L Turbo Diésel / 2.4L 4G69 Gasolina",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.5,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [],
    "aliases": [
      "terralord",
      "zx auto",
      "grandtiger",
      "grand tiger",
      "grandlion"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "zotye-lifan-soueast",
    "wave": 2,
    "make": "Zotye",
    "model": "Zotye T600 / Nomad & Lifan X60 / Foison",
    "generationOrTrim": "1.3 / 1.5T / 1.8 Gasolina",
    "yearStart": 2009,
    "yearEnd": 2021,
    "engine": "1.5L / 1.8L Gasolina",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "zotye t600",
      "zotye nomad",
      "lifan x60",
      "lifan foison",
      "soueast dx7"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-hilux-27-gas",
    "wave": 3,
    "make": "Toyota",
    "model": "Hilux 2.7 Gasolina",
    "generationOrTrim": "2.7 VVT-i 2TR-FE 4x2 y 4x4",
    "yearStart": 2006,
    "yearEnd": 2026,
    "engine": "2.7L 2TR-FE VVT-i Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 5.6,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-2825",
      "080AO-9566",
      "LP-FIL-002",
      "LP-FIL-036",
      "078AO-8",
      "079AFE-268"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "hilux 2.7",
      "hilux gasolina",
      "hilux 4x2 gasolina"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "CÁRTER 5.6L GASOLINA: cotizar Combo 5L 5W-30 + 1L extra (o Kit 6L COMBO-MANNOL-2C 10W-40); JAMÁS 15W-40 diésel."
  },
  {
    "id": "toy-hilux-gd-diesel",
    "wave": 3,
    "make": "Toyota",
    "model": "Hilux 2.4 / 2.8 GD Diésel",
    "generationOrTrim": "Revo 2.4 2GD-FTV & 2.8 1GD-FTV",
    "yearStart": 2016,
    "yearEnd": 2026,
    "engine": "2.4L 2GD-FTV / 2.8L 1GD-FTV Turbo Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.5,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-2825",
      "080AO-9566",
      "LP-FIL-002",
      "LP-FIL-036",
      "078AO-8",
      "079AFE-268"
    ],
    "guards": [],
    "aliases": [
      "hilux 2.4",
      "hilux 2.8",
      "hilux revo",
      "hilux gd",
      "hilux",
      "toyota hilux"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Cárter 7.5L -> Kit 7L MANNOL 5W-40 Turbo Diésel (o 5W-30 TDI si equipa DPF)."
  },
  {
    "id": "toy-hilux-kd-diesel",
    "wave": 3,
    "make": "Toyota",
    "model": "Hilux 2.5 / 3.0 KD Diésel",
    "generationOrTrim": "Vigo 2.5 2KD-FTV & 3.0 1KD-FTV D-4D",
    "yearStart": 2005,
    "yearEnd": 2016,
    "engine": "2.5L 2KD-FTV / 3.0L 1KD-FTV D-4D",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2A",
      "COMBO-MANNOL-2B",
      "012MN7104-5A"
    ],
    "recommendedFilterSkus": [
      "080AO-2825",
      "080AO-9566",
      "LP-FIL-002",
      "LP-FIL-036",
      "078AO-8",
      "079AFE-268"
    ],
    "guards": [],
    "aliases": [
      "hilux 2.5",
      "hilux 3.0",
      "hilux vigo",
      "hilux d4d"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-hilux-clasica-22-24",
    "wave": 3,
    "make": "Toyota",
    "model": "Hilux Clásica 2.2 / 2.4",
    "generationOrTrim": "22R / 4Y Gasolina & 2L/3L Diésel",
    "yearStart": 1990,
    "yearEnd": 2005,
    "engine": "2.4L 22R / 2.2L 4Y Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "015MS04-20W50"
    ],
    "recommendedFilterSkus": [
      "080AO-2825",
      "080AO-9566",
      "LP-FIL-002",
      "LP-FIL-036",
      "078AO-8",
      "079AFE-268"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "hilux 22r",
      "hilux 2.2",
      "hilux 98",
      "toyota stout",
      "stout 2200"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-fortuner-27-gas",
    "wave": 3,
    "make": "Toyota",
    "model": "Fortuner 2.7 Gasolina",
    "generationOrTrim": "2.7 VVT-i 2TR-FE",
    "yearStart": 2007,
    "yearEnd": 2026,
    "engine": "2.7L 2TR-FE Gasolina",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.6,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-2825",
      "080AO-9566",
      "LP-FIL-002",
      "LP-FIL-036",
      "078AO-8",
      "079AFE-268"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "fortuner 2.7",
      "fortuner gasolina"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-fortuner-diesel",
    "wave": 3,
    "make": "Toyota",
    "model": "Fortuner 2.8 / 3.0 Diésel",
    "generationOrTrim": "3.0 1KD-FTV & 2.8 1GD-FTV",
    "yearStart": 2007,
    "yearEnd": 2026,
    "engine": "2.8L 1GD-FTV / 3.0L 1KD-FTV Diésel",
    "fuel": "diesel",
    "segment": "suv",
    "crankcaseLiters": 7.5,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-2825",
      "080AO-9566",
      "LP-FIL-002",
      "LP-FIL-036",
      "078AO-8",
      "079AFE-268"
    ],
    "guards": [],
    "aliases": [
      "fortuner diesel",
      "fortuner 2.8",
      "fortuner 3.0",
      "fortuner",
      "toyota fortuner"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-fortuner-prado-v6",
    "wave": 3,
    "make": "Toyota",
    "model": "Fortuner 4.0 V6 / Land Cruiser Prado",
    "generationOrTrim": "4.0 V6 1GR-FE / 3.4 5VZ-FE & Prado 3.0D",
    "yearStart": 1998,
    "yearEnd": 2026,
    "engine": "4.0L 1GR-FE V6 Gasolina",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 6.1,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03027-HP-I",
      "02727HPIS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-2825",
      "080AO-9566",
      "LP-FIL-002",
      "LP-FIL-036",
      "078AO-8",
      "079AFE-268"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "fortuner v6",
      "fortuner 4.0",
      "prado",
      "land cruiser prado",
      "toyota prado"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-yaris",
    "wave": 3,
    "make": "Toyota",
    "model": "Yaris",
    "generationOrTrim": "Sedán / Hatchback / Fastback / Sport 1.3-1.5",
    "yearStart": 2000,
    "yearEnd": 2026,
    "engine": "1.3L 2NZ-FE / 1.5L 1NZ-FE & 2NR-FE",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.7,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-2825",
      "LP-FIL-002"
    ],
    "guards": [],
    "aliases": [
      "yaris",
      "llaris",
      "toyota yaris",
      "yaris fastback",
      "yaris nitro"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-yaris-cross",
    "wave": 3,
    "make": "Toyota",
    "model": "Yaris Cross",
    "generationOrTrim": "1.5 Gasolina & 1.5 Hybrid HEV",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "1.5L 2NR-VE / 2NR-VEX Hybrid",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-2825",
      "LP-FIL-002"
    ],
    "guards": [],
    "aliases": [
      "yaris cross",
      "llaris cross"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-corolla-gas",
    "wave": 3,
    "make": "Toyota",
    "model": "Corolla Gasolina",
    "generationOrTrim": "1.6 / 1.8 2ZR-FE / 2.0 Dynamic Force",
    "yearStart": 1995,
    "yearEnd": 2026,
    "engine": "1.8L 2ZR-FE / 2.0L M20A-FKS",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03042-HP",
      "42HPS4",
      "03055-HD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-2825",
      "LP-FIL-002"
    ],
    "guards": [],
    "aliases": [
      "corolla gasolina",
      "toyota corolla 1.8",
      "corola",
      "corolla",
      "toyota corolla"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-corolla-hybrid",
    "wave": 3,
    "make": "Toyota",
    "model": "Corolla / Corolla Cross Hybrid",
    "generationOrTrim": "1.8 2ZR-FXE Hybrid HEV & Prius",
    "yearStart": 2010,
    "yearEnd": 2026,
    "engine": "1.8L 2ZR-FXE Hybrid Synergy Drive",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-2825",
      "LP-FIL-002"
    ],
    "guards": [],
    "aliases": [
      "corolla cross",
      "corolla hibrido",
      "corolla cross hibrido",
      "prius",
      "prius c"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-corolla-cross-20",
    "wave": 3,
    "make": "Toyota",
    "model": "Corolla Cross 2.0 Gasolina",
    "generationOrTrim": "2.0 Dynamic Force",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "2.0L M20A-FKS 168HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.4,
    "comboTier": "COMBO_5L",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-2825",
      "LP-FIL-002"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "corolla cross 2.0",
      "corolla cross gasolina"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-rav4-gas",
    "wave": 3,
    "make": "Toyota",
    "model": "RAV4 Gasolina",
    "generationOrTrim": "2.0 / 2.4 / 2.5 Gasolina",
    "yearStart": 2001,
    "yearEnd": 2026,
    "engine": "2.0L M20A / 2.4L 2AZ-FE / 2.5L 2AR-FE",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.4,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7709-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-2825",
      "LP-FIL-002"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "rav4 gasolina",
      "rav 4 2.0",
      "rav4 2.4",
      "rav4",
      "toyota rav4"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-rav4-hybrid",
    "wave": 3,
    "make": "Toyota",
    "model": "RAV4 Hybrid",
    "generationOrTrim": "2.5 A25A-FXS Hybrid HEV",
    "yearStart": 2019,
    "yearEnd": 2026,
    "engine": "2.5L Dynamic Force Hybrid",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-2825",
      "LP-FIL-002"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "rav4 hibrida",
      "rav4 hybrid",
      "rav 4 hibrido"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-rush-avanza",
    "wave": 3,
    "make": "Toyota",
    "model": "Rush / Avanza",
    "generationOrTrim": "1.5 2NR-VE 3 Filas",
    "yearStart": 2007,
    "yearEnd": 2026,
    "engine": "1.5L 2NR-VE / 3SZ-VE",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-2825",
      "LP-FIL-002"
    ],
    "guards": [],
    "aliases": [
      "toyota rush",
      "rush",
      "avanza",
      "toyota avanza"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-raize-agya",
    "wave": 3,
    "make": "Toyota",
    "model": "Raize / Agya",
    "generationOrTrim": "1.2 WA-VE / 1.0T",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "1.2L 3-Cil WA-VE / 1.0L Turbo",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.6,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-2825",
      "LP-FIL-002"
    ],
    "guards": [],
    "aliases": [
      "raize",
      "toyota raize",
      "agya",
      "toyota agya"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-hiace",
    "wave": 3,
    "make": "Toyota",
    "model": "Hiace",
    "generationOrTrim": "2.5 / 3.0 KD & 2.8 1GD Turbo Diésel",
    "yearStart": 2005,
    "yearEnd": 2026,
    "engine": "2.8L 1GD-FTV / 3.0L 1KD-FTV Diésel",
    "fuel": "diesel",
    "segment": "van",
    "crankcaseLiters": 7.2,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-2825",
      "080AO-9566",
      "LP-FIL-002",
      "LP-FIL-036",
      "078AO-8",
      "079AFE-268"
    ],
    "guards": [],
    "aliases": [
      "hiace",
      "toyota hiace",
      "furgoneta toyota"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "suz-swift",
    "wave": 3,
    "make": "Suzuki",
    "model": "Swift / Swift Hybrid",
    "generationOrTrim": "1.2 K12 / 1.4 K14 / 1.6 Sport & 1.2 SHVS Hybrid",
    "yearStart": 2005,
    "yearEnd": 2026,
    "engine": "1.2L K12M/Z12E / 1.4L Boosterjet",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.3,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "swift",
      "suzuki swift",
      "suift",
      "swift hibrido"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "suz-dzire",
    "wave": 3,
    "make": "Suzuki",
    "model": "Dzire",
    "generationOrTrim": "1.2 K12M Sedán",
    "yearStart": 2018,
    "yearEnd": 2026,
    "engine": "1.2L Dualjet K12N",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.3,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "dzire",
      "suzuki dzire",
      "swift dzire"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "suz-baleno",
    "wave": 3,
    "make": "Suzuki",
    "model": "Baleno",
    "generationOrTrim": "1.4 K14B & New Baleno 1.5 K15B (y 1.6 Clásico)",
    "yearStart": 1996,
    "yearEnd": 2026,
    "engine": "1.4L K14B / 1.5L K15B",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.7,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "baleno",
      "suzuki baleno",
      "esteem"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "suz-alto-celerio-spresso",
    "wave": 3,
    "make": "Suzuki",
    "model": "Alto / Celerio / S-Presso",
    "generationOrTrim": "Alto 800 (0.8) / K10 (1.0) / Celerio / S-Presso 1.0",
    "yearStart": 2008,
    "yearEnd": 2026,
    "engine": "0.8L F8D / 1.0L K10B-K10C 3-Cil",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 2.9,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "suzuki alto",
      "alto 800",
      "alto k10",
      "celerio",
      "s-presso",
      "spresso",
      "espreso"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "suz-ertiga-xl7-15",
    "wave": 3,
    "make": "Suzuki",
    "model": "Ertiga / XL7 1.5",
    "generationOrTrim": "1.5 K15B / Smart Hybrid 3 Filas",
    "yearStart": 2019,
    "yearEnd": 2026,
    "engine": "1.5L K15B 103HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.6,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "ertiga",
      "suzuki ertiga",
      "xl7 1.5",
      "suzuki xl7"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "suz-xl7-27-v6-2006",
    "wave": 3,
    "make": "Suzuki",
    "model": "Grand Vitara XL7 2.7 V6",
    "generationOrTrim": "XL-7 Clásico 2.7 V6 4x4 (2001-2008)",
    "yearStart": 2001,
    "yearEnd": 2008,
    "engine": "2.7L H27A V6 24V",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.5,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2C",
      "COMBO-MANNOL-1A",
      "012MN7501-1",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3614",
      "LP-FIL-006",
      "LP-FIL-045",
      "LP-FIL-046",
      "LP-FIL-041",
      "LP-FIL-043"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "suzuki xl7 2006",
      "xl7 2.7",
      "grand vitara xl7 2.7"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Caso real Neon Censo Dic 2026: motor V6 2.7L lleva 5.5L (NO confundir con nuevo XL7 1.5L de 3.6L)."
  },
  {
    "id": "suz-jimny",
    "wave": 3,
    "make": "Suzuki",
    "model": "Jimny",
    "generationOrTrim": "1.3 M13A & New Jimny 3P/5P 1.5 K15B",
    "yearStart": 1999,
    "yearEnd": 2026,
    "engine": "1.3L M13A / 1.5L K15B 4x4",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "jimny",
      "suzuki jimny",
      "jimny 5 puertas",
      "samurai"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "suz-vitara-nomade",
    "wave": 3,
    "make": "Suzuki",
    "model": "Vitara Live / Turbo / Nomade",
    "generationOrTrim": "1.6 VVT & 1.4 Boosterjet AllGrip",
    "yearStart": 2016,
    "yearEnd": 2026,
    "engine": "1.6L M16A / 1.4L K14C Boosterjet",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.9,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "vitara live",
      "vitara turbo",
      "suzuki nomade",
      "nomade",
      "scross",
      "s-cross",
      "suzuki grand vitara",
      "suzuki vitara"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "suz-forza-1-2",
    "wave": 3,
    "make": "Suzuki",
    "model": "Forza 1 / Forza 2",
    "generationOrTrim": "Clásico 1.0 G10 / 1.3 G13",
    "yearStart": 1987,
    "yearEnd": 2003,
    "engine": "1.0L G10 3-Cil / 1.3L G13B 4-Cil",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.3,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "038LUB-PC2050-0100"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "suzuki forza",
      "susuki forza",
      "forza 2",
      "forza 1",
      "forza"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Caso real Neon Censo Dic 2026 ('Susuki Forza 2'): batería compacta NS40/N40 o 36/42 HP y aceite 20W-50."
  },
  {
    "id": "suz-apv-carry",
    "wave": 3,
    "make": "Suzuki",
    "model": "APV / Super Carry",
    "generationOrTrim": "APV 1.6 Van & Carry 1.0/1.2",
    "yearStart": 1995,
    "yearEnd": 2025,
    "engine": "1.6L G16A / 1.2L G12B",
    "fuel": "gasolina",
    "segment": "van",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "suzuki apv",
      "apv",
      "super carry",
      "suzuki carry"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-frontier-d22-gas",
    "wave": 3,
    "make": "Nissan",
    "model": "Frontier D22 2.4 Gasolina",
    "generationOrTrim": "D22 2.4 KA24DE 4x2 y 4x4",
    "yearStart": 1999,
    "yearEnd": 2016,
    "engine": "2.4L KA24DE DOHC 16V Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.1,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "frontier 2.4",
      "frontier d22 gasolina",
      "nissan d21",
      "d21"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-frontier-d22-diesel",
    "wave": 3,
    "make": "Nissan",
    "model": "Frontier D22 Diésel",
    "generationOrTrim": "3.0 ZD30DDTi & 2.5 YD25 / TD27 Diésel",
    "yearStart": 2000,
    "yearEnd": 2016,
    "engine": "3.0L ZD30 / 2.5L YD25 Turbo Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.9,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2A",
      "COMBO-MANNOL-2B",
      "012MN7104-5A"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [],
    "aliases": [
      "frontier zd30",
      "frontier 3.0",
      "frontier d22 diesel"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-np300-gas",
    "wave": 3,
    "make": "Nissan",
    "model": "Frontier NP300 2.5 Gasolina",
    "generationOrTrim": "D23 NP300 2.5 QR25DE",
    "yearStart": 2016,
    "yearEnd": 2026,
    "engine": "2.5L QR25DE Gasolina 158HP",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "np300 gasolina",
      "frontier 2.5 gasolina",
      "frontier se gasolina"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-np300-navara-diesel",
    "wave": 3,
    "make": "Nissan",
    "model": "Frontier NP300 / Navara Diésel",
    "generationOrTrim": "2.5 YD25DDTi & 2.3 YS23 Bi-Turbo Diésel",
    "yearStart": 2010,
    "yearEnd": 2026,
    "engine": "2.5L YD25DDTi 188HP / 2.3L Bi-Turbo",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.2,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [],
    "aliases": [
      "np300 diesel",
      "navara",
      "nissan navara",
      "frontier yd25",
      "np300 4x4",
      "frontier",
      "nissan frontier",
      "np300",
      "nissan np300"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-sentra-b13-b14",
    "wave": 3,
    "make": "Nissan",
    "model": "Sentra B13 / B14 Clásico",
    "generationOrTrim": "1.6 GA16DE / E16",
    "yearStart": 1991,
    "yearEnd": 2015,
    "engine": "1.6L GA16DE 16V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.4,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "N40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030N40-HP",
      "027N40FES4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "038LUB-PC2050-0100"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [],
    "aliases": [
      "sentra b13",
      "sentra clasico",
      "sentra b14",
      "tsuru"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-sentra-b15-b18",
    "wave": 3,
    "make": "Nissan",
    "model": "Sentra B15 / B16 / B17 / B18",
    "generationOrTrim": "1.8 QG18/MRA8 & 2.0 MR20",
    "yearStart": 2001,
    "yearEnd": 2026,
    "engine": "1.8L MRA8DE / 2.0L MR20DD",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "sentra 1.8",
      "sentra 2.0",
      "sentra b15",
      "sentra b16",
      "sentra b17",
      "sentra b18",
      "sentra",
      "nissan sentra"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-tiida-versa-march",
    "wave": 3,
    "make": "Nissan",
    "model": "Versa / V-Drive / Tiida / March / Almera",
    "generationOrTrim": "1.6 HR16DE / 1.8 MR18DE",
    "yearStart": 2006,
    "yearEnd": 2026,
    "engine": "1.6L HR16DE 16V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.1,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "versa",
      "v-drive",
      "tiida",
      "nissan march",
      "almera",
      "note"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-kicks",
    "wave": 3,
    "make": "Nissan",
    "model": "Kicks / Kicks Play",
    "generationOrTrim": "1.6 HR16DE & Kicks e-POWER",
    "yearStart": 2017,
    "yearEnd": 2026,
    "engine": "1.6L HR16DE / 1.2L HR12DE e-POWER",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.1,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "kicks",
      "nissan kicks",
      "kicks e-power"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-qashqai",
    "wave": 3,
    "make": "Nissan",
    "model": "Qashqai",
    "generationOrTrim": "2.0 MR20DE & 1.3T DIG-T MHEV",
    "yearStart": 2009,
    "yearEnd": 2026,
    "engine": "2.0L MR20 / 1.3L HR13DDT Turbo",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.4,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "qashqai",
      "nissan qashqai",
      "cascai"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-xtrail-gas",
    "wave": 3,
    "make": "Nissan",
    "model": "X-Trail T30 / T31 / T32",
    "generationOrTrim": "2.5 QR25DE Gasolina",
    "yearStart": 2002,
    "yearEnd": 2023,
    "engine": "2.5L QR25DE 16V",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.6,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "x-trail 2.5",
      "xtrail 2.5",
      "nissan xtrail"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-xtrail-epower",
    "wave": 3,
    "make": "Nissan",
    "model": "X-Trail e-POWER T33",
    "generationOrTrim": "1.5 VC-Turbo Generador e-POWER",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "1.5L KR15DDT VC-Turbo 3-Cil e-POWER",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 4.7,
    "comboTier": "COMBO_5L",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "x-trail e-power",
      "xtrail epower"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "e-POWER SÍ tiene motor térmico generador 1.5L VC-Turbo: requiere aceite sintético (NO es EV puro)."
  },
  {
    "id": "nis-pathfinder",
    "wave": 3,
    "make": "Nissan",
    "model": "Pathfinder / Murano",
    "generationOrTrim": "3.5 V6 VQ35 & 2.5 YD25 Diésel",
    "yearStart": 1998,
    "yearEnd": 2026,
    "engine": "3.5L VQ35DE V6",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "pathfinder",
      "nissan pathfinder",
      "murano"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-patrol",
    "wave": 3,
    "make": "Nissan",
    "model": "Patrol Y61 / Y62",
    "generationOrTrim": "3.0 ZD30 Diésel & 4.8 TB48 / 5.6 V8",
    "yearStart": 1998,
    "yearEnd": 2025,
    "engine": "3.0L ZD30DDTi Diésel",
    "fuel": "diesel",
    "segment": "suv",
    "crankcaseLiters": 8.2,
    "comboTier": "KIT_7L_PLUS_EXTRA_OR_20L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "012MN7904-1",
      "COMBO-MANNOL-2A",
      "012MN7104-1"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [],
    "aliases": [
      "patrol",
      "nissan patrol"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-urvan",
    "wave": 3,
    "make": "Nissan",
    "model": "Urvan / NV350",
    "generationOrTrim": "2.5 YD25DDTi Diésel & 2.5 QR25 Gas",
    "yearStart": 2002,
    "yearEnd": 2025,
    "engine": "2.5L YD25DDTi Turbo Diésel",
    "fuel": "diesel",
    "segment": "van",
    "crankcaseLiters": 7.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [],
    "aliases": [
      "urvan",
      "nv350",
      "nissan urvan"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "maz-bt50-gas",
    "wave": 3,
    "make": "Mazda",
    "model": "BT-50 2.2 / 2.6 Gasolina",
    "generationOrTrim": "2.6 G6 / 2.2 F2 4x2 y 4x4",
    "yearStart": 2007,
    "yearEnd": 2019,
    "engine": "2.6L G6 MPFI / 2.2L F2 Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "LP-FIL-023",
      "LP-FIL-036",
      "LP-FIL-040",
      "LP-FIL-015"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "bt-50 gasolina",
      "bt50 2.6",
      "bt50 2.2"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "maz-bt50-25-crdi",
    "wave": 3,
    "make": "Mazda",
    "model": "BT-50 2.5 CRDi Diésel",
    "generationOrTrim": "2.5 WL-C / MZR-CD Turbo Diésel",
    "yearStart": 2007,
    "yearEnd": 2020,
    "engine": "2.5L WL-C Common Rail Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "LP-FIL-023",
      "LP-FIL-036",
      "LP-FIL-040",
      "LP-FIL-015"
    ],
    "guards": [],
    "aliases": [
      "bt-50 2.5",
      "bt50 diesel",
      "mazda bt 50 diesel",
      "bt-50",
      "bt50",
      "mazda bt-50",
      "mazda bt50"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "maz-bt50-32-30-diesel",
    "wave": 3,
    "make": "Mazda",
    "model": "BT-50 Pro 3.2 / All New 3.0 Diésel",
    "generationOrTrim": "3.2 MZ-CD 5-Cil (9.5L) & Nueva 3.0 4JJ3 (7.0L)",
    "yearStart": 2013,
    "yearEnd": 2026,
    "engine": "3.2L 5-Cil Duratorq / 3.0L 4JJ3-TCX",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 8.5,
    "comboTier": "KIT_7L_PLUS_EXTRA_OR_20L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03027-HP-I",
      "02727HPIS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "012MN7904-1",
      "COMBO-MANNOL-2A",
      "012MN7104-1"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "LP-FIL-023",
      "LP-FIL-036",
      "LP-FIL-040",
      "LP-FIL-015"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "bt-50 3.2",
      "bt50 pro",
      "nueva bt-50 3.0"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "BT-50 Pro 3.2 5-cilindros requiere ~9.5L (Kit 7L + 3L extra); Nueva BT-50 3.0 Isuzu requiere 7.0L."
  },
  {
    "id": "maz-b2000-b2200-b2600",
    "wave": 3,
    "make": "Mazda",
    "model": "B2000 / B2200 / B2600",
    "generationOrTrim": "Serie B Clásica Gasolina y B2500 Diésel",
    "yearStart": 1990,
    "yearEnd": 2007,
    "engine": "2.2L F2 / 2.6L G6 Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "015MS04-20W50"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "LP-FIL-023",
      "LP-FIL-036",
      "LP-FIL-040",
      "LP-FIL-015"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "b2200",
      "b2600",
      "b2000",
      "mazda b2200",
      "mazda b2600"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "maz-323-allegro",
    "wave": 3,
    "make": "Mazda",
    "model": "323 / Allegro",
    "generationOrTrim": "1.3 / 1.6 / 1.8 NX-HS-Allegro",
    "yearStart": 1990,
    "yearEnd": 2008,
    "engine": "1.3L B3 / 1.6L B6-ZM / 1.8L FP",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "038LUB-PC2050-0100"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-3614",
      "078AO-2849"
    ],
    "guards": [],
    "aliases": [
      "mazda 323",
      "allegro",
      "mazda allegro"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Caso real Neon Censo Dic 2026: clásico 3.5L 20W-50/10W-40 y batería NS40/N40 o 42-HP."
  },
  {
    "id": "maz-626-milenio",
    "wave": 3,
    "make": "Mazda",
    "model": "626 / Matsuri / Milenio",
    "generationOrTrim": "2.0 FS-DE / 2.5 KL V6",
    "yearStart": 1993,
    "yearEnd": 2006,
    "engine": "2.0L FS DOHC 16V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03042-HP",
      "42HPS4",
      "03055-HD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-3614",
      "078AO-2849"
    ],
    "guards": [],
    "aliases": [
      "mazda 626",
      "626 milenio",
      "mazda milenio",
      "matsuri"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Caso real Neon Censo Dic 2026 ('Mazda 626 Milenio 2003'): batería 42-HP / 55-HD 14 placas y aceite 10W-40/20W-50."
  },
  {
    "id": "maz-2",
    "wave": 3,
    "make": "Mazda",
    "model": "Mazda 2",
    "generationOrTrim": "1.5 MZR & 1.5 Skyactiv-G",
    "yearStart": 2008,
    "yearEnd": 2026,
    "engine": "1.5L Skyactiv-G",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-3614",
      "078AO-2849"
    ],
    "guards": [],
    "aliases": [
      "mazda 2",
      "mazda2"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "maz-3",
    "wave": 3,
    "make": "Mazda",
    "model": "Mazda 3",
    "generationOrTrim": "1.6 / 2.0 / 2.5 MZR & Skyactiv-G",
    "yearStart": 2005,
    "yearEnd": 2026,
    "engine": "1.6L MZR / 2.0L-2.5L Skyactiv-G",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.3,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03042-HP",
      "42HPS4",
      "03055-HD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-3614",
      "078AO-2849"
    ],
    "guards": [],
    "aliases": [
      "mazda 3",
      "mazda3"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "maz-cx3-cx30",
    "wave": 3,
    "make": "Mazda",
    "model": "CX-3 / CX-30",
    "generationOrTrim": "2.0 Skyactiv-G / MHEV",
    "yearStart": 2016,
    "yearEnd": 2026,
    "engine": "2.0L Skyactiv-G",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.3,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-3614",
      "078AO-2849"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "cx-3",
      "cx3",
      "cx-30",
      "cx30"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "maz-cx5",
    "wave": 3,
    "make": "Mazda",
    "model": "CX-5",
    "generationOrTrim": "2.0 / 2.5 Skyactiv-G",
    "yearStart": 2013,
    "yearEnd": 2026,
    "engine": "2.0L / 2.5L Skyactiv-G",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-3614",
      "078AO-2849"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "cx-5",
      "cx5",
      "mazda cx5"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "maz-cx9",
    "wave": 3,
    "make": "Mazda",
    "model": "CX-9 / CX-60 / CX-90",
    "generationOrTrim": "2.5T Skyactiv / 3.7 V6",
    "yearStart": 2008,
    "yearEnd": 2026,
    "engine": "2.5L Turbo Skyactiv / 3.7L V6",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.2,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-3614",
      "078AO-2849"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "cx-9",
      "cx9",
      "cx-60",
      "cx-90"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "mit-l200-24-4n15",
    "wave": 3,
    "make": "Mitsubishi",
    "model": "L200 Sportero 2.4 Diésel",
    "generationOrTrim": "2.4 MIVEC 4N15 Turbo Diésel",
    "yearStart": 2016,
    "yearEnd": 2026,
    "engine": "2.4L 4N15 MIVEC Clean Diesel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 8.4,
    "comboTier": "KIT_7L_PLUS_EXTRA_OR_20L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "012MN7909-5",
      "012MN7909-1",
      "COMBO-MANNOL-2B",
      "012MN7904-1"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2849",
      "080AO-2825"
    ],
    "guards": [],
    "aliases": [
      "l200 2.4",
      "sportero 2.4",
      "l200 mivec",
      "l200",
      "mitsubishi l200",
      "sportero"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Motor 4N15 lleva 8.4L con filtro -> Kit 7L + 2L extra."
  },
  {
    "id": "mit-l200-25-4d56",
    "wave": 3,
    "make": "Mitsubishi",
    "model": "L200 2.5 DID Diésel",
    "generationOrTrim": "Sportero / Dakar 2.5 4D56 Diésel",
    "yearStart": 1998,
    "yearEnd": 2023,
    "engine": "2.5L 4D56 DI-D Common Rail / TD",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2849",
      "080AO-2825"
    ],
    "guards": [],
    "aliases": [
      "l200 2.5",
      "l200 diesel",
      "sportero 2.5",
      "l200 4d56"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "mit-l200-24-gas",
    "wave": 3,
    "make": "Mitsubishi",
    "model": "L200 2.0 / 2.4 Gasolina",
    "generationOrTrim": "Dako / Katana 2.4 4G64 Gasolina",
    "yearStart": 1998,
    "yearEnd": 2022,
    "engine": "2.4L 4G64 SOHC 16V Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.3,
    "comboTier": "COMBO_5L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2849",
      "080AO-2825"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "l200 gasolina",
      "l200 2.4 gasolina"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "mit-montero-v6",
    "wave": 3,
    "make": "Mitsubishi",
    "model": "Montero 3.0 / 3.5 / 3.8 V6",
    "generationOrTrim": "Blister / GLS / Dakar V6 Gasolina",
    "yearStart": 1992,
    "yearEnd": 2021,
    "engine": "3.0L 6G72 / 3.5L 6G74 / 3.8L 6G75 V6",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.9,
    "comboTier": "COMBO_5L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2849",
      "080AO-2825"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "montero 3.5",
      "montero v6",
      "montero blister",
      "montero 3.0",
      "montero 3.8",
      "montero",
      "mitsubishi montero"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Caso real Neon Censo Dic 2026: cárter ~4.9L -> Combo 5L 10W-40/20W-50."
  },
  {
    "id": "mit-montero-sport",
    "wave": 3,
    "make": "Mitsubishi",
    "model": "Montero Sport",
    "generationOrTrim": "2.4 / 2.5 / 3.2 DID Diésel & 3.0 V6",
    "yearStart": 2000,
    "yearEnd": 2026,
    "engine": "2.4L 4N15 / 2.5L 4D56 Turbo Diésel",
    "fuel": "diesel",
    "segment": "suv",
    "crankcaseLiters": 7.4,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2849",
      "080AO-2825"
    ],
    "guards": [],
    "aliases": [
      "montero sport",
      "nativa"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "mit-montero-io",
    "wave": 3,
    "make": "Mitsubishi",
    "model": "Montero iO",
    "generationOrTrim": "1.8 4G93 / 2.0 4G94 4x4",
    "yearStart": 1999,
    "yearEnd": 2007,
    "engine": "1.8L 4G93 / 2.0L 4G94 Gasolina",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2849",
      "080AO-2825"
    ],
    "guards": [],
    "aliases": [
      "montero io",
      "montero i.o",
      "pajero io"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Caso real Neon Censo Dic 2026 (Montero IO 2004): 3.8L gasolina Combo 4L/5L."
  },
  {
    "id": "mit-asx-outlander-eclipse",
    "wave": 3,
    "make": "Mitsubishi",
    "model": "ASX / Outlander / Eclipse Cross / Xpander",
    "generationOrTrim": "2.0 / 2.4 MIVEC & 1.5T",
    "yearStart": 2008,
    "yearEnd": 2026,
    "engine": "2.0L 4B11 / 2.4L 4B12 / 1.5L 4B40T",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.4,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2849",
      "080AO-2825"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "asx",
      "outlander",
      "eclipse cross",
      "xpander"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "mit-lancer",
    "wave": 3,
    "make": "Mitsubishi",
    "model": "Lancer / Mirage",
    "generationOrTrim": "1.3 / 1.6 / 2.0 MIVEC",
    "yearStart": 1995,
    "yearEnd": 2019,
    "engine": "1.6L 4G18 / 2.0L 4B11",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2849",
      "080AO-2825"
    ],
    "guards": [],
    "aliases": [
      "lancer",
      "mitsubishi lancer",
      "mirage"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hon-crv-civic-hrv",
    "wave": 3,
    "make": "Honda",
    "model": "CR-V / Civic / HR-V / City / Fit",
    "generationOrTrim": "1.5 / 1.8 / 2.0 / 2.4 i-VTEC & 1.5T",
    "yearStart": 1998,
    "yearEnd": 2026,
    "engine": "1.5L Turbo / 1.8L-2.4L i-VTEC",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2879"
    ],
    "guards": [],
    "aliases": [
      "cr-v",
      "crv",
      "honda crv",
      "civic",
      "honda civic",
      "hr-v",
      "hrv",
      "honda fit",
      "honda city"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hon-pilot-ridgeline",
    "wave": 3,
    "make": "Honda",
    "model": "Pilot / Ridgeline / Odyssey",
    "generationOrTrim": "3.5 V6 i-VTEC",
    "yearStart": 2005,
    "yearEnd": 2026,
    "engine": "3.5L J35 V6",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2879"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "honda pilot",
      "ridgeline",
      "honda odyssey"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "for-ranger-22d",
    "wave": 3,
    "make": "Ford",
    "model": "Ranger 2.2 / 2.0 Diésel",
    "generationOrTrim": "2.2 TDCi Duratorq & 2.0 Panther",
    "yearStart": 2012,
    "yearEnd": 2026,
    "engine": "2.2L Duratorq TDCi / 2.0L Bi-Turbo",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.6,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "ranger 2.2",
      "ranger 2.0",
      "ranger diesel 2.2",
      "ford ranger",
      "ranger camioneta"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "for-ranger-32d",
    "wave": 3,
    "make": "Ford",
    "model": "Ranger 3.2 Diésel",
    "generationOrTrim": "3.2 TDCi Duratorq 5-Cilindros",
    "yearStart": 2012,
    "yearEnd": 2023,
    "engine": "3.2L Duratorq 5-Cil 200HP",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 9.5,
    "comboTier": "KIT_7L_PLUS_EXTRA_OR_20L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7909-5",
      "012MN7909-1",
      "COMBO-MANNOL-2B",
      "012MN7904-1"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "ranger 3.2",
      "ford ranger 3.2"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Motor 5 cilindros 3.2 TDCi lleva ~9.5L con filtro -> Kit 7L + 3L extra."
  },
  {
    "id": "for-ranger-gas",
    "wave": 3,
    "make": "Ford",
    "model": "Ranger 2.3 / 2.5 Gasolina",
    "generationOrTrim": "2.3 / 2.5 Duratec & 2.3 EcoBoost",
    "yearStart": 1998,
    "yearEnd": 2025,
    "engine": "2.5L Duratec / 2.3L DOHC Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.7,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "34",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03034-HP",
      "02734HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [],
    "aliases": [
      "ranger gasolina",
      "ranger 2.5",
      "ranger 2.3"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "for-f150",
    "wave": 3,
    "make": "Ford",
    "model": "F-150",
    "generationOrTrim": "3.5 EcoBoost / 5.0 V8 Coyote / 4.2 V6 / 4.6-5.4 V8",
    "yearStart": 1997,
    "yearEnd": 2026,
    "engine": "3.5L V6 EcoBoost / 5.0L V8 Coyote",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 6.0,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "f-150",
      "f150",
      "ford f150",
      "lobo",
      "raptor"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "V6 EcoBoost lleva ~5.7L y 5.0 V8 Coyote ~7.3L -> Kit 6L o Combo 5L + litros extra."
  },
  {
    "id": "for-explorer-edge",
    "wave": 3,
    "make": "Ford",
    "model": "Explorer / Edge / Expedition",
    "generationOrTrim": "3.5 / 4.0 V6 & 2.3 EcoBoost",
    "yearStart": 1998,
    "yearEnd": 2026,
    "engine": "3.5L V6 / 2.3L EcoBoost",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.5,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "65",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03065-HP",
      "02734HPS4",
      "03034-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [],
    "aliases": [
      "ford explorer",
      "explorer",
      "ford edge",
      "expedition"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "for-escape-ecosport-fiesta",
    "wave": 3,
    "make": "Ford",
    "model": "Escape / EcoSport / Fiesta / Focus",
    "generationOrTrim": "1.5 / 1.6 / 2.0 / 2.5 Duratec & EcoBoost",
    "yearStart": 2004,
    "yearEnd": 2026,
    "engine": "1.6L Sigma / 2.0L Duratec-EcoBoost",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.3,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "ford escape",
      "escape",
      "ecosport",
      "eco sport",
      "ford fiesta",
      "ford focus"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "vw-gol-voyage-saveiro",
    "wave": 3,
    "make": "Volkswagen",
    "model": "Gol / Voyage / Saveiro / Fox / CrossFox",
    "generationOrTrim": "1.6 8V/16V MSI & 1.8 AP",
    "yearStart": 1998,
    "yearEnd": 2024,
    "engine": "1.6L EA111/MSI / 1.8L AP",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "vw gol",
      "volkswagen gol",
      "voyage",
      "saveiro",
      "crossfox",
      "vw fox",
      "parati",
      "gol"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Batería DIN LN2 / Grupo 42 Invertida (03042-HP-I / 02742HPIS4)."
  },
  {
    "id": "vw-polo-virtus-tcross-nivus",
    "wave": 3,
    "make": "Volkswagen",
    "model": "Polo / Virtus / T-Cross / Nivus",
    "generationOrTrim": "1.6 MSI & 1.0 TSI 170/200TSI",
    "yearStart": 2018,
    "yearEnd": 2026,
    "engine": "1.6L MSI / 1.0L TSI Turbo",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "vw polo",
      "virtus",
      "t-cross",
      "tcross",
      "nivus"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "vw-jetta-a4-golf",
    "wave": 3,
    "make": "Volkswagen",
    "model": "Jetta A4 Clásico / Bora / Golf",
    "generationOrTrim": "2.0 8V & 1.8T / 1.4 TSI",
    "yearStart": 1999,
    "yearEnd": 2018,
    "engine": "2.0L APK/BEV 8V / 1.8L 20V Turbo",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jetta a4",
      "jetta clasico",
      "jetta 2.0",
      "vw bora",
      "bora",
      "vw golf",
      "jetta",
      "volkswagen jetta",
      "vw jetta"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Caso real Neon Censo Dic 2026 (Jetta A4 2.0 2007): 4.5L aceite y batería 42-HP-I / DIN."
  },
  {
    "id": "vw-jetta-a6-25",
    "wave": 3,
    "make": "Volkswagen",
    "model": "Jetta A6 2.5 5-Cil / Tiguan / Taos",
    "generationOrTrim": "2.5 5-Cil (6.0L) & 1.4/2.0 TSI (4.5-5.7L)",
    "yearStart": 2011,
    "yearEnd": 2026,
    "engine": "2.5L 5-Cil / 1.4L-2.0L TSI",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.5,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jetta 2.5",
      "jetta a6",
      "tiguan",
      "vw tiguan",
      "vw taos",
      "taos"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "vw-amarok-20-tdi",
    "wave": 3,
    "make": "Volkswagen",
    "model": "Amarok 2.0 TDI / V6 3.0 TDI",
    "generationOrTrim": "2.0 TDI / BiTDI 4Motion (7.0L) & V6 3.0 (8.0L)",
    "yearStart": 2011,
    "yearEnd": 2026,
    "engine": "2.0L BiTDI Common Rail 180HP",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7909-5",
      "012MN7909-1",
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "amarok",
      "vw amarok",
      "volkswagen amarok"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Requiere 7.0L norma VW 507.00 ACEA C3 -> MANNOL Diésel TDI 5W-30 (012MN7909-5 + 2x1L) o Kit 7L 5W-40."
  },
  {
    "id": "ren-logan-sandero-stepway",
    "wave": 3,
    "make": "Renault",
    "model": "Logan / Sandero / Stepway / Clio",
    "generationOrTrim": "1.4 / 1.6 8V K7M & 16V K4M/H4M",
    "yearStart": 2005,
    "yearEnd": 2026,
    "engine": "1.6L K7M 8V / K4M-H4M 16V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.3,
    "comboTier": "COMBO_5L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "080AO-3985",
      "LP-FIL-013",
      "LP-FIL-014",
      "LP-FIL-048",
      "AA-994"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "logan",
      "renault logan",
      "sandero",
      "stepway",
      "sandero stepway",
      "renault clio",
      "symbol"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "ren-duster-oroch-captur",
    "wave": 3,
    "make": "Renault",
    "model": "Duster / Oroch / Captur / Kardian",
    "generationOrTrim": "1.6 H4M / 2.0 F4R / 1.3T TCe",
    "yearStart": 2012,
    "yearEnd": 2026,
    "engine": "1.6L 16V / 2.0L F4R / 1.3L Turbo TCe",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3985",
      "LP-FIL-013",
      "LP-FIL-014",
      "LP-FIL-048",
      "AA-994"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "duster",
      "renault duster",
      "oroch",
      "duster oroch",
      "renault captur",
      "kardian"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "ren-kwid",
    "wave": 3,
    "make": "Renault",
    "model": "Kwid",
    "generationOrTrim": "1.0 SCE 3-Cil",
    "yearStart": 2019,
    "yearEnd": 2026,
    "engine": "1.0L B4D 3-Cil 12V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.3,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "030N40-HP-I",
      "027NS40FEIFS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3985",
      "LP-FIL-013",
      "LP-FIL-014",
      "LP-FIL-048",
      "AA-994"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "kwid",
      "renault kwid",
      "kuid"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "ren-koleos-kangoo",
    "wave": 3,
    "make": "Renault",
    "model": "Koleos / Kangoo",
    "generationOrTrim": "Koleos 2.5 QR25 & Kangoo 1.6 / 1.5 dCi",
    "yearStart": 2008,
    "yearEnd": 2026,
    "engine": "2.5L 2TR (Nissan QR25) / 1.6L K4M",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.6,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3985",
      "LP-FIL-013",
      "LP-FIL-014",
      "LP-FIL-048",
      "AA-994"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "koleos",
      "renault koleos",
      "kangoo"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "ren-master",
    "wave": 3,
    "make": "Renault",
    "model": "Master 2.3 / 2.5 dCi",
    "generationOrTrim": "Furgón / Buseta Master Turbo Diésel",
    "yearStart": 2010,
    "yearEnd": 2026,
    "engine": "2.3L M9T / 2.5L G9U dCi Diésel",
    "fuel": "diesel",
    "segment": "van",
    "crankcaseLiters": 8.0,
    "comboTier": "KIT_7L_PLUS_EXTRA_OR_20L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "012MN7904-1",
      "COMBO-MANNOL-2A",
      "012MN7104-1"
    ],
    "recommendedFilterSkus": [
      "080AO-3985",
      "LP-FIL-013",
      "LP-FIL-014",
      "LP-FIL-048",
      "AA-994"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "renault master",
      "furgoneta master"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "peu-208-2008-3008-puretech",
    "wave": 3,
    "make": "Peugeot",
    "model": "208 / 2008 / 3008 1.2 PureTech",
    "generationOrTrim": "1.2 PureTech Turbo / Aspirado",
    "yearStart": 2016,
    "yearEnd": 2026,
    "engine": "1.2L EB2 PureTech 3-Cil",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "LP-LUR-010-C4",
      "012MN7701-1"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "WET_BELT_STRICT_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "peugeot 208",
      "peugeot 2008",
      "peugeot 3008",
      "puretech"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "CORREA BAÑADA EN ACEITE 1.2 PureTech: obligatorio 5W-30 sintético Low SAPS; prohibido 20W-50/15W-40."
  },
  {
    "id": "peu-206-207-301-partner",
    "wave": 3,
    "make": "Peugeot",
    "model": "206 / 207 / 301 / Partner",
    "generationOrTrim": "1.4 / 1.6 TU5-EC5 Gasolina & 1.6 HDi Diésel",
    "yearStart": 1999,
    "yearEnd": 2025,
    "engine": "1.6L EC5 115HP / 1.6L HDi",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "peugeot 206",
      "peugeot 207",
      "peugeot 301",
      "peugeot partner",
      "partner"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "cit-c3-puretech",
    "wave": 3,
    "make": "Citroën",
    "model": "C3 / C4 Cactus 1.2 PureTech",
    "generationOrTrim": "1.2 PureTech 3-Cil",
    "yearStart": 2017,
    "yearEnd": 2026,
    "engine": "1.2L EB2 PureTech",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "LP-LUR-010-C4",
      "012MN7701-1"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "WET_BELT_STRICT_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "citroen c3",
      "c4 cactus",
      "citroen c4"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "cit-celysee-berlingo",
    "wave": 3,
    "make": "Citroën",
    "model": "C-Elysée / Berlingo / Xsara",
    "generationOrTrim": "1.6 VTi Gasolina & 1.6 HDi Diésel",
    "yearStart": 2002,
    "yearEnd": 2025,
    "engine": "1.6L EC5 / 1.6L DV6 HDi",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "c-elysee",
      "celysee",
      "berlingo",
      "citroen berlingo"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "sko-fabia-octavia",
    "wave": 3,
    "make": "Skoda",
    "model": "Fabia / Octavia / Kamiq / Karoq",
    "generationOrTrim": "1.2 / 1.4 / 1.6 MPI-TSI & 1.9/2.0 TDI",
    "yearStart": 2000,
    "yearEnd": 2026,
    "engine": "1.6L MPI / 1.4L TSI",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "skoda fabia",
      "fabia",
      "skoda octavia",
      "octavia",
      "skoda kamiq"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jee-compass-renegade",
    "wave": 3,
    "make": "Jeep",
    "model": "Compass / Renegade",
    "generationOrTrim": "1.8 E.torQ / 2.4 Tigershark / 1.3T T270",
    "yearStart": 2008,
    "yearEnd": 2026,
    "engine": "2.4L MultiAir / 1.8L / 1.3L Turbo",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jeep compass",
      "compass",
      "jeep renegade",
      "renegade"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jee-cherokee-wrangler",
    "wave": 3,
    "make": "Jeep",
    "model": "Grand Cherokee / Cherokee / Wrangler",
    "generationOrTrim": "3.6 V6 Pentastar / 3.7-4.0 / 4.7-5.7 V8",
    "yearStart": 1995,
    "yearEnd": 2026,
    "engine": "3.6L Pentastar V6 / 4.0L I6",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.7,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "grand cherokee",
      "jeep cherokee",
      "wrangler",
      "jeep wrangler"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "dod-journey-caliber",
    "wave": 3,
    "make": "Dodge",
    "model": "Journey / Caliber / Durango",
    "generationOrTrim": "2.4 World Engine / 3.6 V6",
    "yearStart": 2007,
    "yearEnd": 2024,
    "engine": "2.4L DOHC 16V",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "34",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03034-HP",
      "02734HPS4"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [],
    "aliases": [
      "dodge journey",
      "journey",
      "dodge caliber",
      "durango"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "ram-700-fiat-strada",
    "wave": 3,
    "make": "RAM",
    "model": "RAM 700 / RAM V700 / Fiat Uno / Strada / Palio",
    "generationOrTrim": "1.4 Fire EVO & 1.3 Firefly",
    "yearStart": 2000,
    "yearEnd": 2026,
    "engine": "1.4L Fire 8V / 1.3L Firefly",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "ram 700",
      "fiat strada",
      "fiat uno",
      "fiat palio",
      "fiat siena",
      "fiat 500"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "ram-1500",
    "wave": 3,
    "make": "RAM",
    "model": "RAM 1500",
    "generationOrTrim": "5.7 V8 HEMI / 3.6 V6 Pentastar",
    "yearStart": 2009,
    "yearEnd": 2026,
    "engine": "5.7L V8 HEMI / 3.6L V6",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 6.6,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "5W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "ram 1500",
      "dodge ram 1500",
      "camioneta ram"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "sub-forester-xv-daewoo",
    "wave": 3,
    "make": "Subaru",
    "model": "Subaru Forester / XV / Impreza & Daewoo Cielo / Lanos & Lada Niva",
    "generationOrTrim": "2.0 Boxer / 1.5 SOHC / 1.7 4x4",
    "yearStart": 1992,
    "yearEnd": 2026,
    "engine": "2.0L Boxer / 1.5L SOHC",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3387",
      "LP-FIL-060",
      "080AFP-573"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "subaru forester",
      "subaru xv",
      "crosstrek",
      "impreza",
      "daewoo cielo",
      "daewoo lanos",
      "lada niva"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-isuzu-nhr-nlr",
    "wave": 4,
    "make": "Isuzu",
    "model": "NHR / NLR (Serie N Livianos)",
    "generationOrTrim": "NHR 2.8 4JB1 & NLR 511 / Reward 3.0 4JJ1",
    "yearStart": 1998,
    "yearEnd": 2026,
    "engine": "2.8L 4JB1-TC / 3.0L 4JJ1-TCN Diésel",
    "fuel": "diesel",
    "segment": "camion_ligero",
    "crankcaseLiters": 8.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V_O_24V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27/31-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "03031-SHD",
      "02727HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "nhr",
      "nlr",
      "chevrolet nlr",
      "chevrolet nhr",
      "nlr 511",
      "isuzu nhr",
      "isuzu nlr"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Camión liviano: validar si usa 12V (1x 03027-HP 95Ah / 03031-SHD 105Ah) o 24V (2x en serie). BLOQUEADO 42Ah-62Ah."
  },
  {
    "id": "trk-isuzu-nkr-nqr-npr",
    "wave": 4,
    "make": "Isuzu",
    "model": "NKR / NPR / NQR (Serie N Medianos)",
    "generationOrTrim": "NPR 66/75 3.9-5.2 4HG1/4HK1 & NKR/NQR",
    "yearStart": 1996,
    "yearEnd": 2026,
    "engine": "3.0L 4JJ1 / 4.6L 4HG1 / 5.2L 4HK1-TCN",
    "fuel": "diesel",
    "segment": "camion_pesado",
    "crankcaseLiters": 14.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "24V_SERIE",
    "batteryQty": 2,
    "batteryGroupBciJis": "31-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03031-SHD",
      "030N100-SHD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "npr",
      "nkr",
      "nqr",
      "chevrolet npr",
      "chevrolet nkr",
      "chevrolet nqr",
      "isuzu npr"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Sistema 24V (2x 03031-SHD 105Ah en serie) y cárter 12-15L -> Caneca 20L MANNOL 15W-40."
  },
  {
    "id": "trk-isuzu-ftr-fvr-fvz",
    "wave": 4,
    "make": "Isuzu",
    "model": "FRR / FTR / FVR / FVZ (Serie F Pesados)",
    "generationOrTrim": "Forward 5.2 4HK1 & 7.8 6HK1-TCS",
    "yearStart": 2000,
    "yearEnd": 2026,
    "engine": "5.2L 4HK1-TCS / 7.8L 6HK1-TCS Diésel",
    "fuel": "diesel",
    "segment": "camion_pesado",
    "crankcaseLiters": 20.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "24V_SERIE",
    "batteryQty": 2,
    "batteryGroupBciJis": "N150-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030N150-SHD",
      "03031-SHD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "ftr",
      "fvr",
      "frr",
      "fvz",
      "chevrolet ftr",
      "isuzu ftr",
      "chevrolet fvr"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Pesado 24V serie (2x 03031-SHD 105Ah o 2x 030N150-SHD 160Ah) y Caneca 20L 15W-40."
  },
  {
    "id": "trk-hino-300-dutro",
    "wave": 4,
    "make": "Hino",
    "model": "Serie 300 / Dutro",
    "generationOrTrim": "514 / 616 / 716 / 816 / City (4.0L N04C)",
    "yearStart": 2005,
    "yearEnd": 2026,
    "engine": "4.0L N04C-UV / N04C-TJ Turbo Diésel",
    "fuel": "diesel",
    "segment": "camion_pesado",
    "crankcaseLiters": 10.5,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "24V_SERIE",
    "batteryQty": 2,
    "batteryGroupBciJis": "31-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03031-SHD",
      "030N100-SHD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "hino dutro",
      "dutro",
      "hino 300",
      "serie 300",
      "hino 514",
      "hino 616",
      "hino 716",
      "hino 816"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "24V serie (2x 03031-SHD 105Ah) y Caneca 20L 15W-40."
  },
  {
    "id": "trk-hino-500-buses",
    "wave": 4,
    "make": "Hino",
    "model": "Serie 500 / 700 & Buses AK/RK",
    "generationOrTrim": "FC 1021 / GD 1226 / GH 1826 / FG / FM / AK",
    "yearStart": 2000,
    "yearEnd": 2026,
    "engine": "5.1L J05E / 7.7L J08E / 8.9L A09C Diésel",
    "fuel": "diesel",
    "segment": "camion_pesado",
    "crankcaseLiters": 20.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "24V_SERIE",
    "batteryQty": 2,
    "batteryGroupBciJis": "N150-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030N150-SHD",
      "03031-SHD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "hino 500",
      "serie 500",
      "hino fc",
      "hino gd",
      "hino gh",
      "hino fg",
      "hino fm",
      "hino ak",
      "hino 700"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "24V serie pesado (2x 03031-SHD 105Ah o 2x 030N150-SHD 160Ah) y Caneca 20L 15W-40/10W-40 UHPD."
  },
  {
    "id": "trk-hyundai-hd-county",
    "wave": 4,
    "make": "Hyundai",
    "model": "HD45 / HD55 / HD65 / HD72 / HD78 / Mighty / Bus County",
    "generationOrTrim": "3.9L D4DB / D4DD / D4GA Turbo Diésel",
    "yearStart": 2000,
    "yearEnd": 2026,
    "engine": "3.9L D4DB / D4GA Common Rail Diésel",
    "fuel": "diesel",
    "segment": "camion_pesado",
    "crankcaseLiters": 11.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "24V_SERIE",
    "batteryQty": 2,
    "batteryGroupBciJis": "31-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03031-SHD",
      "030N100-SHD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "hd45",
      "hd55",
      "hd65",
      "hd72",
      "hd78",
      "hyundai hd65",
      "hyundai hd72",
      "hyundai hd78",
      "hyundai mighty",
      "bus county"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-jac-hfc",
    "wave": 4,
    "make": "JAC",
    "model": "Serie HFC (1035 / 1040 / 1061 / 1063 / 1083 / 1120)",
    "generationOrTrim": "2.8L HFC4DA1 & 3.8L Cummins ISF",
    "yearStart": 2010,
    "yearEnd": 2026,
    "engine": "2.8L Turbo Diésel / 3.8L Cummins ISF",
    "fuel": "diesel",
    "segment": "camion_ligero",
    "crankcaseLiters": 11.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V_O_24V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27/31-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "03031-SHD",
      "02727HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "jac hfc",
      "hfc 1035",
      "hfc 1040",
      "hfc 1061",
      "hfc 1063",
      "hfc 1083",
      "jac camion",
      "camion jac"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-foton-aumark",
    "wave": 4,
    "make": "Foton",
    "model": "Aumark S / BJ1039 / Auman / Forland",
    "generationOrTrim": "2.8 / 3.8 Cummins ISF & 2.8 4JB1",
    "yearStart": 2011,
    "yearEnd": 2026,
    "engine": "2.8L 4JB1 / 2.8-3.8L Cummins ISF Diésel",
    "fuel": "diesel",
    "segment": "camion_ligero",
    "crankcaseLiters": 10.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V_O_24V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27/31-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "03031-SHD",
      "02727HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "foton aumark",
      "foton aurmark",
      "aumark",
      "aurmark",
      "forland",
      "foton camion",
      "camion foton"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-jmc-carrying",
    "wave": 4,
    "make": "JMC",
    "model": "Carrying / Conquer",
    "generationOrTrim": "2.8 JX493ZLQ Turbo Diésel 3.5T-5T",
    "yearStart": 2012,
    "yearEnd": 2026,
    "engine": "2.8L JX493 Isuzu-Tech Diésel",
    "fuel": "diesel",
    "segment": "camion_ligero",
    "crankcaseLiters": 8.5,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V_O_24V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27/31-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "03031-SHD",
      "02727HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "jmc carrying",
      "jmc conquer",
      "jmc camion",
      "camion jmc"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-fuso-canter",
    "wave": 4,
    "make": "Mitsubishi Fuso",
    "model": "Canter FE84 / FE85 / FA / FJ",
    "generationOrTrim": "3.0 4P10 / 3.9 4D34-4M50 Turbo Diésel",
    "yearStart": 1998,
    "yearEnd": 2026,
    "engine": "3.9L 4D34 / 4.9L 4M50 / 3.0L 4P10",
    "fuel": "diesel",
    "segment": "camion_pesado",
    "crankcaseLiters": 12.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "24V_SERIE",
    "batteryQty": 2,
    "batteryGroupBciJis": "31-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03031-SHD",
      "030N100-SHD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "fuso canter",
      "canter",
      "mitsubishi canter",
      "fuso"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-vw-delivery-constellation",
    "wave": 4,
    "make": "Volkswagen",
    "model": "Delivery 6.160 / 9.170 / 11.180 & Constellation 17.280 / 24.280",
    "generationOrTrim": "Cummins ISF 2.8/3.8 & MAN D08",
    "yearStart": 2010,
    "yearEnd": 2026,
    "engine": "2.8L-3.8L Cummins ISF / 6.9L MAN D08",
    "fuel": "diesel",
    "segment": "camion_pesado",
    "crankcaseLiters": 18.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "24V_SERIE",
    "batteryQty": 2,
    "batteryGroupBciJis": "31-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03031-SHD",
      "030N100-SHD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "vw delivery",
      "volkswagen delivery",
      "vw constellation",
      "constellation"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-sinotruk-howo",
    "wave": 4,
    "make": "Sinotruk",
    "model": "Howo T5G / TX / A7 / Max / Cabezales y Volquetas",
    "generationOrTrim": "Weichai / MAN MC07-MC11 Diésel Pesado",
    "yearStart": 2012,
    "yearEnd": 2026,
    "engine": "6.8L-10.5L MAN MC07/MC11 & Weichai",
    "fuel": "diesel",
    "segment": "camion_pesado",
    "crankcaseLiters": 26.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "24V_SERIE",
    "batteryQty": 2,
    "batteryGroupBciJis": "N150-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030N150-SHD",
      "03031-SHD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "sinotruk",
      "howo",
      "sinotruk howo",
      "weichai",
      "shacman",
      "camion n150"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-mercedes-atego-buses",
    "wave": 4,
    "make": "Mercedes-Benz",
    "model": "Atego 1418/1725 & Buses OF-1721 / LO-916 / Actros",
    "generationOrTrim": "OM904 / OM924 / OM926 LA Diésel",
    "yearStart": 2000,
    "yearEnd": 2026,
    "engine": "4.8L OM924 / 7.2L OM926 LA Diésel",
    "fuel": "diesel",
    "segment": "bus",
    "crankcaseLiters": 24.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "24V_SERIE",
    "batteryQty": 2,
    "batteryGroupBciJis": "N150-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030N150-SHD",
      "03031-SHD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "mercedes atego",
      "atego",
      "of-1721",
      "of 1721",
      "lo-916",
      "lo 916",
      "actros"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-mercedes-sprinter",
    "wave": 4,
    "make": "Mercedes-Benz",
    "model": "Sprinter 315 / 415 / 515 CDI",
    "generationOrTrim": "2.1 / 2.0 OM651 / OM654 Biturbo Diésel",
    "yearStart": 2006,
    "yearEnd": 2026,
    "engine": "2.1L OM651 CDI Diésel",
    "fuel": "diesel",
    "segment": "van",
    "crankcaseLiters": 11.0,
    "comboTier": "KIT_7L_PLUS_EXTRA_OR_20L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7909-5",
      "012MN7909-1",
      "COMBO-MANNOL-2B",
      "012MN7904-1"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "mercedes sprinter",
      "sprinter"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "agro-camaroneras-tractores",
    "wave": 4,
    "make": "Agro & Camaroneras",
    "model": "Bombas Fluviales Caterpillar / Cummins / Perkins / Yanmar & Tractores John Deere / Kubota / Massey",
    "generationOrTrim": "Motores Estacionarios Diésel e Hidráulicos ISO 68",
    "yearStart": 1990,
    "yearEnd": 2026,
    "engine": "Cummins 6BT / Caterpillar 3306 / Perkins 1004 / Yanmar 4TNV",
    "fuel": "diesel",
    "segment": "agro_camaronera",
    "crankcaseLiters": 20.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V_O_24V",
    "batteryQty": 2,
    "batteryGroupBciJis": "N150-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030N150-SHD",
      "03031-SHD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40",
      "COMBO-MANNOL-3C"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "camaronera",
      "bomba camaronera",
      "caterpillar",
      "cummins",
      "perkins",
      "yanmar",
      "john deere",
      "massey ferguson",
      "kubota",
      "new holland"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Sector productivo Pedernales/Cojimíes/Jama: Canecas 20L 15W-40 (COMBO-MANNOL-3A), Hidráulico ISO 68 (COMBO-MANNOL-3C) y baterías 31-SHD / N150-SHD."
  },
  {
    "id": "moto-tuko",
    "wave": 4,
    "make": "Tuko",
    "model": "TK150 / TK200 / TK250 / Mototaxi",
    "generationOrTrim": "4 Tiempos Varillero / Cadenero",
    "yearStart": 2008,
    "yearEnd": 2026,
    "engine": "150cc - 250cc 4T Aire",
    "fuel": "moto_4t",
    "segment": "moto_4t",
    "crankcaseLiters": 1.1,
    "comboTier": "MOTO_4T_1L",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "MOTO_MOSTRADOR",
    "batteryPolarity": "NO_APLICA_AUTO",
    "recommendedBatterySkus": [],
    "recommendedLubricantSkus": [
      "LP-LUR-015",
      "LP-LUR-002-4",
      "LP-LUR-009-2",
      "LP-LUR-004-3",
      "LP-LUR-017"
    ],
    "recommendedFilterSkus": [],
    "guards": [
      "MOTO_4T_NO_CAR_BATTERY"
    ],
    "aliases": [
      "tuko",
      "moto tuko",
      "tuko 150",
      "tuko 200"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Aceite 4T JASO MA2 en stock; BATERÍA DE MOTO ESCALAR A MOSTRADOR (prohibido baterías de auto 42Ah-105Ah)."
  },
  {
    "id": "moto-shineray",
    "wave": 4,
    "make": "Shineray",
    "model": "XY150 / XY200 / Chief / Tricimoto",
    "generationOrTrim": "4 Tiempos 150cc-250cc",
    "yearStart": 2008,
    "yearEnd": 2026,
    "engine": "150cc - 250cc 4T",
    "fuel": "moto_4t",
    "segment": "moto_4t",
    "crankcaseLiters": 1.1,
    "comboTier": "MOTO_4T_1L",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "MOTO_MOSTRADOR",
    "batteryPolarity": "NO_APLICA_AUTO",
    "recommendedBatterySkus": [],
    "recommendedLubricantSkus": [
      "LP-LUR-015",
      "LP-LUR-002-4",
      "LP-LUR-009-2",
      "LP-LUR-004-3",
      "LP-LUR-017"
    ],
    "recommendedFilterSkus": [],
    "guards": [
      "MOTO_4T_NO_CAR_BATTERY"
    ],
    "aliases": [
      "moto shineray",
      "shineray 150",
      "shineray 200",
      "shineray xy",
      "tricimoto",
      "mototaxi"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "moto-daytona",
    "wave": 4,
    "make": "Daytona",
    "model": "Wolf 200 / Shark / DY150 / Scrambler",
    "generationOrTrim": "4 Tiempos 150cc-250cc",
    "yearStart": 2010,
    "yearEnd": 2026,
    "engine": "150cc - 250cc 4T",
    "fuel": "moto_4t",
    "segment": "moto_4t",
    "crankcaseLiters": 1.1,
    "comboTier": "MOTO_4T_1L",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "MOTO_MOSTRADOR",
    "batteryPolarity": "NO_APLICA_AUTO",
    "recommendedBatterySkus": [],
    "recommendedLubricantSkus": [
      "LP-LUR-015",
      "LP-LUR-002-4",
      "LP-LUR-009-2",
      "LP-LUR-004-3",
      "LP-LUR-017"
    ],
    "recommendedFilterSkus": [],
    "guards": [
      "MOTO_4T_NO_CAR_BATTERY"
    ],
    "aliases": [
      "daytona",
      "moto daytona",
      "daytona wolf",
      "daytona 150",
      "daytona 200"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "moto-igm-ranger",
    "wave": 4,
    "make": "IGM",
    "model": "IGM 150/200 & Ranger 150/200",
    "generationOrTrim": "4 Tiempos Utilitaria / Cross",
    "yearStart": 2010,
    "yearEnd": 2026,
    "engine": "150cc - 200cc 4T",
    "fuel": "moto_4t",
    "segment": "moto_4t",
    "crankcaseLiters": 1.1,
    "comboTier": "MOTO_4T_1L",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "MOTO_MOSTRADOR",
    "batteryPolarity": "NO_APLICA_AUTO",
    "recommendedBatterySkus": [],
    "recommendedLubricantSkus": [
      "LP-LUR-015",
      "LP-LUR-002-4",
      "LP-LUR-009-2",
      "LP-LUR-004-3",
      "LP-LUR-017"
    ],
    "recommendedFilterSkus": [],
    "guards": [
      "MOTO_4T_NO_CAR_BATTERY"
    ],
    "aliases": [
      "igm",
      "moto igm",
      "ranger 150",
      "moto ranger",
      "motor 1",
      "bultaco"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "moto-bajaj-pulsar",
    "wave": 4,
    "make": "Bajaj",
    "model": "Pulsar 150 / 160 / 180 / 200 NS / Dominar 400 / Boxer / Torito",
    "generationOrTrim": "4 Tiempos DTS-i",
    "yearStart": 2008,
    "yearEnd": 2026,
    "engine": "150cc - 373cc 4T DTS-i",
    "fuel": "moto_4t",
    "segment": "moto_4t",
    "crankcaseLiters": 1.3,
    "comboTier": "MOTO_4T_1L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "15W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "MOTO_MOSTRADOR",
    "batteryPolarity": "NO_APLICA_AUTO",
    "recommendedBatterySkus": [],
    "recommendedLubricantSkus": [
      "LP-LUR-015",
      "LP-LUR-002-4",
      "LP-LUR-009-2",
      "LP-LUR-004-3",
      "LP-LUR-017"
    ],
    "recommendedFilterSkus": [],
    "guards": [
      "MOTO_4T_NO_CAR_BATTERY"
    ],
    "aliases": [
      "bajaj",
      "pulsar",
      "pulsar 200",
      "pulsar ns",
      "pulsar 180",
      "pulsar 150",
      "dominar 400",
      "bajaj boxer"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "moto-honda",
    "wave": 4,
    "make": "Honda",
    "model": "CB190R / XR150L / XR190 / Wave 110 / CG125 / Navi / Tornado 250",
    "generationOrTrim": "4 Tiempos OHC",
    "yearStart": 2005,
    "yearEnd": 2026,
    "engine": "110cc - 250cc 4T",
    "fuel": "moto_4t",
    "segment": "moto_4t",
    "crankcaseLiters": 1.0,
    "comboTier": "MOTO_4T_1L",
    "viscosityOem": "10W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "MOTO_MOSTRADOR",
    "batteryPolarity": "NO_APLICA_AUTO",
    "recommendedBatterySkus": [],
    "recommendedLubricantSkus": [
      "LP-LUR-015",
      "LP-LUR-002-4",
      "LP-LUR-009-2",
      "LP-LUR-004-3",
      "LP-LUR-017"
    ],
    "recommendedFilterSkus": [],
    "guards": [
      "MOTO_4T_NO_CAR_BATTERY"
    ],
    "aliases": [
      "cb190",
      "cb 190",
      "xr150",
      "xr 150",
      "honda wave",
      "cg125",
      "honda navi"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "moto-yamaha",
    "wave": 4,
    "make": "Yamaha",
    "model": "FZ16 / FZ25 / YBR125 / XTZ150 / XTZ250 / Crypton / MT-03",
    "generationOrTrim": "4 Tiempos BlueCore",
    "yearStart": 2005,
    "yearEnd": 2026,
    "engine": "110cc - 321cc 4T",
    "fuel": "moto_4t",
    "segment": "moto_4t",
    "crankcaseLiters": 1.1,
    "comboTier": "MOTO_4T_1L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "MOTO_MOSTRADOR",
    "batteryPolarity": "NO_APLICA_AUTO",
    "recommendedBatterySkus": [],
    "recommendedLubricantSkus": [
      "LP-LUR-015",
      "LP-LUR-002-4",
      "LP-LUR-009-2",
      "LP-LUR-004-3",
      "LP-LUR-017"
    ],
    "recommendedFilterSkus": [],
    "guards": [
      "MOTO_4T_NO_CAR_BATTERY"
    ],
    "aliases": [
      "fz16",
      "fz 25",
      "ybr",
      "xtz 150",
      "xtz 250",
      "yamaha crypton"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "moto-suzuki",
    "wave": 4,
    "make": "Suzuki",
    "model": "GN125 / Gixxer 150 / Gixxer 250 / AX4 / DR200",
    "generationOrTrim": "4 Tiempos SOHC",
    "yearStart": 2005,
    "yearEnd": 2026,
    "engine": "115cc - 250cc 4T",
    "fuel": "moto_4t",
    "segment": "moto_4t",
    "crankcaseLiters": 1.0,
    "comboTier": "MOTO_4T_1L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "MOTO_MOSTRADOR",
    "batteryPolarity": "NO_APLICA_AUTO",
    "recommendedBatterySkus": [],
    "recommendedLubricantSkus": [
      "LP-LUR-015",
      "LP-LUR-002-4",
      "LP-LUR-009-2",
      "LP-LUR-004-3",
      "LP-LUR-017"
    ],
    "recommendedFilterSkus": [],
    "guards": [
      "MOTO_4T_NO_CAR_BATTERY"
    ],
    "aliases": [
      "gn125",
      "gn 125",
      "gixxer",
      "suzuki ax4",
      "dr200"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "maq-2t-husqvarna-stihl",
    "wave": 4,
    "make": "Husqvarna",
    "model": "Guadañas, Motosierras y Fumigadoras 2 Tiempos",
    "generationOrTrim": "Mezcla Gasolina + Aceite 2T JASO FD",
    "yearStart": 1995,
    "yearEnd": 2026,
    "engine": "35cc - 75cc 2 Tiempos",
    "fuel": "maquinaria_2t",
    "segment": "maquinaria_2t",
    "crankcaseLiters": 0.0,
    "comboTier": "TWO_STROKE_OUT_OF_STOCK",
    "viscosityOem": "2T_JASO_FD",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "MOTO_MOSTRADOR",
    "batteryPolarity": "NO_APLICA_AUTO",
    "recommendedBatterySkus": [],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "TWO_STROKE_NO_STOCK"
    ],
    "aliases": [
      "husqvarna",
      "stihl",
      "guadana",
      "motosierra",
      "2t jaso fd",
      "aceite 2t"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": "Pivote honesto: informar sin stock de aceite 2T JASO FD; prohibido cotizar aceite 4T o 5W-40."
  },
  {
    "id": "chev-esteem-16",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Esteem 1.6",
    "generationOrTrim": "Sedán / Wagon 1.6 16V",
    "yearStart": 1996,
    "yearEnd": 2005,
    "engine": "1.6L G16B 16V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.6,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "038LUB-PC2050-0100"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "chevrolet esteem",
      "esteem 1.6"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-zafira-orlando",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Zafira / Orlando",
    "generationOrTrim": "2.0 / 2.4 Ecotec 3 Filas",
    "yearStart": 2002,
    "yearEnd": 2016,
    "engine": "2.0L 16V / 2.4L Ecotec",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "079AOE-10246",
      "LP-FIL-016",
      "080AC-65210",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "chevrolet zafira",
      "zafira",
      "chevrolet orlando",
      "orlando 2.4"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-colorado-blazers",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Blazer / Grand Blazer / Colorado",
    "generationOrTrim": "4.3 V6 Vortec / 3.6 V6",
    "yearStart": 1994,
    "yearEnd": 2024,
    "engine": "4.3L V6 Vortec / 3.6L V6",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "34",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03034-HP",
      "02734HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "078AO-1539",
      "LP-FIL-010",
      "AA-2662",
      "LP-FIL-033",
      "AA-6127"
    ],
    "guards": [],
    "aliases": [
      "chevrolet blazer",
      "grand blazer",
      "chevrolet colorado"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-tahoe-53",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Tahoe 5.3 V8",
    "generationOrTrim": "Z71 / Premier 5.3 V8 EcoTec3",
    "yearStart": 2007,
    "yearEnd": 2026,
    "engine": "5.3L V8 EcoTec3",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 7.5,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "079AOE-10246",
      "LP-FIL-016",
      "080AC-65210",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tahoe 5.3",
      "chevrolet suburban",
      "suburban"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-forsa-1-10",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Forsa 1 (1.0)",
    "generationOrTrim": "3 Cilindros 1.0 G10",
    "yearStart": 1988,
    "yearEnd": 1998,
    "engine": "1.0L G10 Carburado",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "038LUB-PC2050-0100"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "forsa 1 1.0",
      "forsa uno"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-n200-12",
    "wave": 1,
    "make": "Chevrolet",
    "model": "N200 1.2",
    "generationOrTrim": "Minivan N200 1.2",
    "yearStart": 2009,
    "yearEnd": 2015,
    "engine": "1.2L B12D1",
    "fuel": "gasolina",
    "segment": "van",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "078AO-2841",
      "080AO-2841ST",
      "LP-FIL-019",
      "AA-9322",
      "LP-FIL-009",
      "LP-FIL-017"
    ],
    "guards": [],
    "aliases": [
      "chevrolet n200"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-ev6-gt",
    "wave": 1,
    "make": "Kia",
    "model": "EV6",
    "generationOrTrim": "GT-Line 100% Eléctrico",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "Dual Motor 100% Eléctrico",
    "fuel": "ev",
    "segment": "suv",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "ev6 gt"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-k3000-27d",
    "wave": 1,
    "make": "Kia",
    "model": "K3000S 2.7 Diésel",
    "generationOrTrim": "Camión Liviano K3000S",
    "yearStart": 2005,
    "yearEnd": 2022,
    "engine": "2.7L J2 Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.8,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "LP-FIL-028",
      "LP-FIL-027",
      "080AO-3593"
    ],
    "guards": [],
    "aliases": [
      "k3000s"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-optima-stonic",
    "wave": 1,
    "make": "Kia",
    "model": "Optima / Stonic",
    "generationOrTrim": "2.0 Nu / 1.0T MHEV",
    "yearStart": 2011,
    "yearEnd": 2026,
    "engine": "2.0L Nu / 1.0L T-GDI",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "kia optima",
      "kia stonic",
      "stonic"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-eon-08",
    "wave": 1,
    "make": "Hyundai",
    "model": "Eon 0.8",
    "generationOrTrim": "0.8 Epsilon 3-Cil",
    "yearStart": 2012,
    "yearEnd": 2019,
    "engine": "0.8L G3HA 55HP",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 2.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "030N40-HP-I",
      "027NS40FEIFS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "eon 0.8"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-creta-grand-20",
    "wave": 1,
    "make": "Hyundai",
    "model": "Creta Grand 2.0",
    "generationOrTrim": "3 Filas 2.0 Nu MPI",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "2.0L Smartstream 157HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "creta grand 2.0",
      "grand creta"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-tucson-nx4-hybrid",
    "wave": 1,
    "make": "Hyundai",
    "model": "Tucson NX4 Hybrid",
    "generationOrTrim": "1.6 T-GDI HEV",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "1.6L T-GDI Smartstream HEV",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tucson hibrida",
      "tucson hybrid"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-palisade-matrix",
    "wave": 1,
    "make": "Hyundai",
    "model": "Palisade / Matrix",
    "generationOrTrim": "3.5-3.8 V6 & Matrix 1.6-1.8",
    "yearStart": 2002,
    "yearEnd": 2026,
    "engine": "3.5L V6 / 1.6L Alpha",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.2,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "hyundai palisade",
      "palisade",
      "hyundai matrix"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "haval-jolion-hev",
    "wave": 2,
    "make": "Haval",
    "model": "Jolion Hybrid HEV",
    "generationOrTrim": "1.5L DHT Híbrido",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "1.5L GW4G15H DHT 188HP",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "haval jolion hev",
      "jolion hev"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "haval-h6-hev",
    "wave": 2,
    "make": "Haval",
    "model": "H6 Hybrid HEV",
    "generationOrTrim": "1.5T DHT Híbrido 240HP",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "1.5L Turbo DHT HEV",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "haval h6 hev",
      "h6 hibrido"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "haval-h2-15t",
    "wave": 2,
    "make": "Haval",
    "model": "H2 1.5 Turbo",
    "generationOrTrim": "1.5T GW4G15B 147HP",
    "yearStart": 2015,
    "yearEnd": 2022,
    "engine": "1.5L Turbo",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "h2 1.5t"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chery-tiggo-2-pro-10t",
    "wave": 2,
    "make": "Chery",
    "model": "Tiggo 2 Pro 1.0 Turbo",
    "generationOrTrim": "1.0T 3-Cil CVT",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "1.0L Turbo SQRE3T10",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tiggo 2 pro turbo",
      "tiggo 2 1.0t"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chery-tiggo-7-phev",
    "wave": 2,
    "make": "Chery",
    "model": "Tiggo 7 Pro e+ PHEV",
    "generationOrTrim": "1.5T DHT Híbrido Enchufable",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "1.5L Turbo PHEV",
    "fuel": "phev",
    "segment": "suv",
    "crankcaseLiters": 4.7,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tiggo 7 phev",
      "tiggo 7 pro e+"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chery-tiggo-8-phev",
    "wave": 2,
    "make": "Chery",
    "model": "Tiggo 8 Pro e+ PHEV",
    "generationOrTrim": "1.5T DHT 3 Motores PHEV",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "1.5L Turbo PHEV 315HP",
    "fuel": "phev",
    "segment": "suv",
    "crankcaseLiters": 4.7,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tiggo 8 phev",
      "tiggo 8 pro e+"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jac-t8-pro-20d",
    "wave": 2,
    "make": "JAC",
    "model": "T8 Pro 2.0 CTI",
    "generationOrTrim": "2.0 CTI Turbo Diésel 4x4",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "2.0L CTI HFC4DB2 137HP",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.8,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "012MN7909-5",
      "012MN7909-1",
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A"
    ],
    "recommendedFilterSkus": [
      "078AO-2863",
      "LP-FIL-003",
      "AA-3038",
      "LP-FIL-036"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30"
    ],
    "aliases": [
      "jac t8 pro"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jac-t9-hunter-20d",
    "wave": 2,
    "make": "JAC",
    "model": "T9 2.0 CTI",
    "generationOrTrim": "2.0 CTI Biturbo/TD 168HP Automática",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "2.0L CTI 168HP",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "012MN7909-5",
      "012MN7909-1",
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A"
    ],
    "recommendedFilterSkus": [
      "078AO-2863",
      "LP-FIL-003",
      "AA-3038",
      "LP-FIL-036"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30"
    ],
    "aliases": [
      "jac t9 2025"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jac-e10x-ev",
    "wave": 2,
    "make": "JAC",
    "model": "E10X / EJ7 EV",
    "generationOrTrim": "100% Eléctrico",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "Motor 100% Eléctrico EV",
    "fuel": "ev",
    "segment": "auto",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "jac e10x",
      "jac ej7",
      "jac electrico"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "dongfeng-rich-7-23d",
    "wave": 2,
    "make": "Dongfeng",
    "model": "Rich 7 2.3 Diésel",
    "generationOrTrim": "2.3 M9T Renault-Nissan Turbo Diésel",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "2.3L M9T 166HP",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "012MN7909-5",
      "012MN7909-1",
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A"
    ],
    "recommendedFilterSkus": [
      "080AO-9617",
      "080AO-3614ST",
      "AA-11113",
      "080AC-25091",
      "080AFP-4102"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30"
    ],
    "aliases": [
      "rich 7 diesel"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "dongfeng-huge-hev",
    "wave": 2,
    "make": "Dongfeng",
    "model": "Huge 1.5T Hybrid",
    "generationOrTrim": "Mach Power 1.5T HEV",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "1.5L Turbo Mach Hybrid",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "huge hibrido"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "dongfeng-aeolus-ax7",
    "wave": 2,
    "make": "Dongfeng",
    "model": "Aeolus AX7",
    "generationOrTrim": "1.5T / 1.6T PSA THP",
    "yearStart": 2018,
    "yearEnd": 2025,
    "engine": "1.6L Turbo / 1.5L Turbo",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "ax7"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "dfsk-glory-ix5-15t",
    "wave": 2,
    "make": "DFSK",
    "model": "Glory IX5",
    "generationOrTrim": "SUV Coupé 1.5T",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.5L Turbo SFG15T",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "ix5"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "dfsk-k01-minitruck",
    "wave": 2,
    "make": "DFSK",
    "model": "K01 / K05 / K07S",
    "generationOrTrim": "Minicamión y Minivan 1.2L",
    "yearStart": 2012,
    "yearEnd": 2025,
    "engine": "1.2L DK12 Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [],
    "aliases": [
      "camioncito dfsk"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "changan-uni-k-20t",
    "wave": 2,
    "make": "Changan",
    "model": "UNI-K 2.0T",
    "generationOrTrim": "2.0T BlueCore 233HP AWD",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "2.0L TGDI JL486ZQ5",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "uni k"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "deepal-s07-ev",
    "wave": 2,
    "make": "Deepal",
    "model": "S07 E-MAX EV / S05 EV",
    "generationOrTrim": "100% Eléctrico Puro",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "Motor 100% Eléctrico EV",
    "fuel": "ev",
    "segment": "suv",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "deepal ev",
      "deepal s07 ev",
      "deepal electrico"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "byd-yuan-plus-ev",
    "wave": 2,
    "make": "BYD",
    "model": "Yuan Plus EV / Atto 3",
    "generationOrTrim": "100% Eléctrico e-Platform 3.0",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "Motor 150kW 100% Eléctrico",
    "fuel": "ev",
    "segment": "suv",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "byd yuan plus",
      "atto 3"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "foton-tunland-v7-v9",
    "wave": 2,
    "make": "Foton",
    "model": "Tunland V7 / V9 Hybrid Diésel",
    "generationOrTrim": "2.0 Aucan TDI 48V MHEV",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "2.0L Aucan 48V MHEV Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.8,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "012MN7909-5",
      "012MN7909-1",
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30"
    ],
    "aliases": [
      "foton v7",
      "foton v9"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "baic-x35-15t",
    "wave": 2,
    "make": "BAIC",
    "model": "X35 1.5 / 1.5T",
    "generationOrTrim": "1.5 Aspirado & 1.5 Turbo",
    "yearStart": 2017,
    "yearEnd": 2026,
    "engine": "1.5L A151 / 1.5T",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "x35"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "baic-u5-plus",
    "wave": 2,
    "make": "BAIC",
    "model": "U5 Plus 1.5",
    "generationOrTrim": "Sedán 1.5 111HP",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "1.5L A151A1",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "baic u5 plus"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "geely-okavango-20t",
    "wave": 2,
    "make": "Geely",
    "model": "Okavango",
    "generationOrTrim": "1.5T 48V EMS & 2.0T 7 Pasajeros",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "1.5L TD MHEV / 2.0L TD",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "okavango 7 pasajeros"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "mg-hs-15t",
    "wave": 2,
    "make": "MG",
    "model": "HS 1.5T / Trophy",
    "generationOrTrim": "1.5T 160HP & eHS PHEV",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.5L Turbo SGE",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "mg ehs"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "mg-gt-15t",
    "wave": 2,
    "make": "MG",
    "model": "MG GT",
    "generationOrTrim": "1.5 & 1.5T Fastback",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "1.5L / 1.5L Turbo",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.1,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "mg gt turbo"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "zotye-t600",
    "wave": 2,
    "make": "Zotye",
    "model": "T600 / Z100 / Nomad",
    "generationOrTrim": "1.5T / 2.0T & Nomad 1.3/1.5",
    "yearStart": 2009,
    "yearEnd": 2020,
    "engine": "1.5L Turbo 15S4G / 1.3L 4G13",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "078AO-2863",
      "LP-FIL-003",
      "AA-3038",
      "LP-FIL-036"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "zotye",
      "zotye z100"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "lifan-x60-foison",
    "wave": 2,
    "make": "Lifan",
    "model": "X60 / 320 / 620 / Foison",
    "generationOrTrim": "1.8 VVT & Foison 1.3 Minivan",
    "yearStart": 2010,
    "yearEnd": 2020,
    "engine": "1.8L LFB479Q / 1.3L",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03042-HP",
      "42HPS4",
      "03055-HD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-2825",
      "LP-FIL-002"
    ],
    "guards": [],
    "aliases": [
      "lifan",
      "lifan 320",
      "lifan 620"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-land-cruiser-prado-30d",
    "wave": 3,
    "make": "Toyota",
    "model": "Land Cruiser Prado Diésel",
    "generationOrTrim": "3.0 1KD-FTV & 2.8 1GD-FTV",
    "yearStart": 2003,
    "yearEnd": 2026,
    "engine": "3.0L 1KD / 2.8L 1GD Turbo Diésel",
    "fuel": "diesel",
    "segment": "suv",
    "crankcaseLiters": 7.4,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-2825",
      "080AO-9566",
      "LP-FIL-002",
      "LP-FIL-036",
      "078AO-8",
      "079AFE-268"
    ],
    "guards": [],
    "aliases": [
      "prado diesel",
      "land cruiser 200",
      "land cruiser 300"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-stout-2200",
    "wave": 3,
    "make": "Toyota",
    "model": "Stout 2200",
    "generationOrTrim": "Camioneta Clásica Trabajo 2.2 4Y",
    "yearStart": 1990,
    "yearEnd": 2002,
    "engine": "2.2L 4Y Carburado",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "015MS04-20W50"
    ],
    "recommendedFilterSkus": [
      "080AO-2825",
      "080AO-9566",
      "LP-FIL-002",
      "LP-FIL-036",
      "078AO-8",
      "079AFE-268"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "stout"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-avanza-15",
    "wave": 3,
    "make": "Toyota",
    "model": "Avanza 1.5",
    "generationOrTrim": "1.5 2NR-VE 7 Pasajeros",
    "yearStart": 2012,
    "yearEnd": 2026,
    "engine": "1.5L 2NR-VE",
    "fuel": "gasolina",
    "segment": "van",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-2825",
      "LP-FIL-002"
    ],
    "guards": [],
    "aliases": [
      "toyota avanza 1.5"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-raize-12",
    "wave": 3,
    "make": "Toyota",
    "model": "Raize 1.2",
    "generationOrTrim": "1.2 WA-VE",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "1.2L WA-VE 87HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.6,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-2825",
      "LP-FIL-002"
    ],
    "guards": [],
    "aliases": [
      "raize 1.2"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "suz-celerio-10",
    "wave": 3,
    "make": "Suzuki",
    "model": "Celerio 1.0",
    "generationOrTrim": "1.0 K10B / K10C Dualjet",
    "yearStart": 2009,
    "yearEnd": 2026,
    "engine": "1.0L K10B/C 3-Cil",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 2.9,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "suzuki celerio"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "suz-spresso-10",
    "wave": 3,
    "make": "Suzuki",
    "model": "S-Presso 1.0",
    "generationOrTrim": "1.0 K10B / K10C",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.0L K10B/C 3-Cil",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 2.9,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "suzuki spresso",
      "suzuki s-presso"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "suz-carry-12",
    "wave": 3,
    "make": "Suzuki",
    "model": "Super Carry",
    "generationOrTrim": "0.8 / 1.0 / 1.2 Utilitario",
    "yearStart": 1992,
    "yearEnd": 2025,
    "engine": "1.0L F10A / 1.2L G12B",
    "fuel": "gasolina",
    "segment": "van",
    "crankcaseLiters": 3.3,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "038LUB-PC2050-0100"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "carry"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-sentra-b14",
    "wave": 3,
    "make": "Nissan",
    "model": "Sentra B14",
    "generationOrTrim": "1.6 GA16DE EX Saloon",
    "yearStart": 1995,
    "yearEnd": 2001,
    "engine": "1.6L GA16DE",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.4,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "N40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030N40-HP",
      "027N40FES4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "038LUB-PC2050-0100"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [],
    "aliases": [
      "b14"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-tiida-16-18",
    "wave": 3,
    "make": "Nissan",
    "model": "Tiida",
    "generationOrTrim": "1.6 HR16DE & 1.8 MR18DE",
    "yearStart": 2006,
    "yearEnd": 2017,
    "engine": "1.6L HR16DE / 1.8L MR18DE",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "nissan tiida",
      "tida"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-march-16",
    "wave": 3,
    "make": "Nissan",
    "model": "March",
    "generationOrTrim": "1.6 HR16DE Active / Advance",
    "yearStart": 2012,
    "yearEnd": 2024,
    "engine": "1.6L HR16DE",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.1,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "march 1.6"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-almera-16",
    "wave": 3,
    "make": "Nissan",
    "model": "Almera",
    "generationOrTrim": "1.6 QG16DE & Nuevo Versa/Almera",
    "yearStart": 2001,
    "yearEnd": 2020,
    "engine": "1.6L QG16DE",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "nissan almera"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "maz-cx30-20",
    "wave": 3,
    "make": "Mazda",
    "model": "CX-30",
    "generationOrTrim": "2.0 Skyactiv-G / MHEV",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "2.0L Skyactiv-G 153HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.3,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-3614",
      "078AO-2849"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "mazda cx-30",
      "mazda cx30"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "maz-bt50-allnew-30d",
    "wave": 3,
    "make": "Mazda",
    "model": "All New BT-50 3.0 Diésel",
    "generationOrTrim": "3.0 4JJ3-TCX 188HP",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "3.0L Isuzu 4JJ3-TCX Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-1539",
      "LP-FIL-010",
      "AA-2662",
      "LP-FIL-033",
      "AA-6127"
    ],
    "guards": [],
    "aliases": [
      "bt-50 3.0",
      "all new bt50"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "mit-outlander-24",
    "wave": 3,
    "make": "Mitsubishi",
    "model": "Outlander",
    "generationOrTrim": "2.0 / 2.4 MIVEC & PHEV",
    "yearStart": 2008,
    "yearEnd": 2026,
    "engine": "2.4L 4B12 / 2.5L PR25DD",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.6,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2849",
      "080AO-2825"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "mitsubishi outlander"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "mit-eclipse-cross-15t",
    "wave": 3,
    "make": "Mitsubishi",
    "model": "Eclipse Cross",
    "generationOrTrim": "1.5T 4B40 & 2.0 MIVEC",
    "yearStart": 2018,
    "yearEnd": 2026,
    "engine": "1.5L Turbo 4B40",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2849",
      "080AO-2825"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "mitsubishi eclipse cross"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hon-civic-18-15t",
    "wave": 3,
    "make": "Honda",
    "model": "Civic",
    "generationOrTrim": "1.6 / 1.7 / 1.8 i-VTEC & 1.5T",
    "yearStart": 1995,
    "yearEnd": 2026,
    "engine": "1.8L R18A / 1.5L VTEC Turbo",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2879"
    ],
    "guards": [],
    "aliases": [
      "civic 1.8",
      "civic turbo"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hon-hrv-18",
    "wave": 3,
    "make": "Honda",
    "model": "HR-V / WR-V",
    "generationOrTrim": "1.8 R18 / 1.5 i-VTEC",
    "yearStart": 2016,
    "yearEnd": 2026,
    "engine": "1.8L R18Z9 / 1.5L L15B",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2879"
    ],
    "guards": [],
    "aliases": [
      "honda hrv",
      "wr-v"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "for-ecosport",
    "wave": 3,
    "make": "Ford",
    "model": "EcoSport",
    "generationOrTrim": "1.5 Dragon / 1.6 Zetec-Sigma / 2.0 Duratec",
    "yearStart": 2004,
    "yearEnd": 2022,
    "engine": "1.5L / 1.6L / 2.0L Gasolina",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "ford ecosport"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "for-fiesta-16",
    "wave": 3,
    "make": "Ford",
    "model": "Fiesta",
    "generationOrTrim": "1.6 Rocam / 1.6 Sigma Ti-VCT",
    "yearStart": 2002,
    "yearEnd": 2019,
    "engine": "1.6L Sigma / Zetec Rocam",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.1,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "fiesta 1.6"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "vw-voyage-saveiro",
    "wave": 3,
    "make": "Volkswagen",
    "model": "Saveiro / Voyage",
    "generationOrTrim": "1.6 MSI Cabina Simple / Doble",
    "yearStart": 2009,
    "yearEnd": 2026,
    "engine": "1.6L EA111 / EA211 MSI",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "vw saveiro",
      "camioneta saveiro",
      "vw voyage"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "vw-virtus-tcross-nivus-tsi",
    "wave": 3,
    "make": "Volkswagen",
    "model": "T-Cross / Nivus 200 TSI",
    "generationOrTrim": "1.0 TSI Turbo 3-Cil",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "1.0L EA211 TSI 114HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "vw nivus",
      "vw tcross"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "vw-tiguan-20t",
    "wave": 3,
    "make": "Volkswagen",
    "model": "Tiguan",
    "generationOrTrim": "1.4 TSI & 2.0 TSI 4Motion",
    "yearStart": 2009,
    "yearEnd": 2026,
    "engine": "1.4L EA211 TSI / 2.0L EA888 TSI",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.5,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tiguan allspace"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "ren-sandero-stepway-16",
    "wave": 3,
    "make": "Renault",
    "model": "Sandero / Stepway 1.6",
    "generationOrTrim": "1.6 8V K7M & 1.6 16V H4M",
    "yearStart": 2009,
    "yearEnd": 2026,
    "engine": "1.6L K7M / H4M",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.3,
    "comboTier": "COMBO_5L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "080AO-3985",
      "LP-FIL-013",
      "LP-FIL-014",
      "LP-FIL-048",
      "AA-994"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "renault stepway",
      "renault sandero"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "ren-oroch-20-13t",
    "wave": 3,
    "make": "Renault",
    "model": "Duster Oroch",
    "generationOrTrim": "1.6 / 2.0 F4R / 1.3T TCe Pickup",
    "yearStart": 2016,
    "yearEnd": 2026,
    "engine": "2.0L F4R / 1.3L Turbo TCe",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3985",
      "LP-FIL-013",
      "LP-FIL-014",
      "LP-FIL-048",
      "AA-994"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "renault oroch"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "ren-clio-captur",
    "wave": 3,
    "make": "Renault",
    "model": "Clio / Captur",
    "generationOrTrim": "Clio 1.4-1.6 & Captur 2.0-1.3T",
    "yearStart": 1998,
    "yearEnd": 2024,
    "engine": "1.4L-1.6L K4J/K4M & 2.0L F4R",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "080AO-3985",
      "LP-FIL-013",
      "LP-FIL-014",
      "LP-FIL-048",
      "AA-994"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "clio",
      "captur"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "peu-2008-12-puretech",
    "wave": 3,
    "make": "Peugeot",
    "model": "2008 1.2 PureTech",
    "generationOrTrim": "1.2 PureTech Turbo 130HP",
    "yearStart": 2017,
    "yearEnd": 2026,
    "engine": "1.2L EB2ADTS PureTech",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "LP-LUR-010-C4",
      "012MN7701-1"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "WET_BELT_STRICT_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "2008 puretech"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "peu-3008-16-thp",
    "wave": 3,
    "make": "Peugeot",
    "model": "3008 / 5008 1.6 THP",
    "generationOrTrim": "1.6 THP Turbo 165HP",
    "yearStart": 2012,
    "yearEnd": 2026,
    "engine": "1.6L EP6FDT THP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.3,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "peugeot 5008",
      "3008 thp"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "peu-partner-hdi",
    "wave": 3,
    "make": "Peugeot",
    "model": "Partner / Rifter 1.6 HDi",
    "generationOrTrim": "1.6 HDi Turbo Diésel",
    "yearStart": 2008,
    "yearEnd": 2026,
    "engine": "1.6L DV6 HDi Diésel",
    "fuel": "diesel",
    "segment": "van",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "partner diesel",
      "peugeot rifter"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "cit-berlingo-hdi",
    "wave": 3,
    "make": "Citroën",
    "model": "Berlingo 1.6 HDi",
    "generationOrTrim": "1.6 HDi Furgón",
    "yearStart": 2008,
    "yearEnd": 2026,
    "engine": "1.6L DV6 HDi Diésel",
    "fuel": "diesel",
    "segment": "van",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "berlingo diesel"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "sko-octavia",
    "wave": 3,
    "make": "Skoda",
    "model": "Octavia",
    "generationOrTrim": "1.6 MPI / 1.8T / 1.4 TSI / 1.9 TDI",
    "yearStart": 2000,
    "yearEnd": 2025,
    "engine": "1.8L 20VT / 1.4L TSI",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "octavia 1.8t"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jee-renegade-18",
    "wave": 3,
    "make": "Jeep",
    "model": "Renegade",
    "generationOrTrim": "1.8 E.torQ & 1.3T T270",
    "yearStart": 2016,
    "yearEnd": 2026,
    "engine": "1.8L E.torQ / 1.3L GSE Turbo",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.3,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "renegade 1.8"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jee-wrangler-36",
    "wave": 3,
    "make": "Jeep",
    "model": "Wrangler",
    "generationOrTrim": "3.6 V6 Pentastar / 2.0T Rubicon",
    "yearStart": 2007,
    "yearEnd": 2026,
    "engine": "3.6L Pentastar V6 / 2.0L GME-T4",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.6,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "5W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "wrangler rubicon",
      "jeep sahara"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "fiat-uno-strada-palio",
    "wave": 3,
    "make": "Fiat",
    "model": "Uno / Way / Palio / Siena / Strada / 500",
    "generationOrTrim": "1.4 Fire EVO / 1.3",
    "yearStart": 1996,
    "yearEnd": 2024,
    "engine": "1.4L Fire 8V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "fiat uno way",
      "fiat mobi",
      "fiat argo",
      "fiat pulse"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "daewoo-cielo-lanos",
    "wave": 3,
    "make": "Daewoo",
    "model": "Cielo / Lanos / Espero / Nubira / Racer",
    "generationOrTrim": "1.5 SOHC / 1.6 DOHC",
    "yearStart": 1992,
    "yearEnd": 2004,
    "engine": "1.5L G15MF 8V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "038LUB-PC2050-0100"
    ],
    "recommendedFilterSkus": [
      "080AO-3387",
      "LP-FIL-060",
      "080AFP-573"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "daewoo",
      "cielo",
      "lanos",
      "daewoo matiz"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "subaru-forester-xv",
    "wave": 3,
    "make": "Subaru",
    "model": "Forester / Crosstrek XV / Outback",
    "generationOrTrim": "2.0 / 2.5 Boxer AWD",
    "yearStart": 2002,
    "yearEnd": 2026,
    "engine": "2.0L FB20 Boxer",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-2825",
      "LP-FIL-002"
    ],
    "guards": [],
    "aliases": [
      "forester",
      "crosstrek"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-isuzu-nhr-12v",
    "wave": 4,
    "make": "Isuzu",
    "model": "NHR 2.8 Reward",
    "generationOrTrim": "Camión Liviano 2.5T 4JB1",
    "yearStart": 1998,
    "yearEnd": 2025,
    "engine": "2.8L 4JB1-TC Diésel",
    "fuel": "diesel",
    "segment": "camion_ligero",
    "crankcaseLiters": 8.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27/31-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "03031-SHD",
      "02727HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "camion nhr"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-isuzu-nkr-nqr",
    "wave": 4,
    "make": "Isuzu",
    "model": "NKR / NQR Reward",
    "generationOrTrim": "3.0 4JJ1 & 5.2 4HK1",
    "yearStart": 2000,
    "yearEnd": 2026,
    "engine": "3.0L 4JJ1 / 5.2L 4HK1 Diésel",
    "fuel": "diesel",
    "segment": "camion_pesado",
    "crankcaseLiters": 13.5,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "24V_SERIE",
    "batteryQty": 2,
    "batteryGroupBciJis": "31-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03031-SHD",
      "030N100-SHD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "camion nkr",
      "camion nqr"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-isuzu-fvr-fvz",
    "wave": 4,
    "make": "Isuzu",
    "model": "FVR / FVZ Forward",
    "generationOrTrim": "7.8L 6HK1-TCS 6x4 / 4x2",
    "yearStart": 2005,
    "yearEnd": 2026,
    "engine": "7.8L 6HK1-TCS 280-300HP",
    "fuel": "diesel",
    "segment": "camion_pesado",
    "crankcaseLiters": 21.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "24V_SERIE",
    "batteryQty": 2,
    "batteryGroupBciJis": "N150-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030N150-SHD",
      "03031-SHD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "camion fvr",
      "camion fvz"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-hino-fc-gd-gh-fm",
    "wave": 4,
    "make": "Hino",
    "model": "FC / GD / GH / FM (Serie 500)",
    "generationOrTrim": "1021 / 1226 / 1826 / 2835",
    "yearStart": 2004,
    "yearEnd": 2026,
    "engine": "5.1L J05E / 7.7L J08E / 8.9L A09C",
    "fuel": "diesel",
    "segment": "camion_pesado",
    "crankcaseLiters": 18.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "24V_SERIE",
    "batteryQty": 2,
    "batteryGroupBciJis": "N150-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030N150-SHD",
      "03031-SHD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "hino 1021",
      "hino 1226",
      "hino 1826",
      "hino gh 1826"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-hyundai-hd78",
    "wave": 4,
    "make": "Hyundai",
    "model": "HD78 / HD120",
    "generationOrTrim": "3.9L D4GA Euro IV / 5.9L D6GA",
    "yearStart": 2010,
    "yearEnd": 2026,
    "engine": "3.9L D4GA CRDi 140-170HP",
    "fuel": "diesel",
    "segment": "camion_pesado",
    "crankcaseLiters": 11.5,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "24V_SERIE",
    "batteryQty": 2,
    "batteryGroupBciJis": "31-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03031-SHD",
      "030N100-SHD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "camion hd78",
      "hd120"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "trk-mercedes-of1721-lo916",
    "wave": 4,
    "make": "Mercedes-Benz",
    "model": "Buses OF-1721 / LO-916 / O-500",
    "generationOrTrim": "Chasis Bus Urbano e Interprovincial",
    "yearStart": 2002,
    "yearEnd": 2026,
    "engine": "4.8L OM924 LA / 6.4L OM906 LA",
    "fuel": "diesel",
    "segment": "bus",
    "crankcaseLiters": 24.0,
    "comboTier": "CANECA_20L_FLOTA",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "24V_SERIE",
    "batteryQty": 2,
    "batteryGroupBciJis": "N150-SHD",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030N150-SHD",
      "03031-SHD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-3A",
      "COMBO-MANNOL-3B",
      "015MD5-15W40"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "HEAVY_TRUCK_NO_COMPACT_BATTERY"
    ],
    "aliases": [
      "bus mercedes",
      "mercedes of 1721",
      "mercedes lo 916"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "moto-ranger-ec",
    "wave": 4,
    "make": "Ranger",
    "model": "150 / 200 / Cross / Cargo",
    "generationOrTrim": "4 Tiempos 150cc-250cc",
    "yearStart": 2010,
    "yearEnd": 2026,
    "engine": "150cc - 250cc 4T",
    "fuel": "moto_4t",
    "segment": "moto_4t",
    "crankcaseLiters": 1.1,
    "comboTier": "MOTO_4T_1L",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "MOTO_MOSTRADOR",
    "batteryPolarity": "NO_APLICA_AUTO",
    "recommendedBatterySkus": [],
    "recommendedLubricantSkus": [
      "LP-LUR-015",
      "LP-LUR-002-4",
      "LP-LUR-009-2",
      "LP-LUR-004-3",
      "LP-LUR-017"
    ],
    "recommendedFilterSkus": [],
    "guards": [
      "MOTO_4T_NO_CAR_BATTERY"
    ],
    "aliases": [
      "moto ranger 150",
      "ranger 200cc"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "moto-igm-ec",
    "wave": 4,
    "make": "IGM",
    "model": "150 / 200 / Café Racer / Paseo",
    "generationOrTrim": "4 Tiempos 150cc-200cc",
    "yearStart": 2012,
    "yearEnd": 2026,
    "engine": "150cc - 200cc 4T",
    "fuel": "moto_4t",
    "segment": "moto_4t",
    "crankcaseLiters": 1.1,
    "comboTier": "MOTO_4T_1L",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "MOTO_MOSTRADOR",
    "batteryPolarity": "NO_APLICA_AUTO",
    "recommendedBatterySkus": [],
    "recommendedLubricantSkus": [
      "LP-LUR-015",
      "LP-LUR-002-4",
      "LP-LUR-009-2",
      "LP-LUR-004-3",
      "LP-LUR-017"
    ],
    "recommendedFilterSkus": [],
    "guards": [
      "MOTO_4T_NO_CAR_BATTERY"
    ],
    "aliases": [
      "igm 150",
      "igm 200"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "maq-2t-stihl",
    "wave": 4,
    "make": "Stihl",
    "model": "FS 85 / FS 160 / FS 220 / MS 250 / MS 382",
    "generationOrTrim": "Desbrozadoras y Motosierras 2T",
    "yearStart": 1995,
    "yearEnd": 2026,
    "engine": "2 Tiempos Mezcla 1:50",
    "fuel": "maquinaria_2t",
    "segment": "maquinaria_2t",
    "crankcaseLiters": 0.0,
    "comboTier": "TWO_STROKE_OUT_OF_STOCK",
    "viscosityOem": "2T_JASO_FD",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "MOTO_MOSTRADOR",
    "batteryPolarity": "NO_APLICA_AUTO",
    "recommendedBatterySkus": [],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "TWO_STROKE_NO_STOCK"
    ],
    "aliases": [
      "guadana stihl",
      "motosierra stihl"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-dmax-20t-2025",
    "wave": 1,
    "make": "Chevrolet",
    "model": "D-Max 2.0T / 1.9T Diésel",
    "generationOrTrim": "Nueva generación Turbo Diésel",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "1.9L RZ4E / 2.0L Turbo Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.5,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-1539",
      "LP-FIL-010",
      "AA-2662",
      "LP-FIL-033",
      "AA-6127"
    ],
    "guards": [],
    "aliases": [
      "d-max 2025",
      "d-max 2.0 turbo",
      "dmax 1.9"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-grand-vitara-sz-next-20",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Grand Vitara SZ Next 2.0",
    "generationOrTrim": "SZ Next 2.0 4x2",
    "yearStart": 2015,
    "yearEnd": 2021,
    "engine": "2.0L J20A 16V",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614",
      "LP-FIL-006",
      "LP-FIL-045",
      "LP-FIL-046",
      "LP-FIL-041",
      "LP-FIL-043"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "sz next",
      "grand vitara sz next"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-grand-vitara-25-v6",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Grand Vitara 2.5 V6",
    "generationOrTrim": "5 Puertas 2.5 V6 4x4",
    "yearStart": 1999,
    "yearEnd": 2006,
    "engine": "2.5L H25A V6 24V",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.5,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2C",
      "COMBO-MANNOL-1A",
      "012MN7501-1",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3614",
      "LP-FIL-006",
      "LP-FIL-045",
      "LP-FIL-046",
      "LP-FIL-041",
      "LP-FIL-043"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "grand vitara 2.5",
      "vitara v6 2.5"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-astra-vectra",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Astra / Vectra / Meriva",
    "generationOrTrim": "1.8 / 2.0 / 2.2 MPFI-16V",
    "yearStart": 1999,
    "yearEnd": 2009,
    "engine": "1.8L / 2.0L Ecotec/MPFI",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3387",
      "LP-FIL-060",
      "080AFP-573"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "chevrolet astra",
      "astra",
      "meriva",
      "chevrolet vectra"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-epica-malibu-equinox",
    "wave": 1,
    "make": "Chevrolet",
    "model": "Equinox / Traverse / Blazer RS",
    "generationOrTrim": "1.5T / 2.0T / 3.6 V6",
    "yearStart": 2016,
    "yearEnd": 2026,
    "engine": "1.5L LYX Turbo / 3.6L V6",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "079AOE-10246",
      "LP-FIL-016",
      "080AC-65210",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "chevrolet equinox",
      "equinox",
      "chevrolet traverse",
      "blazer rs"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chev-dmax-24-2015",
    "wave": 1,
    "make": "Chevrolet",
    "model": "D-Max 2.4 MPFI Gasolina",
    "generationOrTrim": "Cabina Simple / Doble 4x2",
    "yearStart": 2012,
    "yearEnd": 2019,
    "engine": "2.4L LE6 DOHC Gasolina",
    "fuel": "gasolina",
    "segment": "pickup",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "24-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03024-HP-I",
      "02724HPIS4",
      "02724HPS4"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1C"
    ],
    "recommendedFilterSkus": [
      "078AO-1539",
      "LP-FIL-010",
      "AA-2662",
      "LP-FIL-033",
      "AA-6127"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "dmax 4x2 gasolina"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-sportage-nq5-hev",
    "wave": 1,
    "make": "Kia",
    "model": "Sportage Hybrid NQ5",
    "generationOrTrim": "1.6 T-GDI HEV 227HP",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "1.6L T-GDI Smartstream HEV",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "kia sportage hybrid"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-rio-r-hatch-14",
    "wave": 1,
    "make": "Kia",
    "model": "Rio Hatchback 1.4",
    "generationOrTrim": "Rio R / Rio 5 Hatchback",
    "yearStart": 2012,
    "yearEnd": 2024,
    "engine": "1.4L Kappa/Gamma",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7713-4",
      "012MN7512-4A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "kia rio 5",
      "rio hatchback"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "kia-sephia-spectra",
    "wave": 1,
    "make": "Kia",
    "model": "Sephia / Spectra / Pregio Clásico",
    "generationOrTrim": "1.5 / 1.6 / 1.8 DOHC",
    "yearStart": 1995,
    "yearEnd": 2008,
    "engine": "1.6L / 1.8L DOHC",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.6,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "038LUB-PC2050-0100"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "kia sephia",
      "kia spectra"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-getz-veracruz-galloper",
    "wave": 1,
    "make": "Hyundai",
    "model": "Galloper 2.5 TD / Veracruz",
    "generationOrTrim": "2.5 4D56 Turbo Diésel 4x4",
    "yearStart": 1996,
    "yearEnd": 2012,
    "engine": "2.5L D4BH Turbo Diésel",
    "fuel": "diesel",
    "segment": "suv",
    "crankcaseLiters": 6.5,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2A",
      "COMBO-MANNOL-2B",
      "012MN7104-5A"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "078AO-2849",
      "080AO-2825"
    ],
    "guards": [],
    "aliases": [
      "galloper",
      "hyundai galloper",
      "hyundai veracruz"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-getz-14-16",
    "wave": 1,
    "make": "Hyundai",
    "model": "Getz 1.4 / 1.6",
    "generationOrTrim": "Hatchback Alpha 16V",
    "yearStart": 2003,
    "yearEnd": 2011,
    "engine": "1.4L / 1.6L Alpha",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.3,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-005",
      "LP-FIL-007",
      "LP-FIL-018",
      "LP-FIL-049",
      "LP-FIL-030",
      "LP-FIL-037"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "hyundai getz",
      "getz"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-santa-fe-hybrid",
    "wave": 1,
    "make": "Hyundai",
    "model": "All New Santa Fe Hybrid",
    "generationOrTrim": "1.6 T-GDI HEV MX5",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "1.6L T-GDI HEV",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3593",
      "LP-FIL-004",
      "LP-FIL-026",
      "LP-FIL-047",
      "080AC-2807"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "santa fe hibrido"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "gwm-ora-03-ev",
    "wave": 2,
    "make": "GWM",
    "model": "ORA 03 EV",
    "generationOrTrim": "100% Eléctrico",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "Motor 126kW 100% Eléctrico",
    "fuel": "ev",
    "segment": "auto",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "gwm ora",
      "ora 03"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "gwm-tank-500-hev",
    "wave": 2,
    "make": "GWM",
    "model": "Tank 500 Hybrid",
    "generationOrTrim": "2.0T HEV / 3.0T V6 MHEV",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "2.0L Turbo HEV",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 5.5,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "078AO-2",
      "AA-25006",
      "AA-25011",
      "LP-FIL-029",
      "LP-FIL-050"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tank 500"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chery-tiggo-4-mhev",
    "wave": 2,
    "make": "Chery",
    "model": "Tiggo 4 Pro MHEV",
    "generationOrTrim": "1.5T 48V Mild Hybrid",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "1.5L Turbo 48V",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 4.7,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "tiggo 4 hibrido"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "chery-eq7-ev",
    "wave": 2,
    "make": "Chery",
    "model": "eQ7 EV",
    "generationOrTrim": "100% Eléctrico",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "Motor 155kW 100% Eléctrico",
    "fuel": "ev",
    "segment": "suv",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "chery eq7"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jac-js8-15t",
    "wave": 2,
    "make": "JAC",
    "model": "JS8 / JS8 Pro",
    "generationOrTrim": "1.5 TGDI 3 Filas",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "1.5L TGDI 180HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.5,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2863",
      "LP-FIL-003",
      "AA-3038",
      "LP-FIL-036"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "js8 pro"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "dfsk-e5-phev",
    "wave": 2,
    "make": "DFSK",
    "model": "E5 PHEV",
    "generationOrTrim": "1.5L Híbrido Enchufable 7 Pasajeros",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "1.5L F31A PHEV",
    "fuel": "phev",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "dfsk e5"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jetour-x70-20t",
    "wave": 2,
    "make": "Jetour",
    "model": "X70 Pro / X95 1.6T",
    "generationOrTrim": "1.6T TGDI Kunpeng",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "1.6L TGDI 194HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.8,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jetour x95",
      "x70 pro"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "changan-lumin-eado-ev",
    "wave": 2,
    "make": "Changan",
    "model": "Lumin / Benben E-Star EV",
    "generationOrTrim": "100% Eléctrico Urbano",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "Motor 100% Eléctrico EV",
    "fuel": "ev",
    "segment": "auto",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "changan lumin",
      "benben ev"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "changan-qiyuan-a05-q05",
    "wave": 2,
    "make": "Changan",
    "model": "Q05 / A05 PHEV",
    "generationOrTrim": "1.5L BlueCore PHEV",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "1.5L JL473Q5 PHEV",
    "fuel": "phev",
    "segment": "suv",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "changan q05"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "byd-king-qin-plus",
    "wave": 2,
    "make": "BYD",
    "model": "King DM-i / Destroyer 05",
    "generationOrTrim": "1.5L DM-i Sedán PHEV",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "1.5L Xiaoyun PHEV",
    "fuel": "phev",
    "segment": "auto",
    "crankcaseLiters": 3.9,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "byd king",
      "byd qin"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "geely-starray-20t",
    "wave": 2,
    "make": "Geely",
    "model": "Starray 2.0T",
    "generationOrTrim": "2.0TD Drive-E 218HP",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "2.0L Turbo JLH-4G20TDJ",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.2,
    "comboTier": "COMBO_5L",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "starray"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "geely-geometry-e-c",
    "wave": 2,
    "make": "Geely",
    "model": "Geometry E / Geometry C EV",
    "generationOrTrim": "100% Eléctrico",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "Motor 100% Eléctrico EV",
    "fuel": "ev",
    "segment": "suv",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "geometry e",
      "geometry c"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "jaecoo-j8-20t",
    "wave": 2,
    "make": "Jaecoo",
    "model": "J8 2.0T",
    "generationOrTrim": "2.0T TGDI AWD",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "2.0L TGDI Kunpeng 245HP",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.0,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7924-4",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "AA-9123",
      "AA-9124",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "jaecoo j8"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "faw-bestune-soueast-dx",
    "wave": 2,
    "make": "FAW",
    "model": "T77 / T55 / R7 / Actis V80",
    "generationOrTrim": "1.5T / 1.3-1.5 Van",
    "yearStart": 2015,
    "yearEnd": 2026,
    "engine": "1.5L Turbo CA4GB15TD",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 4.2,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "080AO-3614ST",
      "080AO-3593",
      "078AO-2841"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "faw",
      "bestune t77",
      "faw r7",
      "actis v80"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "maxus-t60-t90",
    "wave": 2,
    "make": "Maxus",
    "model": "T60 / T90 2.0 Turbo Diésel",
    "generationOrTrim": "2.0 SAIC Pi Bi-Turbo Diésel",
    "yearStart": 2020,
    "yearEnd": 2026,
    "engine": "2.0L D20 Turbo Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "012MN7909-5",
      "012MN7909-1",
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30"
    ],
    "aliases": [
      "maxus t60",
      "maxus t90",
      "maxus"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "leapmotor-neta-zeekr-ev",
    "wave": 2,
    "make": "Zeekr",
    "model": "Zeekr X / 001, Leapmotor C10/T03, Skywell ET5",
    "generationOrTrim": "100% Eléctrico",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "Motor 100% Eléctrico EV",
    "fuel": "ev",
    "segment": "suv",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "zeekr",
      "zeekr x",
      "leapmotor",
      "skywell",
      "neta"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-4runner-fj-tacoma",
    "wave": 3,
    "make": "Toyota",
    "model": "4Runner / FJ Cruiser / Tacoma / Tundra",
    "generationOrTrim": "4.0 V6 1GR-FE / 3.5 V6 / 5.7 V8",
    "yearStart": 2003,
    "yearEnd": 2026,
    "engine": "4.0L 1GR-FE V6 / 2.4T i-FORCE",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 6.1,
    "comboTier": "KIT_GASOLINA_6L_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03027-HP-I",
      "02727HPIS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7914-1A",
      "COMBO-MANNOL-2C",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-2825",
      "080AO-9566",
      "LP-FIL-002",
      "LP-FIL-036",
      "078AO-8",
      "079AFE-268"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "4runner",
      "fj cruiser",
      "toyota tacoma",
      "toyota tundra"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "toy-tercel-starlet-corona",
    "wave": 3,
    "make": "Toyota",
    "model": "Tercel / Starlet / Corona / Camry",
    "generationOrTrim": "1.3 / 1.5 5E-FE / 2.0 3S-FE / 2.5 Hybrid",
    "yearStart": 1990,
    "yearEnd": 2025,
    "engine": "1.5L 5E-FE / 2.5L Hybrid",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 3.5,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "078AO-8",
      "080AO-2825",
      "LP-FIL-002"
    ],
    "guards": [],
    "aliases": [
      "toyota tercel",
      "tercel",
      "starlet",
      "toyota camry"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "suz-grand-vitara-hybrid-2024",
    "wave": 3,
    "make": "Suzuki",
    "model": "All New Grand Vitara Hybrid",
    "generationOrTrim": "1.5 K15C Smart Hybrid",
    "yearStart": 2023,
    "yearEnd": 2026,
    "engine": "1.5L Dualjet SHVS Hybrid",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 3.6,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "all new grand vitara",
      "nuevo grand vitara hibrido"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "suz-fronx-15",
    "wave": 3,
    "make": "Suzuki",
    "model": "Fronx Hybrid",
    "generationOrTrim": "1.5 K15C Smart Hybrid",
    "yearStart": 2024,
    "yearEnd": 2026,
    "engine": "1.5L K15C SHVS",
    "fuel": "hibrido",
    "segment": "suv",
    "crankcaseLiters": 3.6,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "0W-20",
    "viscosityHighMileageOrAlt": "5W-30",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "027NS40FEFS4",
      "030N40-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7906-4A",
      "COMBO-MANNOL-1B",
      "012MN7709-4"
    ],
    "recommendedFilterSkus": [
      "080AO-1522",
      "080AO-3614",
      "080AO-4386ST",
      "LP-FIL-006"
    ],
    "guards": [],
    "aliases": [
      "suzuki fronx",
      "fronx"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "nis-frontier-v6-d40",
    "wave": 3,
    "make": "Nissan",
    "model": "Navara D40 2.5 YD25 / Frontier V6 4.0",
    "generationOrTrim": "2.5 YD25 Españolas & 4.0 VQ40",
    "yearStart": 2007,
    "yearEnd": 2016,
    "engine": "2.5L YD25DDTi 172HP",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-40",
    "viscosityHighMileageOrAlt": "15W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "078AO-2879",
      "080AOE-9540",
      "LP-FIL-022",
      "LP-FIL-031",
      "LP-FIL-042",
      "AA-54",
      "080AC-25091"
    ],
    "guards": [],
    "aliases": [
      "navara d40"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "maz-bt50-22-90s",
    "wave": 3,
    "make": "Mazda",
    "model": "B2500 Turbo Diésel",
    "generationOrTrim": "2.5 WL Diésel Clásica",
    "yearStart": 1998,
    "yearEnd": 2007,
    "engine": "2.5L WL Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.8,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2A",
      "COMBO-MANNOL-2B",
      "012MN7104-5A"
    ],
    "recommendedFilterSkus": [
      "078AO-2849",
      "LP-FIL-023",
      "LP-FIL-036",
      "LP-FIL-040",
      "LP-FIL-015"
    ],
    "guards": [],
    "aliases": [
      "b2500",
      "mazda b2500"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "for-bronco-territory-maverick",
    "wave": 3,
    "make": "Ford",
    "model": "Bronco Sport / Maverick / Territory",
    "generationOrTrim": "1.5T / 2.0T EcoBoost & Hybrid",
    "yearStart": 2021,
    "yearEnd": 2026,
    "engine": "1.5L / 2.0L EcoBoost",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.2,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "0W-20",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2",
      "080AO-500-1",
      "080AOE-11651ST",
      "LP-FIL-015",
      "LP-FIL-040",
      "080AC-17140"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "bronco sport",
      "ford bronco",
      "ford maverick",
      "ford territory"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "vw-amarok-v6-30",
    "wave": 3,
    "make": "Volkswagen",
    "model": "Amarok V6 3.0 TDI",
    "generationOrTrim": "3.0 V6 TDI 224-258HP",
    "yearStart": 2018,
    "yearEnd": 2026,
    "engine": "3.0L V6 TDI DDXE",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 8.0,
    "comboTier": "KIT_7L_PLUS_EXTRA_OR_20L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7909-5",
      "012MN7909-1",
      "COMBO-MANNOL-2B",
      "012MN7904-1"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "amarok v6",
      "amarok 3.0"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "vw-id4-audi-etron",
    "wave": 3,
    "make": "Volkswagen",
    "model": "ID.4 / Audi Q4 & Q8 e-tron",
    "generationOrTrim": "100% Eléctrico",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "Motor 100% Eléctrico EV",
    "fuel": "ev",
    "segment": "suv",
    "crankcaseLiters": 0.0,
    "comboTier": "EV_NO_OIL",
    "viscosityOem": "NONE",
    "viscosityHighMileageOrAlt": null,
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "NS40/42-AUX",
    "batteryPolarity": "VERIFICAR_BORNE",
    "recommendedBatterySkus": [
      "030NS40-HP",
      "03042-HP-I"
    ],
    "recommendedLubricantSkus": [],
    "recommendedFilterSkus": [],
    "guards": [
      "EV_NO_ENGINE_OIL"
    ],
    "aliases": [
      "vw id4",
      "id.4",
      "audi etron"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "audi-bmw-mercedes-auto",
    "wave": 3,
    "make": "BMW",
    "model": "BMW X1/X3/320i, Mercedes C200/GLA/GLC, Audi A3/A4/Q3/Q5",
    "generationOrTrim": "1.4T - 2.0T Gasolina Euro",
    "yearStart": 2008,
    "yearEnd": 2026,
    "engine": "2.0L Turbo Euro",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 5.2,
    "comboTier": "COMBO_5L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "012MN7914-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "bmw x1",
      "bmw x3",
      "bmw 320",
      "audi q3",
      "audi q5",
      "audi a4",
      "mercedes gla",
      "mercedes glc",
      "mercedes c200"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "hyu-staria-22d",
    "wave": 1,
    "make": "Hyundai",
    "model": "Staria 2.2 CRDi",
    "generationOrTrim": "Furgón y Pasajeros 2.2 VGT",
    "yearStart": 2022,
    "yearEnd": 2026,
    "engine": "2.2L R2.2 CRDi 175HP",
    "fuel": "diesel",
    "segment": "van",
    "crankcaseLiters": 6.5,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "LP-FIL-028",
      "LP-FIL-027",
      "080AO-3593"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "hyundai staria"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "ren-megane-scenic-twingo",
    "wave": 3,
    "make": "Renault",
    "model": "Twingo / Megane / Scenic",
    "generationOrTrim": "1.2 D7F / 1.6 K4M / 2.0 F4R",
    "yearStart": 1998,
    "yearEnd": 2015,
    "engine": "1.2L 8V/16V & 1.6L 16V",
    "fuel": "gasolina",
    "segment": "auto",
    "crankcaseLiters": 4.0,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "10W-40",
    "viscosityHighMileageOrAlt": "20W-50",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "03055-HD-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1A",
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1B"
    ],
    "recommendedFilterSkus": [
      "080AO-3985",
      "LP-FIL-013",
      "LP-FIL-014",
      "LP-FIL-048",
      "AA-994"
    ],
    "guards": [
      "POLARITY_GUARD"
    ],
    "aliases": [
      "twingo",
      "renault twingo",
      "megane",
      "scenic"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "peu-301-16-hdi",
    "wave": 3,
    "make": "Peugeot",
    "model": "301 1.6 HDi Diésel",
    "generationOrTrim": "Sedán Taxi/Particular 1.6 HDi",
    "yearStart": 2014,
    "yearEnd": 2024,
    "engine": "1.6L DV6 HDi Diésel",
    "fuel": "diesel",
    "segment": "auto",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42-I/DIN-L2",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03042-HP-I",
      "02742HPIS4",
      "0277B6548"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1B",
      "012MN7512-4A",
      "COMBO-MANNOL-1A"
    ],
    "recommendedFilterSkus": [
      "078AO-2870",
      "080AO-2870ST",
      "080AOE-9496ST",
      "AA-5827",
      "LP-FIL-058",
      "078AFP-079"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "peugeot 301 diesel",
      "c-elysee diesel"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "lada-niva-4x4",
    "wave": 3,
    "make": "Lada",
    "model": "Niva 4x4 / 2107",
    "generationOrTrim": "1.6 / 1.7i 4x4 Clásico",
    "yearStart": 1990,
    "yearEnd": 2022,
    "engine": "1.7L VAZ-21214",
    "fuel": "gasolina",
    "segment": "suv",
    "crankcaseLiters": 3.8,
    "comboTier": "COMBO_4L_GALON",
    "viscosityOem": "20W-50",
    "viscosityHighMileageOrAlt": "10W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "42",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03042-HP",
      "42HPS4",
      "03055-HD"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-1C",
      "COMBO-MANNOL-1A",
      "038LUB-PC2050-0100"
    ],
    "recommendedFilterSkus": [
      "080AO-3387",
      "LP-FIL-060",
      "080AFP-573"
    ],
    "guards": [],
    "aliases": [
      "lada",
      "niva 4x4"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "ssangyong-actyon-korando-rexton",
    "wave": 3,
    "make": "SsangYong",
    "model": "Actyon /Actyon Sports / Korando / Rexton / Musso",
    "generationOrTrim": "2.0 / 2.2 e-XDi Diésel & 2.0/2.3 Gasolina",
    "yearStart": 2006,
    "yearEnd": 2026,
    "engine": "2.0L-2.2L e-XDi Turbo Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 6.5,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "5W-30",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "66/DIN-L3",
    "batteryPolarity": "INVERTIDO",
    "recommendedBatterySkus": [
      "03066-HP",
      "0277B6548",
      "03065-HP"
    ],
    "recommendedLubricantSkus": [
      "012MN7909-5",
      "012MN7909-1",
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A"
    ],
    "recommendedFilterSkus": [
      "LP-FIL-028",
      "LP-FIL-027",
      "080AO-3593"
    ],
    "guards": [
      "DPF_LOW_SAPS_5W30",
      "POLARITY_GUARD"
    ],
    "aliases": [
      "ssangyong",
      "actyon",
      "korando",
      "rexton",
      "kgm musso"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  },
  {
    "id": "mahindra-pikup-scorpio",
    "wave": 3,
    "make": "Mahindra",
    "model": "Pik-Up / Scorpio 2.2 mHawk",
    "generationOrTrim": "2.2 mHawk / 2.5 CRDe Diésel",
    "yearStart": 2009,
    "yearEnd": 2025,
    "engine": "2.2L mHawk Turbo Diésel",
    "fuel": "diesel",
    "segment": "pickup",
    "crankcaseLiters": 7.0,
    "comboTier": "KIT_4X4_7L",
    "viscosityOem": "15W-40",
    "viscosityHighMileageOrAlt": "5W-40",
    "electricalVoltage": "12V",
    "batteryQty": 1,
    "batteryGroupBciJis": "27",
    "batteryPolarity": "DERECHO",
    "recommendedBatterySkus": [
      "03027-HP",
      "02727HPS4",
      "03024-HP-I"
    ],
    "recommendedLubricantSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2A",
      "012MN7909-5"
    ],
    "recommendedFilterSkus": [
      "080AO-1302",
      "080AO-1314",
      "080AO-1318",
      "LP-FIL-038",
      "LP-FIL-027"
    ],
    "guards": [],
    "aliases": [
      "mahindra",
      "mahindra pikup",
      "mahindra scorpio"
    ],
    "gearOilSpec": null,
    "ecuadorTechnicalNote": ""
  }
];

export const ECUADOR_DISAMBIGUATION_FAMILIES_V37: readonly DisambiguationFamilyV37[] = [
  {
    "familyKey": "dmax",
    "displayModel": "Chevrolet D-Max",
    "triggerRegexSource": "\\b(?:luv\\s+)?(?:d[-\\s]?max|di[-\\s]?max|dimax|dmx)\\b",
    "resolvedWhenRegexSource": "\\b(diesel|di[eé]sel|crdi|tdi|gasolina|v6|3\\.5|2\\.4|2\\.5|3\\.0|1\\.9|2\\.0)\\b",
    "orientativeOilNote": "En D-Max Diésel (2.5/3.0 CRDi, 7L) va el Kit 7L MANNOL (15W-40 $69.50 o 5W-40 sintético $92.50 c/IVA); en gasolina 2.4L (5L) el combo sale $42.50-$46.50 y en 3.5 V6 (6L) el Kit 6L $65.90 c/IVA",
    "orientativeBatteryNote": "Para D-Max tenemos Ecuador 24 HP 85Ah $120.88 / Bosch S4 64Ah $136.02 (o 27 HP 95Ah $150.91 c/IVA con usada)",
    "singleQuestion": "¿Tu D-Max es diésel o gasolina y de qué año es para darte el amperaje/litraje exacto?",
    "defaultPreviewSkus": [
      "COMBO-MANNOL-2A",
      "COMBO-MANNOL-2B",
      "03024-HP-I",
      "02724HPS4"
    ]
  },
  {
    "familyKey": "hilux",
    "displayModel": "Toyota Hilux",
    "triggerRegexSource": "\\bhi[-\\s]?lux\\b",
    "resolvedWhenRegexSource": "\\b(diesel|di[eé]sel|d-?4d|revo|vigo|gasolina|vvti|2\\.7|2\\.4|2\\.8|2\\.5|3\\.0|22r)\\b",
    "orientativeOilNote": "En Hilux Diésel (7-7.5L) va el Kit 7L MANNOL (15W-40 $69.50 o 5W-40 $92.50 c/IVA); en Hilux 2.7 Gasolina (5.6L) Kit 6L $65.90 o 5W-30 $46.50+1L c/IVA",
    "orientativeBatteryNote": "Para Hilux tenemos Ecuador 24 HP 85Ah $120.88 / Bosch S4 64Ah $136.02 (o 27 HP 95Ah $150.91 c/IVA con usada)",
    "singleQuestion": "¿Tu Hilux es diésel o gasolina y de qué año es para darte el amperaje/litraje exacto?",
    "defaultPreviewSkus": [
      "COMBO-MANNOL-2A",
      "COMBO-MANNOL-2B",
      "03024-HP-I",
      "02724HPS4"
    ]
  },
  {
    "familyKey": "fortuner",
    "displayModel": "Toyota Fortuner",
    "triggerRegexSource": "\\bfortuner\\b",
    "resolvedWhenRegexSource": "\\b(diesel|di[eé]sel|gasolina|v6|2\\.7|2\\.8|3\\.0|4\\.0)\\b",
    "orientativeOilNote": "En Fortuner Diésel (2.8/3.0, 7.5L) va el Kit 7L ($69.50 / $92.50 c/IVA) y en Fortuner Gasolina (2.7 o 4.0 V6, ~6L) el Kit 6L 10W-40 ($65.90) o 5W-30 6L ($58.95 c/IVA)",
    "orientativeBatteryNote": "Para Fortuner tenemos Grupo 27 HP (Ecuador 95Ah $150.91 / Bosch 88Ah $169.93) y Grupo 24 HP (Ecuador 85Ah $120.88 c/IVA con usada)",
    "singleQuestion": "¿Tu Fortuner es 2.7/4.0 gasolina o 2.8/3.0 diésel y de qué año es?",
    "defaultPreviewSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-2C",
      "03027-HP",
      "03024-HP-I"
    ]
  },
  {
    "familyKey": "bt50",
    "displayModel": "Mazda BT-50",
    "triggerRegexSource": "\\bbt[-\\s]?50\\b",
    "resolvedWhenRegexSource": "\\b(diesel|di[eé]sel|crdi|gasolina|2\\.2|2\\.5|2\\.6|3\\.0|3\\.2)\\b",
    "orientativeOilNote": "En BT-50 2.5/3.0 Diésel (7L) va el Kit 7L ($69.50 / $92.50), en 3.2 Diésel 5-cil (9.5L) Kit 7L + 3L, y en BT-50 2.2/2.6 Gasolina (5L) el combo MANNOL desde $42.50 c/IVA",
    "orientativeBatteryNote": "Para BT-50 tenemos Grupo 27 HP Diésel (Ecuador 95Ah $150.91 / Bosch S4 88Ah $169.93) y Grupo 24 HP Gasolina (Ecuador 85Ah $120.88 c/IVA con usada)",
    "singleQuestion": "¿Tu Mazda BT-50 es diésel (2.5/3.0/3.2) o gasolina (2.2/2.6) y de qué año?",
    "defaultPreviewSkus": [
      "COMBO-MANNOL-2A",
      "COMBO-MANNOL-1A",
      "03027-HP",
      "03024-HP-I"
    ]
  },
  {
    "familyKey": "frontier",
    "displayModel": "Nissan Frontier / NP300",
    "triggerRegexSource": "\\b(?:frontier|np\\s*300)\\b",
    "resolvedWhenRegexSource": "\\b(diesel|di[eé]sel|yd25|zd30|gasolina|2\\.4|2\\.5\\s*gas|qr25|ka24|2\\.3)\\b",
    "orientativeOilNote": "En Frontier/NP300 Diésel (YD25/ZD30, 7L) va el Kit 7L MANNOL ($69.50 en 15W-40 o $92.50 en 5W-40 c/IVA), y en Gasolina 2.4/2.5 (4.5-5L) el combo MANNOL 5W-30/10W-40 ($46.50 / $42.50 c/IVA)",
    "orientativeBatteryNote": "Para Frontier/NP300 tenemos Grupo 27 HP Diésel ($150.91 / Bosch $169.93) y Grupo 24 HP Gasolina ($120.88 / Bosch $136.02 c/IVA con usada)",
    "singleQuestion": "¿Tu Frontier/NP300 es diésel o gasolina y de qué año es para cotizarte exacto?",
    "defaultPreviewSkus": [
      "COMBO-MANNOL-2A",
      "COMBO-MANNOL-1B",
      "03027-HP",
      "03024-HP-I"
    ]
  },
  {
    "familyKey": "ranger",
    "displayModel": "Ford Ranger",
    "triggerRegexSource": "\\b(?:ford\\s+ranger|(?<!moto\\s)ranger(?!\\s*(?:150|200|cc|moto)))\\b",
    "resolvedWhenRegexSource": "\\b(diesel|di[eé]sel|tdci|duratorq|gasolina|2\\.2|3\\.2|2\\.3|2\\.5|2\\.0)\\b",
    "orientativeOilNote": "En Ford Ranger Diésel 2.2 (7.6L) / 3.2 5-cil (9.5L) armamos Kit 7L + litros exactos desde $79.95-$134.95 c/IVA; si es Ranger 2.3/2.5 Gasolina (5L) el combo MANNOL 5W-30 sale $46.50 c/IVA",
    "orientativeBatteryNote": "Para Ford Ranger manejamos línea DIN/Grupo 27-34 (Ecuador 66-HP 84Ah $133.80 / 27-HP 95Ah $150.91 / Bosch DIN S5 $204.25 c/IVA con usada)",
    "singleQuestion": "¿Tu Ford Ranger es diésel (2.2 o 3.2) o gasolina y de qué año es?",
    "defaultPreviewSkus": [
      "COMBO-MANNOL-2B",
      "COMBO-MANNOL-1B",
      "03066-HP",
      "03027-HP"
    ]
  },
  {
    "familyKey": "l200",
    "displayModel": "Mitsubishi L200",
    "triggerRegexSource": "\\b(?:l[-\\s]?200|sportero)\\b",
    "resolvedWhenRegexSource": "\\b(diesel|di[eé]sel|did|4d56|4n15|mivec|gasolina|2\\.4|2\\.5|2\\.0)\\b",
    "orientativeOilNote": "En L200 2.5 DID Diésel (7L) va el Kit 7L ($69.50 / $92.50), en L200 2.4 MIVEC Diésel (8.4L) Kit 7L + 2L, y en L200 Gasolina (4.3L) el combo 10W-40 ($42.50 c/IVA)",
    "orientativeBatteryNote": "Para L200 tenemos Grupo 27 HP Diésel (Ecuador 95Ah $150.91 / Bosch S4 88Ah $169.93) y Grupo 24 HP Gasolina ($120.88 c/IVA con usada)",
    "singleQuestion": "¿Tu L200 es 2.5 diésel, 2.4 MIVEC diésel o 2.4 gasolina y de qué año?",
    "defaultPreviewSkus": [
      "COMBO-MANNOL-2A",
      "COMBO-MANNOL-2B",
      "03027-HP",
      "03024-HP-I"
    ]
  },
  {
    "familyKey": "sportage",
    "displayModel": "Kia Sportage",
    "triggerRegexSource": "\\b(?:kia\\s+)?e?sportage\\b",
    "resolvedWhenRegexSource": "\\b(diesel|di[eé]sel|crdi|gasolina|active|revolution|sportage\\s*r|gt\\s*line|nq5|hibrid[oa]|2\\.0|1\\.6|199\\d|20[0-2]\\d)\\b",
    "orientativeOilNote": "En Sportage Gasolina (Active / R / GT / NQ5, 4-4.5L) el combo MANNOL 5W-30/10W-40 + filtro sale en $46.50 / $42.50 c/IVA; si es Sportage 2.0 CRDi Diésel (6.5L) va el Kit 7L ($69.50 / $92.50 c/IVA)",
    "orientativeBatteryNote": "Para Sportage tenemos Grupo 24 HP (Ecuador 85Ah $120.88 / Bosch S4 64Ah $136.02 con usada) y DIN 66-HP 84Ah ($133.80 c/IVA) en versiones modernas",
    "singleQuestion": "¿Tu Sportage es gasolina o diésel CRDi y qué versión/año es (Active, R, GT o NQ5)?",
    "defaultPreviewSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "03024-HP-I",
      "02724HPS4"
    ]
  },
  {
    "familyKey": "tucson",
    "displayModel": "Hyundai Tucson",
    "triggerRegexSource": "\\b(?:hyundai\\s+)?tucson\\b",
    "resolvedWhenRegexSource": "\\b(diesel|di[eé]sel|crdi|gasolina|ix|ix35|tl|nx4|clasic[oa]|hibrid[oa]|2\\.0|1\\.6|2\\.4|2\\.7|199\\d|20[0-2]\\d)\\b",
    "orientativeOilNote": "En Tucson Gasolina (4-4.5L) el combo MANNOL 5W-30/10W-40 + filtro sale en $46.50 / $42.50 c/IVA; si es Tucson 2.0 CRDi Diésel (6.2L) va el Kit 7L ($69.50 / $92.50 c/IVA)",
    "orientativeBatteryNote": "Para Tucson tenemos Grupo 24 HP (Ecuador 85Ah $120.88 / Bosch S4 64Ah $136.02 con usada) y DIN 66-HP ($133.80) según generación",
    "singleQuestion": "¿Tu Tucson es gasolina o diésel CRDi y de qué año es para cotizarte exacto?",
    "defaultPreviewSkus": [
      "COMBO-MANNOL-1B",
      "COMBO-MANNOL-1A",
      "03024-HP-I",
      "02724HPS4"
    ]
  },
  {
    "familyKey": "wingle",
    "displayModel": "Great Wall Wingle",
    "triggerRegexSource": "\\bwim?gle(?:\\s*5)?\\b(?!\\s*7)",
    "resolvedWhenRegexSource": "\\b(diesel|di[eé]sel|tdi|2\\.0|2\\.8|gasolina|2\\.2|2\\.4)\\b",
    "orientativeOilNote": "En Wingle 2.0/2.8 Diésel (6L) va el Kit Diésel MANNOL ($69.50 en 15W-40 o $92.50 en 5W-40 c/IVA), y en Wingle 2.2/2.4 Gasolina (4.5L) el combo MANNOL 10W-40/5W-30 ($42.50 / $46.50 c/IVA)",
    "orientativeBatteryNote": "Para Wingle tenemos Grupo 27 HP Diésel ($150.91 / Bosch $169.93) y Grupo 24 HP Gasolina ($120.88 c/IVA con usada)",
    "singleQuestion": "¿Tu Wingle es 2.0/2.8 diésel o 2.2/2.4 gasolina y de qué año?",
    "defaultPreviewSkus": [
      "COMBO-MANNOL-2A",
      "COMBO-MANNOL-1A",
      "03027-HP",
      "03024-HP-I"
    ]
  }
];

function stripAccentsLower(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

const CASE_PRESERVING_JARGON_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bchebrolet\b|\bchebrole\b/gi, "Chevrolet"],
  [/\bhiunday\b|\bhunday\b|\bhyunday\b|\byundai\b/gi, "Hyundai"],
  [/\bsusuki\b|\bzusuki\b|\bsuzuky\b/gi, "Suzuki"],
  [/\bvolsvagen\b|\bwolkswagen\b|\bvolkwagen\b/gi, "Volkswagen"],
  [/\bmitsubichi\b|\bmitsubisi\b/gi, "Mitsubishi"],
  [/\bpeullot\b|\bpegeot\b|\bpeyot\b/gi, "Peugeot"],
  [/\bsitroen\b/gi, "Citroën"],
  [/\byetur\b|\bjetur\b/gi, "Jetour"],
  [/\byaecoo\b|\bjaeco\b/gi, "Jaecoo"],
  [/\bdong\s+feng\b|\bdonfeng\b/gi, "Dongfeng"],
  [/\bgreat\s*wal\b|\bgret\s*wall\b/gi, "Great Wall"],
  [/\b(?:di[-\s]?max|dimax|dmx|d\s+max)\b/gi, "D-Max"],
  [/\b(?:forza|forsa)\s*(?:ii|dos)\b/gi, "Forza 2"],
  [/\b(?:forza|forsa)\s*(?:i|uno)\b/gi, "Forza 1"],
  [/\btigo\s*([234578])\b/gi, "Tiggo $1"],
  [/\bchery\s+tigo\b/gi, "Chery Tiggo"],
  [/\btigo\s+pro\b/gi, "Tiggo Pro"],
  [/\bjoliom\b|\byolion\b/gi, "Jolion"],
  [/\b(?:abeo|aveo)\s+emocion\b/gi, "Aveo Emotion"],
  [/\b(?:abeo|aveo)\s+famili\b/gi, "Aveo Family"],
  [/\babeo\b/gi, "Aveo"],
  [/\bgran\s+vitara\b/gi, "Grand Vitara"],
  [/\bcamioncito\s+chery\b/gi, "Camioncito Chery Q22"],
  [/\b(?:grobe|gruv)\b/gi, "Groove"],
  [/\bllaris\b/gi, "Yaris"],
  [/\bcorola\b/gi, "Corolla"],
  [/\besportage\b/gi, "Sportage"],
  [/\bespark\b/gi, "Spark"],
  [/\btraker\b/gi, "Tracker"],
  [/\bculray\b/gi, "Coolray"],
  [/\bdachin\b/gi, "Dashing"],
  [/\bwimgle\b/gi, "Wingle"],
  [/\baurmark\b/gi, "Aumark"],
  [/\bkuid\b/gi, "Kwid"],
  [/\bcascai\b/gi, "Qashqai"],
  [/\bsuift\b/gi, "Swift"],
  [/\btruper\b/gi, "Trooper"],
  [/\bvivan\b/gi, "Vivant"],
  [/\balsbin\b/gi, "Alsvin"],
  [/\barizo\b/gi, "Arrizo"],
  [/\btida\b/gi, "Tiida"],
  [/\b14\s+palancas\b/gi, "14 placas"],
  [/\bbordes\s+invertidos\b|\bbornes\s+al\s+reves\b|\bpositivo\s+invertido\b/gi, "bornes invertidos"],
];

/**
 * Normalizador fonético y de jerga ecuatoriana para WhatsApp / ASR notas de voz.
 * Preserva intacto el texto cuando no hay errores ortográficos o fonéticos.
 */
export function normalizeEcuadorVehicleJargon(rawText: string): string {
  let out = String(rawText || "");
  if (!out) return out;
  for (const [rx, replacement] of CASE_PRESERVING_JARGON_RULES) {
    out = out.replace(rx, replacement);
  }
  return out;
}

interface CompiledAliasEntry {
  aliasNorm: string;
  tokens: string[];
  regex: RegExp;
  spec: VehicleFitmentSpecV37;
  specificityScore: number;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const COMPILED_ALIAS_INDEX: CompiledAliasEntry[] = (() => {
  const list: CompiledAliasEntry[] = [];
  for (const spec of ECUADOR_FLEET_FITMENT_2026) {
    const candidatePhrases = new Set<string>([
      ...spec.aliases,
      `${spec.make} ${spec.model}`,
      spec.model,
    ]);
    for (const rawPhrase of candidatePhrases) {
      const norm = stripAccentsLower(rawPhrase)
        .replace(/\([^)]*\)/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!norm || norm.length < 2) continue;
      // Evitar alias de 1 sola palabra demasiado genéricos (ej. "c5", "c3", "s2" solo si >=3 o alfanumérico específico)
      if (norm === "auto" || norm === "camion" || norm === "moto") continue;
      const pattern = norm
        .split(/\s+/)
        .map((tok) => escapeRegex(tok).replace(/\\-/g, "[-\\s]?"))
        .join("\\s+");
      const regex = new RegExp(`(?:^|[^a-z0-9])${pattern}(?=$|[^a-z0-9])`, "i");
      const tokens = norm.split(/[^a-z0-9]+/).filter(Boolean);
      const specificityScore = tokens.length * 20 + norm.length;
      list.push({ aliasNorm: norm, tokens, regex, spec, specificityScore });
    }
  }
  list.sort((a, b) => b.specificityScore - a.specificityScore);
  return list;
})();

const COMPILED_DISAMBIGUATIONS = ECUADOR_DISAMBIGUATION_FAMILIES_V37.map((fam) => ({
  fam,
  triggerRx: new RegExp(fam.triggerRegexSource, "i"),
  resolvedRx: new RegExp(fam.resolvedWhenRegexSource, "i"),
}));

/**
 * Selección determinista de Combo por Litros Reales de Cárter (`crankcaseLiters`):
 *  - `<= 4.2 L`: Combo 4L / Galón + Filtro compatible en stock
 *  - `4.3 – 5.2 L`: Combo 5L (o 4L + 1L) + Filtro compatible en stock
 *  - `5.3 – 7.6 L`: Kit 4x4 7L (`COMBO-MANNOL-2A/2B`) en diésel o Kit 6L (`COMBO-MANNOL-2C`) / 5L+extra en V6 gasolina
 *  - `>= 8.0 L`: Caneca 20L (`COMBO-MANNOL-3A/3B/3C`) en camiones/flotas o Kit 7L + litros exactos
 */
export function selectComboByCrankcaseLiters(
  spec: VehicleFitmentSpecV37,
  opts?: { requestedViscosity?: string | null; year?: number | null }
): ComboByLitersPlanV37 {
  const liters = spec.crankcaseLiters;
  const filterSku = spec.recommendedFilterSkus[0] || null;
  const reqVisc = (opts?.requestedViscosity || "").toUpperCase();
  const effYear = opts?.year ?? spec.yearEnd;
  const isWetBelt = spec.guards.includes("WET_BELT_STRICT_5W30");

  if (spec.fuel === "ev" || spec.guards.includes("EV_NO_ENGINE_OIL")) {
    return {
      bracket: "SPECIAL",
      crankcaseLiters: 0,
      primaryComboSku: null,
      extraLiterSku: null,
      extraLiterQty: 0,
      filterSku: null,
      recommendedSkus: [],
      summaryLabel: "Vehículo 100% Eléctrico (EV): no utiliza aceite ni filtro de motor",
    };
  }

  if (spec.fuel === "maquinaria_2t" || spec.guards.includes("TWO_STROKE_NO_STOCK")) {
    return {
      bracket: "SPECIAL",
      crankcaseLiters: 0,
      primaryComboSku: null,
      extraLiterSku: null,
      extraLiterQty: 0,
      filterSku: null,
      recommendedSkus: [],
      summaryLabel: "Motor 2 Tiempos (JASO FD): línea 2T fuera de stock actual",
    };
  }

  if (spec.fuel === "moto_4t" || spec.guards.includes("MOTO_4T_NO_CAR_BATTERY")) {
    return {
      bracket: "SPECIAL",
      crankcaseLiters: liters,
      primaryComboSku: "LP-LUR-015",
      extraLiterSku: null,
      extraLiterQty: 0,
      filterSku: null,
      recommendedSkus: spec.recommendedLubricantSkus.slice(0, 3),
      summaryLabel: "Aceite Moto 4T JASO MA/MA2 (1L)",
    };
  }

  // >= 8.0 L
  if (liters >= 8.0) {
    if (
      spec.segment === "camion_ligero" ||
      spec.segment === "camion_pesado" ||
      spec.segment === "bus" ||
      spec.segment === "agro_camaronera"
    ) {
      const canSku = reqVisc === "10W-40" ? "COMBO-MANNOL-3B" : "COMBO-MANNOL-3A";
      return {
        bracket: ">=8.0L",
        crankcaseLiters: liters,
        primaryComboSku: canSku,
        extraLiterSku: null,
        extraLiterQty: 0,
        filterSku,
        recommendedSkus: [canSku, "COMBO-MANNOL-3B", ...(filterSku ? [filterSku] : [])],
        summaryLabel: `Caneca 20L MANNOL (${reqVisc === "10W-40" ? "10W-40 UHPD" : "15W-40 SHPD"}) + Filtro Pesado`,
      };
    }
    // Pickups extra-cárter (ej. Ranger 3.2D 9.5L, BT-50 3.2D 9.5L, L200 2.4D 8.4L, Patrol ZD30 8.2L)
    const ceilLiters = Math.ceil(liters);
    const extraQty = Math.max(1, ceilLiters - 7);
    const useSynth = reqVisc === "5W-40" || spec.viscosityOem === "5W-30" || spec.viscosityOem === "5W-40" || effYear >= 2016;
    const kitSku = useSynth ? "COMBO-MANNOL-2B" : "COMBO-MANNOL-2A";
    const extSku = useSynth ? "012MN7904-1" : "012MN7104-1";
    return {
      bracket: ">=8.0L",
      crankcaseLiters: liters,
      primaryComboSku: kitSku,
      extraLiterSku: extSku,
      extraLiterQty: extraQty,
      filterSku,
      recommendedSkus: [kitSku, extSku, "COMBO-MANNOL-3A", ...(filterSku ? [filterSku] : [])],
      summaryLabel: `Kit 7L + ${extraQty}L adicionales (${ceilLiters}L exactos) + Filtro Advance`,
    };
  }

  // 5.3 – 7.9 L
  if (liters >= 5.3) {
    if (spec.fuel === "diesel") {
      const useSynth = reqVisc === "5W-40" || (reqVisc !== "15W-40" && effYear >= 2018);
      const kitSku = useSynth ? "COMBO-MANNOL-2B" : "COMBO-MANNOL-2A";
      const altSku = useSynth ? "COMBO-MANNOL-2A" : "COMBO-MANNOL-2B";
      return {
        bracket: "5.3-7.6L",
        crankcaseLiters: liters,
        primaryComboSku: kitSku,
        extraLiterSku: null,
        extraLiterQty: 0,
        filterSku,
        recommendedSkus: [kitSku, altSku, ...(filterSku ? [filterSku] : [])],
        summaryLabel: `Kit 4x4 7 Litros MANNOL (${useSynth ? "5W-40 Sintético" : "15W-40 Turbo Diésel"}) + Filtro Advance`,
      };
    }
    // Gasolina 5.3 – 7.6 L (ej. Luv D-Max 3.5 V6 6.0L, Hilux/Fortuner 2.7 5.6L / 4.0 V6 6.1L, F-150 6.0L, RAM 1500 6.6L)
    if (reqVisc === "5W-30" || (spec.viscosityOem === "5W-30" && reqVisc !== "10W-40" && reqVisc !== "20W-50" && effYear >= 2015)) {
      const extraL = Math.max(1, Math.ceil(liters) - 5);
      return {
        bracket: "5.3-7.6L",
        crankcaseLiters: liters,
        primaryComboSku: "COMBO-MANNOL-1B",
        extraLiterSku: "012MN7914-1A",
        extraLiterQty: extraL,
        filterSku,
        recommendedSkus: ["COMBO-MANNOL-1B", "012MN7914-1A", "COMBO-MANNOL-2C", ...(filterSku ? [filterSku] : [])],
        summaryLabel: `Combo MANNOL 5W-30 (5L) + ${extraL}L extra (${5 + extraL}L) + Filtro Advance`,
      };
    }
    return {
      bracket: "5.3-7.6L",
      crankcaseLiters: liters,
      primaryComboSku: "COMBO-MANNOL-2C",
      extraLiterSku: liters > 6.2 ? "012MN7501-1" : null,
      extraLiterQty: liters > 6.2 ? Math.ceil(liters) - 6 : 0,
      filterSku,
      recommendedSkus: ["COMBO-MANNOL-2C", ...(liters > 6.2 ? ["012MN7501-1"] : []), ...(filterSku ? [filterSku] : [])],
      summaryLabel: "Kit 6 Litros MANNOL Classic 10W-40 + Filtro Advance + Regalo",
    };
  }

  // 4.3 – 5.2 L
  if (liters >= 4.3) {
    const chooseVisc = isWetBelt
      ? "5W-30"
      : reqVisc || (spec.viscosityOem === "0W-20" || spec.viscosityOem === "5W-20" ? "5W-30" : spec.viscosityOem);
    const comboSku =
      chooseVisc === "20W-50"
        ? "COMBO-MANNOL-1C"
        : chooseVisc === "10W-40"
        ? "COMBO-MANNOL-1A"
        : "COMBO-MANNOL-1B";
    return {
      bracket: "4.3-5.2L",
      crankcaseLiters: liters,
      primaryComboSku: comboSku,
      extraLiterSku: null,
      extraLiterQty: 0,
      filterSku,
      recommendedSkus: [comboSku, ...(spec.recommendedLubricantSkus.filter((s) => s !== comboSku).slice(0, 2)), ...(filterSku ? [filterSku] : [])],
      summaryLabel: `Combo 5L MANNOL ${chooseVisc} + Filtro Advance + Regalo`,
    };
  }

  // <= 4.2 L
  const chooseVisc4 = isWetBelt
    ? "5W-30"
    : reqVisc || (spec.viscosityOem === "0W-20" || spec.viscosityOem === "5W-20" ? "5W-30" : spec.viscosityOem);
  const combo4Sku =
    chooseVisc4 === "20W-50"
      ? "COMBO-MANNOL-1C"
      : chooseVisc4 === "10W-40"
      ? "COMBO-MANNOL-1A"
      : chooseVisc4 === "10W-30"
      ? "012MN7512-4A"
      : "COMBO-MANNOL-1B";
  return {
    bracket: "<=4.2L",
    crankcaseLiters: liters,
    primaryComboSku: combo4Sku,
    extraLiterSku: null,
    extraLiterQty: 0,
    filterSku,
    recommendedSkus: [combo4Sku, ...(filterSku ? [filterSku] : [])],
    summaryLabel:
      combo4Sku === "012MN7512-4A"
        ? "Galón MANNOL Special Plus 10W-30 + Filtro Advance"
        : `Combo Galón MANNOL ${chooseVisc4} + Filtro Advance + Regalo`,
  };
}

/**
 * Guarda Dura `WET_BELT_STRICT_5W30`:
 * En motores con correa bañada en aceite (Onix Turbo 1.0/1.2, Tracker Turbo 1.2, Montana 1.2T, Peugeot/Citroën 1.2 PureTech),
 * bloquea 20W-50 y 15W-40 incluso si el cliente pide aceite grueso, cotizando exclusivamente 5W-30 sintético en stock.
 */
export function evaluateWetBeltStrict5w30Guard(
  spec: VehicleFitmentSpecV37 | null,
  requestedViscosity?: string | null
): {
  active: boolean;
  blockedThickViscosity: boolean;
  enforcedViscosity: "5W-30";
  allowedSkus: string[];
  warningNote: string | null;
} {
  const isWetBelt = Boolean(spec?.guards.includes("WET_BELT_STRICT_5W30"));
  if (!isWetBelt) {
    return {
      active: false,
      blockedThickViscosity: false,
      enforcedViscosity: "5W-30",
      allowedSkus: [],
      warningNote: null,
    };
  }
  const reqUp = String(requestedViscosity || "").toUpperCase();
  const askedThick = reqUp === "20W-50" || reqUp === "15W-40" || reqUp === "10W-40" || reqUp === "25W-60";
  return {
    active: true,
    blockedThickViscosity: askedThick,
    enforcedViscosity: "5W-30",
    allowedSkus: ["COMBO-MANNOL-1B", "LP-LUR-010-C4", "012MN7701-1"],
    warningNote:
      `El ${spec!.make} ${spec!.model} lleva correa bañada en aceite: jamás uses 20W-50 ni 15W-40 porque degrada la correa y tapa la bomba; requiere exclusivamente 5W-30 100% sintético.`,
  };
}

/**
 * Guarda Dura `EV_NO_ENGINE_OIL`:
 * En eléctricos puros (BYD Yuan Pro/Seagull/Dolphin, Omoda E5, Kia EV5/EV6, etc.), prohíbe cotizar aceite o filtro de motor.
 */
export function evaluateEvNoEngineOilGuard(
  spec: VehicleFitmentSpecV37 | null,
  wantsBatteryOnly: boolean
): {
  active: boolean;
  blockEngineOilQuote: boolean;
  aux12vBatterySkus: string[];
  messageHint: string | null;
} {
  const isEv = Boolean(spec && (spec.fuel === "ev" || spec.guards.includes("EV_NO_ENGINE_OIL")));
  if (!isEv || !spec) {
    return { active: false, blockEngineOilQuote: false, aux12vBatterySkus: [], messageHint: null };
  }
  return {
    active: true,
    blockEngineOilQuote: !wantsBatteryOnly,
    aux12vBatterySkus: spec.recommendedBatterySkus,
    messageHint:
      `El ${spec.make} ${spec.model} es 100% eléctrico (EV): no utiliza aceite ni filtro de motor. Solo lleva batería auxiliar de 12V (validando medida física en mostrador) y cuidado estético interior.`,
  };
}

/**
 * Guarda Dura `POLARITY_GUARD`:
 * Distingue explícitamente SKUs de borne invertido (`-I` / `HPIS4`) frente a borne estándar/derecho,
 * usando únicamente SKUs `IN_STOCK` en Neon Postgres.
 */
export function evaluateBatteryPolarityGuard(
  spec: VehicleFitmentSpecV37 | null,
  rawText: string
): {
  polarity: BatteryPolarityV37;
  explicitInvertedInText: boolean;
  explicitRightInText: boolean;
  recommendedBatterySkus: string[];
  polarityLabel: string;
} {
  const norm = stripAccentsLower(normalizeEcuadorVehicleJargon(rawText));
  const explicitInv =
    /\b(bornes?\s+invertidos?|polaridad\s+invertida|positivo\s+izquierdo|codigo\s+invertido|42[-\s]?hp[-\s]?i|24[-\s]?hp[-\s]?i|27[-\s]?hp[-\s]?i)\b/.test(
      norm
    );
  const explicitRight =
    /\b(borne\s+derecho|bornes?\s+normales?|polaridad\s+derecha|positivo\s+derecho)\b/.test(norm) && !explicitInv;

  if (spec && (spec.fuel === "moto_4t" || spec.guards.includes("MOTO_4T_NO_CAR_BATTERY"))) {
    return {
      polarity: "NO_APLICA_AUTO",
      explicitInvertedInText: false,
      explicitRightInText: false,
      recommendedBatterySkus: [],
      polarityLabel: "Moto 4T (escalar medida de caja a mostrador)",
    };
  }

  if (explicitInv) {
    if (spec?.segment === "pickup" || spec?.batteryGroupBciJis.startsWith("24") || spec?.batteryGroupBciJis.startsWith("27")) {
      return {
        polarity: "INVERTIDO",
        explicitInvertedInText: true,
        explicitRightInText: false,
        recommendedBatterySkus: ["03024-HP-I", "02724HPIS4", "03027-HP-I", "02727HPIS4"],
        polarityLabel: "Bornes Invertidos (-I)",
      };
    }
    return {
      polarity: "INVERTIDO",
      explicitInvertedInText: true,
      explicitRightInText: false,
      recommendedBatterySkus: ["03042-HP-I", "02742HPIS4"],
      polarityLabel: "Grupo 42 Bornes Invertidos (42 HP-I / Bosch 42 HP I S4)",
    };
  }

  if (explicitRight) {
    if (spec?.segment === "pickup" || spec?.batteryGroupBciJis.startsWith("27")) {
      return {
        polarity: "DERECHO",
        explicitInvertedInText: false,
        explicitRightInText: true,
        recommendedBatterySkus: ["03027-HP", "02727HPS4"],
        polarityLabel: "Borne Estándar Derecho",
      };
    }
    return {
      polarity: "DERECHO",
      explicitInvertedInText: false,
      explicitRightInText: true,
      recommendedBatterySkus: ["03042-HP", "42HPS4"],
      polarityLabel: "Grupo 42 Borne Estándar (42 HP / Bosch 42 HP S4)",
    };
  }

  if (spec) {
    return {
      polarity: spec.batteryPolarity,
      explicitInvertedInText: false,
      explicitRightInText: false,
      recommendedBatterySkus: [...spec.recommendedBatterySkus],
      polarityLabel:
        spec.batteryPolarity === "INVERTIDO"
          ? `Bornes Invertidos (${spec.batteryGroupBciJis})`
          : spec.batteryPolarity === "DERECHO"
          ? `Borne Estándar (${spec.batteryGroupBciJis})`
          : `Confirmar posición de borne (${spec.batteryGroupBciJis})`,
    };
  }

  return {
    polarity: "VERIFICAR_BORNE",
    explicitInvertedInText: false,
    explicitRightInText: false,
    recommendedBatterySkus: ["03042-HP", "02742HPIS4"],
    polarityLabel: "Confirmar posición de borne",
  };
}

/**
 * Resuelve cualquier consulta vehicular coloquial de Ecuador sobre las 400 fichas verificadas,
 * aplicando normalización fonética, scoring por año/motor/combustible y desambiguación honesta de 1 pregunta.
 */
export function resolveEcuadorFleetVehicle(
  rawText: string,
  opts?: {
    prevVehicleLabel?: string | null;
    prevFuel?: string | null;
    prevYear?: number | null;
    requestedViscosity?: string | null;
    bypassDisambiguation?: boolean;
  }
): FleetResolutionResultV37 {
  const normalizedInput = normalizeEcuadorVehicleJargon(rawText);
  const norm = stripAccentsLower(normalizedInput);

  const yearMatch = norm.match(/\b(198[5-9]|199\d|20[0-2]\d)\b/);
  const detectedYear = yearMatch ? Number(yearMatch[1]) : (opts?.prevYear ?? null);

  const explicitDiesel = /\b(diesel|turbo\s*diesel|crdi|tdci|tdi|cti|d-?4d|did|mivec\s+diesel)\b/.test(norm) || opts?.prevFuel === "diesel" || opts?.prevFuel === "diésel";
  const explicitGas =
    (/\b(gasolina|vvti|v6|v8|mpfi|skyactiv|puretech)\b/.test(norm) && !/\b(traga|gasta|inyector)\w*\s+gasolina\b/.test(norm)) ||
    opts?.prevFuel === "gasolina";
  const explicitEv = /\b(100%\s*electric[oa]|vehiculo\s+electrico|auto\s+electrico|\bev\b)\b/.test(norm);
  const explicitHybrid = /\b(hibrid[oa]|hybrid|hev|phev|dm-?i|dm-?o|e-?power|reev)\b/.test(norm);
  const explicitInv = /\b(bornes?\s+invertidos?|polaridad\s+invertida|42[-\s]?hp[-\s]?i)\b/.test(norm);

  // Evitar falso match con moto cuando habla de furgoneta Shineray X30 / T30 / T50 o Ford Ranger
  const isShinerayVanOrTruck = /\bshineray\s*(?:x30|t30|t32|t50|t52|g01|g03|furgoneta|camion|van)\b/.test(norm);
  const isMotoExplicit =
    !isShinerayVanOrTruck &&
    /\b(moto|motocicleta|mototaxi|tricimoto|tuko|daytona|igm|pulsar|bajaj|cb\s*190|xr\s*150|fz\s*16|fz\s*25|ybr|gixxer|gn\s*125|ranger\s*(?:150|200)|shineray\s*(?:150|200|xy|chief))\b/.test(
      norm
    );

  // Check disambiguation first if user named a multi-variant family without fuel/engine/trim cues
  let matchedDisamb: DisambiguationFamilyV37 | null = null;
  if (!opts?.bypassDisambiguation && !isMotoExplicit) {
    for (const d of COMPILED_DISAMBIGUATIONS) {
      if (d.triggerRx.test(norm)) {
        const combinedForResolve = `${norm} ${stripAccentsLower(opts?.prevVehicleLabel || "")} ${opts?.prevFuel || ""}`;
        if (!d.resolvedRx.test(combinedForResolve)) {
          matchedDisamb = d.fam;
        }
        break;
      }
    }
  }

  // Score candidate specs
  let best: { spec: VehicleFitmentSpecV37; score: number } | null = null;
  const searchSpace = norm || stripAccentsLower(normalizeEcuadorVehicleJargon(opts?.prevVehicleLabel || ""));

  if (searchSpace) {
    for (const entry of COMPILED_ALIAS_INDEX) {
      if (!entry.regex.test(searchSpace)) continue;
      const s = entry.spec;

      if (isMotoExplicit && s.fuel !== "moto_4t") continue;
      if (!isMotoExplicit && isShinerayVanOrTruck && s.fuel === "moto_4t") continue;
      // No confundir Ford Ranger con Moto Ranger
      if (s.make === "Ranger" && !isMotoExplicit) continue;

      let score = entry.specificityScore;

      if (explicitDiesel) {
        score += s.fuel === "diesel" ? 65 : -80;
      } else if (explicitGas) {
        score += s.fuel === "gasolina" ? 55 : s.fuel === "diesel" ? -80 : 0;
      }
      if (explicitEv) {
        score += s.fuel === "ev" ? 90 : -40;
      }
      if (explicitHybrid) {
        score += s.fuel === "hibrido" || s.fuel === "phev" ? 65 : 0;
      }

      // Engine displacement exact boost (ej. "3.5", "3.0", "2.7", "2.4", "1.0", "1.2", "3.2")
      const dispMatches = searchSpace.match(/\b([0-6]\.[0-9])\b/g) || [];
      for (const dm of dispMatches) {
        if (s.engine.toLowerCase().includes(dm) || s.model.toLowerCase().includes(dm)) {
          score += 75;
        } else {
          score -= 20;
        }
      }

      if (/\bturbo\b/.test(searchSpace)) {
        if (/turbo|tgdi|t-gdi|tsi|ecoboost|puretech|crdi|tdi|cti/i.test(`${s.model} ${s.engine}`)) {
          score += 35;
        }
      }

      if (detectedYear !== null) {
        if (detectedYear >= s.yearStart && detectedYear <= s.yearEnd) {
          score += 30;
        } else {
          const dist = detectedYear < s.yearStart ? s.yearStart - detectedYear : detectedYear - s.yearEnd;
          score -= Math.min(45, dist * 4);
        }
      }

      if (!best || score > best.score) {
        best = { spec: s, score };
      }
    }
  }

  const matchedSpec = best ? best.spec : null;
  const activeGuards: FitmentMechanicalGuardV37[] = matchedSpec ? [...matchedSpec.guards] : [];
  if (explicitInv && !activeGuards.includes("POLARITY_GUARD")) {
    activeGuards.push("POLARITY_GUARD");
  }

  const canonicalLabel = matchedSpec
    ? matchedSpec.model.toLowerCase().startsWith(matchedSpec.make.toLowerCase())
      ? matchedSpec.model
      : `${matchedSpec.make} ${matchedSpec.model}`
    : matchedDisamb
    ? matchedDisamb.displayModel
    : null;

  const comboPlan = matchedSpec
    ? selectComboByCrankcaseLiters(matchedSpec, {
        requestedViscosity: opts?.requestedViscosity,
        year: detectedYear,
      })
    : null;

  return {
    normalizedInput,
    matchedSpec,
    canonicalLabel,
    detectedYear,
    needsDisambiguation: Boolean(matchedDisamb),
    disambiguationFamily: matchedDisamb,
    activeGuards,
    explicitInvertedPolarityRequested: explicitInv,
    comboPlan,
  };
}

export function getEcuadorFleetFitmentStatsV37() {
  const makes = new Set<string>();
  const byWave: Record<string, number> = { ola_1: 0, ola_2: 0, ola_3: 0, ola_4: 0 };
  const bySegment: Record<string, number> = {};
  const byGuard: Record<string, number> = {};
  let totalAliases = CASE_PRESERVING_JARGON_RULES.length;

  for (const s of ECUADOR_FLEET_FITMENT_2026) {
    makes.add(s.make);
    const wk = `ola_${s.wave}`;
    byWave[wk] = (byWave[wk] || 0) + 1;
    bySegment[s.segment] = (bySegment[s.segment] || 0) + 1;
    totalAliases += s.aliases.length;
    for (const g of s.guards) {
      byGuard[g] = (byGuard[g] || 0) + 1;
    }
  }

  return {
    engineVersion: MILO_FITMENT_ENGINE_VERSION,
    totalBrands: makes.size,
    brands: Array.from(makes).sort(),
    totalModelsAndMotorizations: ECUADOR_FLEET_FITMENT_2026.length,
    totalAliasesAndJargonRules: totalAliases,
    disambiguationFamiliesCount: ECUADOR_DISAMBIGUATION_FAMILIES_V37.length,
    byWave,
    bySegment,
    byGuard,
  };
}
