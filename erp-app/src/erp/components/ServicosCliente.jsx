// Serviços do cliente que vencem (hospedagem, domínio…): lista, cadastro e renovação.
import React, { useState } from 'react'
import { insert, update, archive, notify } from '../lib/data'
import { brl, dmy, today, erroDaData } from '../lib/format'
import { TIPOS_SERVICO, PERIODOS_SERVICO, QUEM_PAGA, situacaoDoServico, proximaRenovacao, textoDoPrazo } from '../lib/servicos'
import { Modal, Field, Select, MoneyInput, DataReal, Badge, Empty, useConfirm } from './ui'
import { Rodape } from './AssinaturaForms'
import { Icon } from '../lib/icons'

const porNome = (a, b) => a.name.localeCompare(b.name, 'pt-BR')
const porPeriodo = (s) => (s.periodo === 'mensal' ? 'por mês' : 'por ano')

export default function ListaDeServicos({ w, podeEditar, onModal }) {
  const confirm = useConfirm()
  const lista = [...(w.servicos || [])].sort((a, b) => a.vence_em.localeCompare(b.vence_em))
  const cliente = (id) => w.clients.find((c) => c.id === id)?.name || 'Cliente arquivado'
  if (!lista.length) {
    return (
      <div className="card"><Empty icon="clock" action={podeEditar ? <button type="button" className="btn p" onClick={() => onModal({ tipo: 'servico' })}>Novo serviço</button> : null}>
        Nenhum serviço cadastrado. Anote a hospedagem e o domínio de cada cliente para ser avisado antes de vencer.
      </Empty></div>
    )
  }
  return (
    <div className="card" style={{ padding: '4px 14px' }}><div className="tbl-wrap"><table className="tbl empilha">
      <thead><tr><th>Cliente · serviço</th><th>Vence em</th><th className="r">Custo</th><th>Quem paga</th><th /></tr></thead>
      <tbody>
        {lista.map((s) => {
          const { dias, estado } = situacaoDoServico(s)
          return (
            <tr key={s.id}>
              <td data-l="Serviço"><div><span style={{ fontWeight: 500 }}>{cliente(s.client_id)}</span><br /><span className="lbl">{s.nome} · {TIPOS_SERVICO[s.tipo]}{s.fornecedor ? ` · ${s.fornecedor}` : ''}</span></div></td>
              <td data-l="Vence em"><div><span className="num">{dmy(s.vence_em)}</span><br />
                {estado === 'em_dia' ? <span className="lbl">{textoDoPrazo(dias)}</span> : <Badge kind={estado === 'vencido' ? 'r' : 'y'} dot={false}>{textoDoPrazo(dias)}</Badge>}
              </div></td>
              <td data-l="Custo" className="num r">{s.custo_cents ? <span>{brl(s.custo_cents)} <span className="lbl">{porPeriodo(s)}</span></span> : <span className="lbl">sem valor</span>}</td>
              <td data-l="Quem paga">{QUEM_PAGA[s.quem_paga]}</td>
              <td className="r">{podeEditar ? (
                <div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button type="button" className={`btn s ${estado === 'em_dia' ? '' : 'p'}`} onClick={() => onModal({ tipo: 'renovar', servico: s })}>Renovado</button>
                  {s.quem_paga === 'cliente' ? <button type="button" className="btn s" onClick={() => onModal({ tipo: 'avisar', servico: s })}>Avisar</button> : null}
                  <button type="button" className="btn s ic g" aria-label={`Editar ${s.nome}`} onClick={() => onModal({ tipo: 'servico', editar: s })}><Icon name="edit" size={13} /></button>
                  <button type="button" className="btn s ic g" aria-label={`Arquivar ${s.nome}`} onClick={async () => { if (await confirm(`Arquivar "${s.nome}"? Ele sai da lista e dos avisos. Nada é apagado.`, { ok: 'Arquivar' })) await archive('servicos_cliente', s.id) }}><Icon name="x" size={13} /></button>
                </div>
              ) : null}</td>
            </tr>
          )
        })}
      </tbody>
    </table></div></div>
  )
}

export function ServicoModal({ w, editar, onClose }) {
  const [f, setF] = useState({
    cliente: editar?.client_id || '', projeto: editar?.project_id || '', tipo: editar?.tipo || 'hospedagem', nome: editar?.nome || '',
    fornecedor: editar?.fornecedor || '', custo: editar?.custo_cents || 0, periodo: editar?.periodo || 'anual', quem: editar?.quem_paga || 'cliente',
    vence: editar?.vence_em || '', aviso: String(editar?.aviso_dias ?? 15), obs: editar?.notes || '',
  })
  const [erro, setErro] = useState('')
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }))
  const texto = (k) => (e) => set(k)(e.target.value)
  const doCliente = w.projects.filter((p) => p.client_id === f.cliente)
  const salvar = async () => {
    const aviso = Number(f.aviso)
    const e = (!f.cliente ? 'Escolha o cliente.' : '')
      || (!f.nome.trim() ? 'Dê um nome ao serviço (ex.: dominio.com.br).' : '')
      || (!f.vence ? 'Informe quando vence.' : '')
      || (!Number.isInteger(aviso) || aviso < 0 || aviso > 90 ? 'O aviso vai de 0 a 90 dias.' : '')
    setErro(e)
    if (e) return
    const row = {
      client_id: f.cliente, project_id: f.projeto || null, tipo: f.tipo, nome: f.nome.trim(), fornecedor: f.fornecedor.trim() || null,
      custo_cents: f.custo || 0, periodo: f.periodo, quem_paga: f.quem, vence_em: f.vence, aviso_dias: aviso, notes: f.obs.trim() || null,
    }
    if (editar) await update('servicos_cliente', editar.id, row)
    else await insert('servicos_cliente', row)
    notify('Serviço salvo.', 'ok')
    onClose()
  }
  return (
    <Modal title={editar ? 'Editar serviço' : 'Novo serviço do cliente'} onClose={onClose} footer={<Rodape onClose={onClose} salvar={salvar} />}>
      <div className="stack">
        <Field label="Cliente"><Select value={f.cliente} onChange={(v) => setF((x) => ({ ...x, cliente: v || '', projeto: '' }))} placeholder="Escolha o cliente" options={[...w.clients].sort(porNome).map((c) => [c.id, c.name])} /></Field>
        {doCliente.length ? <Field label="Projeto (opcional)"><Select value={f.projeto} onChange={(v) => set('projeto')(v || '')} placeholder="Nenhum" options={doCliente.map((p) => [p.id, p.name])} /></Field> : null}
        <div className="fields">
          <Field label="Tipo"><Select value={f.tipo} onChange={(v) => set('tipo')(v || 'outro')} options={TIPOS_SERVICO} /></Field>
          <Field label="Nome"><input className="in" placeholder="Ex.: dominio.com.br" value={f.nome} onChange={texto('nome')} /></Field>
        </div>
        <Field label="Fornecedor (opcional)"><input className="in" placeholder="Ex.: Registro.br, Hostinger" value={f.fornecedor} onChange={texto('fornecedor')} /></Field>
        <div className="fields">
          <Field label="Custo (opcional)"><MoneyInput value={f.custo} onChange={set('custo')} /></Field>
          <Field label="Renova"><Select value={f.periodo} onChange={(v) => set('periodo')(v || 'anual')} options={PERIODOS_SERVICO} /></Field>
        </div>
        <Field label="Quem paga o fornecedor"><Select value={f.quem} onChange={(v) => set('quem')(v || 'cliente')} options={QUEM_PAGA} /></Field>
        <Field label="Vence em"><input type="date" className="in" value={f.vence} onChange={texto('vence')} /></Field>
        <Field label="Avisar quantos dias antes"><input className="in num" inputMode="numeric" value={f.aviso} onChange={texto('aviso')} /></Field>
        <Field label="Observação" hint="Não escreva senhas aqui."><input className="in" value={f.obs} onChange={texto('obs')} /></Field>
        {erro ? <div className="note r">{erro}</div> : null}
      </div>
    </Modal>
  )
}

// Renovou: a data anda um período. Se foi a Zinkra que pagou, a despesa já fica registrada.
export function RenovarModal({ w, servico: s, onClose }) {
  const [novo, setNovo] = useState(proximaRenovacao(s.vence_em, s.periodo))
  const pagaDaqui = s.quem_paga === 'zinkra' && s.custo_cents > 0
  const [lancar, setLancar] = useState(pagaDaqui)
  const [pagoEm, setPagoEm] = useState('')
  const [valor, setValor] = useState(s.custo_cents || 0)
  const [erro, setErro] = useState('')
  const [lancado, setLancado] = useState(false)
  const salvar = async () => {
    const e = (!novo || novo <= s.vence_em ? 'O novo vencimento precisa ser depois do atual.' : '')
      || (lancar && !(valor > 0) ? 'Informe quanto foi pago.' : '')
      || (lancar ? erroDaData(pagoEm) : '')
    setErro(e)
    if (e) return
    if (lancar && !lancado) {
      const cliente = w.clients.find((c) => c.id === s.client_id)?.name?.trim()
      await insert('payables', { description: `${TIPOS_SERVICO[s.tipo]} · ${s.nome}${cliente ? ` (${cliente})` : ''}`, supplier: s.fornecedor || null, category: 'Ferramentas e assinaturas', amount_cents: valor, due_on: pagoEm, paid_on: pagoEm })
      setLancado(true) // numa nova tentativa a despesa não é lançada outra vez
    }
    await update('servicos_cliente', s.id, { vence_em: novo, renovado_em: today(), ...(lancar ? { custo_cents: valor } : {}) })
    notify(lancar ? 'Renovado. A despesa ficou em Contas a pagar, como paga.' : 'Renovado.', 'ok')
    onClose()
  }
  return (
    <Modal title={`Renovado: ${s.nome}`} size="sm" onClose={onClose} footer={<Rodape onClose={onClose} salvar={salvar} />}>
      <div className="stack">
        <span className="lbl">Vencimento atual: {dmy(s.vence_em)}</span>
        <Field label="Novo vencimento" hint="Já vem com um período a mais. Confira no fornecedor."><input type="date" className="in" value={novo} onChange={(e) => setNovo(e.target.value)} /></Field>
        {pagaDaqui ? <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={lancar} onChange={(e) => setLancar(e.target.checked)} disabled={lancado} />A Zinkra pagou: registrar a despesa</label> : null}
        {lancar ? (
          <>
            <Field label="Quanto foi pago"><MoneyInput value={valor} onChange={setValor} /></Field>
            <DataReal label="Dia em que pagou" value={pagoEm} onChange={setPagoEm} />
          </>
        ) : null}
        {erro ? <div className="note r">{erro}</div> : null}
      </div>
    </Modal>
  )
}
