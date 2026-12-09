import type { MetadataRoute } from 'next';
import { SITE } from '@/data/site';
import { getProjetos } from '@/lib/site-data';
import { solucoes } from '@/data/solucoes';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const projetos = await getProjetos();
  const agora = new Date();
  const fixas = ['', '/sobre', '/projetos', '/contato', '/privacidade', '/cookies', '/termos'];
  return [
    ...fixas.map((p) => ({ url: `${SITE.url}${p}`, lastModified: agora, priority: p === '' ? 1 : 0.7 })),
    ...projetos.map((p) => ({ url: `${SITE.url}/projetos/${p.slug}`, lastModified: agora, priority: 0.6 })),
    ...solucoes.map((s) => ({ url: `${SITE.url}/solucoes/${s.slug}`, lastModified: agora, priority: 0.8 })),
  ];
}
