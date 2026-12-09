import { projetos as estaticos, type Projeto } from '@/data/projetos';

/**
 * Dados do site que vêm do banco do ERP (Supabase), lidos no servidor.
 * Sem banco configurado ou com a tabela vazia, o site usa os projetos fixos de data/projetos.ts.
 * O visitante só consegue ler o que está publicado (regra no banco) e a contagem de clientes por estado.
 */
const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const CHAVE = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
const REVALIDA = 60; // segundos: o que for publicado no ERP aparece no site em até 1 minuto

async function banco<T>(caminho: string, init?: RequestInit): Promise<T | null> {
  if (!URL_BASE || !CHAVE) return null;
  try {
    const r = await fetch(`${URL_BASE}/rest/v1/${caminho}`, {
      ...init,
      headers: { apikey: CHAVE, Authorization: `Bearer ${CHAVE}`, 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
      next: { revalidate: REVALIDA },
    });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

type Linha = {
  slug: string; name: string; kind: string; year: string; summary: string; problem: string; solution: string; result: string;
  techs: string[] | null; cover_url: string | null; motion_url: string | null; gallery: { type: 'image' | 'video'; url: string }[] | null;
  featured: boolean;
};

/** Projetos marcados "Mostrar no site" no ERP (aba Projetos). Sem nenhum, usa os fixos do código. */
export async function getProjetos(): Promise<Projeto[]> {
  const linhas = await banco<Linha[]>('rpc/site_projects_list', { method: 'POST', body: '{}' });
  if (!linhas || !linhas.length) return estaticos;
  return linhas.map((l) => ({
    slug: l.slug,
    nome: l.name,
    tipo: l.kind,
    ano: l.year,
    imagem: l.cover_url ?? '',
    conceito: false,
    resumo: l.summary,
    problema: l.problem,
    solucao: l.solution,
    resultado: l.result,
    tecnologias: l.techs ?? [],
    galeria: (l.gallery ?? []).filter((g) => g.type === 'image').map((g) => g.url),
    motion: l.motion_url ?? undefined,
    midias: l.gallery ?? [],
    destaque: l.featured,
  }));
}

export async function getProjeto(slug: string) {
  return (await getProjetos()).find((p) => p.slug === slug);
}

/** UF -> quantidade de clientes ativos. Só números, nenhum dado de cliente. */
export async function getClientesPorEstado(): Promise<Record<string, number>> {
  const linhas = await banco<{ uf: string; total: number }[]>('rpc/site_client_states', { method: 'POST', body: '{}' });
  const out: Record<string, number> = {};
  (linhas ?? []).forEach((l) => { out[l.uf] = l.total; });
  return out;
}
