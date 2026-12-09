/** Chama uma função do banco do ERP (Supabase) a partir do servidor, com a chave pública (anon). */
const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const CHAVE = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;

export const bancoConfigurado = Boolean(URL_BASE && CHAVE);

export async function chamarFuncao<T = unknown>(nome: string, args: Record<string, unknown>): Promise<{ ok: boolean; data: T | null }> {
  if (!URL_BASE || !CHAVE) return { ok: false, data: null };
  try {
    const r = await fetch(`${URL_BASE}/rest/v1/rpc/${nome}`, {
      method: 'POST',
      headers: { apikey: CHAVE, Authorization: `Bearer ${CHAVE}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      cache: 'no-store',
    });
    if (!r.ok) return { ok: false, data: null };
    const txt = await r.text();
    return { ok: true, data: txt ? (JSON.parse(txt) as T) : null };
  } catch {
    return { ok: false, data: null };
  }
}

/** Limite simples por IP (memória da função). */
const marcas = new Map<string, number[]>();
export function limitado(chave: string, max: number, janelaMs: number) {
  const agora = Date.now();
  const lista = (marcas.get(chave) ?? []).filter((t) => agora - t < janelaMs);
  lista.push(agora);
  marcas.set(chave, lista);
  return lista.length > max;
}
