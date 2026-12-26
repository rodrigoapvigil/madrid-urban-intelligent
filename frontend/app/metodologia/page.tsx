import type { Metadata } from 'next';
import { MethodologySequence } from '../../components/MethodologySequence';
import { SiteFooter, SiteHeader } from '../../components/SiteChrome';
import { MODEL_VALIDATION_METRICS, OBSERVED_CUTOFF, PROJECTION_START, SOURCE_ATTRIBUTION, SOURCE_SERIES, TERRITORIAL_COVERAGE } from '../../lib/dmiyc-config';
import '../editorial.css';

export const metadata: Metadata = {
  title: 'Metodología de precios y estimaciones inmobiliarias',
  description: 'Conoce las fuentes, el tratamiento de series mensuales y la validación de los modelos de precios de vivienda por barrio en Madrid.',
  alternates: { canonical: '/metodologia' },
};

const METHODOLOGY_ASSETS = [
  ['01-extraccion', '01 · Extracción', 'Portales de datos abiertos, Ayuntamiento, Comunidad e Instituto de Estadística.'],
  ['02-transformacion', '02 · Transformación', 'Limpieza, normalización territorial y homogeneización de formatos.'],
  ['03-carga', '03 · Carga', 'Las observaciones reales se almacenan en el DataMart histórico.'],
  ['04-entrenamiento-mayo', '04 · Entrenamiento base', 'Primeros cortes con históricos hasta 2025 y seguimiento de marzo y junio 2026.'],
  ['05-entrenamiento-septiembre', '05 · Reentrenamiento noviembre 2026', 'Reentrenamiento XGBoost con la Nueva Serie homogénea hasta noviembre de 2026.'],
  ['06-validacion', '06 · Validación ciega', 'Evaluación sobre octubre y noviembre de 2026 sin fuga de datos (MAPE 0,8 %–1,9 %).'],
  ['07-datamart', '07 · Histórico real', 'La base analítica no guarda predicciones ni sobrescribe observaciones.'],
  ['08-rag', '08 · Memoria RAG', 'Documentos y conocimiento contrastado convertidos en memoria vectorial.'],
  ['09-ambi', '09 · AMBI', 'El agente conversacional responde usando el contexto recuperado del proyecto.'],
] as const;

const METHODOLOGY_PHASES = [
  ['FASE 01', 'Construir el conocimiento', 'Extraemos, transformamos y cargamos observaciones reales para formar una base trazable.'],
  ['FASE 02', 'Dar inteligencia al dato', 'Entrenamos, reentrenamos y validamos modelos sin dejar que vean el futuro.'],
  ['FASE 03', 'Conversar con contexto', 'La memoria RAG conecta el conocimiento contrastado con las respuestas de AMBI.'],
] as const;

export default function MethodologyPage() {
  return (
    <>
      <SiteHeader />
      <main className="editorial-page editorial-page--methodology">
        <div className="editorial-page__inner">
          <section className="methodology-gallery" aria-labelledby="methodology-gallery-title">
            <div className="methodology-gallery__intro">
              <p className="editorial-page__eyebrow">La anatomía del proyecto</p>
              <h1 id="methodology-gallery-title">Nueve pasos, una misma trazabilidad.</h1>
              <p>Cada imagen representa una pieza concreta del recorrido: desde la fuente pública hasta una respuesta contextualizada de AMBI.</p>
            </div>
            <MethodologySequence assets={METHODOLOGY_ASSETS} phases={METHODOLOGY_PHASES} />
          </section>
          <section className="methodology-facts" aria-labelledby="methodology-facts-title">
            <div className="methodology-facts__heading">
              <span className="editorial-page__eyebrow">Cómo leer el resultado</span>
              <h2 id="methodology-facts-title">Tres reglas antes de interpretar una cifra.</h2>
            </div>
            <div className="methodology-facts__grid">
              <article>
                <span>01</span>
                <h3>Series de oferta observadas</h3>
                <p>Las series históricas proceden del <strong>{SOURCE_ATTRIBUTION}</strong>: en alquiler la serie <strong>{SOURCE_SERIES.alquiler.serieId}</strong> ({SOURCE_SERIES.alquiler.tabla}, {SOURCE_SERIES.alquiler.periodo}) y en venta la serie <strong>{SOURCE_SERIES.venta.serieId}</strong> ({SOURCE_SERIES.venta.tabla}, actualización de {SOURCE_SERIES.venta.serieAnterior}, {SOURCE_SERIES.venta.periodo}). El corte observado llega hasta <strong>{OBSERVED_CUTOFF.labelEs}</strong> ({OBSERVED_CUTOFF.iso}); desde <strong>{PROJECTION_START.labelEs}</strong> ({PROJECTION_START.iso}) son estimaciones del modelo. Los indicadores de renta usan fuentes del INE.</p>
              </article>
              <article>
                <span>02</span>
                <h3>Cobertura territorial ({TERRITORIAL_COVERAGE.barriosOficiales} barrios)</h3>
                <p>Las tablas municipales suman {TERRITORIAL_COVERAGE.unidadesSerieMunicipal} unidades ({TERRITORIAL_COVERAGE.distritosOficiales} distritos + {TERRITORIAL_COVERAGE.barriosOficiales} barrios oficiales). Tienen serie en venta {TERRITORIAL_COVERAGE.barriosConSerieVenta} barrios (quedan fuera sin muestra {TERRITORIAL_COVERAGE.barriosExcluidosSinSerie.join(', ')}) y {TERRITORIAL_COVERAGE.barriosConSerieAlquiler} en alquiler (además sin muestra {TERRITORIAL_COVERAGE.barriosAdicionalesSinAlquiler.join(', ')}). El código es Apache License 2.0.</p>
              </article>
              <article>
                <span>03</span>
                <h3>Validación y límites</h3>
                <p>{MODEL_VALIDATION_METRICS.notaExplicativa} En términos llanos: el precio de oferta observado puede situarse alrededor de {MODEL_VALIDATION_METRICS.barrio.venta.maeLabel} por encima o por debajo en venta por barrio ({MODEL_VALIDATION_METRICS.distrito.venta.maeLabel} por distrito) y {MODEL_VALIDATION_METRICS.barrio.alquiler.maeLabel} en alquiler por barrio ({MODEL_VALIDATION_METRICS.distrito.alquiler.maeLabel} por distrito). Una estimación estadística no es una tasación ni garantiza precios futuros.</p>
              </article>
            </div>
            <div style={{ marginTop: '1.5rem', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.92rem' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.18)' }}>
                    <th style={{ padding: '0.55rem 0.5rem' }}>Nivel</th>
                    <th style={{ padding: '0.55rem 0.5rem' }}>Mercado</th>
                    <th style={{ padding: '0.55rem 0.5rem' }}>Error medio (MAE)</th>
                    <th style={{ padding: '0.55rem 0.5rem' }}>Error relativo (MAPE)</th>
                    <th style={{ padding: '0.55rem 0.5rem' }}>Muestra (N)</th>
                    <th style={{ padding: '0.55rem 0.5rem' }}>Periodo ciego</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                    <td style={{ padding: '0.5rem' }}>Distrito</td>
                    <td style={{ padding: '0.5rem' }}>Venta</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.distrito.venta.maeLabel}</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.distrito.venta.mapeLabel}</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.distrito.venta.n}</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.periodo}</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                    <td style={{ padding: '0.5rem' }}>Distrito</td>
                    <td style={{ padding: '0.5rem' }}>Alquiler</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.distrito.alquiler.maeLabel}</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.distrito.alquiler.mapeLabel}</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.distrito.alquiler.n}</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.periodo}</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                    <td style={{ padding: '0.5rem' }}>Barrio</td>
                    <td style={{ padding: '0.5rem' }}>Venta</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.barrio.venta.maeLabel}</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.barrio.venta.mapeLabel}</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.barrio.venta.n}</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.periodo}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '0.5rem' }}>Barrio</td>
                    <td style={{ padding: '0.5rem' }}>Alquiler</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.barrio.alquiler.maeLabel}</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.barrio.alquiler.mapeLabel}</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.barrio.alquiler.n}</td>
                    <td style={{ padding: '0.5rem' }}>{MODEL_VALIDATION_METRICS.periodo}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
