import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useData, fetchRows, fetchOne, insert, update, remove, archive, notify } from '../lib/data'
import { brl, dmy, hm, erroDaData } from '../lib/format'
import { comissaoDoRecebimento } from '../lib/caixinhas'
import { calcularProjeto, resumoComanda, linhaDoTempo, validarValor, avisoRecebimento, avisoAbatimento, calcularCarteira, ehAcerto, ALERTAS, TIPOS_VALOR, FORMAS_RECEBIMENTO, FORMA_ACERTO } from '../lib/financeiro'
import { Card, Kpi, Loading, ErrorBox, Modal, Field, Select, MoneyInput, DataReal, AsyncButton, useConfirm, Badge } from './ui'
import { carregarFinanceiro } from './FinanceiroLista'
import { Icon } from '../lib/icons'
import { CartaoCampos, ComissaoCampos, cartaoDoBanco, comissaoDoBanco, cartaoParaBanco, comissaoParaBanco, gravarCartao, gravarComissao } from './CartaoComissao'

export const TABELAS_FIN = ['project_valores', 'project_recebimentos', 'project_comissao', 'project_comissao_pagamentos', 'project_comissao_abatimentos', 'project_comandas', 'project_cartao']

const FALTA_TABELA = /does not exist|schema cache|Could not find the table/i

// comandas e histórico vêm de supabase/erp-comandas.sql; sem ele o financeiro segue funcionando sem eles
const opcional = (promessa) => promessa.catch((e) => {
  if (FALTA_TABELA.test(e?.message || '')) return null
  throw e
})

export function useFinanceiroProjeto(projectId, clientId = null) {
  return useData(async () => {
    const where = (q) => q.eq('project_id', projectId)
    try {
      const [valores, recebimentos, parceiros, pagamentos, abatimentos, partners, comandas, historico, cliente, legados, cartoes, repasseOk, acertoOk] = await Promise.all([
        fetchRows('project_valores', { where, order: 'on_date' }),
        fetchRows('project_recebimentos', { where, order: 'received_on' }),
        fetchRows('project_comissao', { where, order: 'created_at' }),
        fetchRows('project_comissao_pagamentos', { where, order: 'paid_on' }),
        fetchRows('project_comissao_abatimentos', { where, order: 'on_date' }),
        fetchRows('partners').catch(() => []),
        opcional(fetchRows('project_comandas', { where, order: 'created_at', ascending: true })),
        opcional(fetchRows('project_fin_log', { where, order: 'feito_em', limit: 40 })),
        clientId ? fetchOne('clients', clientId).catch(() => null) : null,
        clientId ? fetchRows('receivables', { where: (q) => q.eq('client_id', clientId), order: 'due_on', ascending: true }).catch(() => []) : [],
        opcional(fetchRows('project_cartao', { where, order: 'created_at' })),
        // sem erp-repasse-parceiro.sql a coluna não existe: o resto segue funcionando
        fetchRows('project_recebimentos', { select: 'id, comissao_cents', limit: 1, order: null }).then(() => true, () => false),
        // idem para o acerto sem dinheiro (arquivo da Etapa 2)
        fetchRows('project_comissao_abatimentos', { select: 'id, recebimento_id', limit: 1, order: null }).then(() => true, () => false),
      ])
      // cartoes === null: o banco ainda não tem o arquivo erp-cartao-comissao.sql (o resto segue funcionando)
      return { valores, recebimentos, parceiro: parceiros[0] || null, pagamentos, abatimentos, partners, comandas, historico, cliente, legados, cartoes, cartao: cartoes?.[0] || null, repasseOk, acertoOk }
    } catch (e) {
      if (FALTA_TABELA.test(e?.message || '')) return { semTabelas: true }
      throw e
    }
  }, [...TABELAS_FIN, 'project_fin_log', 'clients', 'receivables'], [projectId, clientId])
}

// Comanda aberta do projeto (cria se não existir). Usada também pelo lançamento avulso em Contas a receber.
export async function comandaDoProjeto(project) {
  const lista = await fetchRows('project_comandas', { where: (q) => q.eq('project_id', project.id), order: 'created_at', ascending: true }).catch(() => null)
  if (lista === null) return null // banco sem o arquivo erp-comandas.sql: o item cai sem comanda
  const aberta = lista.find((c) => c.status === 'aberta') || lista[0]
  if (aberta) return aberta.id
  const nova = await insert('project_comandas', { project_id: project.id, client_id: project.client_id || null, title: project.name })
  return nova.id
}

const rotuloItem = (v) => `${TIPOS_VALOR[v.kind] || 'Valor'}${v.description ? ` · ${v.description}` : ''}`

export default function FinanceiroProjeto({ project, onChanged }) {
  const auth = useAuth()
  const confirm = useConfirm()
  const [modal, setModal] = useState(null)
  const { data, loading, error, reload } = useFinanceiroProjeto(project.id, project.client_id)
  const canEdit = auth.canEdit('financeiro')
  const canDelete = auth.isTotal('financeiro')

  const fin = useMemo(() => (data && !data.semTabelas ? calcularProjeto(data) : null), [data])
  const resumo = useMemo(() => (data && !data.semTabelas ? resumoComanda(data) : null), [data])
  const tempo = useMemo(() => (data && !data.semTabelas ? linhaDoTempo(data) : []), [data])

  if (error) return <ErrorBox error={error} onRetry={reload} />
  if (loading || !data) return <Loading rows={5} />
  if (data.semTabelas) {
    return <div className="note y">O financeiro dos projetos ainda não foi criado no banco. Rode o arquivo <span className="num">supabase/erp-financeiro-projetos.sql</span> no SQL Editor do Supabase e atualize esta página.</div>
  }

  const temComandas = data.comandas !== null
  const comanda = temComandas ? (data.comandas.find((c) => c.status === 'aberta') || data.comandas[0] || null) : null
  const itensPorId = Object.fromEntries(data.valores.map((v) => [v.id, rotuloItem(v)]))
  const semValor = data.valores.length === 0
  // parcelas do modelo antigo (Contas a receber) do mesmo cliente que ainda contam por fora deste financeiro
  const legados = (data.legados || []).filter((x) => !(project.contract_id && x.contract_id === project.contract_id))
  const arquivarLegado = async (x) => {
    if (await confirm(`Arquivar a parcela "${x.description}" de ${brl(x.amount_cents)}? Ela sai de Contas a receber e dos totais. Dá para desfazer logo depois.`, { ok: 'Arquivar' })) await archive('receivables', x.id)
  }

  // a comanda nasce no primeiro lançamento; depois todo item e recebimento cai nela
  const garantirComanda = async () => {
    if (!temComandas) return null
    if (comanda) return comanda.id
    const nova = await insert('project_comandas', { project_id: project.id, client_id: project.client_id || null, title: project.name })
    return nova.id
  }

  const apagar = async (tabela, id, texto) => {
    if (await confirm(`Apagar ${texto}? Isso muda os saldos do projeto e fica no histórico.`, { ok: 'Apagar', danger: true })) {
      await remove(tabela, id)
      onChanged?.()
    }
  }
  const fechar = () => { setModal(null); onChanged?.() }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="fin-vinculo" aria-label="Vínculo do financeiro">
        <div>
          <span className="lbl">Cliente</span>
          {data.cliente
            ? <b><Link to={`/erp/clientes?id=${data.cliente.id}`}>{data.cliente.name}</Link>{data.cliente.contact_name ? <span className="lbl"> · {data.cliente.contact_name}</span> : null}</b>
            : <b className="warn">Sem cliente vinculado ao projeto</b>}
        </div>
        <div><span className="lbl">Projeto</span><b>{project.name}</b></div>
        <div>
          <span className="lbl">Comanda</span>
          {temComandas
            ? <b>{comanda ? comanda.title : 'Será criada no primeiro lançamento'}{comanda ? <> <Badge kind={comanda.status === 'aberta' ? 'g' : ''} dot={false}>{comanda.status}</Badge></> : null}</b>
            : <b className="lbl">Rode supabase/erp-comandas.sql para ativar</b>}
        </div>
      </div>

      {comanda && Object.hasOwn(comanda, 'receber_previsto_em') && fin.faltaReceber > 0 ? (
        <div className="note info fin-vazio">
          <span>{comanda.receber_previsto_em ? <>Previsão de receber o saldo de {brl(fin.faltaReceber)}: <b>{dmy(comanda.receber_previsto_em)}</b>.</> : <>Falta receber {brl(fin.faltaReceber)}. Diga quando você espera receber para o saldo entrar no caixa dos próximos 30 dias.</>}</span>
          {canEdit ? <button type="button" className="btn s" onClick={() => setModal('previsao')}>{comanda.receber_previsto_em ? 'Mudar previsão' : 'Definir previsão'}</button> : null}
        </div>
      ) : null}

      <section className="grid-kpi" aria-label="Saldos do projeto">
        <Kpi label="Valor total" value={brl(fin.valorTotal)} hint={fin.temCartao ? `cai na conta ${brl(fin.valorLiquido)} · taxa do cartão ${brl(fin.taxaCartao)}` : `${data.valores.length} item(ns) de valor`} />
        <Kpi label="Recebido" value={brl(fin.recebido)} accent={fin.recebido > 0 && fin.faltaReceber === 0} bar={fin.valorTotal ? (fin.recebido / fin.valorTotal) * 100 : 0}
          hint={fin.acertos ? `${brl(fin.recebidoDinheiro)} em dinheiro · ${brl(fin.acertos)} descontados de comissão` : undefined} />
        <Kpi label="Falta receber" value={brl(fin.faltaReceber)} hint={fin.excedenteRecebido ? `recebido ${brl(fin.excedenteRecebido)} acima do total` : undefined} hintClass="lbl warn" />
        <Kpi label="Comissão a pagar" value={brl(fin.comissaoAPagar)} danger={false}
          hint={fin.temParceiro ? `de ${brl(fin.comissaoTotal)} · já paga ${brl(fin.comissaoPaga)}${fin.abatido ? ` · abatido ${brl(fin.abatido)}` : ''}` : 'sem parceiro neste projeto'} />
      </section>

      {fin.alertas.map((a) => <div key={a} className="note y">{ALERTAS[a]}</div>)}
      {fin.creditoComParceiro > 0 ? <div className="note info">{data.parceiro?.partner_name || 'O parceiro'} está devendo {brl(fin.creditoComParceiro)} para você.</div> : null}

      {canEdit ? (
        <div className="fin-acoes">
          <button type="button" className="btn p" onClick={() => setModal('recebimento')}><Icon name="down" size={14} />Registrar recebimento</button>
          <button type="button" className="btn" onClick={() => setModal('adicional')}><Icon name="plus" size={14} />Adicionar item na comanda</button>
          <button type="button" className="btn" disabled={!fin.temParceiro} title={fin.temParceiro ? '' : 'Defina o parceiro primeiro'} onClick={() => setModal('pagamento')}><Icon name="send" size={14} />Registrar pagamento de comissão</button>
          <button type="button" className="btn" disabled={!fin.temParceiro} title={fin.temParceiro ? '' : 'Defina o parceiro primeiro'} onClick={() => setModal('abatimento')}><Icon name="zap" size={14} />Registrar abatimento</button>
        </div>
      ) : null}

      {semValor ? (
        <div className="note info fin-vazio">
          <span>Este projeto ainda não tem valor combinado. Cadastre o valor base para o ERP calcular os saldos{project.value_cents ? ` (o cadastro do projeto diz ${brl(project.value_cents)}).` : '.'}</span>
          {canEdit && project.value_cents ? (
            <button type="button" className="btn s p" onClick={() => setModal({ novoBase: project.value_cents })}>Usar {brl(project.value_cents)} como valor base</button>
          ) : null}
        </div>
      ) : null}

      <div className="cols">
        <div className="stack" style={{ flex: '2 1 460px', minWidth: 0 }}>
          {data.valores.length ? (
            <Card pad title={<h2>Itens da comanda</h2>} action={<span className="lbl">cobrado até hoje · recebido neste item</span>}>
              <ul className="fin-itens">
                {resumo.itens.map(({ item, cobrado, meses, recebido }) => (
                  <li key={item.id} className="fin-item">
                    <div className="fin-item-m">
                      <span className="fin-ev-t">{rotuloItem(item)}</span>
                      <span className="lbl num">
                        {item.kind === 'mensalidade'
                          ? `${brl(item.amount_cents)} por mês · desde ${dmy(item.starts_on)}${item.ends_on ? ` até ${dmy(item.ends_on)}` : ''} · ${meses} mês(es) cobrado(s)`
                          : dmy(item.on_date)}
                      </span>
                    </div>
                    <div className="fin-item-v num"><b>{brl(cobrado)}</b><span className="lbl">recebido {brl(recebido)}</span></div>
                    {canEdit ? <button type="button" className="btn s ic g" aria-label="Alterar este item" onClick={() => setModal({ editar: item })}><Icon name="edit" size={13} /></button> : null}
                    {canDelete ? <button type="button" className="btn s ic g" aria-label="Apagar este item" onClick={() => apagar('project_valores', item.id, 'este item de valor')}><Icon name="trash" size={13} /></button> : null}
                  </li>
                ))}
              </ul>
              {resumo.semItem ? <span className="lbl" style={{ display: 'block', marginTop: 8 }}>{brl(resumo.semItem)} recebidos sem apontar para um item específico (contam no total da comanda).</span> : null}
            </Card>
          ) : null}

          <Card pad title={<h2>Linha do tempo</h2>} action={<span className="lbl">{tempo.length} lançamento(s)</span>}>
            {tempo.length ? (
              <ol className="fin-tempo">
                {tempo.map((e) => <Evento key={e.tipo + e.row.id} e={e} itens={itensPorId} canDelete={canDelete} onDelete={apagar} onRepasse={canEdit && fin.temParceiro && data.repasseOk ? (row) => setModal({ repasse: row }) : null}
                  onAcerto={canEdit && data.acertoOk ? (row) => setModal({ acerto: row }) : null} />)}
              </ol>
            ) : <p className="lbl">Nada lançado ainda. Use os botões acima.</p>}
          </Card>

          {canEdit && legados.length && !semValor ? (
            <Card pad title={<h2>Parcelas antigas deste cliente</h2>} action={<span className="lbl">modelo antigo</span>}>
              <p className="lbl" style={{ marginBottom: 8 }}>Estas parcelas vêm de Contas a receber e ainda contam por fora deste financeiro. Se o valor delas já está lançado aqui, arquive para não contar duas vezes.</p>
              <ul className="fin-itens">
                {legados.map((x) => (
                  <li key={x.id} className="fin-item">
                    <div className="fin-item-m">
                      <span className="fin-ev-t">{x.description}{x.part_label ? ` (${x.part_label})` : ''}</span>
                      <span className="lbl num">{x.received_on ? `recebida em ${dmy(x.received_on)}` : `vence em ${dmy(x.due_on)}`}</span>
                    </div>
                    <div className="fin-item-v num"><b>{brl(x.amount_cents)}</b></div>
                    <button type="button" className="btn s" onClick={() => arquivarLegado(x)}>Arquivar</button>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
        <div className="stack" style={{ flex: '1 1 280px', minWidth: 0 }}>
          <Card pad title={<h2>Cartão de crédito</h2>} action={canEdit && data.cartoes !== null ? <button type="button" className="btn s" onClick={() => setModal('cartao')}>{data.cartao ? 'Editar' : 'Definir'}</button> : null}>
            {data.cartoes === null ? <p className="lbl">Rode <span className="num">supabase/erp-cartao-comissao.sql</span> no SQL Editor do Supabase para controlar a taxa da maquininha.</p>
              : data.cartao ? (
                <dl className="kv">
                  <dt>Parcelas</dt><dd className="num">{data.cartao.parcelas}x</dd>
                  <dt>Taxa total</dt><dd className="num">{String(Number(data.cartao.taxa_pct)).replace('.', ',')}%</dd>
                  <dt>Taxa em reais</dt><dd className="num">{brl(fin.taxaCartao)}</dd>
                  <dt>Cai na conta</dt><dd className="num">{brl(fin.valorLiquido)}</dd>
                </dl>
              ) : <p className="lbl">Pagamento sem cartão. Se o cliente parcelar no cartão, defina aqui: a taxa vira custo, o faturamento continua cheio e a divisão do caixa usa só o que cai.</p>}
          </Card>
          <Card pad title={<h2>Parceiro e comissão</h2>} action={canEdit ? <button type="button" className="btn s" onClick={() => setModal('parceiro')}>{data.parceiro ? 'Editar' : 'Definir'}</button> : null}>
            {data.parceiro ? (
              <dl className="kv">
                <dt>Parceiro</dt><dd>{data.parceiro.partner_id ? <Link to="/erp/parceiros">{data.parceiro.partner_name}</Link> : data.parceiro.partner_name}</dd>
                <dt>Tipo</dt><dd>{data.parceiro.kind === 'fixa' ? 'Valor fechado' : `${String(data.parceiro.pct).replace('.', ',')}% ${data.parceiro.base === 'bruto' ? 'do valor cheio' : fin.temCartao ? 'do que cai na conta' : 'do total'}`}</dd>
                <dt>Comissão total</dt><dd className="num">{brl(fin.comissaoTotal)}</dd>
                <dt>Já paga</dt><dd className="num">{brl(fin.comissaoPaga)}</dd>
                <dt>Falta pagar</dt><dd className="num">{brl(fin.comissaoAPagar)}</dd>
              </dl>
            ) : <p className="lbl">Sem parceiro. Defina um para controlar comissão, pagamentos e abatimentos.</p>}
          </Card>
          <Card pad title={<h2>Resultado</h2>}>
            <dl className="kv">
              <dt>Faturado (valor cheio)</dt><dd className="num">{brl(fin.valorTotal)}</dd>
              {fin.temCartao ? <><dt>Taxa do cartão</dt><dd className="num">− {brl(fin.taxaCartao)}</dd></> : null}
              {fin.temParceiro ? <><dt>Comissão</dt><dd className="num">− {brl(fin.comissaoTotal)}</dd></> : null}
              {fin.lucroPrevisto > fin.valorLiquido - fin.comissaoTotal ? <><dt>Desconto na comissão</dt><dd className="num">+ {brl(fin.lucroPrevisto - (fin.valorLiquido - fin.comissaoTotal))}</dd></> : null}
              <dt>Sobra para a Zinkra</dt><dd className="num ok">{brl(fin.lucroPrevisto)}</dd>
            </dl>
            <span className="lbl" style={{ display: 'block', marginTop: 8 }}>É esta sobra (e não o valor cheio) que as caixinhas dividem, conforme o dinheiro cai.</span>
          </Card>
          {data.historico ? (
            <Card pad title={<h2>Histórico de alterações</h2>} action={<span className="lbl">{data.historico.length ? 'mais recentes' : ''}</span>}>
              {data.historico.length ? (
                <ol className="fin-hist">
                  {data.historico.map((l) => <li key={l.id}>{descreverLog(l)}<span className="lbl">{dmy(l.feito_em)} {hm(l.feito_em)} · {auth.memberName(l.feito_por)}</span></li>)}
                </ol>
              ) : <p className="lbl">Toda criação, troca de valor ou exclusão aparece aqui.</p>}
            </Card>
          ) : null}
        </div>
      </div>

      {modal === 'parceiro' ? <ParceiroModal project={project} atual={data.parceiro} partners={data.partners} fin={fin} onClose={fechar} /> : null}
      {modal === 'cartao' ? <CartaoModal project={project} atual={data.cartao} fin={fin} onClose={fechar} /> : null}
      {modal?.repasse ? <RepasseModal recebimento={modal.repasse} fin={fin} pagamentos={data.pagamentos} project={project} onClose={fechar} /> : null}
      {modal === 'previsao' && comanda ? <PrevisaoModal comanda={comanda} onClose={fechar} /> : null}
      {modal?.acerto ? <ConverterAcertoModal recebimento={modal.acerto} project={project} onClose={fechar} /> : null}
      {['recebimento', 'adicional', 'pagamento', 'abatimento'].includes(modal) || modal?.editar || modal?.novoBase
        ? <LancamentoModal tipo={modal?.editar || modal?.novoBase ? 'adicional' : modal} editar={modal?.editar} novoBase={modal?.novoBase} project={project} fin={fin} itens={data.valores} repasseOk={data.repasseOk} acertoOk={data.acertoOk} parceiroNome={data.parceiro?.partner_name}
            temComandas={temComandas} garantirComanda={garantirComanda} onClose={fechar} /> : null}
    </div>
  )
}

const TABELA_LOG = {
  project_valores: 'Item', project_recebimentos: 'Recebimento', project_comissao: 'Comissão', project_cartao: 'Cartão',
  project_comissao_pagamentos: 'Pagamento de comissão', project_comissao_abatimentos: 'Abatimento', project_comandas: 'Comanda',
  servicos_cliente: 'Serviço do cliente',
}

function descreverLog(l) {
  const antes = l.antes || {}
  const depois = l.depois || {}
  const ref = l.acao === 'apagado' ? antes : depois
  const nome = ref.description || ref.reason || ref.title || ref.partner_name || ref.nome || ''
  const quanto = l.acao === 'alterado' && antes.amount_cents != null && antes.amount_cents !== depois.amount_cents
    ? `${brl(antes.amount_cents)} → ${brl(depois.amount_cents)}`
    : ref.amount_cents != null ? brl(ref.amount_cents) : ''
  return <span className="fin-hist-t">{TABELA_LOG[l.tabela] || l.tabela} {l.acao}{nome ? ` · ${nome}` : ''}{quanto ? ` · ${quanto}` : ''}</span>
}

function Evento({ e, itens, canDelete, onDelete, onRepasse, onAcerto }) {
  const r = e.row
  const cfg = {
    valor: { cor: r.kind === 'desconto' ? 'red' : 'blue', icone: r.kind === 'desconto' ? 'zap' : 'plus', titulo: `${rotuloItem(r)}${r.kind === 'mensalidade' ? ' (por mês)' : ''}`, sinal: r.kind === 'desconto' ? '−' : '+', tabela: 'project_valores', texto: 'este valor' },
    recebimento: { cor: ehAcerto(r) ? 'blue' : 'green', icone: 'down', titulo: `${ehAcerto(r) ? 'Acerto sem dinheiro (descontado da comissão)' : `Recebimento${r.method ? ` · ${r.method}` : ''}`}${r.valor_id && itens[r.valor_id] ? ` · ref. ${itens[r.valor_id]}` : ''}${r.comissao_cents != null ? ` · repassado ao parceiro ${brl(r.comissao_cents)}` : ''}${r.notes ? ` · ${r.notes}` : ''}`, sinal: '+', tabela: 'project_recebimentos', texto: 'este recebimento' },
    pagamento: { cor: 'yel', icone: 'send', titulo: `Pagamento de comissão${r.notes ? ` · ${r.notes}` : ''}`, sinal: '−', tabela: 'project_comissao_pagamentos', texto: 'este pagamento de comissão' },
    abatimento: { cor: 'red', icone: 'zap', titulo: `Abatimento · ${r.reason}`, sinal: '−', tabela: 'project_comissao_abatimentos', texto: 'este abatimento' },
  }[e.tipo]
  return (
    <li className={`fin-ev ${cfg.cor}`}>
      <span className="fin-ev-ic"><Icon name={cfg.icone} size={13} /></span>
      <div className="fin-ev-m">
        <span className="fin-ev-t">{cfg.titulo}</span>
        <span className="lbl num">{dmy(e.data)}{r.bank_tx_id ? <> · <Badge kind="g" dot={false}>conciliado</Badge></> : null}</span>
      </div>
      <span className="num fin-ev-v">{cfg.sinal} {brl(e.valor)}</span>
      {e.tipo === 'recebimento' && onAcerto && !ehAcerto(r) && !r.comissao_pagamento_id ? <button type="button" className="btn s g" title="Este valor não entrou: foi descontado da comissão de um parceiro" onClick={() => onAcerto(r)}>Foi desconto</button> : null}
      {e.tipo === 'recebimento' && onRepasse && !ehAcerto(r) ? <button type="button" className="btn s ic g" title={r.comissao_cents != null ? `Repassado ao parceiro: ${brl(r.comissao_cents)}` : 'Informar quanto foi repassado ao parceiro'} aria-label="Repasse ao parceiro" onClick={() => onRepasse(r)}><Icon name="send" size={13} /></button> : null}
      {canDelete ? <button type="button" className="btn s ic g" aria-label="Apagar lançamento" onClick={() => onDelete(cfg.tabela, r.id, cfg.texto)}><Icon name="trash" size={13} /></button> : null}
    </li>
  )
}

const TITULOS = { recebimento: 'Registrar recebimento', adicional: 'Adicionar item na comanda', pagamento: 'Registrar pagamento de comissão', abatimento: 'Registrar abatimento' }
const GERAL = '_geral'

// Projetos com parceiro, para escolher de qual comissão sai o desconto.
function useComissoes(ativo) {
  return useData(async () => {
    if (!ativo) return []
    const [fin, projetos, clientes] = await Promise.all([carregarFinanceiro(), fetchRows('projects'), fetchRows('clients', { select: 'id, name' }).catch(() => [])])
    return calcularCarteira(fin, projetos).linhas.filter((l) => l.fin.temParceiro).map((l) => ({
      id: l.projeto.id, falta: l.fin.comissaoAPagar,
      rotulo: `${clientes.find((c) => c.id === l.projeto.client_id)?.name || 'Sem cliente'} · ${l.projeto.name} (falta pagar ${brl(l.fin.comissaoAPagar)})`,
    }))
  }, TABELAS_FIN, [ativo])
}

// grava o lado do parceiro; se falhar, desfaz o recebimento para não ficar pela metade
async function gravarDesconto({ alvo, valor, data, recebimentoId, project }) {
  await insert('project_comissao_abatimentos', { project_id: alvo, amount_cents: valor, on_date: data, reason: `Descontado do que o cliente devia em ${project.name}`, recebimento_id: recebimentoId })
}

function CamposDesconto({ valor, alvo, onAlvo, lista }) {
  const escolhida = lista.find((x) => x.id === alvo)
  return (
    <>
      <Field label="Descontar da comissão de qual projeto"><Select value={alvo} onChange={(v) => onAlvo(v || '')} placeholder="Escolha o projeto" options={lista.map((x) => [x.id, x.rotulo])} /></Field>
      {escolhida && valor > escolhida.falta ? <div className="note y">Esse projeto tem só {brl(escolhida.falta)} de comissão a pagar. Se salvar, o parceiro fica devendo a diferença: confira se o pagamento já lançado lá aconteceu mesmo.</div> : null}
    </>
  )
}

// Registrar recebimento de fora da tela do projeto (ex.: em Assinaturas), com as mesmas regras de repasse e data.
export function ReceberNoProjeto({ project, itemId, valor, onClose }) {
  const { data, loading, error, reload } = useFinanceiroProjeto(project.id, project.client_id)
  if (error || data?.semTabelas) return <Modal title="Registrar recebimento" size="sm" onClose={onClose}><ErrorBox error={error || new Error('Financeiro dos projetos não criado no banco.')} onRetry={reload} /></Modal>
  if (loading || !data) return <Modal title="Registrar recebimento" size="sm" onClose={onClose}><Loading rows={4} /></Modal>
  return <LancamentoModal tipo="recebimento" project={project} fin={calcularProjeto(data)} itens={data.valores} repasseOk={data.repasseOk} acertoOk={data.acertoOk}
    parceiroNome={data.parceiro?.partner_name} temComandas={data.comandas !== null} garantirComanda={() => comandaDoProjeto(project)}
    itemInicial={itemId} valorInicial={valor} onClose={onClose} />
}

function LancamentoModal({ tipo, editar, novoBase, itemInicial, valorInicial, project, fin, itens, temComandas, garantirComanda, repasseOk, acertoOk, parceiroNome, onClose }) {
  const [f, setF] = useState({
    valor: editar?.amount_cents || novoBase || valorInicial || 0,
    // lançamento novo começa sem data: você precisa ver e escolher
    data: (editar && (editar.kind === 'mensalidade' ? editar.starts_on : editar.on_date)) || '',
    fim: editar?.ends_on || '',
    forma: 'Pix', obs: '', motivo: '',
    kind: editar?.kind || (novoBase ? 'base' : 'adicional'), desc: editar?.description || (novoBase ? 'Valor combinado' : ''), item: itemInicial || GERAL,
    repasse: null, acerto: false, alvo: '',
  })
  const [erro, setErro] = useState('')
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }))
  const mensal = tipo === 'adicional' && f.kind === 'mensalidade'
  const aviso = f.valor > 0 && !editar ? (tipo === 'recebimento' ? avisoRecebimento(fin, f.valor) : tipo === 'abatimento' ? avisoAbatimento(fin, f.valor) : '') : ''
  // pergunta do repasse: começa vazia e é obrigatória; nada é sugerido no lugar de quem sabe quanto saiu
  const acerto = tipo === 'recebimento' && f.acerto
  const perguntaRepasse = tipo === 'recebimento' && !editar && fin.temParceiro && repasseOk && !acerto
  const repasse = f.repasse
  const comissoes = useComissoes(acerto)
  const sugerido = tipo === 'recebimento' && !editar && fin.temCartao && fin.faltaReceber > 0 ? fin.faltaReceber : 0
  const opcoesItem = [[GERAL, 'Geral da comanda (sem item específico)'], ...itens.map((v) => [v.id, rotuloItem(v)])]

  const salvar = async () => {
    const e = validarValor(f.valor)
      || (tipo === 'abatimento' && !f.motivo.trim() ? 'Diga o motivo do abatimento.' : '')
      || (!f.data && mensal ? 'Informe quando a cobrança começa.' : erroDaData(f.data, { futuro: tipo === 'adicional' }))
      || (mensal && f.fim && f.fim < f.data ? 'O fim da mensalidade não pode ser antes do início.' : '')
      || (acerto && !f.alvo ? 'Escolha de qual comissão o valor foi descontado.' : '')
      || (perguntaRepasse && repasse === null ? 'Diga quanto você repassou ao parceiro. Se não repassou nada, digite 0.' : '')
      || (perguntaRepasse && repasse > f.valor ? 'O repasse ao parceiro não pode ser maior que o valor recebido.' : '')
    setErro(e)
    if (e) return
    const base = { project_id: project.id, amount_cents: f.valor }
    if (tipo === 'adicional') {
      const campos = { kind: f.kind, on_date: f.data, description: f.desc.trim() || null, ...(temComandas ? { starts_on: mensal ? f.data : null, ends_on: mensal && f.fim ? f.fim : null } : {}) }
      if (editar) {
        await update('project_valores', editar.id, { amount_cents: f.valor, ...campos })
        notify('Item alterado. A mudança ficou no histórico.', 'ok')
      } else {
        const comandaId = await garantirComanda()
        await insert('project_valores', { ...base, ...campos, ...(comandaId ? { comanda_id: comandaId } : {}) })
        notify('Lançado.', 'ok')
      }
      return onClose()
    }
    if (tipo === 'recebimento') {
      const comandaId = await garantirComanda()
      const rec = await insert('project_recebimentos', { ...base, received_on: f.data, method: acerto ? FORMA_ACERTO : f.forma, notes: f.obs.trim() || null,
        ...(perguntaRepasse ? { comissao_cents: repasse } : {}),
        ...(comandaId ? { comanda_id: comandaId, valor_id: f.item === GERAL ? null : f.item } : {}) })
      // o repasse vira também um pagamento de comissão: o parceiro vê o que já recebeu
      if (perguntaRepasse && repasse > 0) {
        const pg = await insert('project_comissao_pagamentos', { project_id: project.id, amount_cents: repasse, paid_on: f.data, notes: 'Repassado junto do recebimento' })
        await update('project_recebimentos', rec.id, { comissao_pagamento_id: pg.id })
      }
      if (acerto) {
        try { await gravarDesconto({ alvo: f.alvo, valor: f.valor, data: f.data, recebimentoId: rec.id, project }) }
        catch (err) { await remove('project_recebimentos', rec.id, { quiet: true }); throw err }
      }
    }
    if (tipo === 'pagamento') await insert('project_comissao_pagamentos', { ...base, paid_on: f.data, notes: f.obs.trim() || null })
    if (tipo === 'abatimento') await insert('project_comissao_abatimentos', { ...base, on_date: f.data, reason: f.motivo.trim() })
    notify('Lançado.', 'ok')
    onClose()
  }

  return (
    <Modal title={editar ? 'Alterar item da comanda' : TITULOS[tipo]} size="sm" onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><AsyncButton className="btn p" onClick={salvar}>Salvar</AsyncButton></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); document.getElementById('fin-salvar')?.click() }}>
        {tipo === 'adicional' ? (
          <Field label="Tipo"><Select value={f.kind} onChange={(v) => set('kind')(v || 'adicional')} options={temComandas ? TIPOS_VALOR : Object.fromEntries(Object.entries(TIPOS_VALOR).filter(([k]) => k !== 'mensalidade'))} /></Field>
        ) : null}
        {tipo === 'recebimento' && temComandas ? (
          <Field label="Referente a"><Select value={f.item} onChange={(v) => set('item')(v || GERAL)} options={opcoesItem} /></Field>
        ) : null}
        <Field label={mensal ? 'Valor por mês' : 'Valor'}><MoneyInput value={f.valor} onChange={set('valor')} autoFocus /></Field>
        <DataReal label={mensal ? 'Começa a cobrar em' : tipo === 'recebimento' ? 'Dia em que caiu' : tipo === 'pagamento' ? 'Dia em que saiu' : tipo === 'adicional' ? 'Data da venda' : 'Data'} futuro={tipo === 'adicional'} value={f.data} onChange={set('data')} />
        {mensal ? <Field label="Termina em (opcional)"><input type="date" className="in" value={f.fim} onChange={(e) => set('fim')(e.target.value)} /></Field> : null}
        {tipo === 'recebimento' && acertoOk ? <label className="check"><input type="checkbox" checked={f.acerto} onChange={(e) => set('acerto')(e.target.checked)} />Não entrou dinheiro: foi descontado da comissão que você devia a um parceiro</label> : null}
        {acerto ? <CamposDesconto valor={f.valor} alvo={f.alvo} onAlvo={set('alvo')} lista={comissoes.data || []} /> : null}
        {tipo === 'recebimento' && !acerto ? <Field label="Forma"><Select value={f.forma} onChange={(v) => set('forma')(v || 'Pix')} options={FORMAS_RECEBIMENTO} /></Field> : null}
        {tipo === 'adicional' ? <Field label="Descrição"><input className="in"  placeholder={f.kind === 'desconto' ? 'Ex.: desconto combinado na entrega' : 'Ex.: página extra, integração, plano mensal'} value={f.desc} onChange={(e) => set('desc')(e.target.value)} /></Field> : null}
        {tipo === 'abatimento' ? <Field label="Motivo"><input className="in" placeholder="Ex.: melhoria do sistema" value={f.motivo} onChange={(e) => set('motivo')(e.target.value)} /></Field> : null}
        {tipo === 'recebimento' || tipo === 'pagamento' ? <Field label="Observação"><input className="in" value={f.obs} onChange={(e) => set('obs')(e.target.value)} /></Field> : null}
        {tipo === 'adicional' && f.kind === 'desconto' ? <div className="note info">O desconto abate o valor total do projeto. Informe o valor sem sinal.</div> : null}
        {mensal ? <div className="note info">A mensalidade soma no total do projeto uma vez por mês, a partir da data de início.</div> : null}
        {editar ? <div className="note info">O valor antigo e o novo ficam guardados no histórico da comanda.</div> : null}
        {perguntaRepasse ? (
          <div className="note info stack-s">
            <b>Você repassou algum valor ao {parceiroNome || 'parceiro'} agora?</b>
            <Field label="Repassado ao parceiro neste recebimento (obrigatório)" hint="digite 0 se não repassou nada">
              <MoneyInput value={repasse} mostrarZero onChange={(v, texto) => set('repasse')(texto.trim() ? v : null)} />
            </Field>
            <span>{repasse === null ? 'Responda para ver quanto fica com você. ' : <>Fica com você <b>{brl(Math.max(0, f.valor - repasse))}</b>: é só isso que as caixinhas vão dividir. </>}Comissão combinada {brl(fin.comissaoTotal)}, já paga {brl(fin.comissaoPaga)}.</span>
          </div>
        ) : null}
        {tipo === 'recebimento' && !editar && fin.temParceiro && !repasseOk ? <div className="note y">Rode <span className="num">supabase/erp-repasse-parceiro.sql</span> no Supabase para informar quanto foi repassado ao parceiro. Enquanto isso, as caixinhas usam a proporção automática.</div> : null}
        {sugerido ? (
          <div className="note info">Projeto no cartão: lance o que <b>cai na conta</b>, já sem a taxa. Ainda falta cair {brl(sugerido)}. <button type="button" className="btn s" onClick={() => set('valor')(sugerido)}>Usar {brl(sugerido)}</button></div>
        ) : null}
        {aviso ? <div className="note y">{aviso} Você pode salvar mesmo assim.</div> : null}
        {erro ? <div className="note r">{erro}</div> : null}
        <button id="fin-salvar" type="submit" hidden />
      </form>
    </Modal>
  )
}

function PrevisaoModal({ comanda, onClose }) {
  const [data, setData] = useState(comanda.receber_previsto_em || '')
  const salvar = async () => {
    await update('project_comandas', comanda.id, { receber_previsto_em: data || null })
    notify(data ? 'Previsão salva.' : 'Previsão removida.', 'ok')
    onClose()
  }
  return (
    <Modal title="Previsão de receber o saldo" size="sm" onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><AsyncButton className="btn p" onClick={salvar}>Salvar</AsyncButton></>}>
      <div className="stack">
        <Field label="Espero receber em"><input type="date" className="in" value={data} autoFocus onChange={(e) => setData(e.target.value)} /></Field>
        <div className="note info">Deixe em branco para tirar a previsão. O saldo com previsão nos próximos 30 dias entra no "a receber" e no saldo projetado.</div>
      </div>
    </Modal>
  )
}

function ParceiroModal({ project, atual, partners, fin, onClose }) {
  const [f, setF] = useState(() => (atual ? comissaoDoBanco(atual) : { ...comissaoDoBanco(null), usa: true }))
  const [erro, setErro] = useState('')
  const salvar = async () => {
    const { linha, erro: e } = comissaoParaBanco(f)
    setErro(e)
    if (e) return
    await gravarComissao(project.id, linha, atual, partners)
    notify(linha ? 'Comissão salva e ligada ao parceiro.' : 'Comissão removida.', 'ok')
    onClose()
  }
  return (
    <Modal title="Parceiro e comissão" size="sm" onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><AsyncButton className="btn p" onClick={salvar}>Salvar</AsyncButton></>}>
      <div className="stack">
        <ComissaoCampos value={f} onChange={setF} partners={partners} total={fin.valorTotal} liquido={fin.valorLiquido} />
        {atual ? <span className="lbl">Desmarque a caixa para tirar a comissão deste projeto.</span> : null}
        {erro ? <div className="note r">{erro}</div> : null}
      </div>
    </Modal>
  )
}

function CartaoModal({ project, atual, fin, onClose }) {
  const [f, setF] = useState(() => (atual ? cartaoDoBanco(atual) : { ...cartaoDoBanco(null), usa: true }))
  const [erro, setErro] = useState('')
  const salvar = async () => {
    const { linha, erro: e } = cartaoParaBanco(f, fin.valorTotal)
    setErro(e)
    if (e) return
    await gravarCartao(project.id, linha, atual)
    notify(linha ? 'Cartão salvo. A taxa entrou como custo do projeto.' : 'Cartão removido do projeto.', 'ok')
    onClose()
  }
  return (
    <Modal title="Pagamento no cartão de crédito" size="sm" onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><AsyncButton className="btn p" onClick={salvar}>Salvar</AsyncButton></>}>
      <div className="stack">
        <CartaoCampos value={f} onChange={setF} total={fin.valorTotal} />
        {atual ? <span className="lbl">Desmarque a caixa para tirar o cartão deste projeto.</span> : null}
        {erro ? <div className="note r">{erro}</div> : null}
      </div>
    </Modal>
  )
}

// Ajusta, em um recebimento já lançado, quanto foi repassado ao parceiro (as caixinhas passam a dividir só o resto).
function RepasseModal({ recebimento: r, fin, pagamentos, project, onClose }) {
  const proporcional = comissaoDoRecebimento(r.amount_cents, fin)
  const [valor, setValor] = useState(r.comissao_cents ?? null)
  const [dia, setDia] = useState('')
  // se nada de comissão foi registrado à parte, já cria o pagamento para o parceiro; senão só acerta a divisão
  const [criarPagamento, setCriarPagamento] = useState(!r.comissao_pagamento_id && fin.comissaoPaga === 0)
  const [erro, setErro] = useState('')
  const ligado = pagamentos.find((p) => p.id === r.comissao_pagamento_id) || null
  const salvar = async () => {
    const criar = !ligado && criarPagamento && valor > 0
    const e = valor === null ? 'Diga quanto você repassou. Se não repassou nada, digite 0.'
      : valor > r.amount_cents ? 'O repasse não pode ser maior que o valor recebido.' : criar ? erroDaData(dia) : ''
    setErro(e)
    if (e) return
    await update('project_recebimentos', r.id, { comissao_cents: valor })
    if (ligado) {
      if (valor > 0) await update('project_comissao_pagamentos', ligado.id, { amount_cents: valor })
      else await remove('project_comissao_pagamentos', ligado.id)
    } else if (criar) {
      const pg = await insert('project_comissao_pagamentos', { project_id: project.id, amount_cents: valor, paid_on: dia, notes: 'Repassado junto do recebimento' })
      await update('project_recebimentos', r.id, { comissao_pagamento_id: pg.id })
    }
    notify('Repasse salvo. As caixinhas passam a dividir só o que ficou com você.', 'ok')
    onClose()
  }
  return (
    <Modal title="Repasse ao parceiro" size="sm" onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><AsyncButton className="btn p" onClick={salvar}>Salvar</AsyncButton></>}>
      <div className="stack">
        <span className="lbl">Recebimento de {brl(r.amount_cents)} em {dmy(r.received_on)}. Quanto você mandou ao parceiro deste valor?</span>
        <Field label="Repassado ao parceiro" hint={`pela proporção combinada seriam ${brl(proporcional)}`}><MoneyInput value={valor} mostrarZero onChange={(v, texto) => setValor(texto.trim() ? v : null)} autoFocus /></Field>
        {valor !== null ? <div className="note info">Fica com você <b>{brl(Math.max(0, r.amount_cents - valor))}</b>: é o que as caixinhas dividem.</div> : null}
        {!ligado && criarPagamento && valor > 0 ? <DataReal label="Dia em que o repasse saiu" value={dia} onChange={setDia} /> : null}
        {!ligado ? <label className="check"><input type="checkbox" checked={criarPagamento} onChange={(e) => setCriarPagamento(e.target.checked)} />Registrar também como pagamento de comissão (desmarque se já registrou à parte)</label> : <span className="lbl">O pagamento de comissão ligado a este recebimento será acertado junto.</span>}
        {erro ? <div className="note r">{erro}</div> : null}
      </div>
    </Modal>
  )
}

// Um recebimento lançado como dinheiro, mas que foi descontado da comissão: vira acerto sem dinheiro.
// Se na época você retirou das caixinhas para compensar, marque as retiradas e elas são devolvidas
// (com um lançamento novo; nada é apagado).
function ConverterAcertoModal({ recebimento: r, project, onClose }) {
  const [alvo, setAlvo] = useState('')
  const [devolver, setDevolver] = useState({})
  const [erro, setErro] = useState('')
  const comissoes = useComissoes(true)
  const retiradas = useData(async () => fetchRows('caixinha_movimentos', { where: (q) => q.eq('feito_em', r.received_on).eq('tipo', 'saida'), order: 'created_at', ascending: true }).catch(() => []), ['caixinha_movimentos'], [r.id])
  const escolhidas = (retiradas.data || []).filter((m) => devolver[m.id])
  const salvar = async () => {
    if (!alvo) { setErro('Escolha de qual comissão o valor foi descontado.'); return }
    await gravarDesconto({ alvo, valor: r.amount_cents, data: r.received_on, recebimentoId: r.id, project })
    await update('project_recebimentos', r.id, { method: FORMA_ACERTO, comissao_cents: null })
    for (const m of escolhidas) {
      await insert('caixinha_movimentos', { caixinha: m.caixinha, tipo: 'entrada', amount_cents: m.amount_cents, feito_em: r.received_on, descricao: 'Devolvido: o recebimento virou desconto de comissão' })
    }
    notify('Pronto: o valor deixou de contar como dinheiro recebido.', 'ok')
    onClose()
  }
  return (
    <Modal title="Foi desconto de comissão" size="sm" onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><AsyncButton className="btn p" onClick={salvar}>Confirmar</AsyncButton></>}>
      <div className="stack">
        <span className="lbl">{brl(r.amount_cents)} em {dmy(r.received_on)}. O projeto continua quitado nesse valor, mas ele sai do dinheiro recebido, do caixa e das caixinhas.</span>
        <CamposDesconto valor={r.amount_cents} alvo={alvo} onAlvo={setAlvo} lista={comissoes.data || []} />
        {retiradas.data?.length ? (
          <div className="stack-s">
            <b>Alguma destas retiradas foi para compensar este valor?</b>
            {retiradas.data.map((m) => (
              <label key={m.id} className="check"><input type="checkbox" checked={Boolean(devolver[m.id])} onChange={(e) => setDevolver((d) => ({ ...d, [m.id]: e.target.checked }))} />
                {brl(m.amount_cents)} · {m.motivo || m.descricao}</label>
            ))}
            <span className="lbl">Marcadas: {brl(escolhidas.reduce((a, m) => a + m.amount_cents, 0))}</span>
          </div>
        ) : null}
        {erro ? <div className="note r">{erro}</div> : null}
      </div>
    </Modal>
  )
}
