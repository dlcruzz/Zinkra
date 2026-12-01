import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { brl, dmy, erroDaData } from '../lib/format'
import { insert, update, updateWhere, archive, notify } from '../lib/data'
import { validarValor } from '../lib/financeiro'
import { datasSuspeitas } from '../lib/revisao'
import { Modal, Field, Select, MoneyInput, DataReal, AsyncButton, useConfirm } from './ui'

// Tudo que ficou FORA dos totais (sem cliente ou sem projeto) aparece aqui, com o botão para resolver.
export default function AvisoFora({ w, podeEditar }) {
  const [ligando, setLigando] = useState(null)
  const confirm = useConfirm()
  const semCliente = w.semCliente || []
  const soltas = w.comissoesSoltas || []
  const parcelas = w.semProjeto || []
  const suspeitas = useMemo(() => datasSuspeitas({ fin: w.fin, saas: w.saas }).length, [w])
  const fora = semCliente.length + soltas.length + parcelas.length
  if (!fora && !suspeitas) return null

  // o quadro de ligar fica fora do bloco: dentro dele ficaria preso e cortado
  return (
    <>
    <section className="fora" aria-label="Pendências que afetam os números">
      {fora ? (
        <>
          <div className="cas-topo"><h2>Fora dos totais</h2><span className="lbl">Todo valor precisa de um projeto e de um cliente</span></div>
          <ul className="fora-lista">
            {semCliente.map((x) => <SemCliente key={x.projeto.id} x={x} clientes={w.clients} podeEditar={podeEditar} />)}
            {soltas.map((p) => (
              <li key={p.id}>
                <div>
                  <b>{p.description?.trim() || 'Comissão'}</b>
                  <span className="lbl num">{brl(p.amount_cents)} · {p.paid_on ? `marcada como paga em ${dmy(p.paid_on)}` : `em aberto, vence em ${dmy(p.due_on)}`} · comissão lançada em Contas a pagar, sem projeto</span>
                </div>
                {podeEditar ? (
                  <div className="row">
                    <button type="button" className="btn s p" onClick={() => setLigando(p)}>Ligar a um projeto</button>
                    <button type="button" className="btn s" onClick={async () => {
                      if (await confirm(`Arquivar "${p.description?.trim()}" de ${brl(p.amount_cents)}? Use quando esse pagamento não aconteceu ou já está lançado no projeto. Nada é apagado.`, { ok: 'Arquivar' })) await archive('payables', p.id)
                    }}>Arquivar</button>
                  </div>
                ) : null}
              </li>
            ))}
            {parcelas.length ? (
              <li>
                <div>
                  <b>{parcelas.length} parcela(s) antiga(s) sem projeto</b>
                  <span className="lbl num">{brl(parcelas.reduce((a, r) => a + (Number(r.amount_cents) || 0), 0))}</span>
                </div>
                <Link className="btn s p" to="/erp/financeiro/receber">Ligar a um projeto</Link>
              </li>
            ) : null}
          </ul>
        </>
      ) : null}
      {suspeitas ? (
        <div className="fora-datas">
          <span><b>{suspeitas} lançamento(s) com data para conferir.</b> Os períodos só ficam certos com a data real.</span>
          <Link className="btn s" to="/erp/financeiro/datas">Revisar datas</Link>
        </div>
      ) : null}
    </section>
    {ligando ? <LigarComissao conta={ligando} w={w} onClose={() => setLigando(null)} /> : null}
    </>
  )
}

function SemCliente({ x, clientes, podeEditar }) {
  const [cliente, setCliente] = useState('')
  const ligar = async () => {
    if (!cliente) return notify('Escolha o cliente.', 'err')
    await update('projects', x.projeto.id, { client_id: cliente })
    await updateWhere('project_comandas', (q) => q.eq('project_id', x.projeto.id), { client_id: cliente }, { quiet: true }).catch(() => {})
    notify('Projeto ligado ao cliente.', 'ok')
  }
  return (
    <li>
      <div><b>{x.projeto.name}</b><span className="lbl num">{brl(x.valor)} fechado · {brl(x.recebido)} recebido · sem cliente</span></div>
      {podeEditar ? (
        <div className="row">
          <Select value={cliente} onChange={(v) => setCliente(v || '')} placeholder="Escolha o cliente" aria-label={`Cliente de ${x.projeto.name}`} options={(clientes || []).map((c) => [c.id, c.name])} />
          <AsyncButton className="btn s p" onClick={ligar}>Ligar</AsyncButton>
        </div>
      ) : null}
    </li>
  )
}

// Comissão antiga de Contas a pagar vira pagamento de comissão do projeto; a conta é arquivada (não apagada).
function LigarComissao({ conta, w, onClose }) {
  const paga = Boolean(conta.paid_on)
  const nome = (id) => w.clients.find((c) => c.id === id)?.name || 'Sem cliente'
  const opcoes = (w.carteira?.linhas || []).filter((l) => l.fin.temParceiro)
    .map((l) => [l.projeto.id, `${nome(l.projeto.client_id)} · ${l.projeto.name} (falta pagar ${brl(l.fin.comissaoAPagar)})`])
  const [f, setF] = useState({ projeto: '', valor: conta.amount_cents, data: conta.paid_on || '' })
  const [erro, setErro] = useState('')
  const linha = (w.carteira?.linhas || []).find((l) => l.projeto.id === f.projeto)
  const salvar = async () => {
    const e = !f.projeto ? 'Escolha o projeto desta comissão.' : paga ? validarValor(f.valor) || erroDaData(f.data) : ''
    setErro(e)
    if (e) return
    if (paga) {
      await insert('project_comissao_pagamentos', { project_id: f.projeto, amount_cents: f.valor, paid_on: f.data, notes: `Veio de Contas a pagar: ${conta.description?.trim() || 'comissão'}` })
    }
    await archive('payables', conta.id, { quiet: true })
    notify(paga ? 'Comissão ligada ao projeto. A conta antiga foi arquivada.' : 'Conta arquivada. A comissão a pagar é controlada pelo projeto.', 'ok')
    onClose()
  }
  return (
    <Modal title="Ligar comissão a um projeto" size="sm" onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><AsyncButton className="btn p" onClick={salvar}>Salvar</AsyncButton></>}>
      <div className="stack">
        <span className="lbl">{conta.description?.trim()} · {brl(conta.amount_cents)}</span>
        <Field label="Projeto"><Select value={f.projeto} onChange={(v) => setF({ ...f, projeto: v || '' })} placeholder="Escolha o projeto" options={opcoes} /></Field>
        {!opcoes.length ? <div className="note y">Nenhum projeto tem parceiro definido. Defina o parceiro na aba Financeiro do projeto.</div> : null}
        {paga ? (
          <>
            <Field label="Quanto saiu de verdade" hint="confira no extrato do banco"><MoneyInput value={f.valor} onChange={(v) => setF({ ...f, valor: v })} /></Field>
            <DataReal label="Quando saiu" value={f.data} onChange={(v) => setF({ ...f, data: v })} />
            {linha && f.valor > linha.fin.comissaoAPagar ? <div className="note y">Passa do que falta pagar neste projeto ({brl(linha.fin.comissaoAPagar)}). Se esse dinheiro já está lançado lá, cancele e use Arquivar.</div> : null}
          </>
        ) : <div className="note info">Esta conta ainda não foi paga. O projeto já calcula a comissão a pagar, então a conta antiga só é arquivada.</div>}
        {erro ? <div className="note r">{erro}</div> : null}
      </div>
    </Modal>
  )
}
