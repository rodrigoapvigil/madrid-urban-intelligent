'use client';

import { useMemo, useState } from 'react';
import { OBSERVED_CUTOFF, PROJECTION_START, SOURCE_ATTRIBUTION, formatEsNumber } from '../lib/dmiyc-config';

export type FlowPoint = {
  mes: string;
  mesLargo: string;
  precio: number;
  isPrediction: boolean;
};

type LandingTrendProps = {
  data?: FlowPoint[];
  highlightMode?: 'real' | 'prediction' | 'all';
};

export default function LandingTrend({ data = [], highlightMode = 'all' }: LandingTrendProps) {
  const points = data.length > 0 ? data : [{ mes: 'Nov', mesLargo: 'Noviembre 2026', precio: 21.81, isPrediction: false }];
  const [activeIdx, setActiveIdx] = useState<number>(Math.max(0, points.length - 2));

  const chart = useMemo(() => {
    const min = 20;
    const max = 22.5;
    const width = 640;
    const height = 210;
    const padX = 46;
    const padY = 28;

    const coords = points.map((pt, i) => {
      const denom = Math.max(1, points.length - 1);
      const x = padX + (i / denom) * (width - padX * 2);
      const y = height - padY - ((pt.precio - min) / (max - min)) * (height - padY * 2);
      return { ...pt, x, y };
    });

    const firstPredIdx = coords.findIndex((c) => c.isPrediction);
    const lastObsIdx = firstPredIdx > 0 ? firstPredIdx - 1 : coords.length - 1;
    const realPoints = coords.slice(0, lastObsIdx + 1);
    const realPath = realPoints.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const areaPath = `${realPath} L${realPoints[realPoints.length - 1].x.toFixed(1)} ${height - padY} L${realPoints[0].x.toFixed(1)} ${height - padY} Z`;

    const predPoints = coords.slice(lastObsIdx);
    const predPath = predPoints.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

    return { coords, realPath, areaPath, predPath };
  }, [points]);

  const activePoint = chart.coords[Math.min(activeIdx, chart.coords.length - 1)] ?? chart.coords[0];
  const tooltipX = Math.min(520, Math.max(120, activePoint.x));
  const tooltipY = Math.max(40, activePoint.y - 16);

  return (
    <div className="mi-trend" aria-labelledby="mi-trend-title">
      <div className="mi-trend__heading">
        <div>
          <p className="mi-kicker mi-kicker--muted">Alquiler en Madrid · Serie 2026</p>
          <h3 id="mi-trend-title">Evolución mensual de precios</h3>
        </div>
        <div className="mi-trend__badge">Corte {OBSERVED_CUTOFF.shortLabelEs}</div>
      </div>

      <div className="mi-trend__legend" aria-hidden="true">
        <span style={{ opacity: highlightMode === 'prediction' ? 0.45 : 1 }}>
          <i className="mi-dot mi-dot--blue" /> Precio de oferta observado (hasta {OBSERVED_CUTOFF.shortLabelEs})
        </span>
        <span style={{ opacity: highlightMode === 'real' ? 0.45 : 1 }}>
          <i className="mi-dot mi-dot--forecast" /> Proyección del modelo (desde {PROJECTION_START.shortLabelEs})
        </span>
      </div>

      <svg
        className="mi-trend__chart"
        viewBox="0 0 640 235"
        role="img"
        aria-label="Evolución mensual del alquiler en Madrid en 2026: observado hasta noviembre y proyección en diciembre"
      >
        <defs>
          <linearGradient id="trendGlow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00F0FF" stopOpacity="0.25" />
            <stop offset="65%" stopColor="#002D54" stopOpacity="0.10" />
            <stop offset="100%" stopColor="#011024" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {[0, 1, 2, 3].map((index) => {
          const y = 28 + index * 51;
          const value = (22.5 - index * 0.83).toFixed(1).replace('.', ',');
          return (
            <g key={index}>
              <line x1="40" x2="600" y1={y} y2={y} className="mi-trend__gridline" />
              <text x="34" y={y + 4} textAnchor="end" className="mi-trend__y-label">
                {value} €
              </text>
            </g>
          );
        })}

        <path d={chart.areaPath} fill="url(#trendGlow)" style={{ opacity: highlightMode === 'prediction' ? 0.3 : 1 }} />
        <path d={chart.realPath} className="mi-trend__real-line" style={{ opacity: highlightMode === 'prediction' ? 0.35 : 1 }} />
        <path d={chart.predPath} className="mi-trend__prediction-line" style={{ opacity: highlightMode === 'real' ? 0.35 : 1 }} />

        {chart.coords.map((pt, idx) => (
          <g key={pt.mes}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r={activeIdx === idx ? 6.5 : pt.isPrediction ? 4 : 4.5}
              className={pt.isPrediction ? 'mi-trend__forecast-point' : 'mi-trend__real-point'}
            />
            <circle
              cx={pt.x}
              cy={pt.y}
              r={16}
              fill="transparent"
              style={{ cursor: 'pointer' }}
              tabIndex={0}
              aria-label={`${pt.mesLargo}: ${formatEsNumber(pt.precio, 2)} €/m² (${pt.isPrediction ? 'Proyección' : 'Observado'})`}
              onMouseEnter={() => setActiveIdx(idx)}
              onFocus={() => setActiveIdx(idx)}
              onClick={() => setActiveIdx(idx)}
              onTouchStart={() => setActiveIdx(idx)}
            />
          </g>
        ))}

        {/* Tooltip activo */}
        <g transform={`translate(${tooltipX}, ${tooltipY})`} pointerEvents="none">
          <rect
            x="-92"
            y="-34"
            width="184"
            height="30"
            rx="6"
            fill="rgba(2, 20, 43, 0.94)"
            stroke={activePoint.isPrediction ? '#F59E0B' : '#00F0FF'}
            strokeWidth="1"
          />
          <text x="0" y="-15" textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="600">
            {activePoint.mes}: {formatEsNumber(activePoint.precio, 2)} €/m² ({activePoint.isPrediction ? 'Proy.' : 'Obs.'})
          </text>
        </g>

        {points.map((pt, i) => {
          const x = 46 + (i / Math.max(1, points.length - 1)) * 548;
          return (
            <text key={pt.mes} x={x} y="218" textAnchor="middle" className="mi-trend__x-label">
              {pt.mes}
            </text>
          );
        })}
      </svg>

      <div className="mi-trend__caption">
        <span>Madrid · {SOURCE_ATTRIBUTION}</span>
        <span>Toca o pasa por un mes para ver el dato</span>
      </div>
    </div>
  );
}
