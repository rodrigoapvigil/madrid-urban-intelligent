export type ScanOperacion = 'venta' | 'alquiler';

export interface ParsedListing {
  precio: number | null;
  metros: number | null;
  operacion: ScanOperacion;
  cleanText: string;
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
 * Extrae precio, superficie en m² y modalidad (venta/alquiler) de texto OCR.
 */
export function extractListingFields(rawText: string): ParsedListing {
  const cleanText = sanitizeOcrText(rawText);
  const lower = cleanText.toLowerCase();

  let metros: number | null = null;
  const m2Match = cleanText.match(/(\d{2,4}(?:[.,]\d{1,2})?)\s*(?:m²|m2|metros(?:\s+cuadrados)?)\b/i);
  if (m2Match) {
    const parsed = parseSpanishNumber(m2Match[1]);
    if (parsed && parsed >= 10 && parsed <= 2500) {
      metros = Math.round(parsed);
    }
  }

  let precio: number | null = null;
  const priceCandidates: number[] = [];
  const euroRegex = /(\d{1,3}(?:[.\s]\d{3})+|\d{3,7})(?:[.,]\d{1,2})?\s*(?:€|(?:eur|euros)\b)(?!\s*\/\s*m[²2])/gi;
  let m: RegExpExecArray | null;
  while ((m = euroRegex.exec(cleanText)) !== null) {
    const parsed = parseSpanishNumber(m[1]);
    if (parsed && parsed >= 250 && parsed <= 25_000_000) {
      priceCandidates.push(Math.round(parsed));
    }
  }
  if (priceCandidates.length > 0) {
    // Elegir el mayor si hay varios (p. ej. precio total frente a cuota/comunidad)
    precio = Math.max(...priceCandidates);
  } else {
    // Respaldo: mayor número con separador de miles entre 20.000 y 25.000.000 que no sea superficie ni teléfono
    const fallbackCandidates: number[] = [];
    const thousandsRegex = /\b(\d{1,3}(?:\.\d{3})+)\b/g;
    while ((m = thousandsRegex.exec(cleanText)) !== null) {
      const parsed = parseSpanishNumber(m[1]);
      if (parsed && parsed >= 20_000 && parsed <= 25_000_000 && parsed !== metros) {
        fallbackCandidates.push(Math.round(parsed));
      }
    }
    if (fallbackCandidates.length > 0) {
      precio = Math.max(...fallbackCandidates);
    }
  }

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

  return { precio, metros, operacion, cleanText };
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
