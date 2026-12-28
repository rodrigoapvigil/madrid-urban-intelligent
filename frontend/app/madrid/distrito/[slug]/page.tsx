import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteFooter, SiteHeader } from '../../../../components/SiteChrome';
import territories from '../../../../lib/madrid-seo-territories.json';
import { MODEL_VALIDATION_METRICS, OBSERVED_CUTOFF, SOURCE_ATTRIBUTION, formatEsNumber, isProjectionPeriodIso } from '../../../../lib/dmiyc-config';
import PriceAlertCapture from '../../../../components/PriceAlertCapture';
import TerritoryContextBlocks from '../../../../components/TerritoryContextBlocks';
import '../../../editorial.css';

type Props = { params: { slug: string } };

export function generateStaticParams() {
  return territories.distritos.map((d) => ({ slug: d.slug }));
}

export function generateMetadata({ params }: Props): Metadata {
  const distrito = territories.distritos.find((d) => d.slug === params.slug);
  if (!distrito) return { title: 'Distrito no encontrado' };

  const fechaLower = OBSERVED_CUTOFF.labelEs.toLowerCase();
  const hasVenta = distrito.venta_m2 !== null;
  const hasAlq = distrito.alquiler_m2 !== null;
  const ventaTxt = hasVenta ? `${formatEsNumber(distrito.venta_m2!)} €/m² venta` : null;
  const alqTxt = hasAlq ? `${formatEsNumber(distrito.alquiler_m2!)} €/m² alquiler` : null;
  const piso80Venta = hasVenta ? `${formatEsNumber(distrito.venta_m2! * 80, 0)} €` : null;
  const piso80Alq = hasAlq ? `${formatEsNumber(distrito.alquiler_m2! * 80, 0)} €/mes` : null;

  let title: string;
  let description: string;

  if (ventaTxt && alqTxt) {
    title = `Precio del m² en ${distrito.nombre}: ${ventaTxt} · ${alqTxt} (${fechaLower})`;
    description = `Cuánto vale un piso en ${distrito.nombre} (Madrid) en ${fechaLower}: ${ventaTxt}, ${alqTxt} (80 m² desde ${piso80Venta} o ${piso80Alq}). Datos de sus ${distrito.barrios_count} barrios.`;
  } else {
    title = `Precio del m² en ${distrito.nombre} (Madrid): datos y barrios (${fechaLower})`;
    description = `Cuánto vale un piso en ${distrito.nombre} (Madrid) en ${fechaLower}: consulta los precios de oferta por m² en sus ${distrito.barrios_count} barrios.`;
  }

  return {
    title,
    description,
    alternates: { canonical: `/madrid/distrito/${distrito.slug}` },
  };
}

const fmt = (v: number | null, suffix = '') =>
  v === null ? 'Sin muestra suficiente' : `${v.toLocaleString('es-ES')}${suffix}`;

const avg = (vals: (number | null)[]) => {
  const valid = vals.filter((v): v is number => v !== null);
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
};

const pctDiff = (val: number | null, ref: number | null) => {
  if (val === null || ref === null || ref === 0) return null;
  return Math.round(((val - ref) / ref) * 1000) / 10;
};

export default function DistritoSeoPage({ params }: Props) {
  const distrito = territories.distritos.find((d) => d.slug === params.slug);
  if (!distrito) notFound();

  const barrios = territories.barrios.filter((b) => b.cod_distrito === distrito.cod_distrito);
  const madridAlq = avg(territories.distritos.map((d) => d.alquiler_m2));
  const madridVen = avg(territories.distritos.map((d) => d.venta_m2));
  const diffAlq = pctDiff(distrito.alquiler_m2, madridAlq);
  const diffVen = pctDiff(distrito.venta_m2, madridVen);

  const surfaces = [60, 80, 100];
  const compra80 = distrito.venta_m2 ? Math.round(distrito.venta_m2 * 80) : null;
  const alquiler80 = distrito.alquiler_m2 ? Math.round(distrito.alquiler_m2 * 80) : null;
  const paybackYears = distrito.rentabilidad_bruta_pct
    ? Math.round((100 / distrito.rentabilidad_bruta_pct) * 10) / 10
    : null;

  const sortedVenta = [...barrios].filter((b) => b.venta_m2 !== null).sort((a, b) => (b.venta_m2 ?? 0) - (a.venta_m2 ?? 0));
  const topBarrio = sortedVenta[0] ?? null;
  const lowBarrio = sortedVenta[sortedVenta.length - 1] ?? null;
  const isVallecas = distrito.slug === 'puente-de-vallecas' || distrito.slug === 'villa-de-vallecas';
  const puenteVallecas = territories.distritos.find((d) => d.slug === 'puente-de-vallecas');
  const villaVallecas = territories.distritos.find((d) => d.slug === 'villa-de-vallecas');

  const faqItems = [
    {
      q: `¿Cuánto cuesta el metro cuadrado en ${distrito.nombre}, Madrid?`,
      a: `Según las series estadísticas consolidadas de DMIYC (${OBSERVED_CUTOFF.labelEs} · ${OBSERVED_CUTOFF.iso}), el precio de referencia en el distrito de ${distrito.nombre} es de ${fmt(distrito.venta_m2, ' €/m²')} en compraventa y ${fmt(distrito.alquiler_m2, ' €/m²/mes')} en alquiler.`,
    },
    {
      q: `¿Cuánto vale un piso de 80 m² en ${distrito.nombre}?`,
      a: compra80
        ? `Tomando la referencia del distrito (${fmt(distrito.venta_m2, ' €/m²')}), una vivienda tipo de 80 m² en ${distrito.nombre} se sitúa alrededor de ${compra80.toLocaleString('es-ES')} € en compra${alquiler80 ? ` y ${alquiler80.toLocaleString('es-ES')} €/mes en alquiler` : ''}, con variaciones según el barrio concreto.`
        : `Puedes consultar el desglose por cada uno de los ${distrito.barrios_count} barrios del distrito en la tabla superior o en el cuadro de mando de DMIYC.`,
    },
    {
      q: `¿Qué barrio es más caro y cuál es más asequible en ${distrito.nombre}?`,
      a: topBarrio && lowBarrio && topBarrio.cod_barrio !== lowBarrio.cod_barrio
        ? `Dentro de ${distrito.nombre}, ${topBarrio.nombre} registra el valor de compraventa más alto (${fmt(topBarrio.venta_m2, ' €/m²')}), mientras que ${lowBarrio.nombre} presenta la referencia más contenida (${fmt(lowBarrio.venta_m2, ' €/m²')}).`
        : `Puedes explorar la comparativa completa entre los ${distrito.barrios_count} barrios de ${distrito.nombre} en la tabla de esta página.`,
    },
  ];

  return (
    <>
      <SiteHeader />
      <main className="editorial-page">
        <div className="editorial-page__inner">
          <p className="editorial-page__eyebrow">
            <Link href="/madrid/barrios">Madrid</Link> · Distrito {distrito.cod_distrito} · {isProjectionPeriodIso(OBSERVED_CUTOFF.iso) ? 'Estimación' : 'Dato de oferta observado'} ({OBSERVED_CUTOFF.labelEs} · {OBSERVED_CUTOFF.iso})
          </p>
          <h1>Precio de la vivienda en {distrito.nombre}, Madrid</h1>
          <p className="editorial-page__lead">
            En el distrito de <strong>{distrito.nombre}</strong> ({distrito.barrios_count} barrios oficiales), las referencias de oferta observadas ({OBSERVED_CUTOFF.labelEs}) sitúan el alquiler en <strong>{fmt(distrito.alquiler_m2, ' €/m²/mes')}</strong> y la compraventa en <strong>{fmt(distrito.venta_m2, ' €/m²')}</strong>
            {distrito.rentabilidad_bruta_pct ? `, con una rentabilidad bruta estimada del ${distrito.rentabilidad_bruta_pct} %` : ''}. Fuente: {SOURCE_ATTRIBUTION}. Error de referencia en proyecciones a 2 meses ({MODEL_VALIDATION_METRICS.periodo}): ±{MODEL_VALIDATION_METRICS.distrito.venta.maeLabel} en venta y ±{MODEL_VALIDATION_METRICS.distrito.alquiler.maeLabel} en alquiler.
          </p>

          <section className="editorial-page__section">
            <h2>Indicadores clave y posición frente a Madrid</h2>
            <ul>
              <li><strong>Precio de alquiler por m²:</strong> {fmt(distrito.alquiler_m2, ' €/m²/mes')} {diffAlq !== null ? `(${diffAlq >= 0 ? '+' : ''}${diffAlq} % frente a la media de distritos de Madrid)` : ''}</li>
              <li><strong>Precio de compraventa por m²:</strong> {fmt(distrito.venta_m2, ' €/m²')} {diffVen !== null ? `(${diffVen >= 0 ? '+' : ''}${diffVen} % frente a la media de distritos de Madrid)` : ''}</li>
              <li><strong>Rentabilidad bruta estimada:</strong> {fmt(distrito.rentabilidad_bruta_pct, ' % anual')} {paybackYears ? `(retorno bruto teórico en ${paybackYears} años)` : ''}</li>
            </ul>
            <p>
              A diferencia de los portales de anuncios —que reflejan precios de oferta solicitados por los propietarios—, DMIYC separa las series observadas de las proyecciones para que compradores, inquilinos, vendedores e inversores evalúen {distrito.nombre} con referencias estadísticas homogéneas.
            </p>
          </section>

          <section className="editorial-page__section">
            <h2>Estimación de precio por tamaño de vivienda en {distrito.nombre}</h2>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.95rem' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.18)' }}>
                    <th style={{ padding: '0.6rem 0.5rem' }}>Superficie</th>
                    <th style={{ padding: '0.6rem 0.5rem' }}>Alquiler mensual estimado</th>
                    <th style={{ padding: '0.6rem 0.5rem' }}>Precio de compra estimado</th>
                  </tr>
                </thead>
                <tbody>
                  {surfaces.map((m2) => (
                    <tr key={m2} style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                      <td style={{ padding: '0.55rem 0.5rem' }}><strong>Vivienda de {m2} m²</strong></td>
                      <td style={{ padding: '0.55rem 0.5rem' }}>
                        {distrito.alquiler_m2 ? `${Math.round(distrito.alquiler_m2 * m2).toLocaleString('es-ES')} €/mes` : 'Sin muestra suficiente'}
                      </td>
                      <td style={{ padding: '0.55rem 0.5rem' }}>
                        {distrito.venta_m2 ? `${Math.round(distrito.venta_m2 * m2).toLocaleString('es-ES')} €` : 'Sin muestra suficiente'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="editorial-page__section">
            <h2>Barrios del distrito {distrito.nombre} ({barrios.length})</h2>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.95rem' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.18)' }}>
                    <th style={{ padding: '0.6rem 0.5rem' }}>Barrio</th>
                    <th style={{ padding: '0.6rem 0.5rem' }}>Alquiler</th>
                    <th style={{ padding: '0.6rem 0.5rem' }}>Compra / Venta</th>
                    <th style={{ padding: '0.6rem 0.5rem' }}>Rentabilidad bruta</th>
                  </tr>
                </thead>
                <tbody>
                  {barrios.map((b) => (
                    <tr key={b.cod_barrio} style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                      <td style={{ padding: '0.55rem 0.5rem' }}>
                        <Link href={`/madrid/barrio/${b.slug}`}><strong>{b.nombre}</strong></Link>
                      </td>
                      <td style={{ padding: '0.55rem 0.5rem' }}>{fmt(b.alquiler_m2, ' €/m²')}</td>
                      <td style={{ padding: '0.55rem 0.5rem' }}>{fmt(b.venta_m2, ' €/m²')}</td>
                      <td style={{ padding: '0.55rem 0.5rem' }}>{fmt(b.rentabilidad_bruta_pct, ' %')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {isVallecas && puenteVallecas && villaVallecas && (
            <section className="editorial-page__section">
              <h2>¿Cuál es el precio del metro cuadrado en Vallecas: Puente de Vallecas o Villa de Vallecas?</h2>
              <p>
                En el corte de {distrito.periodo} de DMIYC, el metro cuadrado en Vallecas cuesta {fmt(puenteVallecas.venta_m2, ' €/m²')} en compra y {fmt(puenteVallecas.alquiler_m2, ' €/m²/mes')} en alquiler en Puente de Vallecas ({puenteVallecas.rentabilidad_bruta_pct} % de rentabilidad bruta), frente a {fmt(villaVallecas.venta_m2, ' €/m²')} en compra y {fmt(villaVallecas.alquiler_m2, ' €/m²/mes')} en alquiler en Villa de Vallecas ({villaVallecas.rentabilidad_bruta_pct} % de rentabilidad).
              </p>
              <ul>
                <li>
                  <strong><Link href="/madrid/distrito/puente-de-vallecas">Puente de Vallecas</Link> (mayor rentabilidad):</strong> Más asequible en compra ({fmt(puenteVallecas.venta_m2, ' €/m²')}) con alquileres más tensionados ({fmt(puenteVallecas.alquiler_m2, ' €/m²/mes')}), destacando <Link href="/madrid/barrio/numancia">Numancia</Link> y <Link href="/madrid/barrio/entrevias">Entrevías</Link> como extremos.
                </li>
                <li>
                  <strong><Link href="/madrid/distrito/villa-de-vallecas">Villa de Vallecas</Link> (vivienda más reciente):</strong> Precio medio de compra de {fmt(villaVallecas.venta_m2, ' €/m²')}, impulsado por <Link href="/madrid/barrio/ensanche-de-vallecas">Ensanche de Vallecas</Link> frente al <Link href="/madrid/barrio/casco-historico-de-vallecas">Casco Histórico de Vallecas</Link>.
                </li>
              </ul>
            </section>
          )}

          <section className="editorial-page__section">
            <h2>¿Cuánto vale mi piso en {distrito.nombre} y cómo calcularlo con datos reales?</h2>
            <p>
              Según los datos consolidados de DMIYC ({distrito.periodo}), un piso medio de 80 m² en {distrito.nombre} se sitúa en torno a {compra80 ? `${compra80.toLocaleString('es-ES')} €` : 'sin muestra suficiente'} en compraventa ({fmt(distrito.venta_m2, ' €/m²')}) y {alquiler80 ? `${alquiler80.toLocaleString('es-ES')} €/mes` : 'sin muestra suficiente'} en alquiler ({fmt(distrito.alquiler_m2, ' €/m²/mes')}), aunque el valor real cambia según el barrio concreto del distrito.
            </p>
            <ul>
              <li><strong>1. Ubica tu barrio:</strong> Dentro de {distrito.nombre}, {topBarrio ? <>la referencia más alta en compra corresponde a <Link href={`/madrid/barrio/${topBarrio.slug}`}>{topBarrio.nombre}</Link> ({fmt(topBarrio.venta_m2, ' €/m²')})</> : 'puedes revisar cada barrio en la tabla superior'}{lowBarrio && topBarrio && lowBarrio.cod_barrio !== topBarrio.cod_barrio ? <> y la más contenida a <Link href={`/madrid/barrio/${lowBarrio.slug}`}>{lowBarrio.nombre}</Link> ({fmt(lowBarrio.venta_m2, ' €/m²')})</> : ''}.</li>
              <li><strong>2. Ajusta por características propias:</strong> El €/m² es una referencia estadística de zona; el precio final depende de estado de conservación, altura, ascensor, luminosidad, garaje o terraza.</li>
              <li><strong>3. Contrasta tu cifra antes de negociar:</strong> Introduce el importe y la superficie en <Link href="/madrid/veredicto">Comprobar un precio (Veredicto)</Link> para verificar si queda por encima o por debajo de los precios de oferta de {distrito.nombre}. Para hipoteca o herencia, solicita una tasación oficial homologada.</li>
            </ul>
          </section>

          <section className="editorial-page__section">
            <h2>Preguntas frecuentes sobre {distrito.nombre}</h2>
            {faqItems.map((item) => (
              <p key={item.q}>
                <strong>{item.q}</strong><br />
                {item.a}
              </p>
            ))}
          </section>

          <TerritoryContextBlocks kind="distrito" slug={distrito.slug} offerVentaM2={distrito.venta_m2} />

          <PriceAlertCapture zoneName={distrito.nombre} />

          <p className="editorial-page__note">
            Referencia estadística informativa generada a partir de series territoriales del proyecto DMIYC. No constituye tasación oficial ni asesoramiento financiero.
          </p>

          <div className="editorial-page__actions">
            <Link className="editorial-page__button" href="/madrid">Analizar {distrito.nombre} en el cuadro de mando</Link>
            <Link href="/madrid/barrios">Ver los 21 distritos</Link>
            <Link href={`/madrid/veredicto?distrito=${encodeURIComponent(distrito.nombre)}`}>Comprobar un precio en {distrito.nombre}</Link>
          </div>
        </div>
      </main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'BreadcrumbList',
                itemListElement: [
                  { '@type': 'ListItem', position: 1, name: 'Inicio', item: 'https://dmiyc.com/' },
                  { '@type': 'ListItem', position: 2, name: 'Barrios y Distritos', item: 'https://dmiyc.com/madrid/barrios' },
                  { '@type': 'ListItem', position: 3, name: distrito.nombre, item: `https://dmiyc.com/madrid/distrito/${distrito.slug}` },
                ],
              },
              {
                '@type': 'Place',
                name: `${distrito.nombre}, Madrid`,
                containedInPlace: { '@type': 'City', name: 'Madrid' },
              },
              {
                '@type': 'FAQPage',
                mainEntity: faqItems.map((item) => ({
                  '@type': 'Question',
                  name: item.q,
                  acceptedAnswer: { '@type': 'Answer', text: item.a },
                })),
              },
            ],
          }).replace(/</g, '\\u003c'),
        }}
      />
      <SiteFooter />
    </>
  );
}
