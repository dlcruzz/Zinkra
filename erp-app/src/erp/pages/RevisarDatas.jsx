import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMeta } from '../components/Shell'
import { useAuth } from '../lib/auth'
import { useData, fetchRows, update, emitChange, notify } from '../lib/data'
import { brl, dmy, today, erroDaData } from '../lib/format'
import { calcularCarteira } from '../lib/financeiro'
import { datasSuspeitas, gravacoesDaRevisao } from '../lib/revisao'
import { carregarFinanceiro } from '../components/FinanceiroLista'
import { PageHead, Loading, ErrorBox, AsyncButton, Empty } from '../components/ui'

const TABELAS = ['project_valores', 'project_recebimentos', 'project_comissao_pagamentos', 'project_comissao_abatimentos', 'project_comandas', 'saas_recebimentos', 'projects', 'clients']

export default function RevisarDatas() {
  useMeta('Financeiro', 'Revisar datas')
  const auth = useAuth()
  const podeEditar = auth.canEdit('financeiro')
  const [edicoes, setEdicoes] = useState({})
  const [previsoes, setPrevisoes] = useState({})
  const { data, loading, error, reload } = useData(async () => {
    const [fin, projects, clients, saasRec, saasProd, temColuna] = await Promise.all([
      carregarFinanceiro(),
      fetchRows('projects'),
      fetchRows('clients', { select: 'id, name' }).catch(() => []),
      fetchRows('saas_recebimentos', { order: 'received_on' }).catch(() => []),
      fetchRows('saas_produtos', { order: null }).catch(() => []),
      // o arquivo da Etapa 2 cria esta coluna
      fetchRows('project_recebimentos', { select: 'data_conferida_em', limit: 1, order: null }).then(() => true, () => false),
    ])
    return { fin, projects, clients, saas: { recebimentos: saasRec, produtos: saasProd }, temColuna }
  }, TABELAS)

  const calc = useMemo(() => {
    if (!data) return null
    const vivos = new Set(data.projects.map((p) => p.id))
    const itens = datasSuspeitas({ fin: data.fin, saas: data.saas }).filter((x) => !x.projectId || vivos.has(x.projectId))
    const semData = calcularCarteira(data.fin, data.projects).linhas
      .filter((l) => l.fin.faltaReceber > 0 && !l.previsao)
      .map((l) => ({ ...l, comanda: (data.fin.comandas || []).find((c) => c.project_id === l.projeto.id && c.status === 'aberta') }))
    return { itens, semData }
  }, [data])

  if (error) return <div className="page"><ErrorBox error={error} onRetry={reload} /></div>
  if (loading || !calc) return <Loading page rows={8} />

  const nomeCliente = (id) => data.clients.find((c) => c.id === id)?.name || 'Sem cliente'
  const origem = (x) => {
    if (!x.projectId) return 'SaaS'
    const p = data.projects.find((j) => j.id === x.projectId)
    return p ? <Link to={`/erp/projetos/${p.id}`}>{nomeCliente(p.client_id)} · {p.name}</Link> : 'Projeto removido'
  }
  const mudar = (chave, patch) => setEdicoes((e) => ({ ...e, [chave]: { ...e[chave], ...patch } }))
  const opcoes = { temColuna: data.temColuna, pagamentos: data.fin.pagamentos }
  const marcados = calc.itens.filter((x) => gravacoesDaRevisao(x, edicoes[x.chave] || {}, opcoes).length)

  const salvar = async () => {
    for (const x of marcados) {
      const e = edicoes[x.chave] || {}
      const erro = erroDaData(e.data || x.data, { futuro: !x.dinheiro })
      if (erro) return notify(`${x.tipo} de ${brl(x.valor)}: ${erro}`, 'err')
    }
    const gravacoes = marcados.flatMap((x) => gravacoesDaRevisao(x, edicoes[x.chave] || {}, opcoes))
    for (const g of gravacoes) await update(g.tabela, g.id, g.patch, { silent: true })
    setEdicoes({})
    ;[...new Set(gravacoes.map((g) => g.tabela))].forEach((t) => emitChange(t))
    notify(`${marcados.length} lançamento(s) revisado(s). O valor antigo fica no histórico do projeto.`, 'ok')
  }

  const salvarPrevisoes = async () => {
    const lista = calc.semData.filter((l) => l.comanda && previsoes[l.projeto.id])
    for (const l of lista) await update('project_comandas', l.comanda.id, { receber_previsto_em: previsoes[l.projeto.id] }, { silent: true })
    setPrevisoes({})
    emitChange('project_comandas')
    notify(`${lista.length} previsão(ões) salva(s).`, 'ok')
  }

  return (
    <div className="page">
      <PageHead title="Revisar datas" sub="Corrija a data ou marque que está certa, e salve tudo de uma vez. O valor não muda aqui.">
        {podeEditar && calc.itens.length ? (
          <AsyncButton className="btn p" disabled={!marcados.length} onClick={salvar}>{marcados.length ? `Salvar ${marcados.length}` : 'Nada para salvar'}</AsyncButton>
        ) : null}
      </PageHead>

      {!data.temColuna ? <div className="note y">Para marcar uma data como certa, rode o arquivo <span className="num">supabase/erp-etapa2-numeros-e-datas.sql</span> no editor SQL do Supabase. Sem ele, só dá para trocar datas.</div> : null}

      <div className="card">
        {calc.itens.length ? (
          <div className="tbl-wrap"><table className="tbl empilha rev">
            <thead><tr><th>Lançamento e por que conferir</th><th>Cliente · projeto</th><th className="r">Valor</th><th>Data real</th><th>Está certa</th></tr></thead>
            <tbody>
              {calc.itens.map((x) => {
                const e = edicoes[x.chave] || {}
                const trocada = e.data && e.data !== x.data
                return (
                  <tr key={x.chave} className={trocada || e.conferida ? 'on' : ''}>
                    <td data-l="Lançamento"><div><b>{x.tipo}</b>{x.descricao ? <span className="lbl rev-desc">{x.descricao}</span> : null}<span className="rev-motivo">{x.motivos.join(' · ')}</span></div></td>
                    <td data-l="Projeto">{origem(x)}</td>
                    <td data-l="Valor" className="num r">{brl(x.valor)}</td>
                    <td data-l="Data real">
                      <div><input type="date" className="in" aria-label={`Data de ${x.tipo} ${brl(x.valor)}`} disabled={!podeEditar} max={x.dinheiro ? today() : undefined}
                        value={e.data ?? x.data ?? ''} onChange={(ev) => mudar(x.chave, { data: ev.target.value })} />
                      {trocada ? <span className="lbl rev-desc">era {dmy(x.data)}</span> : null}</div>
                    </td>
                    <td data-l="Está certa">
                      <input type="checkbox" aria-label={`A data de ${x.tipo} ${brl(x.valor)} está certa`} disabled={!podeEditar || !data.temColuna || trocada}
                        checked={Boolean(e.conferida) && !trocada} onChange={(ev) => mudar(x.chave, { conferida: ev.target.checked })} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table></div>
        ) : <Empty icon="cal">Nenhuma data suspeita.</Empty>}
      </div>

      {calc.semData.length ? (
        <div className="card" style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="cas-topo">
            <h2>A receber sem data</h2>
            {podeEditar ? <AsyncButton className="btn s p" disabled={!Object.values(previsoes).some(Boolean)} onClick={salvarPrevisoes}>Salvar previsões</AsyncButton> : null}
          </div>
          <span className="lbl">Sem uma data, o saldo nunca aparece como atrasado.</span>
          <div className="tbl-wrap"><table className="tbl empilha">
            <thead><tr><th>Cliente · projeto</th><th className="r">Falta receber</th><th>Quando você espera receber</th></tr></thead>
            <tbody>
              {calc.semData.map((l) => (
                <tr key={l.projeto.id}>
                  <td data-l="Projeto">{origem({ projectId: l.projeto.id })}</td>
                  <td data-l="Falta receber" className="num r">{brl(l.fin.faltaReceber)}</td>
                  <td data-l="Previsão">{l.comanda
                    ? <input type="date" className="in" aria-label={`Previsão de ${l.projeto.name}`} disabled={!podeEditar} value={previsoes[l.projeto.id] || ''} onChange={(ev) => setPrevisoes((p) => ({ ...p, [l.projeto.id]: ev.target.value }))} />
                    : <span className="lbl">Abra o projeto para definir</span>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>
      ) : null}
    </div>
  )
}
