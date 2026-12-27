import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteFooter, SiteHeader } from '../../../../components/SiteChrome';
import territories from '../../../../lib/madrid-seo-territories.json';
import { MODEL_VALIDATION_METRICS, OBSERVED_CUTOFF, SOURCE_ATTRIBUTION, isProjectionPeriodIso } from '../../../../lib/dmiyc-config';
import '../../../editorial.css';

type Props = { params: { slug: string } };

export function generateStaticParams() {
  return territories.barrios.map((b) => ({ slug: b.slug }));
}

export function generateMetadata({ params }: Props): Metadata {
  const barrio = territories.barrios.find((b) => b.slug === params.slug);
  if (!barrio) return { title: 'Barrio no encontrado' };

  return {
    title: `Precio vivienda en ${barrio.nombre} (${barrio.distrito}, Madrid)`,
    description: `Cuánto vale el m² en ${barrio.nombre} (${barrio.distrito}, Madrid): alquiler (${barrio.alquiler_m2 ?? 'N/D'} €/m²), compra (${barrio.venta_m2 ?? 'N/D'} €/m²), pisos de 60-100 m² y rentabilidad.`,
    alternates: { canonical: `/madrid/barrio/${barrio.slug}` },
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

export default function BarrioSeoPage({ params }: Props) {
  const barrio = territories.barrios.find((b) => b.slug === params.slug);
  if (!barrio) notFound();

  const distrito = territories.distritos.find((d) => d.cod_distrito === barrio.cod_distrito);
  const siblings = territories.barrios.filter(
    (b) => b.cod_distrito === barrio.cod_distrito && b.cod_barrio !== barrio.cod_barrio
  );

  const madridAlq = avg(territories.distritos.map((d) => d.alquiler_m2));
  const madridVen = avg(territories.distritos.map((d) => d.venta_m2));

  const diffDistAlq = pctDiff(barrio.alquiler_m2, distrito?.alquiler_m2 ?? null);
  const diffDistVen = pctDiff(barrio.venta_m2, distrito?.venta_m2 ?? null);
  const diffMadAlq = pctDiff(barrio.alquiler_m2, madridAlq);
  const diffMadVen = pctDiff(barrio.venta_m2, madridVen);

  const surfaces = [60, 80, 100];
  const compra80 = barrio.venta_m2 ? Math.round(barrio.venta_m2 * 80) : null;
  const alquiler80 = barrio.alquiler_m2 ? Math.round(barrio.alquiler_m2 * 80) : null;
  const paybackYears = barrio.rentabilidad_bruta_pct
    ? Math.round((100 / barrio.rentabilidad_bruta_pct) * 10) / 10
    : null;

  const faqItems = [
    {
      q: `¿Cuánto cuesta el metro cuadrado en ${barrio.nombre}, Madrid?`,
      a: `Según los últimos datos consolidados de DMIYC (${OBSERVED_CUTOFF.labelEs} · ${OBSERVED_CUTOFF.iso}), el precio de referencia en ${barrio.nombre} (${barrio.distrito}) es de ${fmt(barrio.venta_m2, ' €/m²')} en compraventa y ${fmt(barrio.alquiler_m2, ' €/m²/mes')} en alquiler.`,
    },
    {
      q: `¿Cuánto cuesta un piso de 80 m² en ${barrio.nombre}?`,
      a: compra80
        ? `Con la referencia actual de ${fmt(barrio.venta_m2, ' €/m²')}, un piso de 80 m² en ${barrio.nombre} se sitúa en torno a ${compra80.toLocaleString('es-ES')} € en compra${alquiler80 ? ` y ${alquiler80.toLocaleString('es-ES')} €/mes en alquiler` : ''}.`
        : `La referencia del distrito de ${barrio.distrito} es de ${fmt(distrito?.venta_m2 ?? null, ' €/m²')} en compra y ${fmt(distrito?.alquiler_m2 ?? null, ' €/m²/mes')} en alquiler.`,
    },
    {
      q: `¿Cómo saber si un piso en ${barrio.nombre} está caro frente al mercado real?`,
      a: `Los portales muestran precios de oferta solicitados por el vendedor, no escrituras notariales finales. Puedes introducir el importe del anuncio en la herramienta Comprobar un precio (Veredicto) de DMIYC para contrastarlo con el histórico de oferta de ${barrio.nombre} y ${barrio.distrito}.`,
    },
  ];

  return (
    <>
      <SiteHeader />
      <main className="editorial-page">
        <div className="editorial-page__inner">
          <p className="editorial-page__eyebrow">
            <Link href="/madrid/barrios">Madrid</Link> ·{' '}
            <Link href={`/madrid/distrito/${barrio.distrito_slug}`}>{barrio.distrito}</Link> · {isProjectionPeriodIso(OBSERVED_CUTOFF.iso) ? 'Estimación' : 'Dato de oferta observado'} ({OBSERVED_CUTOFF.labelEs} · {OBSERVED_CUTOFF.iso})
          </p>
          <h1>Precio de la vivienda en {barrio.nombre} ({barrio.distrito}, Madrid)</h1>
          <p className="editorial-page__lead">
            En el barrio de <strong>{barrio.nombre}</strong> (distrito de {barrio.distrito}), la referencia de oferta observada ({OBSERVED_CUTOFF.labelEs}) sitúa el alquiler en <strong>{fmt(barrio.alquiler_m2, ' €/m²/mes')}</strong> y la compraventa en <strong>{fmt(barrio.venta_m2, ' €/m²')}</strong>
            {barrio.rentabilidad_bruta_pct ? `, equivalente a una rentabilidad bruta estimada del ${barrio.rentabilidad_bruta_pct} %` : ''}. Fuente: {SOURCE_ATTRIBUTION}. Error de referencia en proyecciones a 2 meses ({MODEL_VALIDATION_METRICS.periodo}): ±{MODEL_VALIDATION_METRICS.barrio.venta.maeLabel} en venta y ±{MODEL_VALIDATION_METRICS.barrio.alquiler.maeLabel} en alquiler.
          </p>

          <section className="editorial-page__section">
            <h2>Datos de alquiler, compra y rentabilidad en {barrio.nombre}</h2>
            <ul>
              <li>
                <strong>Alquiler medio por m²:</strong> {fmt(barrio.alquiler_m2, ' €/m²/mes')}{' '}
                {diffDistAlq !== null ? `(${diffDistAlq >= 0 ? '+' : ''}${diffDistAlq} % frente a ${barrio.distrito}` : ''}
                {diffMadAlq !== null ? `${diffDistAlq !== null ? '; ' : '('}${diffMadAlq >= 0 ? '+' : ''}${diffMadAlq} % frente a la media de Madrid)` : diffDistAlq !== null ? ')' : ''}
              </li>
              <li>
                <strong>Compra / venta por m²:</strong> {fmt(barrio.venta_m2, ' €/m²')}{' '}
                {diffDistVen !== null ? `(${diffDistVen >= 0 ? '+' : ''}${diffDistVen} % frente a ${barrio.distrito}` : ''}
                {diffMadVen !== null ? `${diffDistVen !== null ? '; ' : '('}${diffMadVen >= 0 ? '+' : ''}${diffMadVen} % frente a la media de Madrid)` : diffDistVen !== null ? ')' : ''}
              </li>
              <li>
                <strong>Rentabilidad bruta estimada:</strong> {fmt(barrio.rentabilidad_bruta_pct, ' % anual')}{' '}
                {paybackYears ? `(retorno bruto teórico en ${paybackYears} años)` : ''}
              </li>
              {distrito && (
                <li>
                  <strong>Referencia del distrito ({distrito.nombre}):</strong> Alquiler {fmt(distrito.alquiler_m2, ' €/m²')} · Compra {fmt(distrito.venta_m2, ' €/m²')}
                </li>
              )}
            </ul>
            <p>
              Esta lectura permite evaluar si un anuncio en {barrio.nombre} está alineado con los precios de oferta observados en su entorno o si incorpora sobreprecio respecto a la media de {barrio.distrito} y del conjunto de Madrid.
            </p>
          </section>

          <section className="editorial-page__section">
            <h2>Precio estimado según superficie en {barrio.nombre}</h2>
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
                      <td style={{ padding: '0.55rem 0.5rem' }}><strong>Piso de {m2} m²</strong></td>
                      <td style={{ padding: '0.55rem 0.5rem' }}>
                        {barrio.alquiler_m2 ? `${Math.round(barrio.alquiler_m2 * m2).toLocaleString('es-ES')} €/mes` : 'Sin muestra suficiente'}
                      </td>
                      <td style={{ padding: '0.55rem 0.5rem' }}>
                        {barrio.venta_m2 ? `${Math.round(barrio.venta_m2 * m2).toLocaleString('es-ES')} €` : 'Sin muestra suficiente'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="editorial-page__section">
            <h2>Preguntas frecuentes sobre {barrio.nombre}</h2>
            {faqItems.map((item) => (
              <p key={item.q}>
                <strong>{item.q}</strong><br />
                {item.a}
              </p>
            ))}
          </section>

          {siblings.length > 0 && (
            <section className="editorial-page__section">
              <h2>Otros barrios de {barrio.distrito}</h2>
              <p style={{ lineHeight: 1.8 }}>
                {siblings.map((s, idx) => (
                  <span key={s.cod_barrio}>
                    <Link href={`/madrid/barrio/${s.slug}`}>{s.nombre}</Link>
                    {idx < siblings.length - 1 ? ' · ' : ''}
                  </span>
                ))}
              </p>
            </section>
          )}

          <p className="editorial-page__note">
            Referencia estadística informativa generada a partir de series territoriales del proyecto DMIYC. No constituye tasación oficial ni asesoramiento financiero.
          </p>

          <div className="editorial-page__actions">
            <Link className="editorial-page__button" href="/madrid">Explorar {barrio.nombre} en el dashboard</Link>
            <Link href="/madrid/veredicto">Analizar una oferta</Link>
            <Link href={`/madrid/distrito/${barrio.distrito_slug}`}>Distrito {barrio.distrito}</Link>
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
                  { '@type': 'ListItem', position: 2, name: 'Barrios', item: 'https://dmiyc.com/madrid/barrios' },
                  { '@type': 'ListItem', position: 3, name: barrio.distrito, item: `https://dmiyc.com/madrid/distrito/${barrio.distrito_slug}` },
                  { '@type': 'ListItem', position: 4, name: barrio.nombre, item: `https://dmiyc.com/madrid/barrio/${barrio.slug}` },
                ],
              },
              {
                '@type': 'Place',
                name: `${barrio.nombre}, ${barrio.distrito}, Madrid`,
                containedInPlace: { '@type': 'AdministrativeArea', name: barrio.distrito },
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
