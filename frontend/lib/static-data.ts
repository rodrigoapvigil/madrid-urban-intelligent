/**
 * Lectura static-first de los JSON mensuales servidos desde Vercel (/data/...).
 * Si un archivo o clave falta o falla, devuelve null para que apiFetch
 * haga fallback transparente a la API de Render.
 */

const MONTH_NAME_TO_NUM: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

const staticJsonCache = new Map<string, any>();
const staticJsonInFlight = new Map<string, Promise<any>>();

async function loadStaticJson(relPath: string): Promise<any | null> {
  if (typeof window === 'undefined') return null;
  if (staticJsonCache.has(relPath)) return staticJsonCache.get(relPath);
  const existing = staticJsonInFlight.get(relPath);
  if (existing) return existing;

  const url = `/data/${relPath}`;
  const promise = fetch(url, { cache: 'force-cache' })
    .then(async (res) => {
      if (!res.ok) return null;
      const parsed = await res.json();
      staticJsonCache.set(relPath, parsed);
      return parsed;
    })
    .catch(() => null)
    .finally(() => {
      staticJsonInFlight.delete(relPath);
    });

  staticJsonInFlight.set(relPath, promise);
  return promise;
}

function normalizeProfile(opOrInterest: string): string {
  const v = (opOrInterest || '').trim().toLowerCase();
  if (v.includes('alquiler')) return 'alquiler';
  if (v.includes('compra-venta') || v === 'compra') return 'compra';
  if (v.includes('inversion') || v.includes('inversión')) return 'inversion';
  return 'venta';
}

function monthToNum(monthName: string): number | null {
  const key = (monthName || '').trim().toLowerCase();
  return MONTH_NAME_TO_NUM[key] ?? null;
}

export async function tryResolveStaticApi(pathWithQuery: string): Promise<Response | null> {
  if (typeof window === 'undefined') return null;

  const [rawPath, rawQuery = ''] = pathWithQuery.split('?');
  const pathname = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const params = new URLSearchParams(rawQuery);

  let payload: any = undefined;

  if (pathname === '/filters') {
    const d = await loadStaticJson('filters.json');
    payload = d?.filters;
  } else if (pathname === '/neighborhoods') {
    const district = params.get('district') || 'Todos';
    const d = await loadStaticJson('filters.json');
    if (d?.neighborhoods) {
      payload = d.neighborhoods[district] ?? [];
    }
  } else if (pathname === '/kpis') {
    const year = params.get('year');
    const month = params.get('month') || '';
    const op = normalizeProfile(params.get('op') || 'venta');
    const district = params.get('district') || 'Todos';
    const barrio = params.get('barrio') || 'Todos';
    const mNum = monthToNum(month);
    if (year && mNum) {
      const d = await loadStaticJson(`${year}/${op}/m-${mNum}.json`);
      if (d?.kpis) {
        const direct =
          d.kpis[`${district}|${barrio}`] ??
          (barrio !== 'Todos' ? d.kpis[`Todos|${barrio}`] : undefined);
        if (direct !== undefined) {
          payload = direct;
        } else {
          const distKpi =
            district !== 'Todos' ? d.kpis[`${district}|Todos`] : d.kpis['Todos|Todos'];
          payload = {
            precio_m2: null,
            precio_vivienda: null,
            variacion_mensual: null,
            variacion_trimestral: null,
            variacion_anual: null,
            renta_media: distKpi?.renta_media ?? null,
            superficie_media: distKpi?.superficie_media ?? null,
            esfuerzo_alquiler: null,
            esfuerzo_compra: null,
            estado_mercado: 'Sin muestra suficiente',
            is_prediction: false,
            transacciones: 0,
            sin_muestra: true,
            district_ref_m2: distKpi?.precio_m2 ?? null,
            district_name: district !== 'Todos' ? district : 'Madrid',
          };
        }
      }
    }
  } else if (pathname === '/map') {
    const year = params.get('year');
    const month = params.get('month') || '';
    const profile = normalizeProfile(params.get('interest') || 'Compra-venta');
    const mNum = monthToNum(month);
    if (year && mNum) {
      const d = await loadStaticJson(`${year}/${profile}/m-${mNum}.json`);
      payload = d?.map;
    }
  } else if (pathname === '/rankings') {
    const year = params.get('year');
    const month = params.get('month') || '';
    const op = normalizeProfile(params.get('op') || 'venta');
    const level = params.get('level') || 'barrio';
    const category = params.get('category') || 'Precio';
    const district = params.get('district') || 'Todos';
    const mNum = monthToNum(month);
    if (year && mNum) {
      const d = await loadStaticJson(`${year}/${op}/m-${mNum}.json`);
      if (d?.rankings) {
        payload = d.rankings[`${level}|${category}|${district}`] ?? [];
      }
    }
  } else if (pathname === '/series') {
    const year = params.get('year');
    const op = normalizeProfile(params.get('op') || 'venta');
    const zona = params.get('zona');
    const tipoZona = params.get('tipo_zona') || 'distrito';
    if (year) {
      const d = await loadStaticJson(`${year}/${op}/bundle.json`);
      const key = zona && zona !== 'Todos' ? `${tipoZona}|${zona}` : 'madrid';
      if (d?.series) {
        payload = d.series[key] ?? [];
      }
    }
  } else if (pathname === '/heatmap') {
    const year = params.get('year');
    const op = normalizeProfile(params.get('op') || 'alquiler');
    const level = params.get('level') || 'distrito';
    if (year) {
      const d = await loadStaticJson(`${year}/${op}/bundle.json`);
      payload = d?.heatmap?.[level];
    }
  } else if (pathname === '/liquidity') {
    const year = params.get('year');
    const level = params.get('level') || 'distrito';
    if (year) {
      const d = await loadStaticJson(`${year}/venta/bundle.json`);
      payload = d?.liquidity?.[level];
    }
  } else if (pathname === '/affordability') {
    const year = params.get('year');
    const month = params.get('month') || '';
    const op = normalizeProfile(params.get('op') || 'alquiler');
    if (year && month) {
      const d = await loadStaticJson(`${year}/${op}/bundle.json`);
      payload = d?.affordability?.[month];
    }
  } else if (pathname === '/seasonal-trend') {
    const year = params.get('anio') || params.get('year');
    const op = normalizeProfile(params.get('op') || 'alquiler');
    if (year) {
      const d = await loadStaticJson(`${year}/${op}/bundle.json`);
      payload = d?.seasonalTrend;
    }
  } else if (pathname === '/scatter-opportunity') {
    const year = params.get('year');
    const month = params.get('month') || '';
    const op = normalizeProfile(params.get('op') || 'venta');
    const level = params.get('level') || 'distrito';
    if (year && month) {
      const d = await loadStaticJson(`${year}/${op}/bundle.json`);
      payload = d?.scatter?.[`${month}|${level}`];
    }
  } else if (pathname === '/risk-return-matrix') {
    const year = params.get('year');
    const month = params.get('month') || '';
    const level = params.get('level') || 'distrito';
    const district = params.get('district') || 'Todos';
    if (year && month) {
      const d = await loadStaticJson(`${year}/inversion/bundle.json`);
      if (d?.riskReturn) {
        payload =
          d.riskReturn[`${month}|${level}|${district}`] ??
          d.riskReturn[`${month}|${level}|Todos`] ??
          [];
      }
    }
  } else if (pathname === '/connectivity-analysis') {
    const district = params.get('district') || 'Todos';
    const barrio = params.get('barrio') || 'Todos';
    const d = await loadStaticJson('zones.json');
    if (d?.connectivity) {
      payload =
        d.connectivity[`${district}|${barrio}`] ??
        (barrio !== 'Todos' ? d.connectivity[`Todos|${barrio}`] : undefined) ??
        d.connectivity[`${district}|Todos`] ??
        d.connectivity['Todos|Todos'] ??
        {};
    }
  } else if (pathname === '/interest-rate-impact') {
    const district = params.get('district') || 'Todos';
    const barrio = params.get('barrio') || 'Todos';
    const d = await loadStaticJson('zones.json');
    if (d?.interestRateImpact) {
      payload =
        d.interestRateImpact[`${district}|${barrio}`] ??
        (barrio !== 'Todos' ? d.interestRateImpact[`Todos|${barrio}`] : undefined) ??
        d.interestRateImpact[`${district}|Todos`] ??
        d.interestRateImpact['Todos|Todos'] ??
        {};
    }
  } else if (pathname === '/zone-liquidity') {
    const name = params.get('name') || '';
    const level = params.get('level') || 'distrito';
    const d = await loadStaticJson('zones.json');
    if (d?.zoneLiquidity) {
      payload = d.zoneLiquidity[`${level}|${name}`] ?? {};
    }
  }

  if (payload === undefined) return null;

  return new Response(JSON.stringify(payload), {
    status: 200,
    statusText: 'OK',
    headers: {
      'Content-Type': 'application/json',
      'X-DMIYC-Source': 'vercel-static',
    },
  });
}
