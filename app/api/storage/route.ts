import { NextRequest, NextResponse } from 'next/server';

const N8N_WEBHOOK_URL =
  process.env.N8N_WEBHOOK_URL ||
  'https://n8n.joelbastonelopez.com/webhook/funny-face-studio-7f9a2c4e-8b1d-4e3a-9c5f-2026jbl';
const N8N_STUDIO_KEY = process.env.N8N_STUDIO_KEY || 'jbl-funny-2026';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const upstream = await fetch(N8N_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-studio-key': N8N_STUDIO_KEY,
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });

    const text = await upstream.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      data = { ok: false, error: 'Respuesta inválida del servidor' };
    }

    return NextResponse.json(data, { status: upstream.status });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Error de conexión',
      },
      { status: 502 }
    );
  }
}
