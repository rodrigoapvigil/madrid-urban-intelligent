/**
 * Fuente única de verdad para fechas de corte, métricas de validación del modelo
 * y guardarraíles de rangos plausibles en DMIYC.
 */

export const FECHA_CORTE_OBSERVADO = '2026-11' as const;
export const FECHA_INICIO_PROYECCION = '2026-12' as const;

export const OBSERVED_CUTOFF = {
  iso: FECHA_CORTE_OBSERVADO,
  year: 2026,
  month: 11,
  monthIndex: 10, // 0-indexed (0 = Enero, 10 = Noviembre)
  labelEs: 'Noviembre 2026',
  shortLabelEs: 'nov. 2026',
} as const;

export function formatEsNumber(val: number, maxDecimals = 2): string {
  const factor = 10 ** maxDecimals;
  const rounded = maxDecimals === 0 ? Math.round(val) : Math.round(val * factor) / factor;
  const [intPart, decPart] = String(rounded).split('.');
  const withDots = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decPart ? `${withDots},${decPart}` : withDots;
}

export const PROJECTION_START = {
  iso: FECHA_INICIO_PROYECCION,
  year: 2026,
  month: 12,
  monthIndex: 11, // 0-indexed (11 = Diciembre)
  labelEs: 'Diciembre 2026',
  shortLabelEs: 'dic. 2026',
} as const;

/**
 * Determina si un mes (0-indexed) de un año dado corresponde a proyección del modelo
 * (posterior al corte oficial observado de 2026-11).
 */
export function isProjectionMonth(year: number | string, monthIndex: number): boolean {
  const y = Number(year);
  if (!Number.isFinite(y)) return false;
  return (
    y > OBSERVED_CUTOFF.year ||
    (y === OBSERVED_CUTOFF.year && monthIndex > OBSERVED_CUTOFF.monthIndex)
  );
}

/**
 * Determina si un periodo "YYYY-MM" es observado o proyección.
 */
export function isProjectionPeriodIso(isoPeriod: string): boolean {
  return isoPeriod >= FECHA_INICIO_PROYECCION;
}

export const SOURCE_ATTRIBUTION =
  'Banco de Datos del Ayuntamiento de Madrid · Datos facilitados por Idealista (precio de oferta)' as const;

/**
 * Procedencia exacta por mercado en el Banco de Datos del Ayuntamiento de Madrid.
 */
export const SOURCE_SERIES = {
  alquiler: {
    serieId: '0504030000215',
    tabla: '4.3.21.E',
    periodo: '01/2023–11/2026',
    tipoPrecio: 'Precio de oferta',
    fuente: SOURCE_ATTRIBUTION,
  },
  venta: {
    serieId: '0504030000154',
    serieAnterior: '0504030000153 (4.3.15.C)',
    tabla: '4.3.15.D',
    periodo: '01/2023–11/2026',
    tipoPrecio: 'Precio de oferta',
    fuente: SOURCE_ATTRIBUTION,
  },
} as const;

/**
 * Cobertura territorial oficial frente a series Idealista/Ayuntamiento:
 * Las tablas municipales listan 152 unidades (21 distritos + 131 barrios oficiales).
 */
export const TERRITORIAL_COVERAGE = {
  distritosOficiales: 21,
  barriosOficiales: 131,
  unidadesSerieMunicipal: 152,
  barriosConSerieVenta: 125,
  barriosConSerieAlquiler: 121,
  barriosExcluidosSinSerie: [
    'Aeropuerto',
    'Atalaya',
    'Atocha',
    'Cuatro Vientos',
    'El Pardo',
    'Horcajo',
  ],
  barriosAdicionalesSinAlquiler: ['El Plantío', 'Orcasitas', 'Pavones', 'Hellín'],
} as const;

/**
 * Métricas únicas de validación temporal ciega (oct–nov 2026, entrenamiento <= 2026-09,
 * inferencia recursiva T+1/T+2 sin fuga de datos sobre la Nueva Serie 2023-01..2026-11).
 * Fuente: lab_reentrenamiento_2026_11/outputs/metrics_summary_2026_11.json
 */
export const MODEL_VALIDATION_METRICS = {
  periodo: 'Oct–Nov 2026',
  entrenamientoHasta: '2026-09',
  algoritmo: 'XGBoost',
  notaExplicativa:
    'Validación temporal ciega recursiva a horizonte corto de 2 meses (T+1 oct. y T+2 nov. 2026) con modelo entrenado hasta septiembre de 2026 sobre las series 0504030000154 (venta) y 0504030000215 (alquiler) del Ayuntamiento de Madrid / Idealista (precios de oferta). El error medido corresponde únicamente a este horizonte de 2 meses: en proyecciones más largas (por ejemplo hacia 2027) la incertidumbre y el error esperado crecen progresivamente.',
  distrito: {
    venta: { mae: 47.92, maeLabel: '47,9 €/m²', mape: 0.87, mapeLabel: '0,87 %', n: 42 },
    alquiler: { mae: 0.25, maeLabel: '0,25 €/m²', mape: 1.26, mapeLabel: '1,26 %', n: 41 },
  },
  barrio: {
    venta: { mae: 87.63, maeLabel: '87,6 €/m²', mape: 1.62, mapeLabel: '1,62 %', n: 238 },
    alquiler: { mae: 0.40, maeLabel: '0,40 €/m²', mape: 1.84, mapeLabel: '1,84 %', n: 178 },
  },
} as const;

/**
 * Guardarraíles de rangos plausibles para evitar cifras imposibles en comparador y fichas.
 */
export const PLAUSIBLE_RANGES = {
  alquilerM2: { min: 5, max: 80 },
  alquilerMensual70: { min: 350, max: 5600 },
  esfuerzoPct: { min: 5, max: 150 },
  ventaM2: { min: 800, max: 25000 },
  ventaTotal70: { min: 56000, max: 1750000 },
  rentabilidadBrutaPct: { min: 0.5, max: 20 },
  anosRentaCompra: { min: 1, max: 80 },
} as const;

export function inPlausibleRange(value: number, range: { min: number; max: number }): boolean {
  return Number.isFinite(value) && value >= range.min && value <= range.max;
}
