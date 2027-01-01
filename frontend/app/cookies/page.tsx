import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '../../components/SiteChrome';
import '../editorial.css';

export const metadata: Metadata = {
  title: 'Política de Cookies | Datos de Mercado Inmobiliario y Cierres (DMIYC)',
  description: 'Información sobre cookies, almacenamiento local y conexiones de terceros en DMIYC.',
  alternates: { canonical: '/cookies' },
};

export default function CookiesPage() {
  return (
    <>
      <SiteHeader />
      <main className="editorial-page"><div className="editorial-page__inner">
        <nav className="editorial-breadcrumbs" aria-label="Migas de pan">
          <Link href="/">Inicio</Link>
          <span aria-hidden="true">/</span>
          <span>Cookies</span>
        </nav>
        <p className="editorial-page__eyebrow">Transparencia y gestión del navegador</p>
        <h1>Política de Cookies</h1>
        <p className="editorial-page__lead">Última actualización: <strong>27 de diciembre de 2026</strong>.</p>

        <section className="editorial-page__section"><h2>1. Qué utilizamos</h2>
          <p>DMIYC utiliza <strong>Vercel Web Analytics</strong> para obtener métricas agregadas y anónimas de visitas sin instalar cookies ni almacenar identificadores personales en el navegador. Tampoco utiliza cookies de publicidad, seguimiento ni perfilado comercial. Al no instalarse cookies no necesarias, no se muestra un banner de consentimiento de cookies conforme a la LSSI-CE y las directrices de la AEPD.</p>
          <p>La aplicación únicamente puede utilizar almacenamiento técnico local del navegador (<code>sessionStorage</code> o <code>localStorage</code>) para recordar filtros o estado de navegación de la propia herramienta.</p>
        </section>
        <section className="editorial-page__section"><h2>2. Inventario conocido</h2>
          <div className="editorial-page__table-wrap"><table className="editorial-page__table"><thead><tr><th>Elemento</th><th>Proveedor</th><th>Finalidad</th><th>Duración</th></tr></thead><tbody>
            <tr><td>Vercel Web Analytics (sin cookies)</td><td>Vercel Inc.</td><td>Medición agregada y anónima de páginas vistas y rendimiento, sin cookies ni rastreo individual.</td><td>Sin almacenamiento en navegador</td></tr>
            <tr><td><code>sessionStorage</code></td><td>DMIYC</td><td>Recordar filtros y preferencias durante la sesión.</td><td>Hasta cerrar la pestaña</td></tr>
            <tr><td>Cookies técnicas del proveedor</td><td>Vercel / Render o su red de distribución</td><td>Seguridad, entrega y funcionamiento de la infraestructura.</td><td>La fijada por el proveedor</td></tr>
          </tbody></table></div>
          <p>Este inventario debe verificarse en cada despliegue. Si se incorpora una cookie o tecnología no necesaria, deberá bloquearse hasta obtener consentimiento previo y añadirse aquí con proveedor, finalidad, duración y mecanismo de revocación.</p>
        </section>
        <section className="editorial-page__section"><h2>3. Conexiones externas que no son cookies</h2>
          <ul><li><strong>Google Fonts:</strong> el navegador puede conectarse a <code>fonts.googleapis.com</code> y <code>fonts.gstatic.com</code> para descargar tipografías.</li><li><strong>API del proyecto:</strong> las consultas se envían a <code>madrid-urban-api.onrender.com</code>.</li><li><strong>Mapas:</strong> los datos geográficos se cargan desde el propio sitio mediante archivos GeoJSON; no se utilizan Mapbox, OpenStreetMap ni Carto.</li></ul>
        </section>
        <section className="editorial-page__section"><h2>4. Cómo gestionar el almacenamiento</h2>
          <p>Puedes bloquear o eliminar cookies y almacenamiento desde la configuración de tu navegador. Si bloqueas tecnologías necesarias, algunas funciones del cuadro de mando podrían no funcionar correctamente.</p>
          <ul><li><a href="https://support.google.com/chrome/answer/95647" target="_blank" rel="noopener noreferrer">Google Chrome</a></li><li><a href="https://support.mozilla.org/es/kb/habilitar-y-deshabilitar-cookies-sitios-web-rastrear-preferencias" target="_blank" rel="noopener noreferrer">Mozilla Firefox</a></li><li><a href="https://support.apple.com/es-es/guide/safari/sfri11471/mac" target="_blank" rel="noopener noreferrer">Apple Safari</a></li><li><a href="https://support.microsoft.com/es-es/microsoft-edge/eliminar-las-cookies-y-los-datos-de-sitios-en-microsoft-edge" target="_blank" rel="noopener noreferrer">Microsoft Edge</a></li></ul>
        </section>
        <p className="editorial-page__note">Si incorporamos cookies que requieran consentimiento, lo solicitaremos antes de instalarlas y actualizaremos esta política. Contacto: <a href="mailto:privacidad@dmiyc.com">privacidad@dmiyc.com</a>.</p>
      </div></main>
      <SiteFooter />
    </>
  );
}
