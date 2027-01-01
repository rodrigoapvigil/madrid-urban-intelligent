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
 * Métricas únicas de validación temporal rodante estricta (h=1: 11 meses 2026-01..2026-11;
 * h=3: 9 meses 2026-03..2026-11) sobre la Nueva Serie 2023-01..2026-11.
 * Fuente: analisis_auditoria_2027/outputs/benchmark_rolling.csv y
 *         data/forecast_metrics.json (intervalos conformales empíricos rodantes).
 */
export const MODEL_VALIDATION_METRICS = {
  periodo: 'Ene–Nov 2026 (validación rodante h=1 / h=3)',
  entrenamientoHasta: '2026-11',
  algoritmo: 'Persistencia (naive_last), drift_3m y Ridge (alpha=10)',
  horizontePublicado: '2026-12 a 2027-05 (h=6)',
  horizonteAltaFiabilidad: '2026-12 a 2027-02 (h=3)',
  intervaloTipo: 'Intervalos conformales empíricos rodantes (90 % / 95 %)',
  notaExplicativa:
    'Auditoría temporal rodante estricta sin fuga de datos ni variables contemporáneas (2026-01..2026-11). En horizonte h=1 ningún modelo de árboles (XGBoost/LightGBM) superó de forma estadísticamente significativa a repetir el último valor observado (naive_last). En alquiler a h=3, Ridge lineal (B2_spatial) ganó 9/9 meses en barrio frente a naive_last. Las antiguas bandas fijas ±15 % fueron sustituidas por intervalos conformales empíricos que crecen con el horizonte (h=1..6).',
  distrito: {
    venta: { mae: 42.45, maeLabel: '42,5 €/m²', mape: 0.81, mapeLabel: '0,81 %', n: 231, modelo: 'naive_last (h=1) / drift_3m (h=2..3)', banda95H1: '±2,34 %', banda95H3: '±4,76 %', banda95H6: '±7,23 %' },
    alquiler: { mae: 0.18, maeLabel: '0,18 €/m²', mape: 0.93, mapeLabel: '0,93 %', n: 230, modelo: 'naive_last (h=1) / Ridge B0 (h=2..3)', banda95H1: '±2,92 %', banda95H3: '±4,19 %', banda95H6: '±5,32 %' },
  },
  barrio: {
    venta: { mae: 66.06, maeLabel: '66,1 €/m²', mape: 1.23, mapeLabel: '1,23 %', n: 1337, modelo: 'naive_last', banda95H1: '±3,53 %', banda95H3: '±7,69 %', banda95H6: '±13,36 %' },
    alquiler: { mae: 0.28, maeLabel: '0,28 €/m²', mape: 1.35, mapeLabel: '1,35 %', n: 1064, modelo: 'naive_last (h=1) / Ridge B2 (h=2..3)', banda95H1: '±3,91 %', banda95H3: '±6,13 %', banda95H6: '±7,55 %' },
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
