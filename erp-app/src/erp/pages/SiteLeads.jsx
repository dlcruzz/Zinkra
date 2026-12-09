import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMeta } from '../components/Shell'
import { useData, fetchRows, rpc } from '../lib/data'
import { waLink, dmy } from '../lib/format'
import { PageHead, Loading, ErrorBox, Badge, Modal, Empty, AsyncButton } from '../components/ui'

const ROTULO = { pageview: 'Abriu', click: 'Clicou', scroll: 'Rolou até', leave: 'Saiu após', lead: 'Enviou o formulário' }
const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

function descreve(e) {
  if (e.type === 'pageview') return `${ROTULO.pageview} ${e.path}`
  if (e.type === 'click') return `${ROTULO.click} em "${e.target}" (${e.path})`
  if (e.type === 'scroll') return `${ROTULO.scroll} ${e.value}% de ${e.path}`
  if (e.type === 'leave') return `${ROTULO.leave} ${e.value}s em ${e.path}`
  return ROTULO.lead
}

export default function SiteLeads() {
  useMeta('Site', 'Leads do site')
  const [caminho, setCaminho] = useState(null)

  const { data, loading, error, reload } = useData(
    async () => {
      const [leads, stages] = await Promise.all([
        fetchRows('leads', { where: (q) => q.eq('origin', 'Site'), order: 'created_at', limit: 500 }),
        fetchRows('pipeline_stages', { order: 'sort', ascending: true }).catch(() => []),
      ])
      return { leads, stages }
    },
    ['leads', 'pipeline_stages'],
  )

  if (loading) return <Loading />
  if (error) return <ErrorBox error={error} onRetry={reload} />
  const stageName = (id) => data.stages.find((s) => s.id === id)?.name || '—'
  const leads = data.leads

  return (
    <div className="stack">
      <PageHead title="Leads do site" sub="Quem preencheu o formulário de orçamento no site. Cada um já entrou no funil de Leads, com o próximo passo para hoje.">
        <Link className="btn" to="/erp/leads">Todos os leads</Link>
      </PageHead>

      {!leads.length ? (
        <Empty icon="leads">Nenhum lead veio pelo site ainda. Quando alguém preencher nome e telefone no site, aparece aqui na hora.</Empty>
      ) : (
        <div className="card tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Quando</th><th>Nome</th><th>WhatsApp</th><th>Quer</th><th>Preencheu em</th><th>Etapa</th><th className="r">Caminho</th></tr></thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id}>
                  <td className="num">{dmy(l.created_at)} {hora(l.created_at).slice(0, 5)}</td>
                  <td><Link to={`/erp/leads/${l.id}`}><strong>{l.company}</strong></Link></td>
                  <td>{l.phone ? <a href={waLink(l.phone, `Olá, ${l.company}! Aqui é da Zinkra, vi seu pedido de orçamento no site.`)} target="_blank" rel="noreferrer">{l.phone}</a> : '—'}</td>
                  <td>{l.niche || '—'}</td>
                  <td>{l.site_page || '—'}</td>
                  <td><Badge>{stageName(l.stage_id)}</Badge></td>
                  <td className="r">{l.site_session ? <button type="button" className="btn s" onClick={() => setCaminho(l)}>Ver caminho</button> : <span className="lbl">sem rastreio</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {caminho ? <Caminho lead={caminho} onClose={() => setCaminho(null)} /> : null}
    </div>
  )
}

function Caminho({ lead, onClose }) {
  const { data, loading, error, reload } = useData(() => rpc('site_journey', { p_session: lead.site_session }), [], [lead.site_session])
  return (
    <Modal title={`O que ${lead.company} fez no site`} onClose={onClose} footer={<button type="button" className="btn" onClick={onClose}>Fechar</button>}>
      {loading ? <Loading rows={5} kpis={0} /> : error ? <ErrorBox error={error} onRetry={reload} /> : !data?.length ? (
        <p className="lbl">Sem registro: a pessoa não aceitou a análise de uso ou os dados já foram apagados.</p>
      ) : (
        <div className="stack">
          {data.map((e, i) => (
            <div key={i} className="li"><span>{descreve(e)}</span><span className="lbl num">{hora(e.at)}</span></div>
          ))}
        </div>
      )}
    </Modal>
  )
}
