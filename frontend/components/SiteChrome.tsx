'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import type { ReactNode } from 'react';
import { ArrowUpRight, ChevronDown, Compass, Linkedin, X } from 'lucide-react';
import './TrustArchitecture.css';
import { PRICE_ANALYSIS_LABEL } from '../lib/product-copy';

type SiteHeaderProps = {
  activePath?: string;
  children?: ReactNode;
  mobileAction?: ReactNode;
  desktopAction?: ReactNode;
  profileTabs?: { id: string; label: string }[];
  activeProfileId?: string;
  onSelectProfile?: (id: string) => void;
  ctaText?: string;
  ctaHref?: string;
  appearance?: 'default' | 'aurora';
  compactBrand?: boolean;
  onOpenMethodology?: () => void;
  topBar?: ReactNode;
};

export function SiteHeader({
  activePath,
  children,
  mobileAction,
  desktopAction,
  profileTabs,
  activeProfileId,
  onSelectProfile,
  ctaText,
  ctaHref,
  appearance = 'default',
  compactBrand = false,
  onOpenMethodology,
  topBar,
}: SiteHeaderProps) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  // Sync scroll state (> 8px) to set --header-h (100px at rest, 84px compact)
  useEffect(() => {
    const handleScroll = () => {
      const scrolled = window.scrollY > 8;
      setIsScrolled(scrolled);
      document.documentElement.style.setProperty('--header-h', scrolled ? '84px' : '100px');
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    if (isMobileMenuOpen) {
      document.body.style.overflow = 'hidden';
      document.body.style.touchAction = 'none';
    } else {
      document.body.style.overflow = '';
      document.body.style.touchAction = '';
    }
    return () => {
      document.body.style.overflow = '';
      document.body.style.touchAction = '';
    };
  }, [isMobileMenuOpen]);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const effectiveCtaHref = ctaHref || (activePath === '/madrid' ? '/madrid/veredicto' : '/contacto');
  const effectiveCtaText = ctaText || (activePath === '/madrid' ? PRICE_ANALYSIS_LABEL : 'Colabora con nosotros');

  return (
    <>
      <div className={`mi-header-container site-header-container${appearance === 'aurora' ? ' site-header-container--aurora' : ''}${isScrolled ? ' is-scrolled' : ''}`}>
        {topBar && (
          <div className="mi-header-topbar">
            {topBar}
          </div>
        )}
        <header className={`mi-header site-header${appearance === 'aurora' ? ' site-header--aurora' : ''}${compactBrand ? ' site-header--compact-brand' : ''}${isScrolled ? ' is-scrolled' : ''}`} role="banner">
        {/* Brand: Logo + Title */}
        <Link href="/" className="mi-brand site-brand" aria-label={compactBrand ? 'DMIYC, inicio' : 'DMIYC - Datos de Mercado Inmobiliario y Cierres'}>
          <span className="mi-brand__mark">
            <Image src="/dmiyc-logo-glow-transparent.webp" alt="DMIYC" width={40} height={40} priority unoptimized />
          </span>
          <span className="mi-brand__text">
            <strong className="mi-brand__acronym">DMIYC</strong>
            {!compactBrand && !isScrolled && <small className="mi-brand__subtitle">DATOS DE MERCADO INMOBILIARIO Y CIERRES</small>}
          </span>
        </Link>

        {/* Desktop Navigation (hidden on mobile) */}
        {profileTabs && profileTabs.length > 0 ? (
          <nav className="mi-nav site-navigation mi-nav--profiles" aria-label="Perfiles de mercado">
            <div className="mi-nav__profile-pill-group">
              {profileTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-profile-tab={tab.id}
                  className={`mi-nav__profile-pill ${activeProfileId === tab.id ? 'active' : ''}`}
                  onClick={() => onSelectProfile?.(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </nav>
        ) : children ? (
          <nav className="mi-nav site-navigation" aria-label="Navegación">{children}</nav>
        ) : (
          <nav className="mi-nav site-navigation" aria-label="Navegación principal">
            {compactBrand ? (
              <details className="mi-nav-dropdown">
                <summary>Plataforma <ChevronDown size={13} aria-hidden="true" /></summary>
                <div className="mi-nav-dropdown__menu">
                  <Link href="/madrid?profile=alquiler">Alquiler</Link>
                  <Link href="/madrid?profile=compra">Compra</Link>
                  <Link href="/madrid?profile=venta">Venta</Link>
                  <Link href="/madrid?profile=inversion">Inversión</Link>
                </div>
              </details>
            ) : <Link href="/madrid">Plataforma</Link>}
            <Link href="/#impacto">A quién ayuda</Link>
            <Link href="/madrid/chat" className={activePath === '/madrid/chat' ? 'active' : ''}>Asistente AMBI</Link>
            <Link href="/madrid/veredicto" className={activePath === '/madrid/veredicto' ? 'active' : ''}>{PRICE_ANALYSIS_LABEL}</Link>
          </nav>
        )}

        {/* Header action slot; the dashboard can place its shared period control here. */}
        <div className="mi-header__actions-wrap" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {desktopAction ? <div className="mi-header__desktop-action">{desktopAction}</div> : <Link
            href={effectiveCtaHref}
            className={`mi-header__cta${effectiveCtaHref === '/contacto' ? ' mi-header__cta--secondary' : ''}`}
          >
            {effectiveCtaText}
          </Link>}
        </div>

        {mobileAction && <div className="mi-header__mobile-action">{mobileAction}</div>}

        {/* Mobile Hamburger Button (Auros style: visible only on mobile / small screens) */}
        <button
          type="button"
          className={`mi-header__menu-btn ${isMobileMenuOpen ? 'is-active' : ''}`}
          aria-label={isMobileMenuOpen ? 'Cerrar menú' : 'Abrir menú de navegación'}
          aria-expanded={isMobileMenuOpen}
          aria-controls="mobile-nav-drawer"
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        >
          {isMobileMenuOpen ? (
            <X size={22} aria-hidden="true" />
          ) : (
            <span className="mi-hamburger" aria-hidden="true">
              <span className="mi-hamburger__line" />
              <span className="mi-hamburger__line" />
              <span className="mi-hamburger__line" />
            </span>
          )}
        </button>
      </header>
    </div>

      {/* Auros-Style Fullscreen Mobile Navigation Drawer */}
      {isMobileMenuOpen && (
        <div
          id="mobile-nav-drawer"
          className="mi-mobile-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Menú principal de navegación"
        >
          {/* Drawer Top Bar */}
          <div className="mi-mobile-drawer__header">
            <Link
              href="/"
              className="mi-brand site-brand"
              onClick={() => setIsMobileMenuOpen(false)}
              aria-label="DMIYC - Inicio"
            >
              <span className="mi-brand__mark">
                <Image src="/dmiyc-logo-glow-transparent.webp" alt="DMIYC" width={36} height={36} priority unoptimized />
              </span>
              <span className="mi-brand__text">
                <strong className="mi-brand__acronym">DMIYC</strong>
                {!compactBrand && <small className="mi-brand__subtitle">DATOS DE MERCADO INMOBILIARIO Y CIERRES</small>}
              </span>
            </Link>

            <button
              type="button"
              className="mi-header__menu-btn mi-header__menu-btn--close"
              aria-label="Cerrar menú"
              onClick={() => setIsMobileMenuOpen(false)}
            >
              <X size={22} aria-hidden="true" />
            </button>
          </div>

          {/* Drawer Body */}
          <div className="mi-mobile-drawer__body">
            {/* If profile tabs exist (Dashboard mode) */}
            {profileTabs && profileTabs.length > 0 && (
              <div className="mi-mobile-drawer__profiles">
                <span className="mi-mobile-drawer__section-label">PERFIL DE MERCADO</span>
                <div className="mi-mobile-drawer__profile-pills">
                  {profileTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      data-profile-tab={tab.id}
                      className={`mi-mobile-drawer__profile-pill ${activeProfileId === tab.id ? 'active' : ''}`}
                      onClick={() => {
                        onSelectProfile?.(tab.id);
                        setIsMobileMenuOpen(false);
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Vertical Navigation Links - Auros Styled */}
            <nav className="mi-mobile-drawer__nav" aria-label="Enlaces principales">
              <Link
                href="/madrid"
                className="mi-mobile-drawer__link"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                <span>PLATAFORMA</span>
                <ArrowUpRight size={18} className="mi-mobile-drawer__link-arrow" aria-hidden="true" />
              </Link>
              <Link
                href="/#impacto"
                className="mi-mobile-drawer__link"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                <span>A QUIÉN AYUDA</span>
                <ArrowUpRight size={18} className="mi-mobile-drawer__link-arrow" aria-hidden="true" />
              </Link>
              <Link
                href="/madrid/chat"
                className={`mi-mobile-drawer__link ${activePath === '/madrid/chat' ? 'active' : ''}`}
                onClick={() => setIsMobileMenuOpen(false)}
              >
                <span>AMBI (AGENTE IA)</span>
                <ArrowUpRight size={18} className="mi-mobile-drawer__link-arrow" aria-hidden="true" />
              </Link>
              <Link
                href="/madrid/veredicto"
                className={`mi-mobile-drawer__link ${activePath === '/madrid/veredicto' ? 'active' : ''}`}
                onClick={() => setIsMobileMenuOpen(false)}
              >
                <span>{PRICE_ANALYSIS_LABEL.toLocaleUpperCase('es-ES')}</span>
                <ArrowUpRight size={18} className="mi-mobile-drawer__link-arrow" aria-hidden="true" />
              </Link>
              <Link
                href="/madrid"
                className={`mi-mobile-drawer__link ${activePath === '/madrid' ? 'active' : ''}`}
                onClick={() => setIsMobileMenuOpen(false)}
              >
                <span>CUADRO DE MANDO</span>
                <ArrowUpRight size={18} className="mi-mobile-drawer__link-arrow" aria-hidden="true" />
              </Link>
              {onOpenMethodology ? (
                <button
                  type="button"
                  className="mi-mobile-drawer__link"
                  style={{ width: '100%', textAlign: 'left', background: 'transparent', border: 'none', cursor: 'pointer' }}
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    onOpenMethodology();
                  }}
                >
                  <span style={{ color: '#00e5ff' }}>METODOLOGÍA Y FUENTES</span>
                  <Compass size={18} className="mi-mobile-drawer__link-arrow" style={{ color: '#00e5ff' }} aria-hidden="true" />
                </button>
              ) : (
                <Link
                  href="/metodologia"
                  className="mi-mobile-drawer__link"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  <span style={{ color: '#00e5ff' }}>METODOLOGÍA Y FUENTES</span>
                  <Compass size={18} className="mi-mobile-drawer__link-arrow" style={{ color: '#00e5ff' }} aria-hidden="true" />
                </Link>
              )}
            </nav>

            {/* Prominent CTA Button in Drawer */}
            <div className="mi-mobile-drawer__cta-wrap">
              <Link
                href={effectiveCtaHref}
                className="mi-mobile-drawer__cta"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                {effectiveCtaText}
              </Link>
            </div>

            {/* Drawer Footer with secondary links & socials */}
            <div className="mi-mobile-drawer__footer">
              <div className="mi-mobile-drawer__secondary-links">
                <Link href="/metodologia" prefetch={false} onClick={() => setIsMobileMenuOpen(false)}>Metodología</Link>
                <Link href="/sobre-el-proyecto" prefetch={false} onClick={() => setIsMobileMenuOpen(false)}>Sobre el proyecto</Link>
                <Link href="/preguntas-frecuentes" prefetch={false} onClick={() => setIsMobileMenuOpen(false)}>Preguntas frecuentes</Link>
                <Link href="/contacto" prefetch={false} onClick={() => setIsMobileMenuOpen(false)}>Contacto</Link>
                <Link href="/privacidad" prefetch={false} onClick={() => setIsMobileMenuOpen(false)}>Privacidad</Link>
                <Link href="/aviso-legal" prefetch={false} onClick={() => setIsMobileMenuOpen(false)}>Aviso legal</Link>
                <Link href="/cookies" prefetch={false} onClick={() => setIsMobileMenuOpen(false)}>Cookies</Link>
              </div>

              <div className="mi-mobile-drawer__socials">
                <a
                  href="https://www.linkedin.com/company/dmiyc"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Página de LinkedIn de DMIYC"
                  className="mi-mobile-drawer__social-btn"
                >
                  <Linkedin size={20} />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="auros-footer" aria-label="Pie de página">
      <div className="auros-footer__inner">
        {/* Fila superior: Declaración + CTA */}
        <div className="auros-footer__top">
          <div className="auros-footer__statement-wrap">
            <h2 className="auros-footer__statement">
              Haciendo transparente<br />el mercado de Madrid
            </h2>
          </div>
          <div className="auros-footer__cta-wrap">
            <span className="auros-footer__cta-label">Conecta con el proyecto</span>
            <Link href="/contacto" prefetch={false} className="auros-footer__cta-button">
              CONTACTAR
            </Link>
          </div>
        </div>

        {/* Fila central: Enlaces horizontales + Redes sociales */}
        <div className="auros-footer__mid">
          <nav className="auros-footer__nav" aria-label="Enlaces institucionales y legales">
            <Link href="/madrid" prefetch={false}>CUADRO DE MANDO</Link>
            <Link href="/madrid/chat" prefetch={false}>ASISTENTE AMBI</Link>
            <Link href="/madrid/veredicto" prefetch={false}>{PRICE_ANALYSIS_LABEL.toLocaleUpperCase('es-ES')}</Link>
            <Link href="/metodologia" prefetch={false}>METODOLOGÍA</Link>
            <Link href="/sobre-el-proyecto" prefetch={false}>SOBRE EL PROYECTO</Link>
            <Link href="/preguntas-frecuentes" prefetch={false}>PREGUNTAS FRECUENTES</Link>
            <Link href="/contacto" prefetch={false}>CONTACTO</Link>
            <Link href="/privacidad" prefetch={false}>PRIVACIDAD</Link>
            <Link href="/aviso-legal" prefetch={false}>AVISO LEGAL</Link>
            <Link href="/cookies" prefetch={false}>COOKIES</Link>
          </nav>

          <div className="auros-footer__socials">
            <a
              href="https://www.linkedin.com/company/dmiyc"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Página de LinkedIn de DMIYC"
              className="auros-footer__social-btn"
            >
              <Linkedin size={18} />
            </a>
          </div>
        </div>

        {/* Fila inferior: Copyright */}
        <div className="auros-footer__bottom">
          <span className="auros-footer__disclaimer">
            PROYECTO PERSONAL E INDEPENDIENTE.<br />NO ES UNA PLATAFORMA DEL AYUNTAMIENTO DE MADRID NI CUENTA CON SU AVAL.<br />NO CONSTITUYE ASESORAMIENTO FINANCIERO, DE INVERSIÓN NI INMOBILIARIO.
          </span>
          <span className="auros-footer__copyright">
            © 2026 DMIYC
          </span>
        </div>
      </div>
    </footer>
  );
}
