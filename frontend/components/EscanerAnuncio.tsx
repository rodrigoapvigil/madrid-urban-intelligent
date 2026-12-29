'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Camera, CheckCircle2, Copy, Download, MapPin, Share2, Upload } from 'lucide-react';
import { SiteFooter, SiteHeader } from './SiteChrome';
import PriceAlertCapture from './PriceAlertCapture';
import territories from '../lib/madrid-seo-territories.json';
import contextData from '../public/data/context-territories.json';
import { OBSERVED_CUTOFF, formatEsNumber } from '../lib/dmiyc-config';
import { apiFetch } from '../lib/api';
import {
  detectZoneFromText,
  extractListingFields,
  findBarrioSlugByCoords,
  type ScanOperacion,
  type ZoneCandidate,
} from '../lib/escaner-parser';
import '../app/editorial.css';

interface ZoneOption {
  kind: 'barrio' | 'distrito';
  slug: string;
  nombre: string;
  distrito: string;
  distritoSlug: string;
  alquilerM2: number | null;
  ventaM2: number | null;
  distritoAlquilerM2: number | null;
  distritoVentaM2: number | null;
}

interface ConfirmedVerdict {
  precio: number;
  metros: number;
  operacion: ScanOperacion;
  zone: ZoneOption;
  anuncioM2: number;
  refOfertaM2: number;
  refOfertaNivel: string;
  diffPct: number;
  semaforo: 'debajo' | 'linea' | 'encima';
  precioObjetivoBajo: number;
  precioObjetivoAlto: number;
  escrituraM2: number | null;
  escrituraAnio: number | null;
  escrituraNivel: string | null;
}

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const DEFAULT_BOTTOM_CROP: CropRect = { x: 0.02, y: 0.48, w: 0.96, h: 0.50 };

async function readExifOrientation(file: File): Promise<number> {
  try {
    const buf = await file.slice(0, 65536).arrayBuffer();
    const view = new DataView(buf);
    if (view.byteLength < 4 || view.getUint16(0, false) !== 0xffd8) return 1;
    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;
      if (marker === 0xffe1) {
        if (offset + 8 > view.byteLength || view.getUint32(offset + 2, false) !== 0x45786966) {
          return 1;
        }
        const little = view.getUint16(offset + 8, false) === 0x4949;
        const tiffStart = offset + 8;
        const firstIfdOffset = view.getUint32(tiffStart + 4, little);
        const dirStart = tiffStart + firstIfdOffset;
        if (dirStart + 2 > view.byteLength) return 1;
        const entries = view.getUint16(dirStart, little);
        for (let i = 0; i < entries; i++) {
          const entryOffset = dirStart + 2 + i * 12;
          if (entryOffset + 12 > view.byteLength) break;
          if (view.getUint16(entryOffset, little) === 0x0112) {
            const val = view.getUint16(entryOffset + 8, little);
            return val >= 1 && val <= 8 ? val : 1;
          }
        }
        return 1;
      }
      if ((marker & 0xff00) !== 0xff00) break;
      if (offset + 2 > view.byteLength) break;
      offset += view.getUint16(offset, false);
    }
  } catch {
    return 1;
  }
  return 1;
}

async function loadOrientedImage(file: File): Promise<{
  url: string;
  rawWidth: number;
  rawHeight: number;
  width: number;
  height: number;
  exifOrientation: number;
}> {
  const exifOrientation = await readExifOrientation(file);

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      try {
        const orientedWidth = bitmap.width;
        const orientedHeight = bitmap.height;
        const swapped = exifOrientation >= 5 && exifOrientation <= 8;
        const rawWidth = swapped ? orientedHeight : orientedWidth;
        const rawHeight = swapped ? orientedWidth : orientedHeight;

        const canvas = document.createElement('canvas');
        canvas.width = orientedWidth;
        canvas.height = orientedHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D no disponible');
        ctx.drawImage(bitmap, 0, 0);

        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        const url = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');
        return { url, rawWidth, rawHeight, width: orientedWidth, height: orientedHeight, exifOrientation };
      } finally {
        bitmap.close();
      }
    } catch {
      // Fallback to <img> + manual EXIF below
    }
  }

  const rawUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = rawUrl;
    });
    const rawW = img.naturalWidth || img.width;
    const rawH = img.naturalHeight || img.height;
    const swapped = exifOrientation >= 5 && exifOrientation <= 8;
    const orientedWidth = swapped ? rawH : rawW;
    const orientedHeight = swapped ? rawW : rawH;

    const canvas = document.createElement('canvas');
    canvas.width = orientedWidth;
    canvas.height = orientedHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { url: rawUrl, rawWidth: rawW, rawHeight: rawH, width: rawW, height: rawH, exifOrientation };
    }

    switch (exifOrientation) {
      case 2: ctx.transform(-1, 0, 0, 1, rawW, 0); break;
      case 3: ctx.transform(-1, 0, 0, -1, rawW, rawH); break;
      case 4: ctx.transform(1, 0, 0, -1, 0, rawH); break;
      case 5: ctx.transform(0, 1, 1, 0, 0, 0); break;
      case 6: ctx.transform(0, 1, -1, 0, rawH, 0); break;
      case 7: ctx.transform(0, -1, -1, 0, rawH, rawW); break;
      case 8: ctx.transform(0, -1, 1, 0, 0, rawW); break;
      default: break;
    }
    ctx.drawImage(img, 0, 0);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    const url = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');
    return { url, rawWidth: rawW, rawHeight: rawH, width: orientedWidth, height: orientedHeight, exifOrientation };
  } finally {
    URL.revokeObjectURL(rawUrl);
  }
}

async function preprocessCropForOcr(
  imageUrl: string,
  crop: CropRect | null
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = imageUrl;
  });
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const sx = crop ? Math.max(0, Math.round(crop.x * natW)) : 0;
  const sy = crop ? Math.max(0, Math.round(crop.y * natH)) : 0;
  const sw = crop ? Math.max(16, Math.min(natW - sx, Math.round(crop.w * natW))) : natW;
  const sh = crop ? Math.max(16, Math.min(natH - sy, Math.round(crop.h * natH))) : natH;

  const longestSide = Math.max(sw, sh);
  const scale = Math.min(2, 2000 / Math.max(1, longestSide));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D no disponible');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  const contrast = 1.45;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const boosted = Math.max(0, Math.min(255, (gray - 128) * contrast + 128));
    data[i] = boosted;
    data[i + 1] = boosted;
    data[i + 2] = boosted;
  }
  ctx.putImageData(imageData, 0, 0);
  return { canvas, width: canvas.width, height: canvas.height };
}

export default function EscanerAnuncio() {
  const allZones = useMemo<ZoneOption[]>(() => {
    const distMap = new Map(territories.distritos.map((d) => [d.slug, d]));
    const barrios: ZoneOption[] = territories.barrios.map((b) => {
      const parent = distMap.get(b.distrito_slug);
      return {
        kind: 'barrio',
        slug: b.slug,
        nombre: b.nombre,
        distrito: b.distrito,
        distritoSlug: b.distrito_slug,
        alquilerM2: b.alquiler_m2,
        ventaM2: b.venta_m2,
        distritoAlquilerM2: parent?.alquiler_m2 ?? null,
        distritoVentaM2: parent?.venta_m2 ?? null,
      };
    });
    const distritos: ZoneOption[] = territories.distritos.map((d) => ({
      kind: 'distrito',
      slug: d.slug,
      nombre: d.nombre,
      distrito: d.nombre,
      distritoSlug: d.slug,
      alquilerM2: d.alquiler_m2,
      ventaM2: d.venta_m2,
      distritoAlquilerM2: d.alquiler_m2,
      distritoVentaM2: d.venta_m2,
    }));
    return [...barrios, ...distritos];
  }, []);

  const [ocrStatus, setOcrStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [pendingImage, setPendingImage] = useState<{
    url: string;
    rawWidth: number;
    rawHeight: number;
    width: number;
    height: number;
    exifOrientation: number;
  } | null>(null);
  const [cropRect, setCropRect] = useState<CropRect>(DEFAULT_BOTTOM_CROP);
  const [cropZoom, setCropZoom] = useState(1);
  const pinchDistRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const cropContainerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    corner: 'nw' | 'ne' | 'sw' | 'se';
    startX: number;
    startY: number;
    startRect: CropRect;
  } | null>(null);
  const workerRef = useRef<any>(null);
  const workerPsmRef = useRef<{ SINGLE_BLOCK: any; SPARSE_TEXT: any } | null>(null);
  const progressCbRef = useRef<((pct: number) => void) | null>(null);

  const [precioStr, setPrecioStr] = useState('');
  const [metrosStr, setMetrosStr] = useState('');
  const [precioCandidates, setPrecioCandidates] = useState<number[]>([]);
  const [metrosCandidates, setMetrosCandidates] = useState<number[]>([]);
  const [operacion, setOperacion] = useState<ScanOperacion>('venta');
  const [zoneQuery, setZoneQuery] = useState('');
  const [selectedZoneSlug, setSelectedZoneSlug] = useState('');
  const [selectedZoneKind, setSelectedZoneKind] = useState<'barrio' | 'distrito'>('barrio');
  const [zoneCandidates, setZoneCandidates] = useState<ZoneCandidate[]>([]);
  const [outOfCoverageMsg, setOutOfCoverageMsg] = useState<string | null>(null);
  const [debugMode, setDebugMode] = useState(false);
  const [debugPayload, setDebugPayload] = useState<{
    cleanText: string;
    precio: number | null;
    precioCandidates: number[];
    metros: number | null;
    metrosCandidates: number[];
    operacion: ScanOperacion;
    zoneCandidates: ZoneCandidate[];
    outOfCoverageMunicipality: string | null;
    cropMode: 'crop' | 'full';
    rawWidth: number;
    rawHeight: number;
    orientedWidth: number;
    orientedHeight: number;
    exifOrientation: number;
    processedWidth: number;
    processedHeight: number;
    pass1Ms: number;
    pass2Ms: number | null;
    totalMs: number;
  } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setDebugMode(new URLSearchParams(window.location.search).get('debug') === '1');
    }
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate().catch(() => {});
        workerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (pendingImage?.url) {
        URL.revokeObjectURL(pendingImage.url);
      }
    };
  }, [pendingImage]);

  const [confirmedResult, setConfirmedResult] = useState<ConfirmedVerdict | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [shareCardUrl, setShareCardUrl] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const filteredZones = useMemo(() => {
    const q = zoneQuery.trim().toLowerCase();
    if (!q) return allZones.slice(0, 12);
    return allZones
      .filter((z) => z.nombre.toLowerCase().includes(q) || z.distrito.toLowerCase().includes(q))
      .slice(0, 12);
  }, [zoneQuery, allZones]);

  const selectedZone = useMemo(
    () => (selectedZoneSlug ? allZones.find((z) => z.slug === selectedZoneSlug && z.kind === selectedZoneKind) ?? null : null),
    [allZones, selectedZoneSlug, selectedZoneKind]
  );

  const invalidateResult = () => {
    if (confirmedResult) setConfirmedResult(null);
  };

  const getOrCreateWorker = async () => {
    if (workerRef.current && workerPsmRef.current) {
      return { worker: workerRef.current, PSM: workerPsmRef.current };
    }
    const { createWorker, PSM } = await import('tesseract.js');
    const worker = await createWorker('spa', 1, {
      logger: (m: { status?: string; progress?: number }) => {
        if (m.status === 'recognizing text' && typeof m.progress === 'number') {
          progressCbRef.current?.(Math.max(15, Math.round(m.progress * 100)));
        }
      },
    });
    workerRef.current = worker;
    workerPsmRef.current = PSM;
    return { worker, PSM };
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    invalidateResult();
    setOcrStatus('idle');
    setOcrProgress(0);
    setOcrError(null);
    setFormError(null);
    setPrecioStr('');
    setMetrosStr('');
    setPrecioCandidates([]);
    setMetrosCandidates([]);
    setSelectedZoneSlug('');
    setZoneQuery('');
    setZoneCandidates([]);
    setOutOfCoverageMsg(null);
    setDebugPayload(null);

    try {
      const oriented = await loadOrientedImage(file);
      setPendingImage(oriented);
      setCropRect(DEFAULT_BOTTOM_CROP);
      setCropZoom(1);
    } catch {
      setOcrStatus('error');
      setOcrError('No se pudo abrir la imagen seleccionada.');
    } finally {
      e.target.value = '';
    }
  };

  const handleCornerPointerDown = (
    corner: 'nw' | 'ne' | 'sw' | 'se',
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      corner,
      startX: e.clientX,
      startY: e.clientY,
      startRect: cropRect,
    };
  };

  const handleCornerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const container = cropContainerRef.current;
    if (!drag || !container) return;
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;
    const minSize = 0.08;
    const s = drag.startRect;
    let left = s.x;
    let top = s.y;
    let right = s.x + s.w;
    let bottom = s.y + s.h;

    if (drag.corner === 'nw' || drag.corner === 'sw') {
      left = Math.max(0, Math.min(right - minSize, s.x + dx));
    }
    if (drag.corner === 'ne' || drag.corner === 'se') {
      right = Math.min(1, Math.max(left + minSize, s.x + s.w + dx));
    }
    if (drag.corner === 'nw' || drag.corner === 'ne') {
      top = Math.max(0, Math.min(bottom - minSize, s.y + dy));
    }
    if (drag.corner === 'sw' || drag.corner === 'se') {
      bottom = Math.min(1, Math.max(top + minSize, s.y + s.h + dy));
    }
    setCropRect({ x: left, y: top, w: right - left, h: bottom - top });
  };

  const handleCornerPointerUp = () => {
    dragStateRef.current = null;
  };

  const runOcrOnPending = async (mode: 'crop' | 'full') => {
    if (!pendingImage) return;

    invalidateResult();
    setOcrStatus('loading');
    setOcrProgress(5);
    setOcrError(null);
    setFormError(null);
    setPrecioStr('');
    setMetrosStr('');
    setPrecioCandidates([]);
    setMetrosCandidates([]);
    setSelectedZoneSlug('');
    setZoneQuery('');
    setZoneCandidates([]);
    setOutOfCoverageMsg(null);
    setDebugPayload(null);

    progressCbRef.current = (pct) => setOcrProgress(pct);
    const tTotalStart = performance.now();

    try {
      const [{ worker, PSM }, prep] = await Promise.all([
        getOrCreateWorker(),
        preprocessCropForOcr(pendingImage.url, mode === 'crop' ? cropRect : null),
      ]);

      progressCbRef.current = (pct) => {
        // Primera pasada: 5 % -> 60 %
        setOcrProgress(Math.min(60, Math.max(5, Math.round(5 + (pct / 100) * 55))));
      };
      const tPass1Start = performance.now();
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
      const result1 = await worker.recognize(prep.canvas);
      const pass1Ms = Math.round(performance.now() - tPass1Start);
      setOcrProgress(60);
      let parsed = extractListingFields(result1.data?.text || '');
      let pass2Ms: number | null = null;

      if (parsed.precio === null || parsed.metros === null) {
        progressCbRef.current = (pct) => {
          // Segunda pasada: 60 % -> 99 % sin reiniciar a cero
          setOcrProgress(Math.min(99, Math.max(60, Math.round(60 + (pct / 100) * 39))));
        };
        const tPass2Start = performance.now();
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
        const result2 = await worker.recognize(prep.canvas);
        pass2Ms = Math.round(performance.now() - tPass2Start);
        const parsed2 = extractListingFields(result2.data?.text || '');
        const mergedPrecio = parsed.precio ?? parsed2.precio;
        const mergedMetros = parsed.metros ?? parsed2.metros;
        const allPrices = Array.from(new Set([
          ...(parsed.precio !== null ? [parsed.precio] : []),
          ...parsed.precioCandidates,
          ...(parsed2.precio !== null ? [parsed2.precio] : []),
          ...parsed2.precioCandidates,
        ])).filter((p) => p !== mergedPrecio);
        const allMetros = Array.from(new Set([
          ...(parsed.metros !== null ? [parsed.metros] : []),
          ...parsed.metrosCandidates,
          ...(parsed2.metros !== null ? [parsed2.metros] : []),
          ...parsed2.metrosCandidates,
        ])).filter((m2) => m2 !== mergedMetros);
        parsed = {
          precio: mergedPrecio,
          precioCandidates: allPrices,
          metros: mergedMetros,
          metrosCandidates: allMetros,
          operacion: parsed.operacion === 'alquiler' || parsed2.operacion === 'alquiler' ? 'alquiler' : 'venta',
          cleanText: [parsed.cleanText, parsed2.cleanText].filter(Boolean).join('\n'),
        };
      }
      setOcrProgress(100);

      const totalMs = Math.round(performance.now() - tTotalStart);

      if (parsed.precio !== null) setPrecioStr(String(parsed.precio));
      if (parsed.metros !== null) setMetrosStr(String(parsed.metros));
      setPrecioCandidates(parsed.precioCandidates);
      setMetrosCandidates(parsed.metrosCandidates);
      setOperacion(parsed.operacion);

      const zoneMatch = detectZoneFromText(parsed.cleanText, territories.barrios, territories.distritos);
      setZoneCandidates(zoneMatch.zoneCandidates);
      if (zoneMatch.outOfCoverageMunicipality) {
        setOutOfCoverageMsg(
          `${zoneMatch.outOfCoverageMunicipality} parece fuera de Madrid capital; DMIYC cubre los 131 barrios de la capital.`
        );
      } else if (zoneMatch.zone) {
        setSelectedZoneKind(zoneMatch.zone.kind);
        setSelectedZoneSlug(zoneMatch.zone.slug);
        setZoneQuery(zoneMatch.zone.nombre);
      }

      setDebugPayload({
        cleanText: parsed.cleanText,
        precio: parsed.precio,
        precioCandidates: parsed.precioCandidates,
        metros: parsed.metros,
        metrosCandidates: parsed.metrosCandidates,
        operacion: parsed.operacion,
        zoneCandidates: zoneMatch.zoneCandidates,
        outOfCoverageMunicipality: zoneMatch.outOfCoverageMunicipality,
        cropMode: mode,
        rawWidth: pendingImage.rawWidth,
        rawHeight: pendingImage.rawHeight,
        orientedWidth: pendingImage.width,
        orientedHeight: pendingImage.height,
        exifOrientation: pendingImage.exifOrientation,
        processedWidth: prep.width,
        processedHeight: prep.height,
        pass1Ms,
        pass2Ms,
        totalMs,
      });

      setOcrStatus('done');
    } catch {
      setOcrStatus('error');
      setOcrError('No se pudo leer la imagen automáticamente. Introduce o corrige los datos abajo.');
    } finally {
      progressCbRef.current = null;
    }
  };

  const handleGpsSuggest = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('Tu navegador no admite geolocalización.');
      return;
    }
    setGpsStatus('Buscando barrio aproximado…');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await fetch('/barrios_polygons.geojson');
          if (!res.ok) throw new Error('GeoJSON no disponible');
          const geojson = await res.json();
          const matchedSlug = findBarrioSlugByCoords(
            pos.coords.longitude,
            pos.coords.latitude,
            geojson,
            territories.barrios
          );
          if (matchedSlug) {
            const z = allZones.find((item) => item.kind === 'barrio' && item.slug === matchedSlug);
            if (z) {
              invalidateResult();
              setSelectedZoneKind('barrio');
              setSelectedZoneSlug(z.slug);
              setZoneQuery(z.nombre);
              setGpsStatus(`Propuesta por GPS: ${z.nombre} (${z.distrito}).`);
              return;
            }
          }
          setGpsStatus('Ubicación fuera de los 131 barrios de Madrid. Elige tu zona manualmente.');
        } catch {
          setGpsStatus('No se pudo resolver el barrio por GPS. Elige tu zona manualmente.');
        }
      },
      () => {
        setGpsStatus('Permiso de ubicación denegado o no disponible. Elige tu zona manualmente.');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };

  const handleConfirmCalculate = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const precio = Number(precioStr.replace(',', '.'));
    const metros = Number(metrosStr.replace(',', '.'));

    if (!Number.isFinite(precio) || precio <= 0) {
      setFormError('Introduce un precio válido mayor que cero.');
      return;
    }
    if (!Number.isFinite(metros) || metros < 15 || metros > 1000) {
      setFormError('Introduce una superficie válida (entre 15 y 1.000 m²).');
      return;
    }
    if (!selectedZone) {
      setFormError('Elige un barrio o distrito de Madrid capital antes de calcular.');
      return;
    }

    const directRef = operacion === 'venta' ? selectedZone.ventaM2 : selectedZone.alquilerM2;
    const distRef = operacion === 'venta' ? selectedZone.distritoVentaM2 : selectedZone.distritoAlquilerM2;
    const refOfertaM2 = directRef ?? distRef;

    if (!refOfertaM2 || refOfertaM2 <= 0) {
      setFormError(`No hay referencia de oferta suficiente para ${selectedZone.nombre}.`);
      return;
    }

    const refOfertaNivel = directRef
      ? `${selectedZone.kind === 'barrio' ? 'barrio' : 'distrito'} ${selectedZone.nombre}`
      : `distrito ${selectedZone.distrito}`;

    const anuncioM2 = precio / metros;
    const diffPct = ((anuncioM2 - refOfertaM2) / refOfertaM2) * 100;
    const semaforo: 'debajo' | 'linea' | 'encima' =
      diffPct < -5 ? 'debajo' : diffPct > 5 ? 'encima' : 'linea';

    const ctxEntry =
      selectedZone.kind === 'barrio'
        ? (contextData.barrios as Record<string, any>)[selectedZone.slug]
        : (contextData.distritos as Record<string, any>)[selectedZone.slug];
    const regDirect = ctxEntry?.registral;
    const regDist = ctxEntry?.registral_distrito;
    const regUsed = regDirect?.precio_declarado_m2 ? regDirect : regDist;
    const escrituraNivel = regDirect?.precio_declarado_m2
      ? selectedZone.nombre
      : regDist?.precio_declarado_m2
        ? `distrito ${selectedZone.distrito}`
        : null;

    const precioObjetivoAlto = Math.min(precio, Math.round(refOfertaM2 * metros));
    const precioObjetivoBajo = Math.min(precioObjetivoAlto, Math.round(refOfertaM2 * 0.95 * metros));

    setConfirmedResult({
      precio,
      metros,
      operacion,
      zone: selectedZone,
      anuncioM2,
      refOfertaM2,
      refOfertaNivel,
      diffPct,
      semaforo,
      precioObjetivoBajo,
      precioObjetivoAlto,
      escrituraM2: operacion === 'venta' && regUsed?.precio_declarado_m2 ? regUsed.precio_declarado_m2 : null,
      escrituraAnio: operacion === 'venta' && regUsed?.anio_precio ? regUsed.anio_precio : null,
      escrituraNivel: operacion === 'venta' ? escrituraNivel : null,
    });
    apiFetch('/health').catch(() => {});
  };

  useEffect(() => {
    if (!confirmedResult || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 1080;
    const h = 620;
    canvas.width = w;
    canvas.height = h;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#071426');
    grad.addColorStop(1, '#0F2744');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, w - 48, h - 48);

    const semColor =
      confirmedResult.semaforo === 'debajo'
        ? '#34D399'
        : confirmedResult.semaforo === 'linea'
          ? '#38BDF8'
          : '#F87171';
    const semLabel =
      confirmedResult.semaforo === 'debajo'
        ? 'POR DEBAJO DE LA REFERENCIA'
        : confirmedResult.semaforo === 'linea'
          ? 'EN LÍNEA CON LA ZONA'
          : 'POR ENCIMA DE LA REFERENCIA';

    ctx.fillStyle = semColor;
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(`● ${semLabel}`, 60, 90);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 46px system-ui, sans-serif';
    ctx.fillText(
      `${confirmedResult.zone.nombre} (${confirmedResult.operacion === 'venta' ? 'Venta' : 'Alquiler'})`,
      60,
      154
    );

    ctx.fillStyle = '#94A3B8';
    ctx.font = '26px system-ui, sans-serif';
    const unit = confirmedResult.operacion === 'venta' ? '€' : '€/mes';
    ctx.fillText(
      `Anuncio: ${formatEsNumber(confirmedResult.precio, 0)} ${unit} · ${formatEsNumber(confirmedResult.metros, 0)} m²`,
      60,
      204
    );

    ctx.fillStyle = '#38BDF8';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText(
      `${formatEsNumber(confirmedResult.anuncioM2, confirmedResult.operacion === 'venta' ? 0 : 2)} €/m²`,
      60,
      298
    );

    ctx.fillStyle = '#E2E8F0';
    ctx.font = '28px system-ui, sans-serif';
    const refDec = confirmedResult.operacion === 'venta' ? 0 : 2;
    const sign = confirmedResult.diffPct >= 0 ? '+' : '';
    ctx.fillText(
      `Oferta observada (${OBSERVED_CUTOFF.shortLabelEs}): ${formatEsNumber(confirmedResult.refOfertaM2, refDec)} €/m² (${sign}${formatEsNumber(confirmedResult.diffPct, 1)} %)`,
      60,
      368
    );

    let yNext = 418;
    if (confirmedResult.escrituraM2) {
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(
        `Escritura media (${confirmedResult.escrituraAnio}, Registradores): ${formatEsNumber(confirmedResult.escrituraM2, 0)} €/m²`,
        60,
        yNext
      );
      yNext += 50;
    }

    if (confirmedResult.semaforo === 'encima') {
      ctx.fillStyle = '#34D399';
      ctx.font = 'bold 30px system-ui, sans-serif';
      ctx.fillText(
        `Rango objetivo negociación: ${formatEsNumber(confirmedResult.precioObjetivoBajo, 0)} – ${formatEsNumber(confirmedResult.precioObjetivoAlto, 0)} ${unit}`,
        60,
        yNext + 10
      );
    } else {
      ctx.fillStyle = '#38BDF8';
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.fillText(
        'Ya está en línea o por debajo de la referencia: no hace falta pedir rebaja',
        60,
        yNext + 10
      );
    }

    ctx.fillStyle = '#94A3B8';
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillText('Referencia estadística informativa (no tasación) · dmiyc.com/madrid/escaner', 60, h - 56);

    setShareCardUrl(canvas.toDataURL('image/png'));
  }, [confirmedResult]);

  const counterOfferText = useMemo(() => {
    if (!confirmedResult) return '';
    const unit = confirmedResult.operacion === 'venta' ? '€' : '€/mes';
    const refDec = confirmedResult.operacion === 'venta' ? 0 : 2;
    const metrosTxt = formatEsNumber(confirmedResult.metros, 0);
    const precioTxt = formatEsNumber(confirmedResult.precio, 0);

    if (confirmedResult.semaforo === 'debajo') {
      return `Hola, he visto la vivienda de ${metrosTxt} m² en ${confirmedResult.zone.nombre} publicada en ${precioTxt} ${unit} y me encaja mucho. Me gustaría concertar una visita cuanto antes si sigue disponible.`;
    }
    if (confirmedResult.semaforo === 'linea') {
      return `Hola, he visto la vivienda de ${metrosTxt} m² en ${confirmedResult.zone.nombre} publicada en ${precioTxt} ${unit}. Me gustaría concertar una visita y saber si hay algo de flexibilidad en las condiciones.`;
    }
    return `Hola, he visto la vivienda de ${metrosTxt} m² en ${confirmedResult.zone.nombre} publicada en ${precioTxt} ${unit} (${formatEsNumber(confirmedResult.anuncioM2, refDec)} €/m²). Según la serie de oferta del Ayuntamiento de Madrid (${OBSERVED_CUTOFF.shortLabelEs}, ${formatEsNumber(confirmedResult.refOfertaM2, refDec)} €/m²), una referencia orientativa estaría en torno a ${formatEsNumber(confirmedResult.precioObjetivoBajo, 0)} – ${formatEsNumber(confirmedResult.precioObjetivoAlto, 0)} ${unit}. ¿Habría algo de margen para negociar? Muchas gracias.`;
  }, [confirmedResult]);

  const fichaPath = confirmedResult
    ? confirmedResult.zone.kind === 'barrio'
      ? `/madrid/barrio/${confirmedResult.zone.slug}`
      : `/madrid/distrito/${confirmedResult.zone.slug}`
    : '/madrid/barrios';
  const fichaFullUrl = `https://dmiyc.com${fichaPath}`;

  const handleCopyText = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopyFeedback(label);
      window.setTimeout(() => setCopyFeedback(null), 2500);
    } catch {
      setCopyFeedback('No se pudo copiar automáticamente.');
    }
  };

  const handleShareNative = async () => {
    if (!confirmedResult) return;
    const title = `Análisis de anuncio en ${confirmedResult.zone.nombre} | DMIYC`;
    const text = `${confirmedResult.zone.nombre}: ${formatEsNumber(confirmedResult.anuncioM2, confirmedResult.operacion === 'venta' ? 0 : 2)} €/m² frente a ${formatEsNumber(confirmedResult.refOfertaM2, confirmedResult.operacion === 'venta' ? 0 : 2)} €/m² de oferta en la zona.`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        if (shareCardUrl && navigator.canShare) {
          const blob = await (await fetch(shareCardUrl)).blob();
          const file = new File([blob], `dmiyc-${confirmedResult.zone.slug}.png`, { type: 'image/png' });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ title, text, url: fichaFullUrl, files: [file] });
            return;
          }
        }
        await navigator.share({ title, text, url: fichaFullUrl });
        return;
      } catch {
        // Fallback below
      }
    }
    await handleCopyText(`${text} ${fichaFullUrl}`, 'Enlace y resumen copiados para compartir.');
  };

  return (
    <>
      <SiteHeader activePath="/madrid/escaner" ctaText="Ver dashboard" ctaHref="/madrid" />
      <main className="editorial-page">
        <div className="editorial-page__inner">
          <p className="editorial-page__eyebrow">100 % en tu navegador · sin subir imágenes</p>
          <h1>Escáner de anuncio inmobiliario en Madrid</h1>
          <p className="editorial-page__lead">
            Sube una captura de pantalla o foto de un anuncio de venta o alquiler (o introduce precio y m² directamente). El texto se lee en tu dispositivo con OCR y nunca se sube ni se guarda la imagen.
          </p>

          {/* 1. Subida opcional de imagen para OCR */}
          <section className="editorial-page__section" data-ocr-status={ocrStatus}>
            <h2>1. Escanea una captura o foto (opcional)</h2>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '10px',
                padding: '12px 18px',
                borderRadius: '10px',
                background: '#0891B2',
                color: '#FFFFFF',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Upload size={18} aria-hidden="true" />
              <span>Subir captura o foto del anuncio</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                style={{ display: 'none' }}
              />
            </label>
            <p style={{ fontSize: '0.88rem', opacity: 0.85, marginTop: '8px' }}>
              <Camera size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '6px' }} aria-hidden="true" />
              Si el OCR tarda o la foto tiene reflejos, puedes introducir los datos manualmente justo debajo. Teléfonos y emails se descartan automáticamente.
            </p>
            {pendingImage && (
              <div style={{ marginTop: '14px', display: 'grid', gap: '10px', maxWidth: '560px', width: '100%', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <p style={{ margin: 0, fontSize: '0.9rem', fontWeight: 600, color: '#7DD3FC' }}>
                    Encuadra solo la zona con precio, superficie y barrio
                  </p>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <button
                      type="button"
                      aria-label="Alejar zoom"
                      onClick={() => setCropZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '8px',
                        border: '1px solid rgba(148,163,184,0.4)',
                        background: 'rgba(15,23,42,0.8)',
                        color: '#F8FAFC',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      −
                    </button>
                    <span style={{ fontSize: '0.82rem', minWidth: '38px', textAlign: 'center', color: '#E2E8F0' }}>
                      {cropZoom.toFixed(1)}×
                    </span>
                    <button
                      type="button"
                      aria-label="Acercar zoom"
                      onClick={() => setCropZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '8px',
                        border: '1px solid rgba(148,163,184,0.4)',
                        background: 'rgba(15,23,42,0.8)',
                        color: '#F8FAFC',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>
                <div
                  style={{
                    width: '100%',
                    maxWidth: '100%',
                    overflowX: 'auto',
                    overflowY: 'hidden',
                    padding: '12px',
                    boxSizing: 'border-box',
                    borderRadius: '12px',
                    background: 'rgba(2, 6, 23, 0.55)',
                    border: '1px solid rgba(148,163,184,0.28)',
                  }}
                  onTouchStart={(ev) => {
                    if (ev.touches.length === 2) {
                      const dx = ev.touches[0].clientX - ev.touches[1].clientX;
                      const dy = ev.touches[0].clientY - ev.touches[1].clientY;
                      pinchDistRef.current = { startDist: Math.hypot(dx, dy), startZoom: cropZoom };
                    }
                  }}
                  onTouchMove={(ev) => {
                    if (ev.touches.length === 2 && pinchDistRef.current) {
                      const dx = ev.touches[0].clientX - ev.touches[1].clientX;
                      const dy = ev.touches[0].clientY - ev.touches[1].clientY;
                      const dist = Math.hypot(dx, dy);
                      if (pinchDistRef.current.startDist > 0) {
                        const next = pinchDistRef.current.startZoom * (dist / pinchDistRef.current.startDist);
                        setCropZoom(Math.max(1, Math.min(3, Number(next.toFixed(2)))));
                      }
                    }
                  }}
                  onTouchEnd={(ev) => {
                    if (ev.touches.length < 2) {
                      pinchDistRef.current = null;
                    }
                  }}
                >
                  <div
                    ref={cropContainerRef}
                    style={{
                      position: 'relative',
                      display: 'inline-block',
                      width: `${cropZoom * 100}%`,
                      overflow: 'hidden',
                      borderRadius: '8px',
                      userSelect: 'none',
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={pendingImage.url}
                      alt="Vista previa para recorte"
                      draggable={false}
                      style={{ display: 'block', width: '100%', height: 'auto' }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        left: `${cropRect.x * 100}%`,
                        top: `${cropRect.y * 100}%`,
                        width: `${cropRect.w * 100}%`,
                        height: `${cropRect.h * 100}%`,
                        border: '2px solid #38BDF8',
                        boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.58)',
                        boxSizing: 'border-box',
                      }}
                    >
                      {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                        <div
                          key={corner}
                          onPointerDown={(ev) => handleCornerPointerDown(corner, ev)}
                          onPointerMove={handleCornerPointerMove}
                          onPointerUp={handleCornerPointerUp}
                          onPointerCancel={handleCornerPointerUp}
                          style={{
                            position: 'absolute',
                            width: '20px',
                            height: '20px',
                            borderRadius: '999px',
                            background: '#38BDF8',
                            border: '2px solid #020617',
                            touchAction: 'none',
                            cursor: corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize',
                            left: corner === 'nw' || corner === 'sw' ? '-10px' : undefined,
                            right: corner === 'ne' || corner === 'se' ? '-10px' : undefined,
                            top: corner === 'nw' || corner === 'ne' ? '-10px' : undefined,
                            bottom: corner === 'sw' || corner === 'se' ? '-10px' : undefined,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                  <button
                    type="button"
                    disabled={ocrStatus === 'loading'}
                    onClick={() => runOcrOnPending('crop')}
                    className="editorial-page__button"
                    style={{ border: 'none', cursor: 'pointer' }}
                  >
                    Leer esta zona
                  </button>
                  <button
                    type="button"
                    disabled={ocrStatus === 'loading'}
                    onClick={() => runOcrOnPending('full')}
                    style={{
                      padding: '10px 16px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148,163,184,0.4)',
                      background: 'transparent',
                      color: '#F8FAFC',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Leer foto entera
                  </button>
                </div>
              </div>
            )}
            {ocrStatus === 'loading' && (
              <div style={{ marginTop: '12px', maxWidth: '560px', width: '100%' }}>
                <p style={{ margin: '0 0 6px', color: '#38BDF8', fontWeight: 600 }}>
                  Analizando texto… {ocrProgress} %
                </p>
                <div
                  role="progressbar"
                  aria-valuenow={ocrProgress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  style={{
                    width: '100%',
                    height: '8px',
                    borderRadius: '999px',
                    background: 'rgba(148, 163, 184, 0.25)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${ocrProgress}%`,
                      height: '100%',
                      background: 'linear-gradient(90deg, #06B6D4, #38BDF8)',
                      transition: 'width 180ms ease',
                    }}
                  />
                </div>
              </div>
            )}
            {ocrStatus === 'done' && (
              <p style={{ color: '#34D399', fontWeight: 600 }}>Lectura completada en tu dispositivo. Revisa y confirma los datos abajo.</p>
            )}
            {ocrError && <p style={{ color: '#FCA5A5' }}>{ocrError}</p>}
          </section>

          {/* 2. Confirmación obligatoria editable */}
          <section className="editorial-page__section">
            <h2>2. Confirma o edita los datos antes de calcular</h2>
            <form onSubmit={handleConfirmCalculate} style={{ display: 'grid', gap: '14px', maxWidth: '640px', width: '100%', minWidth: 0 }}>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    invalidateResult();
                    setOperacion('venta');
                  }}
                  style={{
                    padding: '9px 16px',
                    borderRadius: '8px',
                    border: operacion === 'venta' ? '1px solid #38BDF8' : '1px solid rgba(148,163,184,0.35)',
                    background: operacion === 'venta' ? 'rgba(56,189,248,0.18)' : 'transparent',
                    color: '#F8FAFC',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Venta / Compra
                </button>
                <button
                  type="button"
                  onClick={() => {
                    invalidateResult();
                    setOperacion('alquiler');
                  }}
                  style={{
                    padding: '9px 16px',
                    borderRadius: '8px',
                    border: operacion === 'alquiler' ? '1px solid #38BDF8' : '1px solid rgba(148,163,184,0.35)',
                    background: operacion === 'alquiler' ? 'rgba(56,189,248,0.18)' : 'transparent',
                    color: '#F8FAFC',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Alquiler
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.9rem' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span>{operacion === 'venta' ? 'Precio (€)' : 'Alquiler mensual (€/mes)'}</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={precioStr}
                      onChange={(e) => {
                        invalidateResult();
                        setPrecioStr(e.target.value);
                      }}
                      placeholder="ej. 1.300"
                      style={{ padding: '10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: 'rgba(2,6,23,0.7)', color: '#F8FAFC' }}
                    />
                  </label>
                  {precioCandidates.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {precioCandidates.map((cand) => (
                        <button
                          key={cand}
                          type="button"
                          onClick={() => {
                            invalidateResult();
                            const current = Number(precioStr);
                            setPrecioStr(String(cand));
                            setPrecioCandidates((prev) =>
                              Array.from(
                                new Set([
                                  ...(Number.isFinite(current) && current > 0 ? [current] : []),
                                  ...prev.filter((x) => x !== cand),
                                ])
                              )
                            );
                          }}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '999px',
                            fontSize: '0.78rem',
                            border: '1px solid rgba(56,189,248,0.45)',
                            background: 'rgba(56,189,248,0.12)',
                            color: '#7DD3FC',
                            cursor: 'pointer',
                          }}
                        >
                          ¿Era {formatEsNumber(cand, 0)} €?
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.9rem' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span>Superficie (m²)</span>
                    <input
                      type="number"
                      min="15"
                      max="1000"
                      step="1"
                      required
                      value={metrosStr}
                      onChange={(e) => {
                        invalidateResult();
                        setMetrosStr(e.target.value);
                      }}
                      placeholder="ej. 87"
                      style={{ padding: '10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: 'rgba(2,6,23,0.7)', color: '#F8FAFC' }}
                    />
                  </label>
                  {metrosCandidates.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {metrosCandidates.map((cand) => (
                        <button
                          key={cand}
                          type="button"
                          onClick={() => {
                            invalidateResult();
                            const current = Number(metrosStr);
                            setMetrosStr(String(cand));
                            setMetrosCandidates((prev) =>
                              Array.from(
                                new Set([
                                  ...(Number.isFinite(current) && current >= 15 ? [current] : []),
                                  ...prev.filter((x) => x !== cand),
                                ])
                              )
                            );
                          }}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '999px',
                            fontSize: '0.78rem',
                            border: '1px solid rgba(56,189,248,0.45)',
                            background: 'rgba(56,189,248,0.12)',
                            color: '#7DD3FC',
                            cursor: 'pointer',
                          }}
                        >
                          ¿Era {cand} m²?
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.9rem' }}>Barrio o distrito (131 barrios + 21 distritos)</span>
                  <button
                    type="button"
                    onClick={handleGpsSuggest}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 10px',
                      borderRadius: '8px',
                      border: '1px solid rgba(56,189,248,0.4)',
                      background: 'transparent',
                      color: '#38BDF8',
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                    }}
                  >
                    <MapPin size={14} aria-hidden="true" />
                    <span>Proponer por GPS</span>
                  </button>
                </div>
                <input
                  type="search"
                  value={zoneQuery}
                  onChange={(e) => {
                    invalidateResult();
                    setZoneQuery(e.target.value);
                    setSelectedZoneSlug('');
                    setOutOfCoverageMsg(null);
                  }}
                  placeholder="Escribe tu barrio o distrito"
                  aria-label="Buscar barrio o distrito"
                  style={{ padding: '10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: 'rgba(2,6,23,0.7)', color: '#F8FAFC' }}
                />
                {outOfCoverageMsg && (
                  <p style={{ margin: 0, fontSize: '0.85rem', color: '#FCD34D' }}>{outOfCoverageMsg}</p>
                )}
                {zoneCandidates.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {zoneCandidates.map((cand) => (
                      <button
                        key={`ocr-cand:${cand.kind}:${cand.slug}`}
                        type="button"
                        onClick={() => {
                          invalidateResult();
                          setSelectedZoneKind(cand.kind);
                          setSelectedZoneSlug(cand.slug);
                          setZoneQuery(cand.nombre);
                          setOutOfCoverageMsg(null);
                        }}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '999px',
                          fontSize: '0.78rem',
                          border: '1px solid rgba(56,189,248,0.45)',
                          background: 'rgba(56,189,248,0.12)',
                          color: '#7DD3FC',
                          cursor: 'pointer',
                        }}
                      >
                        ¿Era {cand.nombre}?
                      </button>
                    ))}
                  </div>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {filteredZones.map((z) => {
                    const active = selectedZone ? z.slug === selectedZone.slug && z.kind === selectedZone.kind : false;
                    return (
                      <button
                        key={`${z.kind}:${z.slug}`}
                        type="button"
                        onClick={() => {
                          invalidateResult();
                          setSelectedZoneKind(z.kind);
                          setSelectedZoneSlug(z.slug);
                          setZoneQuery(z.nombre);
                          setOutOfCoverageMsg(null);
                        }}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '999px',
                          fontSize: '0.8rem',
                          border: active ? '1px solid #38BDF8' : '1px solid rgba(148,163,184,0.28)',
                          background: active ? 'rgba(56,189,248,0.2)' : 'rgba(15,23,42,0.5)',
                          color: '#E2E8F0',
                          cursor: 'pointer',
                        }}
                      >
                        {z.nombre} {z.kind === 'distrito' ? '(Distrito)' : `· ${z.distrito}`}
                      </button>
                    );
                  })}
                </div>
                {gpsStatus && <p style={{ margin: 0, fontSize: '0.82rem', color: '#94A3B8' }}>{gpsStatus}</p>}
              </div>

              {formError && <p style={{ color: '#FCA5A5', margin: 0 }}>{formError}</p>}

              <button
                type="submit"
                className="editorial-page__button"
                style={{ justifySelf: 'start', display: 'inline-flex', alignItems: 'center', gap: '8px', border: 'none', cursor: 'pointer' }}
              >
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>Confirmar datos y ver resultado</span>
              </button>
            </form>
            {debugMode && debugPayload && (
              <div style={{ marginTop: '16px', padding: '12px', borderRadius: '10px', background: 'rgba(15,23,42,0.85)', border: '1px dashed rgba(56,189,248,0.4)', fontSize: '0.8rem' }}>
                <p style={{ margin: '0 0 6px', fontWeight: 700, color: '#38BDF8' }}>Diagnóstico OCR (?debug=1)</p>
                <pre style={{ margin: '0 0 8px', whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#E2E8F0' }}>
                  {JSON.stringify(
                    {
                      cropMode: debugPayload.cropMode,
                      rawSize: `${debugPayload.rawWidth}x${debugPayload.rawHeight}`,
                      orientedSize: `${debugPayload.orientedWidth}x${debugPayload.orientedHeight}`,
                      exifOrientation: debugPayload.exifOrientation,
                      processedSize: `${debugPayload.processedWidth}x${debugPayload.processedHeight}`,
                      pass1Ms: debugPayload.pass1Ms,
                      pass2Ms: debugPayload.pass2Ms,
                      totalMs: debugPayload.totalMs,
                      precio: debugPayload.precio,
                      precioCandidates: debugPayload.precioCandidates,
                      metros: debugPayload.metros,
                      metrosCandidates: debugPayload.metrosCandidates,
                      operacion: debugPayload.operacion,
                      zoneCandidates: debugPayload.zoneCandidates,
                      outOfCoverageMunicipality: debugPayload.outOfCoverageMunicipality,
                    },
                    null,
                    2
                  )}
                </pre>
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#94A3B8' }}>
                  {debugPayload.cleanText}
                </pre>
              </div>
            )}
          </section>

          {/* 3. Resultado + Tarjeta PNG + Captación */}
          {confirmedResult && (
            <>
              <section className="editorial-page__section" aria-live="polite">
                <h2>
                  Resultado para {confirmedResult.zone.nombre} ({confirmedResult.operacion === 'venta' ? 'Venta' : 'Alquiler'})
                </h2>
                <p style={{ fontSize: '1.1rem', fontWeight: 700, color: confirmedResult.semaforo === 'debajo' ? '#34D399' : confirmedResult.semaforo === 'linea' ? '#38BDF8' : '#F87171' }}>
                  {confirmedResult.semaforo === 'debajo'
                    ? 'Por debajo de la referencia de oferta'
                    : confirmedResult.semaforo === 'linea'
                      ? 'En línea con la referencia de oferta (±5 %)'
                      : 'Por encima de la referencia de oferta'}
                </p>
                <ul>
                  <li>
                    <strong>Precio por m² del anuncio:</strong>{' '}
                    {formatEsNumber(confirmedResult.anuncioM2, confirmedResult.operacion === 'venta' ? 0 : 2)} €/m²
                  </li>
                  <li>
                    <strong>Referencia de oferta ({OBSERVED_CUTOFF.labelEs} · {confirmedResult.refOfertaNivel}):</strong>{' '}
                    {formatEsNumber(confirmedResult.refOfertaM2, confirmedResult.operacion === 'venta' ? 0 : 2)} €/m² (
                    {confirmedResult.diffPct >= 0 ? '+' : ''}
                    {formatEsNumber(confirmedResult.diffPct, 1)} % respecto a la zona)
                  </li>
                  {confirmedResult.escrituraM2 && (
                    <li>
                      <strong>Precio medio declarado en escritura ({confirmedResult.escrituraAnio}, Colegio de Registradores · {confirmedResult.escrituraNivel}):</strong>{' '}
                      {formatEsNumber(confirmedResult.escrituraM2, 0)} €/m²
                    </li>
                  )}
                  <li>
                    <strong>Precio objetivo orientativo para negociar:</strong>{' '}
                    {confirmedResult.semaforo === 'encima' ? (
                      <>
                        {formatEsNumber(confirmedResult.precioObjetivoBajo, 0)} – {formatEsNumber(confirmedResult.precioObjetivoAlto, 0)}{' '}
                        {confirmedResult.operacion === 'venta' ? '€' : '€/mes'}
                      </>
                    ) : (
                      'Ya está en línea o por debajo de la referencia: no hace falta pedir rebaja'
                    )}
                  </li>
                </ul>
                {confirmedResult.escrituraM2 && (
                  <p style={{ fontSize: '0.86rem', opacity: 0.85 }}>
                    La brecha anuncio/escritura no es el descuento esperable al negociar: mezcla la diferencia entre precio anunciado y precio escriturado, la distinta composición de las viviendas vendidas frente a las anunciadas y la evolución de precios entre {confirmedResult.escrituraAnio} y noviembre de 2026.
                  </p>
                )}

                <div style={{ marginTop: '14px', padding: '14px', borderRadius: '10px', background: 'rgba(15,23,42,0.65)', border: '1px solid rgba(148,163,184,0.25)' }}>
                  <p style={{ margin: '0 0 8px', fontWeight: 600 }}>Texto de contraoferta listo para enviar</p>
                  <p style={{ margin: '0 0 10px', fontSize: '0.9rem', lineHeight: 1.45 }}>{counterOfferText}</p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => handleCopyText(counterOfferText, 'Texto de contraoferta copiado.')}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(56,189,248,0.4)', background: 'transparent', color: '#F8FAFC', cursor: 'pointer' }}
                    >
                      <Copy size={14} aria-hidden="true" />
                      <span>Copiar contraoferta</span>
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(counterOfferText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 12px', borderRadius: '8px', background: '#059669', color: '#FFFFFF', textDecoration: 'none', fontWeight: 600, fontSize: '0.9rem' }}
                    >
                      <span>Abrir en WhatsApp</span>
                    </a>
                  </div>
                </div>

                <p
                  className="editorial-page__note"
                  style={{
                    marginTop: '12px',
                    background: 'rgba(15, 23, 42, 0.85)',
                    color: '#CBD5E1',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 163, 184, 0.28)',
                  }}
                >
                  Referencia estadística informativa basada en series de oferta y registro; no es una tasación oficial.
                </p>
              </section>

              <section className="editorial-page__section">
                <h2>Tarjeta compartible</h2>
                <canvas
                  ref={canvasRef}
                  style={{ width: '100%', maxWidth: '680px', height: 'auto', borderRadius: '12px', border: '1px solid rgba(56,189,248,0.28)' }}
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '12px' }}>
                  <button
                    type="button"
                    onClick={handleShareNative}
                    className="editorial-page__button"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', border: 'none', cursor: 'pointer' }}
                  >
                    <Share2 size={16} aria-hidden="true" />
                    <span>Compartir tarjeta</span>
                  </button>
                  {shareCardUrl && (
                    <a
                      href={shareCardUrl}
                      download={`dmiyc-${confirmedResult.zone.slug}.png`}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '10px 16px', borderRadius: '10px', border: '1px solid rgba(148,163,184,0.35)', color: '#F8FAFC', textDecoration: 'none' }}
                    >
                      <Download size={16} aria-hidden="true" />
                      <span>Descargar PNG</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopyText(fichaFullUrl, 'Enlace a la ficha copiado.')}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '10px 16px', borderRadius: '10px', border: '1px solid rgba(148,163,184,0.35)', background: 'transparent', color: '#F8FAFC', cursor: 'pointer' }}
                  >
                    <Copy size={16} aria-hidden="true" />
                    <span>Copiar enlace a ficha de {confirmedResult.zone.nombre}</span>
                  </button>
                </div>
                {copyFeedback && <p style={{ color: '#34D399', marginTop: '8px', fontSize: '0.9rem' }}>{copyFeedback}</p>}
                <div className="editorial-page__actions" style={{ marginTop: '14px' }}>
                  <Link href={fichaPath}>Ver ficha completa de {confirmedResult.zone.nombre}</Link>
                  <Link
                    href={`/madrid/veredicto?${confirmedResult.zone.kind === 'barrio' ? `zona=${encodeURIComponent(confirmedResult.zone.nombre)}` : `distrito=${encodeURIComponent(confirmedResult.zone.nombre)}`}&precio=${confirmedResult.precio}&superficie=${confirmedResult.metros}&operacion=${confirmedResult.operacion}`}
                  >
                    Abrir en Veredicto avanzado
                  </Link>
                </div>
              </section>

              <PriceAlertCapture zoneName={confirmedResult.zone.nombre} />
            </>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
