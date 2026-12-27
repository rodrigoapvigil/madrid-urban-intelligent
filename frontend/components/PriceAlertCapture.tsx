'use client';

import React, { useState } from 'react';
import Link from 'next/link';

interface PriceAlertCaptureProps {
  zoneName: string;
}

const ALERTS_ENDPOINT = process.env.NEXT_PUBLIC_ALERTS_ENDPOINT?.trim() || '';

export default function PriceAlertCapture({ zoneName }: PriceAlertCaptureProps) {
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!ALERTS_ENDPOINT) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !consent) {
      setStatus('error');
      setFeedback('Introduce un email válido y marca el consentimiento explícito.');
      return;
    }

    setStatus('submitting');
    setFeedback(null);

    try {
      const res = await fetch(ALERTS_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          zona: zoneName,
          consentimiento: true,
          origen: 'dmiyc',
        }),
      });
      if (!res.ok) throw new Error('Error al registrar la suscripción');
      setStatus('success');
      setFeedback(`Revisa tu correo y confirma la suscripción para recibir la evolución mensual de ${zoneName}.`);
      setEmail('');
      setConsent(false);
    } catch {
      setStatus('error');
      setFeedback('No se pudo completar el registro ahora. Inténtalo de nuevo más tarde.');
    }
  };

  return (
    <section
      aria-label={`Alertas mensuales de precio en ${zoneName}`}
      style={{
        marginTop: '24px',
        padding: '20px',
        borderRadius: '14px',
        border: '1px solid rgba(56, 189, 248, 0.28)',
        background: 'rgba(15, 23, 42, 0.65)',
      }}
    >
      <h3 style={{ margin: '0 0 6px 0', fontSize: '1.05rem', color: '#F8FAFC' }}>
        Recibe cada mes cómo se mueve el precio en {zoneName}
      </h3>
      <p style={{ margin: '0 0 14px 0', fontSize: '0.88rem', color: '#CBD5E1', lineHeight: 1.45 }}>
        Un único aviso mensual cuando se publique el nuevo corte de oferta del Ayuntamiento de Madrid e Idealista. Sin spam ni cesión a terceros.
      </p>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tu@email.com"
            aria-label="Correo electrónico para alertas mensuales"
            style={{
              flex: '1 1 220px',
              padding: '10px 12px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: 'rgba(2, 6, 23, 0.7)',
              color: '#F8FAFC',
              fontSize: '0.92rem',
            }}
          />
          <button
            type="submit"
            disabled={status === 'submitting'}
            style={{
              padding: '10px 18px',
              borderRadius: '8px',
              border: 'none',
              background: '#0891B2',
              color: '#FFFFFF',
              fontWeight: 600,
              fontSize: '0.9rem',
              cursor: status === 'submitting' ? 'wait' : 'pointer',
            }}
          >
            {status === 'submitting' ? 'Enviando...' : 'Suscribirme'}
          </button>
        </div>
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.82rem', color: '#CBD5E1', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            required
            style={{ marginTop: '3px' }}
          />
          <span>
            Consiento expresamente recibir un correo mensual con la evolución de precios de {zoneName} y he leído la{' '}
            <Link href="/privacidad" style={{ color: '#38BDF8', textDecoration: 'underline' }}>Política de Privacidad</Link>.
          </span>
        </label>
        {feedback && (
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: status === 'success' ? '#34D399' : '#FCA5A5' }}>
            {feedback}
          </p>
        )}
      </form>
    </section>
  );
}
