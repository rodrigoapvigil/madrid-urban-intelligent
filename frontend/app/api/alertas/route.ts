import { NextRequest, NextResponse } from 'next/server';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 5;

const ipRequests = new Map<string, number[]>();

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = (ipRequests.get(ip) || []).filter((ts) => ts > windowStart);
  if (recent.length >= RATE_LIMIT_MAX) {
    ipRequests.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipRequests.set(ip, recent);
  return false;
}

export async function POST(req: NextRequest) {
  const clientIp = getClientIp(req);
  if (isRateLimited(clientIp)) {
    return NextResponse.json(
      { error: 'Demasiadas solicitudes. Inténtalo de nuevo en un minuto.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Solicitud no válida.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Solicitud no válida.' }, { status: 400 });
  }

  const { email, zona, consentimiento } = body as Record<string, unknown>;
  const cleanEmail = typeof email === 'string' ? email.trim() : '';
  const cleanZona = typeof zona === 'string' ? zona.trim() : '';

  if (
    !cleanEmail ||
    cleanEmail.length > 254 ||
    !EMAIL_REGEX.test(cleanEmail) ||
    consentimiento !== true ||
    !cleanZona ||
    cleanZona.length > 80
  ) {
    return NextResponse.json(
      { error: 'Datos de suscripción no válidos.' },
      { status: 400 }
    );
  }

  const apiKey = process.env.BREVO_API_KEY?.trim();
  const listId = Number(process.env.BREVO_LIST_ID);
  const templateId = Number(process.env.BREVO_DOI_TEMPLATE_ID);

  if (!apiKey || !Number.isInteger(listId) || listId <= 0 || !Number.isInteger(templateId) || templateId <= 0) {
    return NextResponse.json(
      { error: 'Servicio temporalmente no disponible.' },
      { status: 503 }
    );
  }

  try {
    const brevoRes = await fetch('https://api.brevo.com/v3/contacts/doubleOptinConfirmation', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        email: cleanEmail,
        includeListIds: [listId],
        templateId,
        redirectionUrl: 'https://dmiyc.com/madrid',
        attributes: { ZONA: cleanZona },
      }),
    });

    if (!brevoRes.ok) {
      return NextResponse.json(
        { error: 'No se pudo procesar la suscripción en este momento.' },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'No se pudo procesar la suscripción en este momento.' },
      { status: 502 }
    );
  }
}
