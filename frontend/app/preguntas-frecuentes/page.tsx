import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '../../components/SiteChrome';
import territories from '../../lib/madrid-seo-territories.json';
import '../editorial.css';

export const metadata: Metadata = {
  title: 'Preguntas frecuentes y estado del mercado inmobiliario en Madrid',
  description:
    'Respuestas claras sobre cómo está el mercado inmobiliario en Madrid, precios de oferta por distrito y barrio, rentabilidad del alquiler y cómo usar DMIYC.',
  alternates: { canonical: '/preguntas-frecuentes' },
};

const avg = (vals: (number | null)[]) => {
  const valid = vals.filter((v): v is number => v !== null);
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
};

export default function PreguntasFrecuentesPage() {
  const { distritos, barrios, source_period } = territories;
  const avgVenta = Math.round(avg(distritos.map((d) => d.venta_m2)) ?? 0);
  const avgAlquiler = Math.round((avg(distritos.map((d) => d.alquiler_m2)) ?? 0) * 100) / 100;

  const faqs = [
    {
      q: '¿Cómo está el mercado inmobiliario en Madrid según los últimos datos?',
      a: `El mercado residencial de Madrid en ${source_period} promedia ${avgVenta.toLocaleString('es-ES')} €/m² en compraventa y ${avgAlquiler.toLocaleString('es-ES')} €/m² al mes en alquiler entre sus 21 distritos, con una fuerte polarización entre los barrios céntricos de mayor precio y los distritos del sur y sureste que lideran la rentabilidad bruta del alquiler.`,
    },
    {
      q: '¿Cuál es el precio del metro cuadrado en Vallecas: Puente de Vallecas o Villa de Vallecas?',
      a: 'En el corte de junio de 2026 de DMIYC, Puente de Vallecas registra 3.391 €/m² en compra y 19,92 €/m²/mes en alquiler (7,05 % de rentabilidad bruta), frente a 3.829 €/m² en compra y 17,85 €/m²/mes en alquiler en Villa de Vallecas (5,59 % de rentabilidad).',
    },
    {
      q: '¿Cómo saber cuánto vale mi piso en Madrid frente a los anuncios de portales?',
      a: 'Los portales muestran precios de oferta solicitados por los vendedores. En DMIYC puedes consultar la referencia estadística de tu distrito o barrio y comprobar si un importe concreto está caro o en mercado usando la herramienta Comprobar un precio (Veredicto).',
    },
    {
      q: '¿Dónde consultar el cuadro de precios del Ayuntamiento de Madrid?',
      a: 'El Cuadro de Precios de Edificación y Urbanización para obra pública se descarga gratis en madrid.es (Presto, BC3 o PDF), mientras que las referencias estadísticas de precios de vivienda por barrio y distrito se consultan directamente en DMIYC.',
    },
    {
      q: '¿Es gratuito consultar DMIYC y qué diferencia hay con una tasación oficial?',
      a: 'Sí, la consulta del cuadro de mando, las fichas de los barrios (125 en venta y 121 en alquiler) y el asistente AMBI es gratuita y sin registro. Las cifras de DMIYC son referencias estadísticas objetivas y no sustituyen a una tasación oficial homologada para hipoteca o trámites legales.',
    },
  ];

  return (
    <>
      <SiteHeader />
      <main className="editorial-page">
        <div className="editorial-page__inner">
          <nav className="editorial-breadcrumbs" aria-label="Migas de pan">
            <Link href="/">Inicio</Link>
            <span aria-hidden="true">/</span>
            <span>Preguntas frecuentes</span>
          </nav>
          <p className="editorial-page__eyebrow">Preguntas frecuentes · Madrid {source_period}</p>
          <h1>Preguntas frecuentes sobre el mercado inmobiliario de Madrid y DMIYC</h1>
          <p className="editorial-page__lead">
            Respuestas directas basadas en los datos consolidados de los {distritos.length} distritos y {barrios.length} barrios de Madrid ({source_period}).
          </p>

          <section className="editorial-page__section">
            <h2>¿Cómo está el mercado inmobiliario en Madrid según los últimos datos?</h2>
            <p>{faqs[0].a}</p>
            <ul>
              <li>
                <strong>Zonas <em>prime</em> con mayor precio de compra:</strong> Barrios de Salamanca y Chamberí encabezan el valor por m², con <Link href="/madrid/barrio/recoletos">Recoletos</Link> (11.111 €/m²), <Link href="/madrid/barrio/castellana">Castellana</Link> (11.093 €/m²), <Link href="/madrid/barrio/lista">Lista</Link> (10.612 €/m²), <Link href="/madrid/barrio/almagro">Almagro</Link> (10.582 €/m²) y <Link href="/madrid/barrio/goya">Goya</Link> (10.390 €/m²).
              </li>
              <li>
                <strong>Distritos del sur y sureste con mayor rentabilidad bruta:</strong> <Link href="/madrid/barrio/villaverde-alto-casco-historico-de-villaverde">Villaverde Alto</Link> (7,85 %), <Link href="/madrid/barrio/numancia">Numancia</Link> (7,55 %) y <Link href="/madrid/barrio/san-diego">San Diego</Link> (7,22 %) en Puente de Vallecas, o <Link href="/madrid/barrio/almendrales">Almendrales</Link> (7,13 %) en Usera ofrecen mayor retorno bruto anual.
              </li>
              <li>
                <strong>Cómo consultar tu caso concreto:</strong> Explora tu zona en el <Link href="/madrid">cuadro de mando</Link>, compara una oferta en <Link href="/madrid/veredicto">Comprobar un precio</Link> o revisa nuestras fuentes en <Link href="/metodologia">Metodología</Link>.
              </li>
            </ul>
          </section>

          <section className="editorial-page__section">
            <h2>Dudas habituales sobre precios, distritos y uso de DMIYC</h2>
            {faqs.slice(1).map((item) => (
              <p key={item.q}>
                <strong>{item.q}</strong><br />
                {item.a}
              </p>
            ))}
          </section>

          <section className="editorial-page__section">
            <h2>Acceso directo a los 21 distritos de Madrid</h2>
            <p style={{ lineHeight: 1.8 }}>
              {distritos.map((d, idx) => (
                <span key={d.cod_distrito}>
                  <Link href={`/madrid/distrito/${d.slug}`}>{d.nombre}</Link>
                  {idx < distritos.length - 1 ? ' · ' : ''}
                </span>
              ))}
            </p>
          </section>

          <div className="editorial-page__actions">
            <Link className="editorial-page__button" href="/madrid">Explorar el cuadro de mando</Link>
            <Link href="/madrid/barrios">Índice de barrios</Link>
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
                  { '@type': 'ListItem', position: 2, name: 'Preguntas frecuentes', item: 'https://dmiyc.com/preguntas-frecuentes' },
                ],
              },
              {
                '@type': 'FAQPage',
                mainEntity: faqs.map((item) => ({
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
