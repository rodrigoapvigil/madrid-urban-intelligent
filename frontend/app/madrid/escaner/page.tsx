import type { Metadata } from 'next';
import EscanerAnuncio from '../../../components/EscanerAnuncio';

export const metadata: Metadata = {
  title: 'Escáner de anuncio inmobiliario en Madrid: comprueba si está caro',
  description:
    'Sube una captura o foto de un anuncio de venta o alquiler en Madrid (o introduce precio y m²) y compáralo al instante con la oferta del barrio y el precio de escritura.',
  alternates: { canonical: '/madrid/escaner' },
};

export default function EscanerPage() {
  return <EscanerAnuncio />;
}
