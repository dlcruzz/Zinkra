import { NextResponse } from 'next/server';
import { bancoConfigurado, chamarFuncao, limitado } from '@/lib/supabase-rpc';

export const runtime = 'nodejs';

/** Lead rápido (nome + telefone). Cai direto no CRM do ERP com origem "Site". */
export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'desconhecido';
  if (limitado(`lead:${ip}`, 5, 10 * 60 * 1000)) {
    return NextResponse.json({ erro: 'Muitos envios seguidos. Tente de novo em alguns minutos.' }, { status: 429 });
  }
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return NextResponse.json({ erro: 'Pedido inválido.' }, { status: 400 }); }

  // Campo isca preenchido = robô
  if (typeof b.site === 'string' && b.site.trim() !== '') return NextResponse.json({ ok: true });

  const nome = String(b.nome ?? '').trim().slice(0, 80);
  const telefone = String(b.telefone ?? '').trim().slice(0, 30);
  const digitos = telefone.replace(/\D/g, '');
  if (nome.length < 2 || digitos.length < 10 || digitos.length > 13) {
    return NextResponse.json({ erro: 'Confira o nome e o telefone com DDD.' }, { status: 400 });
  }
  if (!bancoConfigurado) return NextResponse.json({ erro: 'O envio ainda não está configurado.' }, { status: 503 });

  const { ok, data } = await chamarFuncao<string>('site_submit_lead', {
    p_name: nome,
    p_phone: telefone,
    p_interest: String(b.interesse ?? '').slice(0, 80) || null,
    p_message: String(b.mensagem ?? '').slice(0, 1000) || null,
    p_session: String(b.sid ?? '').slice(0, 64) || null,
    p_page: String(b.pagina ?? '').slice(0, 200) || null,
  });
  if (!ok || data === 'invalido') {
    return NextResponse.json({ erro: 'Não foi possível enviar agora. Chame no WhatsApp.' }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
