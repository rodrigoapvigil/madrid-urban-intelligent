import React from 'react';
import contextData from '../public/data/context-territories.json';
import { formatEsNumber } from '../lib/dmiyc-config';

type PanelMetric = { valor: number; anio: number };

interface ContextProps {
  kind: 'barrio' | 'distrito';
  slug: string;
  offerVentaM2?: number | null;
}

const EQUIP_LABELS: Array<{ key: string; label: string }> = [
  { key: 'educativos', label: 'Centros educativos' },
  { key: 'salud', label: 'Centros de atención médica' },
  { key: 'polideportivos', label: 'Polideportivos municipales' },
  { key: 'instalaciones_deportivas', label: 'Instalaciones deportivas básicas' },
  { key: 'bibliotecas', label: 'Bibliotecas públicas' },
  { key: 'culturales', label: 'Centros culturales municipales' },
];

export default function TerritoryContextBlocks({ kind, slug, offerVentaM2 }: ContextProps) {
  const madrid = contextData.madrid;
  const entry =
    kind === 'barrio'
      ? (contextData.barrios as Record<string, any>)[slug]
      : (contextData.distritos as Record<string, any>)[slug];

  if (!entry) return null;

  const isBarrio = kind === 'barrio';
  const nivelLabel = isBarrio ? `barrio ${entry.nombre}` : `distrito ${entry.nombre}`;
  const distritoNombre = isBarrio ? entry.distrito : entry.nombre;
  const panel = (entry.panel || {}) as Record<string, PanelMetric>;
  const madridPanel = (madrid.panel || {}) as Record<string, PanelMetric>;
  const locales = entry.locales || {};
  const equip = entry.equipamientos || {};
  const equipDist = isBarrio ? entry.equipamientos_distrito || {} : entry.equipamientos || {};
  const zv = isBarrio ? entry.zonas_verdes_distrito : entry.zonas_verdes;
  const regBarrio = entry.registral || {};
  const regDist = isBarrio ? entry.registral_distrito || {} : entry.registral || {};
  const reg = regBarrio.precio_declarado_m2 ? regBarrio : regDist;
  const regNivelLabel = regBarrio.precio_declarado_m2 ? nivelLabel : `distrito ${distritoNombre}`;
  const madridReg = (madrid as any).registral || {};
  const brechaPct =
    offerVentaM2 && reg.precio_declarado_m2 && reg.precio_declarado_m2 > 0
      ? ((offerVentaM2 - reg.precio_declarado_m2) / reg.precio_declarado_m2) * 100
      : null;

  const hab = panel.habitantes;
  const edad = panel.edad_media;
  const renta = panel.renta_media_hogar;
  const madridRenta = madridPanel.renta_media_hogar;
  const rentaDiffPct =
    renta && madridRenta && madridRenta.valor > 0
      ? ((renta.valor - madridRenta.valor) / madridRenta.valor) * 100
      : null;

  return (
    <>
      {/* 0. Precio de oferta vs precio de escritura (Colegio de Registradores) */}
      {(reg.precio_declarado_m2 || reg.transacciones) && (
        <section className="editorial-page__section">
          <h2>Precio de oferta vs precio de escritura en {entry.nombre}</h2>
          <p>
            Contraste entre los precios anunciados en portales (<strong>Idealista · nov. 2026</strong>) y las compraventas escrituradas ante notario y registradas (<strong>Colegio de Registradores · año {reg.anio_precio ?? 2025}</strong>, nivel {regNivelLabel}; fuentes con distinta periodicidad):
          </p>
          <ul>
            {reg.precio_declarado_m2 && (
              <li>
                <strong>Precio medio declarado en escritura ({reg.anio_precio}):</strong>{' '}
                {formatEsNumber(reg.precio_declarado_m2, 0)} €/m² ({regNivelLabel}; Madrid: {formatEsNumber(madridReg.precio_declarado_m2 ?? 0, 0)} €/m²)
                {offerVentaM2 && brechaPct !== null
                  ? ` · frente a ${formatEsNumber(offerVentaM2, 0)} €/m² de oferta observada (${brechaPct >= 0 ? '+' : ''}${formatEsNumber(brechaPct, 1)} % de brecha anuncio/escritura)`
                  : ''}
              </li>
            )}
            {reg.transacciones !== null && reg.transacciones !== undefined && (
              <li>
                <strong>Compraventas registradas ({reg.anio_transacciones}):</strong>{' '}
                {formatEsNumber(reg.transacciones, 0)} operaciones en el año (Madrid: {formatEsNumber(madridReg.transacciones ?? 0, 0)})
              </li>
            )}
            {reg.tramo_superficie_tipico && (
              <li>
                <strong>Superficie más frecuente vendida ({reg.anio_transacciones ?? 2025}):</strong>{' '}
                {reg.tramo_superficie_tipico} ({formatEsNumber(reg.pct_tramo_superficie ?? 0, 1)} % de las compraventas)
              </li>
            )}
            {reg.hipoteca_media && (
              <li>
                <strong>Hipoteca media ({reg.anio_hipoteca}):</strong>{' '}
                {formatEsNumber(reg.hipoteca_media, 0)} € · tipo medio {formatEsNumber(reg.tipo_interes_pct ?? 0, 2)} % · cuota media {formatEsNumber(reg.cuota_mensual_plazo ?? 0, 0)} €/mes (plazo contratado; Madrid: {formatEsNumber(madridReg.cuota_mensual_plazo ?? 0, 0)} €/mes)
              </li>
            )}
          </ul>
          <p>
            La brecha anuncio/escritura no es el descuento esperable al negociar: mezcla la diferencia entre precio anunciado y precio escriturado, la distinta composición de las viviendas vendidas frente a las anunciadas y la evolución de precios entre {reg.anio_precio ?? 2025} y noviembre de 2026.
          </p>
        </section>
      )}

      {/* 1. El barrio/distrito en cifras */}
      <section className="editorial-page__section">
        <h2>{isBarrio ? `El barrio en cifras: ${entry.nombre}` : `El distrito en cifras: ${entry.nombre}`}</h2>
        {hab && edad && renta && (
          <p>
            En <strong>{entry.nombre}</strong> viven <strong>{formatEsNumber(hab.valor, 0)} habitantes</strong> ({hab.anio}, nivel {nivelLabel}), con una edad media de <strong>{formatEsNumber(edad.valor, 1)} años</strong> ({edad.anio}) y una renta neta media anual por hogar de <strong>{formatEsNumber(renta.valor, 0)} €</strong> ({renta.anio}
            {rentaDiffPct !== null
              ? `, un ${rentaDiffPct >= 0 ? '+' : ''}${formatEsNumber(rentaDiffPct, 1)} % respecto a la media de Madrid de ${formatEsNumber(madridRenta.valor, 0)} €`
              : ''}
            ).
          </p>
        )}
        <ul>
          {panel.habitantes && (
            <li>
              <strong>Población:</strong> {formatEsNumber(panel.habitantes.valor, 0)} hab. ({panel.habitantes.anio} · {nivelLabel})
            </li>
          )}
          {panel.densidad_hab_ha && (
            <li>
              <strong>Densidad:</strong> {formatEsNumber(panel.densidad_hab_ha.valor, 1)} hab./ha ({panel.densidad_hab_ha.anio} · {nivelLabel}; Madrid: {formatEsNumber(madridPanel.densidad_hab_ha?.valor ?? 0, 1)} hab./ha)
            </li>
          )}
          {panel.edad_media && (
            <li>
              <strong>Edad media:</strong> {formatEsNumber(panel.edad_media.valor, 1)} años ({panel.edad_media.anio} · {nivelLabel}; Madrid: {formatEsNumber(madridPanel.edad_media?.valor ?? 0, 1)} años)
            </li>
          )}
          {panel.pct_65_plus && (
            <li>
              <strong>Población de 65 años y más:</strong> {formatEsNumber(panel.pct_65_plus.valor, 1)} % ({panel.pct_65_plus.anio} · {nivelLabel}; Madrid: {formatEsNumber(madridPanel.pct_65_plus?.valor ?? 0, 1)} %)
            </li>
          )}
          {panel.pct_menores_15 && (
            <li>
              <strong>Población de 0 a 14 años:</strong> {formatEsNumber(panel.pct_menores_15.valor, 1)} % ({panel.pct_menores_15.anio} · {nivelLabel}; Madrid: {formatEsNumber(madridPanel.pct_menores_15?.valor ?? 0, 1)} %)
            </li>
          )}
          {panel.tamano_hogar && (
            <li>
              <strong>Tamaño medio del hogar:</strong> {formatEsNumber(panel.tamano_hogar.valor, 1)} personas ({panel.tamano_hogar.anio} · {nivelLabel}; Madrid: {formatEsNumber(madridPanel.tamano_hogar?.valor ?? 0, 1)})
            </li>
          )}
          {panel.renta_media_hogar && (
            <li>
              <strong>Renta neta media anual por hogar:</strong> {formatEsNumber(panel.renta_media_hogar.valor, 0)} € ({panel.renta_media_hogar.anio} · {nivelLabel}; Madrid: {formatEsNumber(madridPanel.renta_media_hogar?.valor ?? 0, 0)} €)
            </li>
          )}
          {panel.tasa_paro && (
            <li>
              <strong>Tasa absoluta de paro registrado (febrero):</strong> {formatEsNumber(panel.tasa_paro.valor, 2)} % ({panel.tasa_paro.anio} · {nivelLabel}; Madrid: {formatEsNumber(madridPanel.tasa_paro?.valor ?? 0, 2)} %)
            </li>
          )}
        </ul>
      </section>

      {/* 2. Servicios en el barrio / distrito */}
      <section className="editorial-page__section">
        <h2>{isBarrio ? `Servicios en el barrio de ${entry.nombre}` : `Servicios en el distrito de ${entry.nombre}`}</h2>
        <p>
          Recuento de equipamientos públicos y privados inventariados en el directorio municipal (actualización 27/12/2026 · nivel {nivelLabel}):
        </p>
        <ul>
          {EQUIP_LABELS.map(({ key, label }) => {
            if (isBarrio) {
              const info = equip[key] || { count: 0, ejemplos: [] };
              const distTotal = equipDist[key] ?? 0;
              return (
                <li key={key}>
                  <strong>{label}:</strong>{' '}
                  {info.count > 0
                    ? `${formatEsNumber(info.count, 0)} en ${entry.nombre}`
                    : `0 en ${entry.nombre}`}{' '}
                  ({formatEsNumber(distTotal, 0)} en el distrito {distritoNombre})
                  {Array.isArray(info.ejemplos) && info.ejemplos.length > 0 && (
                    <span style={{ display: 'block', fontSize: '0.88rem', opacity: 0.85, marginTop: '2px' }}>
                      Ejemplos: {info.ejemplos.join(' · ')}
                    </span>
                  )}
                </li>
              );
            }
            const distTotal = equip[key] ?? 0;
            return (
              <li key={key}>
                <strong>{label}:</strong> {formatEsNumber(distTotal, 0)} en el distrito {entry.nombre} (Madrid: {formatEsNumber((madrid.equipamientos as Record<string, number>)[key] ?? 0, 0)})
              </li>
            );
          })}
        </ul>
      </section>

      {/* 3. Comercio y vida de calle */}
      <section className="editorial-page__section">
        <h2>Comercio y vida de calle</h2>
        <ul>
          <li>
            <strong>Locales abiertos:</strong> {formatEsNumber(locales.abiertos ?? 0, 0)} (censo a 28/12/2026 · {nivelLabel})
          </li>
          {locales.abiertos_por_1000_hab !== null && locales.abiertos_por_1000_hab !== undefined && (
            <li>
              <strong>Locales abiertos por cada 1.000 habitantes:</strong> {formatEsNumber(locales.abiertos_por_1000_hab, 1)} (2026 · {nivelLabel}; Madrid: {formatEsNumber(madrid.locales?.abiertos_por_1000_hab ?? 0, 1)})
            </li>
          )}
          {locales.pct_cerrados !== null && locales.pct_cerrados !== undefined && (
            <li>
              <strong>Locales cerrados sobre activos (abiertos + cerrados):</strong> {formatEsNumber(locales.pct_cerrados, 1)} % ({formatEsNumber(locales.cerrados ?? 0, 0)} cerrados · Madrid: {formatEsNumber(madrid.locales?.pct_cerrados ?? 0, 1)} %)
            </li>
          )}
        </ul>
      </section>

      {/* 4. Verde (siempre etiquetado como dato de distrito) */}
      {zv && (
        <section className="editorial-page__section">
          <h2>Verde (dato del distrito {distritoNombre})</h2>
          <ul>
            <li>
              <strong>Zonas verdes y parques por habitante:</strong>{' '}
              {zv.m2_por_hab !== null && zv.m2_por_hab !== undefined
                ? `${formatEsNumber(zv.m2_por_hab, 1)} m²/hab.`
                : 'N/D'}{' '}
              (superficie {zv.anio} sobre padrón 2026 · nivel distrito {distritoNombre}; media Madrid: {formatEsNumber(madrid.zonas_verdes?.m2_por_hab ?? 0, 1)} m²/hab.)
            </li>
            <li>
              <strong>Superficie total en el distrito:</strong> {formatEsNumber(zv.ha_total, 2)} ha ({formatEsNumber(zv.m2_total, 0)} m² · {zv.anio})
            </li>
          </ul>
        </section>
      )}

      <p className="editorial-page__note" style={{ marginTop: '12px' }}>
        <strong>Origen de los datos: Ayuntamiento de Madrid y Colegio de Registradores</strong> (Estadística registral 2025 vía Banco de Datos · Panel de indicadores act. 20/10/2026 · Censo de locales act. 28/12/2026 · Directorios de equipamientos act. 27/12/2026 · Zonas verdes 2025 act. 25/03/2026). Licencia CC BY 4.0.
      </p>
    </>
  );
}
