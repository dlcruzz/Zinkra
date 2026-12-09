import React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMeta } from '../components/Shell'
import { useAuth } from '../lib/auth'
import { useData, fetchRows, update } from '../lib/data'
import { PageHead, Loading, ErrorBox, Badge, Empty } from '../components/ui'
import { PROJECT_STAGES } from '../lib/constants'

/**
 * Visão dos projetos que aparecem no site. O cadastro é o mesmo da aba Projetos:
 * aqui só se escolhe o que vai para o site; fotos, vídeos e textos ficam na aba "Site" de cada projeto.
 */
export default function SiteAdmin() {
  useMeta('Site', 'Projetos no site')
  const auth = useAuth()
  const nav = useNavigate()
  const { data, loading, error, reload } = useData(
    async () => {
      const [projects, clients] = await Promise.all([
        fetchRows('projects', { order: 'created_at' }),
        fetchRows('clients', { select: 'id, name' }).catch(() => []),
      ])
      return { projects, clients }
    },
    ['projects', 'clients'],
  )
  if (loading) return <Loading />
  if (error) return <ErrorBox error={error} onRetry={reload} />

  const cliente = (id) => data.clients.find((c) => c.id === id)?.name || '—'
  const lista = [...data.projects].sort((a, b) => Number(!!b.site_published) - Number(!!a.site_published))
  const pode = auth.isTotal('projetos')
  const noSite = lista.filter((p) => p.site_published).length

  return (
    <div className="stack">
      <PageHead title="Projetos no site" sub={`${noSite} de ${lista.length} projetos aparecem no site. Para mostrar um projeto, marque a caixa e complete a aba Site dele.`}>
        <a className="btn" href="/projetos" target="_blank" rel="noreferrer">Ver no site</a>
        <Link className="btn" to="/erp/projetos">Projetos</Link>
      </PageHead>
      {!lista.length ? <Empty icon="folder">Nenhum projeto cadastrado ainda. Crie em Projetos e ele aparece aqui.</Empty> : (
        <div className="card tbl-wrap">
          <table className="tbl">
            <thead><tr><th style={{ width: 56 }}>No site</th><th>Projeto</th><th>Cliente</th><th>Etapa</th><th>Capa</th><th>Vídeo</th><th className="r">Galeria</th><th></th></tr></thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.id} className="click" onClick={() => nav(`/erp/projetos/${p.id}?tab=site`)}>
                  <td onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" disabled={!pode} checked={!!p.site_published} aria-label={`Mostrar ${p.name} no site`}
                      onChange={(e) => update('projects', p.id, { site_published: e.target.checked, site_slug: p.site_slug || p.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') })} />
                  </td>
                  <td><strong>{p.site_name || p.name}</strong>{p.site_featured ? <span className="lbl"> · destaque</span> : null}</td>
                  <td>{cliente(p.client_id)}</td>
                  <td><Badge>{PROJECT_STAGES[p.stage]}</Badge></td>
                  <td>{p.site_cover_url ? <img src={p.site_cover_url} alt="" style={{ width: 44, height: 28, objectFit: 'cover', borderRadius: 4, display: 'block' }} /> : <span className="lbl">sem capa</span>}</td>
                  <td>{p.site_motion_url ? 'Sim' : <span className="lbl">não</span>}</td>
                  <td className="r num">{Array.isArray(p.site_gallery) ? p.site_gallery.length : 0}</td>
                  <td className="r"><span className="btn s">Editar para o site</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
