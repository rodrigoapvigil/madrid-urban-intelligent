'use client';

import type { RefObject } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';

const skyline = '/madrid-skyline-transparent.webp';

export default function DesktopAnimatedSkyline({ target }: { target: RefObject<HTMLDivElement> }) {
  const reducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({ target, offset: ['start start', 'end start'] });
  const scatter = useTransform(scrollYProgress, [0, 0.2, 0.42, 0.63, 0.86, 1], [0, 0.12, 1, 0.38, 0, 0]);
  const baseOpacity = useTransform(scatter, [0, 1], [0.96, 0.62]);
  const baseScale = useTransform(scrollYProgress, [0, 0.5, 1], [1, 1.025, 0.98]);
  const baseY = useTransform(scrollYProgress, [0, 1], [0, -16]);
  const fragmentOpacity = useTransform(scatter, [0, 0.35, 1], [0, 0.16, 0.62]);
  const leftX = useTransform(scatter, [0, 1], [0, -32]);
  const leftY = useTransform(scatter, [0, 1], [0, -13]);
  const rightX = useTransform(scatter, [0, 1], [0, 34]);
  const rightY = useTransform(scatter, [0, 1], [0, 16]);
  const animate = !reducedMotion;

  return (
    <>
      <motion.img
        className="mi-hero__skyline mi-hero__skyline--base"
        src={skyline}
        alt=""
        style={animate ? { opacity: baseOpacity, scale: baseScale, y: baseY } : undefined}
        draggable={false}
      />
      {animate && (
        <>
          <motion.img
            className="mi-hero__skyline mi-hero__skyline--fragment mi-hero__skyline--west"
            src={skyline}
            alt=""
            style={{ opacity: fragmentOpacity, x: leftX, y: leftY }}
            draggable={false}
          />
          <motion.img
            className="mi-hero__skyline mi-hero__skyline--fragment mi-hero__skyline--east"
            src={skyline}
            alt=""
            style={{ opacity: fragmentOpacity, x: rightX, y: rightY }}
            draggable={false}
          />
        </>
      )}
    </>
  );
}
