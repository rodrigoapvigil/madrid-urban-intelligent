'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';

const skyline = '/madrid-skyline-transparent.webp';

const DesktopAnimatedSkyline = dynamic(() => import('./DesktopAnimatedSkyline'), {
  ssr: false,
});

export default function MadridHeroArtwork() {
  const artworkRef = useRef<HTMLDivElement>(null);
  const edgeLightRef = useRef<HTMLImageElement>(null);
  const [desktopEffects, setDesktopEffects] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 900px) and (hover: hover) and (pointer: fine)');
    const update = () => setDesktopEffects(media.matches);
    update();
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    const artwork = artworkRef.current;
    const edgeLight = edgeLightRef.current;
    const hero = artwork?.closest('.mi-hero');
    const canvas = artwork?.querySelector('.mi-hero-artwork__canvas');
    if (!desktopEffects || !artwork || !edgeLight || !canvas || !hero) return;

    let frame = 0;
    let clientX = 0;
    let clientY = 0;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

    const onPointerMove = (event: PointerEvent) => {
      if (!finePointer.matches || event.pointerType !== 'mouse') return;
      clientX = event.clientX;
      clientY = event.clientY;
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        const bounds = canvas.getBoundingClientRect();
        edgeLight.style.setProperty('--mi-edge-x', `${clientX - bounds.left}px`);
        edgeLight.style.setProperty('--mi-edge-y', `${clientY - bounds.top}px`);
        edgeLight.classList.add('is-visible');
        frame = 0;
      });
    };
    const onPointerLeave = () => edgeLight.classList.remove('is-visible');

    hero.addEventListener('pointermove', onPointerMove, { passive: true });
    hero.addEventListener('pointerleave', onPointerLeave, { passive: true });
    return () => {
      hero.removeEventListener('pointermove', onPointerMove);
      hero.removeEventListener('pointerleave', onPointerLeave);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [desktopEffects]);

  return (
    <div className="mi-hero-artwork" ref={artworkRef} aria-hidden="true">
      <div className="mi-hero-artwork__canvas">
        {/* Architectural Skyline */}
        {desktopEffects ? (
          <DesktopAnimatedSkyline target={artworkRef} />
        ) : (
          <Image
            className="mi-hero__skyline mi-hero__skyline--base"
            src={skyline}
            alt=""
            width={2625}
            height={780}
            sizes="(max-width: 899px) 100vw, 1440px"
            quality={75}
            priority
            fetchPriority="high"
            draggable={false}
          />
        )}

        {/* Interactive High-Precision Vector Line Spotlight on Hover */}
        {desktopEffects && (
          <Image
            className="mi-hero__skyline mi-hero-artwork__edge-light"
            src="/madrid-skyline-buildings.svg"
            alt=""
            width={2200}
            height={760}
            draggable={false}
            ref={edgeLightRef}
          />
        )}
      </div>
    </div>
  );
}
