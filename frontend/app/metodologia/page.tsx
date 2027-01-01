import type { Metadata } from 'next';
import Link from 'next/link';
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
          <nav className="editorial-breadcrumbs editorial-breadcrumbs--dark" aria-label="Migas de pan">
            <Link href="/">Inicio</Link>
            <span aria-hidden="true">/</span>
            <span>Metodología</span>
          </nav>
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
                <p>
                  Datos del <strong>{SOURCE_ATTRIBUTION}</strong>: serie <strong>{SOURCE_SERIES.alquiler.serieId}</strong> en alquiler y <strong>{SOURCE_SERIES.venta.serieId}</strong> en venta. Corte observado hasta <strong>{OBSERVED_CUTOFF.labelEs}</strong>; desde <strong>{PROJECTION_START.labelEs}</strong> son estimaciones del modelo. Renta de hogares vía INE.
                </p>
              </article>
              <article>
                <span>02</span>
                <h3>Cobertura territorial ({TERRITORIAL_COVERAGE.barriosOficiales} barrios)</h3>
                <p>
                  Cobertura municipal de {TERRITORIAL_COVERAGE.distritosOficiales} distritos y {TERRITORIAL_COVERAGE.barriosOficiales} barrios oficiales: <strong>{TERRITORIAL_COVERAGE.barriosConSerieVenta} con serie en venta</strong> y <strong>{TERRITORIAL_COVERAGE.barriosConSerieAlquiler} en alquiler</strong>. Los barrios sin muestra suficiente muestran tramado y referencia del distrito, nunca ceros inventados.
                </p>
              </article>
              <article>
                <span>03</span>
                <h3>Validación y límites</h3>
                <p>
                  Error validado a horizonte de 2 meses (octubre-noviembre 2026, sin fuga de datos): <strong>{MODEL_VALIDATION_METRICS.barrio.venta.maeLabel}</strong> en venta y <strong>{MODEL_VALIDATION_METRICS.barrio.alquiler.maeLabel}</strong> en alquiler por barrio ({MODEL_VALIDATION_METRICS.distrito.venta.maeLabel} / {MODEL_VALIDATION_METRICS.distrito.alquiler.maeLabel} por distrito). El error crece en horizontes largos; no es tasación.
                </p>
              </article>
            </div>
            <div className="methodology-error-card">
              <div className="methodology-error-card__header">
                <h3>Tabla de error en validación ciega ({MODEL_VALIDATION_METRICS.periodo})</h3>
                <p>Horizonte T+1 / T+2 · {MODEL_VALIDATION_METRICS.notaExplicativa}</p>
              </div>
              <div className="methodology-error-card__table-wrap">
                <table className="methodology-error-table">
                  <thead>
                    <tr>
                      <th>Nivel</th>
                      <th>Mercado</th>
                      <th>Error medio (MAE)</th>
                      <th>Error relativo (MAPE)</th>
                      <th>Muestra (N)</th>
                      <th>Periodo ciego</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td data-label="Nivel">Distrito</td>
                      <td data-label="Mercado">Venta</td>
                      <td data-label="MAE">{MODEL_VALIDATION_METRICS.distrito.venta.maeLabel}</td>
                      <td data-label="MAPE">{MODEL_VALIDATION_METRICS.distrito.venta.mapeLabel}</td>
                      <td data-label="Muestra">{MODEL_VALIDATION_METRICS.distrito.venta.n}</td>
                      <td data-label="Periodo">{MODEL_VALIDATION_METRICS.periodo}</td>
                    </tr>
                    <tr>
                      <td data-label="Nivel">Distrito</td>
                      <td data-label="Mercado">Alquiler</td>
                      <td data-label="MAE">{MODEL_VALIDATION_METRICS.distrito.alquiler.maeLabel}</td>
                      <td data-label="MAPE">{MODEL_VALIDATION_METRICS.distrito.alquiler.mapeLabel}</td>
                      <td data-label="Muestra">{MODEL_VALIDATION_METRICS.distrito.alquiler.n}</td>
                      <td data-label="Periodo">{MODEL_VALIDATION_METRICS.periodo}</td>
                    </tr>
                    <tr>
                      <td data-label="Nivel">Barrio</td>
                      <td data-label="Mercado">Venta</td>
                      <td data-label="MAE">{MODEL_VALIDATION_METRICS.barrio.venta.maeLabel}</td>
                      <td data-label="MAPE">{MODEL_VALIDATION_METRICS.barrio.venta.mapeLabel}</td>
                      <td data-label="Muestra">{MODEL_VALIDATION_METRICS.barrio.venta.n}</td>
                      <td data-label="Periodo">{MODEL_VALIDATION_METRICS.periodo}</td>
                    </tr>
                    <tr>
                      <td data-label="Nivel">Barrio</td>
                      <td data-label="Mercado">Alquiler</td>
                      <td data-label="MAE">{MODEL_VALIDATION_METRICS.barrio.alquiler.maeLabel}</td>
                      <td data-label="MAPE">{MODEL_VALIDATION_METRICS.barrio.alquiler.mapeLabel}</td>
                      <td data-label="Muestra">{MODEL_VALIDATION_METRICS.barrio.alquiler.n}</td>
                      <td data-label="Periodo">{MODEL_VALIDATION_METRICS.periodo}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
