import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMeta } from '../components/Shell'
import { useAuth } from '../lib/auth'
import { useWorld, cashSummary, monthlyFlow, proposalTotal } from '../lib/world'
import { buildInsights, prospectFunnel } from '../lib/insights'
import { brl, brl0, today, dm, daysSince, monthLabel, inRange, hoursLabel, localDay, MONTHS } from '../lib/format'
import { periodoDaJanela, resultado, cobrancas } from '../lib/financeiro'
import { datasSuspeitas } from '../lib/revisao'
import { servicosQuePedemAcao } from '../lib/servicos'
import { PageHead, Card, Loading, ErrorBox, Badge } from '../components/ui'
import { GroupedBars, Funnel, StackBar } from '../components/charts'
import { InsightList } from '../components/Insights'
import BlocoVendas, { SeletorPeriodo, Indicador } from '../components/Vendas'
import Cascata from '../components/Cascata'
import AvisoFora from '../components/AvisoFora'
import CaixinhasResumo from '../components/CaixinhasResumo'
import { PROJECT_STAGES, PROJECT_STAGE_CLASS, FRONTS, FRONT_COLORS } from '../lib/constants'
import { Icon } from '../lib/icons'

const OPEN = new Set(['briefing', 'design', 'desenvolvimento', 'revisao', 'ajustes'])

// Uma linha com o que pede ação; os detalhes abrem só se você quiser.
function Pendencias({ w, atrasadas, tarefas, podeEditar, financeiro }) {
  const [aberto, setAberto] = useState(false)
  const fora = financeiro ? (w.comissoesSoltas?.length || 0) + (w.semCliente?.length || 0) + (w.semProjeto?.length || 0) : 0
  const datas = financeiro ? datasSuspeitas({ fin: w.fin, saas: w.saas }).length : 0
  const servicos = financeiro ? servicosQuePedemAcao(w.servicos).length : 0
  const itens = [
    atrasadas ? ['Cobranças atrasadas', atrasadas, '/erp/financeiro/receber'] : null,
    fora ? ['Valores fora dos totais', fora, null] : null,
    servicos ? ['Serviços vencendo', servicos, '/erp/assinaturas?aba=servicos'] : null,
    datas ? ['Datas para conferir', datas, '/erp/financeiro/datas'] : null,
    tarefas ? ['Tarefas vencidas', tarefas, '/erp/tarefas'] : null,
  ].filter(Boolean)
  if (!itens.length) return null
  return (
    <>
      <section className="pend" aria-label="Pendências">
        <span className="pend-titulo"><Icon name="bell" size={14} />Pendências ({itens.length})</span>
        <ul>
          {itens.map(([nome, n, to]) => (
            <li key={nome}>{to ? <Link to={to}>{nome} <b className="num">{n}</b></Link> : <button type="button" onClick={() => setAberto((a) => !a)} aria-expanded={aberto}>{nome} <b className="num">{n}</b></button>}</li>
          ))}
        </ul>
        <Link className="btn s p" to={itens[0][2] || '/erp'} onClick={(e) => { if (!itens[0][2]) { e.preventDefault(); setAberto((a) => !a) } }}>{aberto ? 'Fechar' : 'Resolver agora'}</Link>
      </section>
      {aberto ? <AvisoFora w={w} podeEditar={podeEditar} /> : null}
    </>
  )
}

export default function Dashboard() {
  useMeta('Visão', 'Painel')
  const auth = useAuth()
  const [janela, setJanela] = useState('mes')
  const { data: w, loading, error, reload } = useWorld()

  const calc = useMemo(() => {
    if (!w) return null
    const t = today()
    const periodo = periodoDaJanela(janela, t)
    const from = periodo.de || '2000-01-01'
    const to = periodo.ate
    const cs = cashSummary(w, t)
    const goal = w.settings.goals?.monthly_revenue_cents || 0
    const flow = monthlyFlow(w, 6, 0, t)
    const funnel = prospectFunnel(w, from, to)
    const projects = w.projects.filter((p) => OPEN.has(p.stage)).sort((a, b) => (a.due_on || '9') < (b.due_on || '9') ? -1 : 1)
    const people = auth.members.map((m) => {
      const mine = w.tasks.filter((x) => x.owner_id === m.id)
      return {
        ...m,
        open: mine.filter((x) => x.status !== 'done').length,
        late: mine.filter((x) => x.status !== 'done' && x.due_on && x.due_on < t).length,
        done: mine.filter((x) => x.done_at && inRange(x.done_at, from, to)).length,
      }
    })
    const created = w.tasks.filter((x) => inRange(x.created_at, from, to)).length
    const doneP = w.tasks.filter((x) => x.done_at && inRange(x.done_at, from, to)).length
    const openProps = w.proposals.filter((p) => ['enviada', 'vista'].includes(p.status))
    const propsTotal = openProps.reduce((a, p) => a + proposalTotal(p, w.items).once + proposalTotal(p, w.items).monthly, 0)
    // horas por frente
    const byFront = {}
    w.timeEntries.filter((e) => inRange(e.started_at, from, to)).forEach((e) => {
      const task = w.tasks.find((x) => x.id === e.task_id)
      const proj = w.projects.find((p) => p.id === (e.project_id || task?.project_id))
      const f = task?.front || proj?.front || 'interno'
      byFront[f] = (byFront[f] || 0) + (e.minutes || Math.round((Date.now() - new Date(e.started_at)) / 60000))
    })
    const totalMin = Object.values(byFront).reduce((a, b) => a + b, 0)
    const recurringClients = new Set(w.contracts.filter((c) => c.kind === 'recurring' && c.active).map((c) => c.client_id)).size
    const ctx = { uid: auth.uid, isDirector: auth.isDirector, canSee: auth.canSee, memberName: auth.memberName }
    const insights = buildInsights(w, ctx)
    return { t, from, to, cs, goal, flow, funnel, projects, people, created, doneP, openProps, propsTotal, byFront, totalMin, recurringClients, insights }
  }, [w, janela, auth])

  if (error) return <div className="page"><ErrorBox error={error} onRetry={reload} /></div>
  if (loading || !calc) return <Loading page rows={6} />
  const c = calc
  const now = new Date()
  const maxFunnelDrop = (() => {
    let worst = null
    c.funnel.forEach((s, i) => {
      if (!i || !c.funnel[i - 1].value) return
      const r = s.value / c.funnel[i - 1].value
      if (!worst || r < worst.r) worst = { r, a: c.funnel[i - 1].label, b: s.label }
    })
    return worst
  })()

  const financeiro = auth.canSee('financeiro')
  const cob = cobrancas(w, c.t)
  const doPeriodo = periodoDaJanela(janela, c.t)
  const r = resultado(w, { de: doPeriodo.de, ate: doPeriodo.ate })
  const tarefasVencidas = w.tasks.filter((x) => x.status !== 'done' && x.due_on && x.due_on < c.t).length

  return (
    <div className="page">
      <PageHead title="Painel da Zinkra" sub={`${MONTHS[now.getMonth()]} de ${now.getFullYear()} · vendas, dinheiro e pendências`}>
        <SeletorPeriodo value={janela} onChange={setJanela} />
      </PageHead>

      <Pendencias w={w} atrasadas={financeiro ? cob.qtdAtrasadas : 0} tarefas={tarefasVencidas} financeiro={financeiro} podeEditar={auth.canEdit('financeiro')} />

      {financeiro ? (
        <>
          <BlocoVendas w={w} janela={janela} />
          <div className="ind-grade">
            <Indicador icone="users" nome="Comissões do período" valor={brl(r.comissao)} apoio={`paga ${brl(r.comissaoPaga)}`} to="/erp/parceiros" />
            <Indicador icone="clock" nome="Cobranças pendentes" valor={brl(cob.pendentes)} apoio={`${cob.qtdPendentes} a receber no prazo ou sem data`} to="/erp/financeiro/receber" />
            <Indicador icone="bell" nome="Cobranças atrasadas" valor={brl(cob.atrasadas)} alerta={cob.atrasadas > 0} apoio={`${cob.qtdAtrasadas} vencida(s)`} to="/erp/financeiro/receber" />
            <Indicador icone="repeat" nome="Recorrente por mês" valor={brl(c.cs.mrr)} apoio="assinaturas e mensalidades" to="/erp/assinaturas" />
            <Indicador icone="down" nome="A receber" valor={brl(cob.total)} apoio={`${cob.projetos} projeto(s) com saldo`} to="/erp/financeiro/receber" />
            <Indicador icone="user" nome="Comissões a pagar" valor={brl(c.cs.projComm)} apoio="parceiros dos projetos" to="/erp/parceiros" />
            <Indicador icone="up" nome="A pagar em 30 dias" valor={brl(c.cs.pay30)} apoio={c.cs.payWeek.length ? `${c.cs.payWeek.length} vence(m) esta semana` : 'nada nesta semana'} to="/erp/financeiro/pagar" />
          </div>
          <Cascata w={w} janela={janela} />
          <CaixinhasResumo w={w} />
        </>
      ) : null}

      <section className="grid-2">
        <Card pad title={<h2>Entradas e saídas · 6 meses</h2>} action={<div className="legend"><span><i style={{ background: 'var(--green)' }} />Entradas</span><span><i style={{ background: '#5C6161' }} />Saídas</span></div>}>
          <GroupedBars labels={c.flow.map((m) => monthLabel(m.key))} highlight={c.flow.length - 1} goal={c.goal}
            series={[{ name: 'Entradas', color: 'var(--green)', values: c.flow.map((m) => m.inDone) }, { name: 'Saídas', color: '#5C6161', values: c.flow.map((m) => m.outDone) }]} />
          {c.goal ? <span className="lbl" style={{ display: 'block', marginTop: 8 }}>Tracejado = meta mensal de {brl0(c.goal)}</span> : null}
        </Card>
        <Card pad title={<h2>Funil de prospecção · {periodoDaJanela(janela).legenda}</h2>} action={<Link to="/erp/relatorios" style={{ fontSize: 12 }}>Ver relatório</Link>}>
          <Funnel steps={c.funnel} />
          <span className="lbl" style={{ display: 'block', marginTop: 12 }}>
            % = conversão da etapa anterior.{maxFunnelDrop ? ` Maior queda: ${maxFunnelDrop.a.toLowerCase()} → ${maxFunnelDrop.b.toLowerCase()}.` : ''}
          </span>
        </Card>
      </section>

      <section className="grid-3">
        <Card title="O sistema sugere" action={<Link to="/erp/inteligencia" style={{ fontSize: 12 }}>Todas ({c.insights.length})</Link>}>
          <InsightList items={c.insights} limit={5} compact />
        </Card>
        <Card title="Projetos ativos" action={<Link to="/erp/projetos" style={{ fontSize: 12 }}>Todos ({c.projects.length})</Link>}>
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Projeto</th><th>Etapa</th><th>Prazo</th></tr></thead>
            <tbody>
              {c.projects.slice(0, 6).map((p) => (
                <tr key={p.id}>
                  <td className="ellipsis" style={{ maxWidth: 220 }}><Link to={`/erp/projetos/${p.id}`} style={{ color: 'var(--tx)' }}>{p.name}</Link></td>
                  <td><Badge kind={PROJECT_STAGE_CLASS[p.stage]}>{PROJECT_STAGES[p.stage]}</Badge></td>
                  <td className="num" style={p.due_on && p.due_on < c.t ? { color: 'var(--red)' } : undefined}>{p.due_on ? dm(p.due_on) : '—'}</td>
                </tr>
              ))}
              {!c.projects.length ? <tr><td colSpan={3} className="lbl">Nenhum projeto ativo.</td></tr> : null}
            </tbody>
          </table></div>
        </Card>
        <Card title="Propostas abertas" action={<Link to="/erp/propostas" style={{ fontSize: 12 }}>{brl0(c.propsTotal)} em aberto</Link>}>
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Cliente</th><th>Valor</th><th>Enviada há</th></tr></thead>
            <tbody>
              {c.openProps.slice(0, 6).map((p) => {
                const tot = proposalTotal(p, w.items)
                const name = w.clients.find((x) => x.id === p.client_id)?.name || w.leads.find((l) => l.id === p.lead_id)?.company || p.title
                const d = daysSince(localDay(p.sent_at))
                return (
                  <tr key={p.id}>
                    <td className="ellipsis" style={{ maxWidth: 200 }}><Link to={`/erp/propostas/${p.id}`} style={{ color: 'var(--tx)' }}>{name}</Link></td>
                    <td className="num">{tot.once ? brl0(tot.once) : ''}{tot.monthly ? `${tot.once ? ' + ' : ''}${brl0(tot.monthly)}/mês` : ''}</td>
                    <td className="num" style={d >= 7 ? { color: 'var(--yel)' } : undefined}>{d ?? '—'} dias</td>
                  </tr>
                )
              })}
              {!c.openProps.length ? <tr><td colSpan={3} className="lbl">Nenhuma proposta aguardando resposta.</td></tr> : null}
            </tbody>
          </table></div>
        </Card>
      </section>

      <section className="grid-2">
        <Card title="Tarefas por pessoa" action={<Link to="/erp/tarefas" style={{ fontSize: 12 }}>Abrir tarefas</Link>}>
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Pessoa</th><th className="r">Abertas</th><th className="r">Vencidas</th><th className="r">Feitas no período</th></tr></thead>
            <tbody>
              {c.people.map((p) => (
                <tr key={p.id}><td>{p.name}</td><td className="num r">{p.open}</td><td className="num r" style={p.late ? { color: 'var(--red)' } : undefined}>{p.late}</td><td className="num r">{p.done}</td></tr>
              ))}
            </tbody>
          </table></div>
          <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="lbl" style={{ display: 'flex', justifyContent: 'space-between' }}><span>Concluídas × criadas no período</span><span className="num">{c.doneP} / {c.created}</span></div>
            <div className="bar"><i style={{ width: `${c.created ? Math.min(100, (c.doneP / c.created) * 100) : 0}%` }} /></div>
          </div>
        </Card>
        <Card pad title={<h2>Horas por frente</h2>} action={<span className="lbl num">{hoursLabel(c.totalMin)} registradas</span>}>
          {c.totalMin ? (
            <StackBar format={(v) => hoursLabel(v)} parts={Object.keys(FRONTS).map((k) => ({ label: FRONTS[k], value: c.byFront[k] || 0, color: FRONT_COLORS[k] })).filter((p) => p.value)} />
          ) : <p className="lbl">Nenhuma hora registrada no período. Use o botão ▶ nas tarefas para cronometrar.</p>}
        </Card>
      </section>
    </div>
  )
}
