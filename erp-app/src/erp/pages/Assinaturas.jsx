// Assinaturas: o que os clientes pagam todo mês e os serviços deles que vencem.
import React, { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMeta } from '../components/Shell'
import { useAuth } from '../lib/auth'
import { useData, fetchRows } from '../lib/data'
import { useWorld, cashSummary } from '../lib/world'
import { brl, dm, dmy, today, addDays, fillTemplate } from '../lib/format'
import { listaDeAssinaturas } from '../lib/financeiro'
import { TIPOS_SERVICO, situacaoDoServico, servicosQuePedemAcao, textoDoPrazo } from '../lib/servicos'
import { PIX_PADRAO } from '../lib/constants'
import { PageHead, Tabs, Badge, Loading, ErrorBox, Empty } from '../components/ui'
import { Indicador } from '../components/Vendas'
import { ReceberNoProjeto } from '../components/FinanceiroProjeto'
import { NovaAssinaturaModal, EncerrarModal, MensagemModal } from '../components/AssinaturaForms'
import ListaDeServicos, { ServicoModal, RenovarModal } from '../components/ServicosCliente'
import { AssinaturaModal, RecebimentoModal } from './FinanceiroSaas'
import { Icon } from '../lib/icons'

const existe = (tabela, coluna) => fetchRows(tabela, { select: coluna, limit: 1, order: null })
  .then(() => true)
  .catch((e) => { if (/does not exist|schema cache|Could not find/i.test(e?.message || '')) return false; throw e })

function Situacao({ a }) {
  if (a.estado === 'atrasada') {
    return <><Badge kind="r" dot={false}>atrasada · {brl(a.atrasado)}</Badge><br /><span className="lbl">{a.mesesAtrasados} mês(es), desde {dm(a.atrasadaDesde)}</span></>
  }
  if (a.estado === 'vence_hoje') return <Badge kind="y" dot={false}>vence hoje</Badge>
  if (a.estado === 'encerrada') return <Badge dot={false}>encerrada em {dm(a.ate)}</Badge>
  if (a.estado === 'agendada') return <Badge dot={false}>começa em {dm(a.desde)}</Badge>
  return <Badge kind="g" dot={false}>em dia</Badge>
}

export default function Assinaturas() {
  useMeta('Clientes', 'Assinaturas')
  const auth = useAuth()
  const [params, setParams] = useSearchParams()
  const aba = params.get('aba') === 'servicos' ? 'servicos' : 'pagam'
  const { data: w, loading, error, reload } = useWorld()
  const banco = useData(async () => ({
    servicos: await existe('servicos_cliente', 'id'),
    saasCliente: await existe('saas_assinaturas', 'client_id'),
  }), ['servicos_cliente'])
  const [modal, setModal] = useState(null)
  const [verEncerradas, setVerEncerradas] = useState(false)
  const podeEditar = auth.canEdit('financeiro')

  if (error || banco.error) return <div className="page"><ErrorBox error={error || banco.error} onRetry={() => { reload(); banco.reload() }} /></div>
  if (loading || !w || !banco.data) return <Loading page rows={6} />

  const t = today()
  const lista = listaDeAssinaturas(w, t)
  const encerradas = lista.filter((a) => a.estado === 'encerrada')
  const visiveis = verEncerradas ? lista : lista.filter((a) => a.estado !== 'encerrada')
  const atrasadas = lista.filter((a) => a.atrasado > 0)
  // a que vence hoje e ainda não caiu continua sendo a "próxima"
  const quando = (a) => (a.estado === 'vence_hoje' ? t : a.proxima)
  const proximas = lista.filter((a) => quando(a) && quando(a) <= addDays(t, 30))
  const servicos = w.servicos || []
  const pedem = servicosQuePedemAcao(servicos, t).sort((a, b) => a.vence_em.localeCompare(b.vence_em))
  const mrr = cashSummary(w, t).mrr
  const foraDaLista = mrr - lista.filter((a) => a.ativa && a.desde <= t).reduce((s, a) => s + a.porMes, 0)
  const fechar = () => setModal(null)
  const cliente = (id) => w.clients.find((c) => c.id === id)

  // texto pronto a partir dos modelos de cobrança (C1: antes de vencer, C2: vencida)
  const mensagemDeCobranca = (a) => {
    const c = cliente(a.clientId)
    const atrasada = a.atrasado > 0
    const modelo = (w.playbooks || []).find((p) => p.collection === 'Cobrança' && p.code === (atrasada ? 'C2' : 'C1'))
    return fillTemplate(modelo?.body || 'Olá, [NOME]! Passando para lembrar da cobrança de [DESCRICAO], no valor de [VALOR], com vencimento em [DATA].\nChave Pix (CNPJ): [PIX] · Zinkra\nObrigado!', {
      NOME: (c?.contact_name || c?.name || a.cliente).trim().split(' ')[0],
      DESCRICAO: a.mesesAtrasados > 1 ? `${a.mesesAtrasados} mensalidades de ${a.nome}` : `mensalidade de ${a.nome}`,
      VALOR: brl(a.emAberto || a.porMes), DATA: dm(a.atrasadaDesde || (a.emAberto ? t : a.proxima)), PIX: w.settings.company?.pix || PIX_PADRAO,
    })
  }
  const avisoDeServico = (s) => {
    const c = cliente(s.client_id)
    const { dias } = situacaoDoServico(s, t)
    return `Olá, ${(c?.contact_name || c?.name || '').trim().split(' ')[0]}! ${TIPOS_SERVICO[s.tipo]} "${s.nome}" ${dias < 0 ? 'venceu' : 'vence'} em ${dmy(s.vence_em)}.${s.custo_cents ? ` Valor da renovação: ${brl(s.custo_cents)}.` : ''}\nPosso ajudar com a renovação?`
  }

  return (
    <div className="page">
      <PageHead title="Assinaturas" sub="O que os clientes pagam todo mês para você e os serviços deles que vencem">
        <Link className="btn" to="/erp/financeiro/saas">Produtos do SaaS</Link>
        {podeEditar && aba === 'pagam' ? <button type="button" className="btn p" onClick={() => setModal({ tipo: 'nova' })}><Icon name="plus" size={14} />Nova assinatura</button> : null}
        {podeEditar && aba === 'servicos' && banco.data.servicos ? <button type="button" className="btn p" onClick={() => setModal({ tipo: 'servico' })}><Icon name="plus" size={14} />Novo serviço</button> : null}
      </PageHead>

      <div className="ind-grade">
        <Indicador icone="repeat" nome="Recorrente por mês" valor={brl(mrr)} apoio={foraDaLista > 0 ? `inclui ${brl(foraDaLista)} de contratos antigos` : 'assinaturas em andamento'} />
        <Indicador icone="bell" nome="Assinaturas atrasadas" valor={brl(atrasadas.reduce((s, a) => s + a.atrasado, 0))} alerta={atrasadas.length > 0} apoio={`${atrasadas.length} assinatura(s)`} />
        <Indicador icone="clock" nome="Cobranças nos próximos 30 dias" valor={brl(proximas.reduce((s, a) => s + a.porMes, 0))} apoio={`${proximas.length} cobrança(s)`} />
        <Indicador icone="cal" nome="Serviços vencendo" valor={String(pedem.length)} alerta={pedem.length > 0} apoio={pedem.length ? `${pedem[0].nome} ${textoDoPrazo(situacaoDoServico(pedem[0], t).dias)}` : 'nada no prazo de aviso'} />
      </div>

      <Tabs value={aba} onChange={(v) => setParams(v === 'servicos' ? { aba: v } : {}, { replace: true })}
        options={[['pagam', 'O cliente paga para você', lista.length - encerradas.length], ['servicos', 'Serviços que vencem', servicos.length]]} />

      {aba === 'pagam' ? (
        visiveis.length ? (
          <div className="card" style={{ padding: '4px 14px' }}><div className="tbl-wrap"><table className="tbl empilha">
            <thead><tr><th>Cliente · o que paga</th><th className="r">Por mês</th><th>Próxima cobrança</th><th>Situação</th><th /></tr></thead>
            <tbody>
              {visiveis.map((a) => {
                const perto = quando(a) && quando(a) <= addDays(t, 7)
                return (
                  <tr key={a.chave}>
                    <td data-l="Cliente"><div><span style={{ fontWeight: 500 }}>{a.cliente || 'Sem cliente'}</span><br />
                      <span className="lbl">{a.origem === 'saas' ? `${a.nome} · produto da Zinkra` : <>{a.nome} · <Link to={`/erp/projetos/${a.projectId}`}>{a.projeto.startsWith('Mensalidade · ') ? 'ver projeto' : a.projeto}</Link></>}</span>
                    </div></td>
                    <td data-l="Por mês" className="num r">{brl(a.porMes)}</td>
                    <td data-l="Próxima cobrança" className="num">{quando(a) ? dmy(quando(a)) : '—'}</td>
                    <td data-l="Situação"><div><Situacao a={a} /></div></td>
                    <td className="r">{podeEditar ? (
                      <div className="row" style={{ justifyContent: 'flex-end' }}>
                        {a.ativa || a.emAberto ? <button type="button" className={`btn s ${a.emAberto ? 'p' : ''}`} onClick={() => setModal({ tipo: 'receber', a })}>Receber</button> : null}
                        {a.emAberto || perto ? <button type="button" className="btn s" onClick={() => setModal({ tipo: 'cobrar', a })}>{a.emAberto ? 'Cobrar' : 'Lembrar'}</button> : null}
                        {a.ativa ? <button type="button" className="btn s g" onClick={() => setModal({ tipo: 'encerrar', a })}>Encerrar</button> : null}
                        {a.origem === 'saas'
                          ? <button type="button" className="btn s ic g" aria-label={`Alterar assinatura de ${a.cliente}`} onClick={() => setModal({ tipo: 'alterar', a })}><Icon name="edit" size={13} /></button>
                          : <Link className="btn s ic g" aria-label={`Abrir o projeto ${a.projeto}`} to={`/erp/projetos/${a.projectId}`}><Icon name="folder" size={13} /></Link>}
                      </div>
                    ) : null}</td>
                  </tr>
                )
              })}
            </tbody>
          </table></div></div>
        ) : (
          <div className="card"><Empty icon="repeat" action={podeEditar ? <button type="button" className="btn p" onClick={() => setModal({ tipo: 'nova' })}>Nova assinatura</button> : null}>
            Nenhuma assinatura em andamento. Cadastre quem paga hospedagem, manutenção ou um produto seu todo mês.
          </Empty></div>
        )
      ) : banco.data.servicos ? (
        <ListaDeServicos w={w} podeEditar={podeEditar} onModal={setModal} />
      ) : (
        <div className="note y">Falta criar a lista de serviços no banco. Rode o arquivo <span className="num">supabase/erp-assinaturas.sql</span> no SQL Editor do Supabase e atualize a página.</div>
      )}

      {aba === 'pagam' && encerradas.length ? <button type="button" className="btn s g" style={{ alignSelf: 'flex-start' }} onClick={() => setVerEncerradas((v) => !v)}>{verEncerradas ? 'Esconder encerradas' : `Mostrar encerradas (${encerradas.length})`}</button> : null}

      {modal?.tipo === 'nova' ? <NovaAssinaturaModal w={w} ligaCliente={banco.data.saasCliente} onClose={fechar} /> : null}
      {modal?.tipo === 'receber' && modal.a.origem === 'projeto' ? (
        <ReceberNoProjeto project={w.projects.find((p) => p.id === modal.a.projectId)} itemId={modal.a.id} valor={modal.a.emAberto || modal.a.porMes} onClose={fechar} />
      ) : null}
      {modal?.tipo === 'receber' && modal.a.origem === 'saas' ? (
        <RecebimentoModal assinatura={w.saas.assinaturas.find((x) => x.id === modal.a.id)} valorInicial={modal.a.emAberto} produtos={w.saas.produtos} assinaturas={w.saas.assinaturas} onClose={fechar} />
      ) : null}
      {modal?.tipo === 'alterar' ? <AssinaturaModal editar={w.saas.assinaturas.find((x) => x.id === modal.a.id)} produtos={w.saas.produtos} clientes={banco.data.saasCliente ? w.clients : null} onClose={fechar} /> : null}
      {modal?.tipo === 'encerrar' ? <EncerrarModal assinatura={modal.a} onClose={fechar} /> : null}
      {modal?.tipo === 'cobrar' ? <MensagemModal titulo={`${modal.a.emAberto ? 'Cobrar' : 'Lembrar'} ${modal.a.cliente}`} mensagem={mensagemDeCobranca(modal.a)} telefone={cliente(modal.a.clientId)?.phone} onClose={fechar} /> : null}
      {modal?.tipo === 'servico' ? <ServicoModal w={w} editar={modal.editar} onClose={fechar} /> : null}
      {modal?.tipo === 'renovar' ? <RenovarModal w={w} servico={modal.servico} onClose={fechar} /> : null}
      {modal?.tipo === 'avisar' ? <MensagemModal titulo={`Avisar ${cliente(modal.servico.client_id)?.name || 'cliente'}`} mensagem={avisoDeServico(modal.servico)} telefone={cliente(modal.servico.client_id)?.phone} onClose={fechar} /> : null}
    </div>
  )
}
