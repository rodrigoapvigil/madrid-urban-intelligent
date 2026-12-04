import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteFooter, SiteHeader } from '../../../../components/SiteChrome';
import territories from '../../../../lib/madrid-seo-territories.json';
import '../../../editorial.css';

type Props = { params: { slug: string } };

export function generateStaticParams() {
  return territories.distritos.map((d) => ({ slug: d.slug }));
}

export function generateMetadata({ params }: Props): Metadata {
  const distrito = territories.distritos.find((d) => d.slug === params.slug);
  if (!distrito) return { title: 'Distrito no encontrado' };

  return {
    title: `Precio vivienda en ${distrito.nombre}, Madrid · Alquiler, compra y m²`,
    description: `Cuánto cuesta el m² en ${distrito.nombre} (Madrid): alquiler (${distrito.alquiler_m2 ?? 'N/D'} €/m²), compraventa (${distrito.venta_m2 ?? 'N/D'} €/m²), rentabilidad y precios en sus ${distrito.barrios_count} barrios.`,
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

  const faqItems = [
    {
      q: `¿Cuánto cuesta el metro cuadrado en ${distrito.nombre}, Madrid?`,
      a: `Según las series estadísticas consolidadas de DMIYC (${distrito.periodo}), el precio de referencia en el distrito de ${distrito.nombre} es de ${fmt(distrito.venta_m2, ' €/m²')} en compraventa y ${fmt(distrito.alquiler_m2, ' €/m²/mes')} en alquiler.`,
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
            <Link href="/madrid/barrios">Madrid</Link> · Distrito {distrito.cod_distrito} · Datos {distrito.periodo}
          </p>
          <h1>Precio de la vivienda en {distrito.nombre}, Madrid</h1>
          <p className="editorial-page__lead">
            En el distrito de <strong>{distrito.nombre}</strong> ({distrito.barrios_count} barrios oficiales), las referencias estadísticas de cierre sitúan el alquiler en <strong>{fmt(distrito.alquiler_m2, ' €/m²/mes')}</strong> y la compraventa en <strong>{fmt(distrito.venta_m2, ' €/m²')}</strong>
            {distrito.rentabilidad_bruta_pct ? `, con una rentabilidad bruta estimada del ${distrito.rentabilidad_bruta_pct} %` : ''}.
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

          <section className="editorial-page__section">
            <h2>Preguntas frecuentes sobre {distrito.nombre}</h2>
            {faqItems.map((item) => (
              <p key={item.q}>
                <strong>{item.q}</strong><br />
                {item.a}
              </p>
            ))}
          </section>

          <p className="editorial-page__note">
            Referencia estadística informativa generada a partir de series territoriales del proyecto DMIYC. No constituye tasación oficial ni asesoramiento financiero.
          </p>

          <div className="editorial-page__actions">
            <Link className="editorial-page__button" href="/madrid">Analizar {distrito.nombre} en el cuadro de mando</Link>
            <Link href="/madrid/barrios">Ver los 21 distritos</Link>
            <Link href="/madrid/veredicto">Comprobar un precio</Link>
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
