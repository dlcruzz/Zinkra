import { NextResponse } from 'next/server';
import { chamarFuncao, limitado } from '@/lib/supabase-rpc';

export const runtime = 'nodejs';

/** Recebe lotes de eventos de navegação (só enviados por quem aceitou o aviso). Não guarda IP nem identifica a pessoa. */
export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'desconhecido';
  if (limitado(`track:${ip}`, 60, 60 * 1000)) return new NextResponse(null, { status: 204 });
  try {
    const texto = await req.text(); // sendBeacon manda text/plain
    if (texto.length > 20000) return new NextResponse(null, { status: 204 });
    const eventos = JSON.parse(texto);
    if (Array.isArray(eventos)) {
      // Localização aproximada (cidade/estado) que a hospedagem informa pela conexão. O IP em si não é guardado.
      const dec = (v: string | null) => { try { return v ? decodeURIComponent(v) : undefined; } catch { return v ?? undefined; } };
      const geo = { country: dec(req.headers.get('x-vercel-ip-country')), region: dec(req.headers.get('x-vercel-ip-country-region')), city: dec(req.headers.get('x-vercel-ip-city')) };
      await chamarFuncao('site_track', { p_events: eventos.slice(0, 40).map((e) => ({ ...e, ...geo })) });
    }
  } catch { /* ignora */ }
  return new NextResponse(null, { status: 204 });
}
