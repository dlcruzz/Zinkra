import React, { useMemo, useState } from 'react'
import { useMeta } from '../components/Shell'
import { useData, fetchRows, rpc } from '../lib/data'
import { PageHead, Seg, Loading, ErrorBox, Card, Kpi, Empty } from '../components/ui'

const mmss = (s) => (s >= 60 ? `${Math.floor(s / 60)}min ${s % 60}s` : `${s}s`)
const hora = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

function Lista({ itens, rotulo, valor, sufixo = '' }) {
  const max = Math.max(1, ...itens.map((i) => i[valor]))
  if (!itens.length) return <p className="lbl" style={{ padding: 16 }}>Sem dados ainda.</p>
  return (
    <div className="stack" style={{ padding: 16, gap: 10 }}>
      {itens.map((i, k) => (
        <div key={k}>
          <div className="row" style={{ justifyContent: 'space-between' }}><span>{i[rotulo]}</span><span className="num">{i[valor]}{sufixo}</span></div>
          <div className="bar"><i style={{ width: `${(i[valor] / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  )
}

export default function SiteAnalise() {
  useMeta('Site', 'Análise do site')
  const [dias, setDias] = useState(30)

  const { data, loading, error, reload } = useData(
    async () => {
      const [m, ev, leads] = await Promise.all([
        rpc('site_metrics', { p_days: dias }),
        fetchRows('site_events', { order: 'at', limit: 600 }).catch(() => []),
        fetchRows('leads', { select: 'company, site_session', where: (q) => q.not('site_session', 'is', null), order: null }).catch(() => []),
      ])
      return { m, ev, leads }
    },
    ['site_events'],
    [dias],
  )

  // visitas recentes: agrupa os últimos eventos por sessão e mostra o percurso de páginas
  const sessoes = useMemo(() => {
    const por = new Map()
    ;(data?.ev || []).forEach((e) => {
      if (!por.has(e.session_id)) por.set(e.session_id, [])
      por.get(e.session_id).push(e)
    })
    return [...por.entries()]
      .map(([id, ev]) => {
        const ord = ev.slice().sort((a, b) => new Date(a.at) - new Date(b.at))
        const paginas = ord.filter((e) => e.type === 'pageview').map((e) => e.path)
        const cliques = ord.filter((e) => e.type === 'click').length
        const lead = ord.some((e) => e.type === 'lead')
        const seg = ord.filter((e) => e.type === 'leave').reduce((a, e) => a + (e.value || 0), 0)
        const local = [ord[0].geo_city, ord[0].geo_region].filter(Boolean).join(' / ')
        const nome = (data?.leads || []).find((l) => l.site_session === id)?.company
        return { id, quando: ord[0].at, device: ord[0].device, ref: ord[0].referrer, local, nome, paginas, cliques, lead: lead || !!nome, seg }
      })
      .sort((a, b) => new Date(b.quando) - new Date(a.quando))
      .slice(0, 25)
  }, [data])

  if (loading) return <Loading />
  if (error) return <ErrorBox error={error} onRetry={reload} />
  const m = data.m || {}
  const dia = m.por_dia || []
  const maxDia = Math.max(1, ...dia.map((d) => d.visitantes))
  const taxa = m.visitantes ? Math.round(((m.leads || 0) / m.visitantes) * 1000) / 10 : 0

  return (
    <div className="stack">
      <PageHead title="Análise do site" sub="Só entram visitantes que aceitaram o aviso de cookies. O nome só aparece de quem preencheu o formulário; os demais são anônimos, com cidade aproximada.">
        <Seg value={dias} onChange={setDias} options={[[7, '7 dias'], [30, '30 dias'], [90, '90 dias']]} />
      </PageHead>

      {!m.visitantes ? (
        <Empty icon="chart">Ainda não há visitas registradas. Assim que alguém aceitar o aviso de cookies e navegar, os números aparecem aqui.</Empty>
      ) : (
        <>
          <div className="grid4" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
            <Kpi label="Visitantes" value={String(m.visitantes)} />
            <Kpi label="Páginas vistas" value={String(m.paginas)} />
            <Kpi label="Tempo médio por página" value={mmss(m.tempo_medio || 0)} />
            <Kpi label="Leads do site" value={String(m.leads || 0)} hint={`${taxa}% dos visitantes`} accent />
          </div>

          <Card title="Visitantes por dia">
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 120, padding: '12px 16px 8px' }}>
              {dia.map((d) => (
                <div key={d.dia} title={`${d.dia.split('-').reverse().slice(0, 2).join('/')}: ${d.visitantes} visitantes`} style={{ flex: '1 1 0', maxWidth: 28, height: `${Math.max(4, (d.visitantes / maxDia) * 100)}%`, background: 'var(--green-tx, #15c45a)', borderRadius: 2 }} />
              ))}
            </div>
          </Card>

          <div className="grid2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 12 }}>
            <Card title="Páginas mais vistas"><Lista itens={m.top_paginas || []} rotulo="path" valor="visitas" /></Card>
            <Card title="O que mais é clicado"><Lista itens={m.top_cliques || []} rotulo="alvo" valor="cliques" /></Card>
            <Card title="Até onde rolam a home"><Lista itens={(m.scroll || []).map((s) => ({ ...s, ate: `${s.ate}% da página` }))} rotulo="ate" valor="sessoes" /></Card>
            <Card title="Onde mais saem"><Lista itens={m.saidas || []} rotulo="path" valor="saidas" /></Card>
            <Card title="De onde vêm"><Lista itens={m.origens || []} rotulo="origem" valor="visitantes" /></Card>
            <Card title="De que cidade"><Lista itens={m.locais || []} rotulo="local" valor="visitantes" /></Card>
            <Card title="Aparelho"><Lista itens={m.dispositivos || []} rotulo="tipo" valor="visitantes" /></Card>
          </div>

          <Card title="Visitas recentes (o caminho de cada uma)">
            <div className="tbl-wrap"><table className="tbl">
              <thead><tr><th>Quando</th><th>Quem</th><th>Local</th><th>Aparelho</th><th>Veio de</th><th>Caminho</th><th className="r">Cliques</th><th className="r">Tempo</th><th></th></tr></thead>
              <tbody>
                {sessoes.map((s) => (
                  <tr key={s.id}>
                    <td className="num">{hora(s.quando)}</td>
                    <td>{s.nome ? <strong>{s.nome}</strong> : <span className="lbl">Visitante anônimo</span>}</td>
                    <td>{s.local || '—'}</td>
                    <td>{s.device || '—'}</td>
                    <td>{s.ref || 'Direto'}</td>
                    <td style={{ whiteSpace: 'normal', maxWidth: 420 }}>{s.paginas.join(' → ') || '—'}</td>
                    <td className="r num">{s.cliques}</td>
                    <td className="r num">{mmss(s.seg)}</td>
                    <td>{s.lead ? <span className="b ok dot">Virou lead</span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </Card>
        </>
      )}
    </div>
  )
}
