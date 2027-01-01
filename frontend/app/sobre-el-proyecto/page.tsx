import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '../../components/SiteChrome';
import '../editorial.css';

export const metadata: Metadata = {
  title: 'Sobre Datos de Mercado Inmobiliario y Cierres (DMIYC)',
  description: 'Conoce la misión, arquitectura y metodología de Datos de Mercado Inmobiliario y Cierres (DMIYC), un proyecto independiente de análisis del mercado residencial madrileño.',
  alternates: { canonical: '/sobre-el-proyecto' },
};

export default function AboutPage() {
  return (
    <>
      <SiteHeader />
      <main className="editorial-page">
        <div className="editorial-page__inner">
          <nav className="editorial-breadcrumbs" aria-label="Migas de pan">
            <Link href="/">Inicio</Link>
            <span aria-hidden="true">·</span>
            <span>Sobre el proyecto</span>
          </nav>
          <h1>Una lectura objetiva y transparente del mercado de Madrid.</h1>
          <p className="editorial-page__lead">
            <strong>Datos de Mercado Inmobiliario y Cierres (DMIYC)</strong> es una plataforma analítica y de inteligencia territorial independiente concebida para erradicar las asimetrías de información que sufren los ciudadanos en el mercado inmobiliario madrileño. Integra series históricas oficiales, microdatos de transacciones consolidadas y modelización predictiva de machine learning para ofrecer una visión real de los 21 distritos y 131 barrios de la capital.
          </p>

          <section className="editorial-page__section">
            <h2>Nuestra Misión: Series Históricas de Oferta Frente al Ruido</h2>
            <p>
              DMIYC facilita la consulta de datos abiertos y fuentes estadísticas contrastadas. Los datos observados se distinguen de las estimaciones y proyecciones elaboradas por el proyecto, para que el usuario pueda interpretar cada resultado con el contexto adecuado.
            </p>
          </section>

          <section className="editorial-page__section">
            <h2>Qué puedes consultar en DMIYC</h2>
            <p>
              La plataforma articula cuatro perfiles de decisión hiperespecializados:
            </p>
            <ul>
              <li><strong>Alquiler:</strong> Precios de oferta de m², coste medio mensual por tipología de vivienda y evolución temporal.</li>
              <li><strong>Compra:</strong> Ratios de esfuerzo financiero, asequibilidad salarial y detección de zonas con potencial de revalorización.</li>
              <li><strong>Venta:</strong> Volumen de transacciones, liquidez del mercado y precios de oferta para fijar salidas competitivas.</li>
              <li><strong>Inversión:</strong> Rentabilidad bruta y neta estimada, Gross Rent Multiplier (GRM) y matrices de rentabilidad-riesgo.</li>
            </ul>
          </section>

          <section className="editorial-page__section">
            <h2>¿Dónde y con qué herramientas consultar valores inmobiliarios por zona en Madrid?</h2>
            <p>
              Para consultar valores inmobiliarios por zona en Madrid conviene elegir la herramienta según tu objetivo: los portales muestran anuncios sueltos, el Catastro y la Comunidad ofrecen valores fiscales para impuestos, y DMIYC permite consultar series históricas de oferta y rentabilidad en Madrid (125 barrios en venta y 121 en alquiler) sin registro previo.
            </p>
            <ul>
              <li><strong>Impuestos (ITP, Sucesiones, IBI):</strong> Valor de Referencia en la Sede Electrónica del Catastro o sistema SIVA de la Comunidad de Madrid.</li>
              <li><strong>Hipoteca o reparto legal:</strong> Tasación oficial homologada por una sociedad tasadora regulada.</li>
              <li><strong>Precio de oferta publicado:</strong> Portales de anuncios (Idealista, Fotocasa) para ver qué piden los vendedores hoy.</li>
              <li><strong>Referencias estadísticas por barrio en Madrid:</strong> En DMIYC puedes consultar el <Link href="/madrid/barrios">índice de barrios</Link>, explorar series en el <Link href="/madrid">cuadro de mando</Link> o validar un anuncio en <Link href="/madrid/veredicto">Comprobar un precio</Link>.</li>
            </ul>
          </section>

          <section className="editorial-page__section">
            <h2>¿Dónde consultar el cuadro de precios del Ayuntamiento de Madrid?</h2>
            <p>
              Si buscas el cuadro de precios de construcción y obra pública del Ayuntamiento de Madrid, se descarga gratis en el portal municipal madrid.es en formato Presto, BC3 o PDF; si buscas precios de oferta de vivienda por barrio (Banco de Datos del Ayuntamiento de Madrid · datos facilitados por Idealista), puedes consultarlos directamente en el cuadro de mando y el índice territorial de DMIYC.
            </p>
            <ul>
              <li><strong>Cuadro de Precios de Edificación y Urbanización (madrid.es):</strong> Base técnica para proyectos de obra municipal y presupuestos de construcción, complementada por la Base de Precios de la Construcción de la Comunidad de Madrid.</li>
              <li><strong>Series de operaciones de vivienda (DMIYC):</strong> Datos abiertos del Ayuntamiento de Madrid, Comunidad de Madrid e INE agregados por mes, distrito y barrio hasta noviembre de 2026 (con proyección calibrada a 6 meses, diciembre de 2026 a mayo de 2027).</li>
              <li><strong>Consulta directa sin descargas técnicas:</strong> Explora el <Link href="/madrid/barrios">índice de barrios y 21 distritos</Link> o abre el <Link href="/madrid">cuadro de mando interactivo</Link>.</li>
            </ul>
          </section>

          <section className="editorial-page__section">
            <h2>Preguntas Frecuentes sobre DMIYC</h2>
            <p>
              <strong>¿En qué se diferencia DMIYC de portales como Idealista o Fotocasa?</strong><br />
              Los portales muestran anuncios individuales sin contexto histórico ni proyección. DMIYC ordena los precios de oferta observados, series estadísticas del Ayuntamiento e Idealista y ratios de rentabilidad en los 21 distritos de Madrid (125 barrios en venta y 121 en alquiler).
            </p>
            <p>
              <strong>¿Cuántas zonas de Madrid cubre la plataforma?</strong><br />
              DMIYC cubre los 21 distritos municipales y los 131 barrios oficiales de la ciudad de Madrid, tanto en operaciones de alquiler como de compraventa e inversión.
            </p>
            <p>
              <strong>¿Es gratuito consultar los precios por barrio?</strong><br />
              Sí. El acceso al cuadro de mando interactivo, al índice de barrios y al asistente AMBI es público y gratuito, sin registro previo.
            </p>
          </section>

          <section className="editorial-page__section">
            <h2>Acceso Público y Contacto</h2>
            <p>
              La consulta del Cuadro de Mando es pública, libre y gratuita, sin necesidad de registro ni aportación de datos personales. Para sugerencias técnicas o reporte de incidencias:
            </p>
            <p>
              <a href="https://github.com/rodrigoapvigil/madrid-urban-intelligent/issues" target="_blank" rel="noopener noreferrer">
                Canal oficial de incidencias y soporte en GitHub
              </a>
            </p>
          </section>

          <p className="editorial-page__note">
            Las cifras publicadas son referencias estadísticas objetivas y proyecciones basadas en modelos de machine learning. No constituyen asesoramiento financiero ni sustituyen una tasación pericial oficial.
          </p>

          <div className="editorial-page__actions">
            <Link className="editorial-page__button" href="/madrid">Explorar el cuadro de mando</Link>
            <Link href="/madrid/barrios">Índice de barrios</Link>
            <Link href="/preguntas-frecuentes">Preguntas frecuentes</Link>
            <Link href="/metodologia">Consultar metodología</Link>
          </div>
        </div>
      </main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: [
              {
                '@type': 'Question',
                name: '¿En qué se diferencia DMIYC de portales como Idealista o Fotocasa?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'Los portales muestran anuncios individuales sin contexto histórico ni proyección. DMIYC ordena los precios de oferta observados, series estadísticas del Ayuntamiento e Idealista y ratios de rentabilidad en los 21 distritos de Madrid (125 barrios en venta y 121 en alquiler).',
                },
              },
              {
                '@type': 'Question',
                name: '¿Cuántas zonas de Madrid cubre DMIYC?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'DMIYC cubre los 21 distritos municipales y los 131 barrios oficiales de Madrid, con métricas de alquiler, compraventa e inversión.',
                },
              },
              {
                '@type': 'Question',
                name: '¿Es gratuito consultar los precios por barrio en DMIYC?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'Sí, la consulta del cuadro de mando interactivo, el índice territorial de barrios y el asistente AMBI es pública y gratuita.',
                },
              },
            ],
          }).replace(/</g, '\\u003c'),
        }}
      />
      <SiteFooter />
    </>
  );
}
