import fs from 'fs';
import path from 'path';
import type { Metadata } from 'next';
import MadridLanding from '../components/MadridLanding';
import type { FlowPoint } from '../components/LandingTrend';

export const metadata: Metadata = { alternates: { canonical: '/' } };

const MONTHS = [
  ['Ene', 'Enero 2026'],
  ['Feb', 'Febrero 2026'],
  ['Mar', 'Marzo 2026'],
  ['Abr', 'Abril 2026'],
  ['May', 'Mayo 2026'],
  ['Jun', 'Junio 2026'],
  ['Jul', 'Julio 2026'],
  ['Ago', 'Agosto 2026'],
  ['Sep', 'Septiembre 2026'],
  ['Oct', 'Octubre 2026'],
  ['Nov', 'Noviembre 2026'],
  ['Dic', 'Diciembre 2026'],
] as const;

function loadMadrid2026AlquilerSeries(): FlowPoint[] {
  const base = path.join(process.cwd(), 'public', 'data', '2026', 'alquiler');
  return MONTHS.map(([mes, mesLargo], idx) => {
    const m = idx + 1;
    const raw = JSON.parse(fs.readFileSync(path.join(base, `m-${m}.json`), 'utf8')) as {
      kpis?: Record<string, { precio_m2?: number; is_prediction?: boolean }>;
    };
    const city = raw.kpis?.['Todos|Todos'];
    return {
      mes,
      mesLargo,
      precio: Number((city?.precio_m2 ?? 0).toFixed(2)),
      isPrediction: Boolean(city?.is_prediction ?? m >= 12),
    };
  });
}

export default function Home() {
  const trendData = loadMadrid2026AlquilerSeries();
  return <MadridLanding trendData={trendData} />;
}
