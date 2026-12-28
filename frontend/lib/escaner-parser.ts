export type ScanOperacion = 'venta' | 'alquiler';

export interface ParsedListing {
  precio: number | null;
  precioCandidates: number[];
  metros: number | null;
  metrosCandidates: number[];
  operacion: ScanOperacion;
  cleanText: string;
}

export interface ZoneCandidate {
  kind: 'barrio' | 'distrito';
  slug: string;
  nombre: string;
}

export interface ZoneDetectionResult {
  zone: ZoneCandidate | null;
  zoneCandidates: ZoneCandidate[];
  outOfCoverageMunicipality: string | null;
}

const OUTSIDE_MADRID_MUNICIPALITIES: Array<{ norm: string; label: string }> = [
  { norm: 'las rozas de madrid', label: 'Las Rozas de Madrid' },
  { norm: 'las rozas', label: 'Las Rozas' },
  { norm: 'san sebastian de los reyes', label: 'San Sebastián de los Reyes' },
  { norm: 'alcala de henares', label: 'Alcalá de Henares' },
  { norm: 'torrejon de ardoz', label: 'Torrejón de Ardoz' },
  { norm: 'pozuelo de alarcon', label: 'Pozuelo de Alarcón' },
  { norm: 'boadilla del monte', label: 'Boadilla del Monte' },
  { norm: 'rivas vaciamadrid', label: 'Rivas-Vaciamadrid' },
  { norm: 'villaviciosa de odon', label: 'Villaviciosa de Odón' },
  { norm: 'collado villalba', label: 'Collado Villalba' },
  { norm: 'arganda del rey', label: 'Arganda del Rey' },
  { norm: 'colmenar viejo', label: 'Colmenar Viejo' },
  { norm: 'molino de la hoz', label: 'Molino de la Hoz' },
  { norm: 'getafe', label: 'Getafe' },
  { norm: 'leganes', label: 'Leganés' },
  { norm: 'mostoles', label: 'Móstoles' },
  { norm: 'alcobendas', label: 'Alcobendas' },
  { norm: 'pozuelo', label: 'Pozuelo' },
  { norm: 'majadahonda', label: 'Majadahonda' },
  { norm: 'boadilla', label: 'Boadilla' },
  { norm: 'fuenlabrada', label: 'Fuenlabrada' },
  { norm: 'alcorcon', label: 'Alcorcón' },
  { norm: 'parla', label: 'Parla' },
  { norm: 'coslada', label: 'Coslada' },
  { norm: 'valdemoro', label: 'Valdemoro' },
  { norm: 'pinto', label: 'Pinto' },
  { norm: 'tres cantos', label: 'Tres Cantos' },
  { norm: 'arroyomolinos', label: 'Arroyomolinos' },
  { norm: 'galapagar', label: 'Galapagar' },
  { norm: 'torrelodones', label: 'Torrelodones' },
  { norm: 'aranjuez', label: 'Aranjuez' },
  { norm: 'navalcarnero', label: 'Navalcarnero' },
  { norm: 'san fernando de henares', label: 'San Fernando de Henares' },
  { norm: 'mejorada del campo', label: 'Mejorada del Campo' },
  { norm: 'rivas', label: 'Rivas' },
];

const CONTEXT_IGNORE_PREFIXES = [
  'cerca de',
  'proximo a',
  'junto a',
  'parque de',
  'a un paseo de',
];

export function normalizeZoneText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_/.,;:()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function containsWholePhrase(normalizedHaystack: string, normalizedNeedle: string): boolean {
  if (!normalizedHaystack || !normalizedNeedle) return false;
  const escaped = normalizedNeedle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, 'i');
  return re.test(normalizedHaystack);
}

function findPhraseOccurrences(
  normalizedHaystack: string,
  normalizedNeedle: string
): Array<{ index: number; isContextual: boolean }> {
  if (!normalizedHaystack || !normalizedNeedle || normalizedNeedle.length < 3) return [];
  const escaped = normalizedNeedle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\s)(${escaped})(?=$|\\s)`, 'gi');
  const hits: Array<{ index: number; isContextual: boolean }> = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(normalizedHaystack)) !== null) {
    const startOffset = match[0].indexOf(match[1]);
    const phraseIndex = match.index + Math.max(0, startOffset);
    const beforeWords = normalizedHaystack
      .slice(0, phraseIndex)
      .trim()
      .split(/\s+/)
      .slice(-4)
      .join(' ');
    const isContextual = CONTEXT_IGNORE_PREFIXES.some((prefix) => beforeWords.includes(prefix));
    hits.push({ index: phraseIndex, isContextual });
    if (re.lastIndex === match.index) re.lastIndex += 1;
  }
  return hits;
}

/**
 * Detecta barrio o distrito de Madrid capital por primera aparición en el texto OCR,
 * ignorando menciones precedidas en las 4 palabras anteriores por "cerca de", "próximo a",
 * "junto a", "parque de" o "a un paseo de".
 */
export function detectZoneFromText(
  rawText: string,
  barrios: Array<{ slug: string; nombre: string }>,
  distritos: Array<{ slug: string; nombre: string }>
): ZoneDetectionResult {
  const normText = normalizeZoneText(rawText);
  if (!normText) return { zone: null, zoneCandidates: [], outOfCoverageMunicipality: null };

  for (const muni of OUTSIDE_MADRID_MUNICIPALITIES) {
    if (containsWholePhrase(normText, muni.norm)) {
      return { zone: null, zoneCandidates: [], outOfCoverageMunicipality: muni.label };
    }
  }

  interface RankedMatch extends ZoneCandidate {
    normLen: number;
    firstValidIndex: number | null;
    firstAnyIndex: number;
  }

  const collectMatches = (
    items: Array<{ slug: string; nombre: string }>,
    kind: 'barrio' | 'distrito'
  ): RankedMatch[] => {
    const out: RankedMatch[] = [];
    for (const item of items) {
      const norm = normalizeZoneText(item.nombre);
      const hits = findPhraseOccurrences(normText, norm);
      if (hits.length === 0) continue;
      const validHit = hits.find((h) => !h.isContextual);
      out.push({
        kind,
        slug: item.slug,
        nombre: item.nombre,
        normLen: norm.length,
        firstValidIndex: validHit ? validHit.index : null,
        firstAnyIndex: hits[0].index,
      });
    }
    return out;
  };

  const barrioMatches = collectMatches(barrios, 'barrio');
  const validBarrios = barrioMatches
    .filter((m) => m.firstValidIndex !== null)
    .sort((a, b) => a.firstValidIndex! - b.firstValidIndex! || b.normLen - a.normLen);

  const orderedBarrioCandidates = [...barrioMatches]
    .sort((a, b) => {
      const aValid = a.firstValidIndex !== null ? 0 : 1;
      const bValid = b.firstValidIndex !== null ? 0 : 1;
      if (aValid !== bValid) return aValid - bValid;
      const aIdx = a.firstValidIndex ?? a.firstAnyIndex;
      const bIdx = b.firstValidIndex ?? b.firstAnyIndex;
      return aIdx - bIdx || b.normLen - a.normLen;
    })
    .slice(0, 3)
    .map(({ kind, slug, nombre }) => ({ kind, slug, nombre }));

  if (validBarrios.length > 0) {
    const primary = validBarrios[0];
    return {
      zone: { kind: primary.kind, slug: primary.slug, nombre: primary.nombre },
      zoneCandidates: orderedBarrioCandidates,
      outOfCoverageMunicipality: null,
    };
  }

  const distritoMatches = collectMatches(distritos, 'distrito');
  const validDistritos = distritoMatches
    .filter((m) => m.firstValidIndex !== null)
    .sort((a, b) => a.firstValidIndex! - b.firstValidIndex! || b.normLen - a.normLen);

  if (validDistritos.length > 0) {
    const primary = validDistritos[0];
    const candidates = orderedBarrioCandidates.length > 0
      ? orderedBarrioCandidates
      : validDistritos.slice(0, 3).map(({ kind, slug, nombre }) => ({ kind, slug, nombre }));
    return {
      zone: { kind: primary.kind, slug: primary.slug, nombre: primary.nombre },
      zoneCandidates: candidates,
      outOfCoverageMunicipality: null,
    };
  }

  return { zone: null, zoneCandidates: orderedBarrioCandidates, outOfCoverageMunicipality: null };
}

/**
 * Elimina teléfonos y correos electrónicos del texto extraído por OCR.
 */
export function sanitizeOcrText(raw: string): string {
  return (raw || '')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email descartado]')
    .replace(/(?:\+34[\s.-]?)?(?:[6789]\d{2}[\s.-]?\d{2,3}[\s.-]?\d{2,3}[\s.-]?\d{0,2})/g, (m) => {
      const digits = m.replace(/\D/g, '');
      return digits.length >= 9 ? '[teléfono descartado]' : m;
    })
    .trim();
}

function parseSpanishNumber(raw: string): number | null {
  let s = raw.replace(/\s+/g, '');
  if (!s) return null;
  if (s.includes('.') && s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Extrae precio, superficie en m² (con candidatos alternativos) y modalidad (venta/alquiler) de texto OCR.
 */
export function extractListingFields(rawText: string): ParsedListing {
  const cleanText = sanitizeOcrText(rawText);
  const lower = cleanText.toLowerCase();

  // 1. Superficie: recoge todos los candidatos con índice de aparición en texto
  const rawSurfaceHits: Array<{ index: number; value: number }> = [];
  const pushSurface = (rawNum: string, index: number) => {
    const parsed = parseSpanishNumber(rawNum);
    if (parsed === null) return;
    const rounded = Math.round(parsed);
    if (rounded >= 15 && rounded <= 1000) {
      rawSurfaceHits.push({ index, value: rounded });
    }
  };

  // Patrones explícitos: m², m2, rn2, m?, metros, metros cuadrados
  const m2Regex = /(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:m²|m2\b|rn2\b|m\?|metros(?:\s+cuadrados)?\b)/gi;
  let m: RegExpExecArray | null;
  while ((m = m2Regex.exec(cleanText)) !== null) {
    pushSurface(m[1], m.index);
  }

  // Patrones en línea junto a "N hab" / habitaciones / baños
  let lineOffset = 0;
  for (const line of cleanText.split(/\r?\n/)) {
    // Ej.: "87 | 2 hab.", "87 m | 2 hab.", "87 rn | 2 hab.", "87 m 2 hab."
    const beforeHabRegex = /\b(\d{2,3})(?:\s*(?:m|rn|n))?(?:\s*[|\/·,\-]\s*|\s+(?:m|rn|n)\s+)\d{1,2}\s*hab\b/gi;
    let hm: RegExpExecArray | null;
    while ((hm = beforeHabRegex.exec(line)) !== null) {
      pushSurface(hm[1], lineOffset + hm.index);
    }

    if (/\b(hab\.?|habitaciones|bañ[oa]s|banos|dorm\.?|dormitorios)\b/i.test(line)) {
      const shortMRegex = /\b(\d{2,4}(?:[.,]\d{1,2})?)\s*(?:m|rn)\b(?!\s*[²2e€])/gi;
      let lm: RegExpExecArray | null;
      while ((lm = shortMRegex.exec(line)) !== null) {
        pushSurface(lm[1], lineOffset + lm.index);
      }
    }
    lineOffset += line.length + 1;
  }

  rawSurfaceHits.sort((a, b) => a.index - b.index);
  const orderedSurfaces: number[] = [];
  for (const hit of rawSurfaceHits) {
    if (!orderedSurfaces.includes(hit.value)) {
      orderedSurfaces.push(hit.value);
    }
  }
  const metros = orderedSurfaces.length > 0 ? orderedSurfaces[0] : null;
  const metrosCandidates = orderedSurfaces.slice(1);

  // 2. Precio: candidatos con € / eur / euros primero, y respaldo por separador de miles
  const rawPriceCandidates: number[] = [];
  const euroRegex = /(\d{1,3}(?:[.\s]\d{3})+|\d{3,7})(?:[.,]\d{1,2})?\s*(?:€|(?:eur|euros)\b)(?!\s*\/\s*m[²2])/gi;
  while ((m = euroRegex.exec(cleanText)) !== null) {
    const parsed = parseSpanishNumber(m[1]);
    if (parsed && parsed >= 250 && parsed <= 25_000_000) {
      const rounded = Math.round(parsed);
      if (!rawPriceCandidates.includes(rounded)) {
        rawPriceCandidates.push(rounded);
      }
    }
  }

  if (rawPriceCandidates.length === 0) {
    const thousandsRegex = /\b(\d{1,3}(?:\.\d{3})+)\b/g;
    while ((m = thousandsRegex.exec(cleanText)) !== null) {
      const parsed = parseSpanishNumber(m[1]);
      if (parsed && parsed >= 20_000 && parsed <= 25_000_000 && Math.round(parsed) !== metros) {
        const rounded = Math.round(parsed);
        if (!rawPriceCandidates.includes(rounded)) {
          rawPriceCandidates.push(rounded);
        }
      }
    }
  }

  const precio = rawPriceCandidates.length > 0 ? Math.max(...rawPriceCandidates) : null;
  const precioCandidates = precio !== null ? rawPriceCandidates.filter((p) => p !== precio) : [];

  const hasRentalKeyword = /\b(alquiler|alquila|€\s*\/\s*mes|eur\s*\/\s*mes|\/\s*mes|mensual(?:es)?)\b/i.test(lower);
  const hasSaleKeyword = /\b(venta|vende|compra|en venta)\b/i.test(lower);

  let operacion: ScanOperacion = 'venta';
  if (hasRentalKeyword && !hasSaleKeyword) {
    operacion = 'alquiler';
  } else if (precio !== null && precio < 15_000) {
    operacion = 'alquiler';
  } else if (hasRentalKeyword && precio !== null && precio < 20_000) {
    operacion = 'alquiler';
  }

  return { precio, precioCandidates, metros, metrosCandidates, operacion, cleanText };
}

function pointInRing(lon: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function findBarrioSlugByCoords(
  lon: number,
  lat: number,
  geojson: { features?: Array<{ properties?: Record<string, any>; geometry?: { type?: string; coordinates?: any } }> },
  barrios: Array<{ cod_barrio: number; slug: string }>
): string | null {
  const byCod = new Map(barrios.map((b) => [Number(b.cod_barrio), b.slug]));
  for (const feat of geojson.features || []) {
    const cod = Number(feat.properties?.COD_BAR);
    const geom = feat.geometry;
    if (!cod || !geom) continue;
    const rings: number[][][] =
      geom.type === 'Polygon'
        ? [geom.coordinates[0]]
        : geom.type === 'MultiPolygon'
          ? (geom.coordinates || []).map((poly: any) => poly[0]).filter(Boolean)
          : [];
    for (const ring of rings) {
      if (pointInRing(lon, lat, ring)) {
        return byCod.get(cod) ?? null;
      }
    }
  }
  return null;
}
